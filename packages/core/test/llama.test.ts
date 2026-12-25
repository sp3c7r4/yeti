import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { Server, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test, vi } from "vitest";
import { graphicsCards, startGateway, type GatewayOptions, type RequestLog } from "../src/index.js";

const llama = fileURLToPath(new URL("fake-llama.mjs", import.meta.url));
const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const alive = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

function tempFolder() {
  const folder = mkdtempSync(join(tmpdir(), "yeti-"));
  cleanups.push(() => rmSync(folder, { recursive: true }));
  return folder;
}

function script(folder: string, lines: string) {
  const file = join(folder, "run.sh");
  writeFileSync(file, `#!/bin/sh\n${lines}\n`, { mode: 0o755 });
  return file;
}

async function start(models: [string, any][], options: Partial<GatewayOptions> = {}) {
  const logs: RequestLog[] = [];
  const warnings: string[] = [];
  const running = await startGateway({
    models: new Map(models),
    llama,
    host: "127.0.0.1",
    port: 0,
    log: (entry) => logs.push(entry),
    warn: (message) => warnings.push(message),
    ...options,
  });
  cleanups.push(() => running.stop());
  const chat = (body: object) =>
    fetch(`http://127.0.0.1:${running.port}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const inspect = async (model: string) => (await (await chat({ model })).json()) as any;
  return { ...running, chat, inspect, logs, warnings };
}

test("runs model files under their own names, with the context that is set", async () => {
  const { inspect } = await start([
    ["my/qwen:x", { file: "/models/a b.gguf" }],
    ["two", { file: "/models/two.gguf", context: 8192 }],
  ]);
  const first = await inspect("my/qwen:x");
  expect(first.model).toBe("0-my-qwen-x");
  expect((await inspect("two")).model).toBe("1-two");
  expect(first.preset).toBe(
    "version = 1\n[0-my-qwen-x]\nmodel = /models/a b.gguf\nc = 4096\n[1-two]\nmodel = /models/two.gguf\nc = 8192\n",
  );
  expect(first.args.join(" ")).toMatch(/--host 127\.0\.0\.1 .*--models-max 1 .*--port \d+$/);
});

test("gives the program no keys but its own, and that one is not in the arguments", async () => {
  vi.stubEnv("OPENAI_API_KEY", "fake-openai");
  vi.stubEnv("YETI_KEY", "fake-yeti");
  vi.stubEnv("LLAMA_ARG_HOST", "0.0.0.0");
  vi.stubEnv("CUDA_VISIBLE_DEVICES", "0");
  const { inspect } = await start([["a", { file: "/a.gguf" }]]);
  const { env, args, preset } = await inspect("a");
  expect(env).toMatchObject({ CUDA_VISIBLE_DEVICES: "0", PATH: process.env.PATH });
  expect(JSON.stringify(env)).not.toMatch(/fake-|0\.0\.0\.0/);
  expect(env.LLAMA_API_KEY).toMatch(/^[\w-]{40,}$/);
  expect(args.join() + preset).not.toContain(env.LLAMA_API_KEY);
  const port = args[args.indexOf("--port") + 1];
  expect((await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, { method: "POST", body: "{}" })).status).toBe(401);
});

test("waits for a slow start, and leaves nothing behind when it stops", async () => {
  const running = await start([["a", { file: "/slow.gguf" }]]);
  const { pid, folder } = await running.inspect("a");
  expect([alive(pid), existsSync(folder)]).toEqual([true, true]);
  await running.stop();
  expect([alive(pid), existsSync(folder)]).toEqual([false, false]);
});

test("stops a program that ignores SIGTERM", async () => {
  const running = await start([["a", { file: "/stubborn.gguf" }]]);
  const { pid } = await running.inspect("a");
  await running.stop();
  expect(alive(pid)).toBe(false);
}, 10_000);

test("says why it cannot start", async () => {
  await expect(start([["a", { file: "/crash.gguf" }]])).rejects.toThrow(
    /^llama-server did not start: srv  server_run_r: subprocess is not enabled on this build$/,
  );
  await expect(start([["a", { file: "/a.gguf" }]], { llama: "/nope" })).rejects.toThrow(/^llama-server did not start: .*\/nope/);
});

test("takes another port when a different program is on it first", async () => {
  /* The other program answers every request with 200, and takes the first port as soon as Yeti lets it go. */
  const other = createServer((_, res) => res.end("{}"));
  cleanups.push(() => other.close());
  const close = Server.prototype.close;
  let taken = 0;
  vi.spyOn(Server.prototype, "close").mockImplementation(function (this: Server, ...args) {
    const { port } = this.address() as AddressInfo;
    if (!taken) this.once("close", () => other.listen((taken = port), "127.0.0.1"));
    return close.apply(this, args);
  });
  const { inspect } = await start([["a", { file: "/a.gguf" }]]);
  vi.restoreAllMocks();
  const { args } = await inspect("a");
  expect(taken).toBeGreaterThan(0);
  expect(Number(args.at(-1))).not.toBe(taken);
});

test("stops the program again when Yeti's own port is in use", async () => {
  const taken = createServer().listen(0, "127.0.0.1");
  await once(taken, "listening");
  cleanups.push(() => taken.close());
  const folder = tempFolder();
  const { port } = taken.address() as AddressInfo;
  await expect(start([["a", { file: `${folder}/leave-pid.gguf` }]], { port })).rejects.toMatchObject({ code: "EADDRINUSE" });
  expect(alive(Number(readFileSync(join(folder, "leave-pid"), "utf8")))).toBe(false);
});

test("starts the program again after a crash, while other models keep answering", async () => {
  const cloud = createServer((_, res) => res.end('{"from":"cloud"}')).listen(0, "127.0.0.1");
  await once(cloud, "listening");
  cleanups.push(() => cloud.close());
  const baseUrl = `http://127.0.0.1:${(cloud.address() as AddressInfo).port}/v1`;
  const { chat, inspect, logs, warnings } = await start([
    ["a", { file: "/a.gguf", fallback: "cloud" }],
    ["alone", { file: "/b.gguf" }],
    ["cloud", { baseUrl, model: "c" }],
  ]);
  const { pid } = await inspect("a");
  expect(await (await chat({ model: "a", say: "fail" })).json()).toEqual({ from: "cloud" });
  expect(await (await chat({ model: "a", say: "die" })).json()).toEqual({ from: "cloud" });
  const down = await chat({ model: "alone" });
  expect(down.status).toBe(502);
  expect(((await down.json()) as any).error.message).toBe("The local model server stopped. Yeti is starting it again.");
  expect(await (await chat({ model: "cloud" })).json()).toEqual({ from: "cloud" });
  expect(logs.map(({ model }) => model)).toEqual(["a", "a 500 > cloud", "a unreachable > cloud", "alone", "cloud"]);
  expect(warnings).toEqual(["llama-server stopped. Starting it again in 1 s."]);
  const next = await vi.waitFor(async () => {
    const { pid } = await inspect("alone");
    return pid ?? Promise.reject(new Error("still down"));
  }, { timeout: 5000, interval: 100 });
  expect(next).not.toBe(pid);
}, 10_000);

