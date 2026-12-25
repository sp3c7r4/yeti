import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { Server, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test, vi } from "vitest";
import { startGateway, type GatewayOptions, type RequestLog } from "../src/index.js";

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
  const folder = mkdtempSync(join(tmpdir(), "yeti-"));
  cleanups.push(() => rmSync(folder, { recursive: true }));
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
  await vi.waitFor(async () => expect((await inspect("alone")).pid).not.toBe(pid), { timeout: 5000, interval: 100 });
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