test("a local stream without its end breaks the connection, and a whole one does not", async () => {
  const { chat, logs } = await start([["a", { file: "/a.gguf" }]]);
  expect(await (await chat({ model: "a", stream: true })).text()).toBe('data: {"part":1}\n\ndata: [DONE]\n\n');
  await expect(chat({ model: "a", stream: true, say: "half" }).then((res) => res.text())).rejects.toThrow();
  await vi.waitFor(() => expect(logs.map(({ interrupted }) => interrupted)).toEqual([false, true]));
});

test("a stream from another provider may end without [DONE]", async () => {
  const other = createServer((_, res) => res.writeHead(200, { "content-type": "text/event-stream" }).end("data: x\n\n")).listen(0, "127.0.0.1");
  await once(other, "listening");
  cleanups.push(() => other.close());
  const baseUrl = `http://127.0.0.1:${(other.address() as AddressInfo).port}/v1`;
  const { chat } = await start([["b", { baseUrl, model: "b" }]], { llama: undefined });
  expect(await (await chat({ model: "b", stream: true })).text()).toBe("data: x\n\n");
});

test("sends no prompt to a program that is not ready yet", async () => {
  const folder = tempFolder();
  const { chat, inspect } = await start([["a", { file: `${folder}/late.gguf` }]]);
  await chat({ model: "a", say: "die" });
  await vi.waitFor(async () => expect((await inspect("a")).pid).toEqual(expect.any(Number)), { timeout: 5000, interval: 30 });
  expect(readFileSync(join(folder, "late"), "utf8")).toBe("");
}, 10_000);

test("does not start the program again when Yeti stops while waiting", async () => {
  const folder = tempFolder();
  const running = await start([["a", { file: "/a.gguf" }]], { llama: script(folder, `echo x >> ${folder}/starts\nexec "${llama}" "$@"`) });
  await running.chat({ model: "a", say: "die" });
  await vi.waitFor(() => expect(running.warnings).toHaveLength(1));
  await running.stop();
  await new Promise((resolve) => setTimeout(resolve, 1300));
  expect(readFileSync(join(folder, "starts"), "utf8")).toBe("x\n");
});

test("stops llama-server when a script starts it, also when it ignores SIGTERM", async () => {
  const folder = tempFolder();
  for (const [file, output] of [["a", ""], ["stubborn", `> ${folder}/log 2>&1`]]) {
    const running = await start([["a", { file: `/${file}.gguf` }]], { llama: script(folder, `"${llama}" "$@" ${output}\nexit $?`) });
    const { pid } = await running.inspect("a");
    await running.stop();
    await vi.waitFor(() => expect(alive(pid)).toBe(false));
  }
});

test("a model file can have a time limit", async () => {
  const { chat } = await start([["a", { file: "/a.gguf", timeout: 0.2 }]]);
  const res = await chat({ model: "a", say: "nothing" });
  expect([res.status, ((await res.json()) as any).error.code]).toEqual([504, "upstream_timeout"]);
});

test("another program that takes the port after a crash gets no prompt", async () => {
  const cloud = createServer((_, res) => res.end('{"from":"cloud"}')).listen(0, "127.0.0.1");
  await once(cloud, "listening");
  cleanups.push(() => cloud.close());
  const baseUrl = `http://127.0.0.1:${(cloud.address() as AddressInfo).port}/v1`;
  /* The helper keeps the output open after llama-server is gone. */
  const program = script(tempFolder(), `sleep 47 &\n"${llama}" "$@"\nexit $?`);
  const models: [string, any][] = [["a", { file: "/a.gguf", fallback: "cloud" }], ["b", { file: "/b.gguf" }], ["cloud", { baseUrl, model: "c" }]];
  const { chat, inspect, warnings } = await start(models, { llama: program });
  const { args } = await inspect("a");
  await chat({ model: "b", say: "die" });
  await vi.waitFor(() => expect(warnings).toHaveLength(1), 3000);
  let seen = 0;
  const other = createServer((_, res) => (seen++, res.end("{}")));
  cleanups.push(() => other.close());
  await vi.waitFor(async () => {
    other.listen(Number(args.at(-1)), "127.0.0.1");
    await once(other, "listening");
  });
  expect(await (await chat({ model: "a" })).json()).toEqual({ from: "cloud" });
  expect((await chat({ model: "b" })).status).toBe(502);
  expect(seen).toBe(0);
});

test("passes on another provider's error without asking again", async () => {
  let asked = 0;
  const text = '{"error":{"message":"model name=x is not running"}}';
  const other = createServer((_, res) => (asked++, res.writeHead(400).end(text))).listen(0, "127.0.0.1");
  await once(other, "listening");
  cleanups.push(() => other.close());
  const baseUrl = `http://127.0.0.1:${(other.address() as AddressInfo).port}/v1`;
  const { chat } = await start([["b", { baseUrl, model: "b" }]], { llama: undefined });
  const res = await chat({ model: "b" });
  expect([res.status, await res.text(), asked]).toEqual([400, text, 1]);
});

test("asks again when the model was swapped out just before, and then uses the fallback", async () => {
  const { chat, inspect } = await start([["a", { file: "/a.gguf", fallback: "b" }], ["b", { file: "/b.gguf" }]]);
  expect(await (await chat({ model: "a", say: "swapped once" })).json()).toMatchObject({ model: "0-a" });
  const both = await chat({ model: "a", say: "swapped" });
  expect([both.status, both.headers.get("x-yeti-model")]).toEqual([503, "b"]);
  const bad = await chat({ model: "a", say: "bad" });
  expect([bad.status, bad.headers.get("content-type"), await bad.text()]).toEqual([400, "application/json", '{"error":"bad"}']);
  expect((await inspect("a")).model).toBe("0-a");
});

test("says when the program stops without a word, or the temporary folder is missing", async () => {
  await expect(start([["a", { file: "/a.gguf" }]], { llama: "/bin/true" })).rejects.toThrow("llama-server did not start: it stopped at once");
  vi.stubEnv("TMPDIR", "/nope");
  const error = await start([["a", { file: "/a.gguf" }]]).catch((error) => error);
  expect([error.message, error.code]).toEqual(["Cannot make a folder in /nope (ENOENT). Check TMPDIR.", undefined]);
});

test("reads the graphics cards that llama-server can use", async () => {
  expect(await graphicsCards(llama)).toEqual([{ name: "NVIDIA GeForce GTX 1050", megabytes: 3071 }]);
  const list = (lines: string) => graphicsCards(script(tempFolder(), `printf '${lines}'`));
  expect(await list("Available devices:\\n  Vulkan0: AMD Radeon RX 7600 (RADV NAVI33) (8176 MiB, 1 MiB free)\\n  X1: A\\033[2J (9 MiB, 1 MiB free)\\n")).toEqual([
    { name: "AMD Radeon RX 7600 (RADV NAVI33)", megabytes: 8176 },
    { name: "A[2J", megabytes: 9 },
  ]);
  expect(await list("Available devices:\\n  (none)\\n")).toEqual([]);
  expect(await list("error: invalid argument\\n")).toBeUndefined();
  expect(await graphicsCards("/nope")).toBeUndefined();
});

test("shows no cards when the list is cut off or unknown", async () => {
  const list = (lines: string) => graphicsCards(script(tempFolder(), lines));
  expect(await list("printf 'Available devices:\\n  CUDA0 = new format\\n'")).toBeUndefined();
  expect(await list("printf 'Available devices:\\n  (none)\\n'; sleep 47; exit")).toBeUndefined();
  expect(await list(`printf 'Available devices:\\n  X1: ${"x".repeat(90)} (9 MiB, 1 MiB free)\\n'`)).toEqual([{ name: "x".repeat(80), megabytes: 9 }]);
});

test.each(["never answers", "is stopped", "leaves a helper"])("leaves nothing behind when a program that lists cards %s", async (how) => {
  vi.stubEnv("OPENAI_API_KEY", "fake-openai");
  const folder = tempFolder();
  const helper = `env > ${folder}/env\nsh -c 'trap "" TERM; echo $$ > ${folder}/pid; sleep 47; exit' > /dev/null 2>&1`;
  const program = script(folder, how === "leaves a helper" ? `${helper} &\nsleep 0.3; exit 0` : `${helper}\nexit`);
  const stopping = new AbortController();
  const cards = graphicsCards(program, stopping.signal);
  const pid = await vi.waitFor(() => Number(readFileSync(join(folder, "pid"), "utf8")) || Promise.reject(new Error("no pid")));
  const start = performance.now();
  if (how === "is stopped") stopping.abort();
  expect(await cards).toBeUndefined();
  if (how === "is stopped") expect(performance.now() - start).toBeLessThan(1000);
  await vi.waitFor(() => expect(alive(pid)).toBe(false));
  expect(readFileSync(join(folder, "env"), "utf8")).not.toContain("fake-");
});

test("counts the tokens of a model file without changing its stream", async () => {
  const { chat, logs } = await start([["a", { file: "/a.gguf" }]]);
  expect(await (await chat({ model: "a", stream: true, say: "timings" })).text()).toBe(
    'data: {"choices":[{}],"timings":{"cache_n":29,"prompt_n":1,"predicted_n":4},"asked":false}\n\ndata: [DONE]\n\n',
  );
  await vi.waitFor(() => expect(logs[0]).toMatchObject({ tokens: { input: 30, output: 4 } }));
});
