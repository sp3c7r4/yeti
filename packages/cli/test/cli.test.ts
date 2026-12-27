import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, expect, test, vi } from "vitest";

const bin = fileURLToPath(new URL("../dist/index.js", import.meta.url));
/* @info - YETI_BIN tests the single-file program. Otherwise the engine running the tests runs the command, and Bun gets
 * the flags from the command's own first line. */
const flags = readFileSync(bin, "utf8").match(/^#!\/usr\/bin\/env -S bun (.*)\n/)![1]!.split(" ");
const onBun = Boolean(process.env.YETI_BIN ?? process.versions.bun);
const command = process.env.YETI_BIN
  ? [process.env.YETI_BIN]
  : [process.execPath, ...(process.versions.bun ? flags : []), bin];
const cleanups: (() => unknown)[] = [];
afterEach(() => cleanups.splice(0).forEach((cleanup) => cleanup()));

/* @info - every Yeti here gets this home, so that no test touches the usage file of the person who runs it */
const HOME = mkdtempSync(join(tmpdir(), "yeti-home-"));
afterAll(() => rmSync(HOME, { recursive: true }));

function yeti(args: string[], env = {}, cwd?: string) {
  const child = spawn(command[0]!, [...command.slice(1), ...args], { env: { HOME, ...env }, cwd });
  cleanups.push(() => child.kill("SIGKILL"));
  const out = { stdout: "", stderr: "" };
  child.stdout.on("data", (chunk) => (out.stdout += chunk));
  child.stderr.on("data", (chunk) => (out.stderr += chunk));
  const exit = once(child, "close").then(([code]) => code as number | null);
  const url = () =>
    vi.waitFor(() => {
      const found = out.stdout.match(/http:\/\/\S+\/v1/)?.[0];
      if (!found) throw new Error(`not started: ${out.stderr}`);
      return found;
    }, 10_000);
  return { child, out, exit, url };
}

async function listen(server: ReturnType<typeof createServer>) {
  await once(server.listen(0, "127.0.0.1"), "listening");
  cleanups.push(() => {
    server.closeAllConnections();
    server.close();
  });
  return (server.address() as AddressInfo).port;
}

test("prints help and version", async () => {
  for (const args of [[], ["--help"]]) {
    const run = yeti(args);
    expect(await run.exit).toBe(0);
    expect(run.out.stdout).toContain("yeti --model ollama/llama3.1");
    expect(run.out.stdout).toContain("yeti --config <file> [options]");
    expect(run.out.stdout).toContain("ANTHROPIC_API_KEY");
  }
  const version = yeti(["--version"]);
  expect(await version.exit).toBe(0);
  expect(version.out.stdout).toBe("0.4.0\n");
});

test("prints one line and exits 1 on bad input", async () => {
  const run = yeti(["--model", "llama3.1"]);
  expect(await run.exit).toBe(1);
  expect(run.out.stdout).toBe("");
  expect(run.out.stderr).toMatch(/^yeti: .*llama3\.1.*\n$/);
});

test("says when the port is in use", async () => {
  const port = await listen(createServer());
  const run = yeti(["--model", "ollama/a", "--port", String(port)]);
  expect(await run.exit).toBe(1);
  expect(run.out.stderr).toMatch(new RegExp(`^yeti: .*${port}.*--port.*\\n$`));
});

test("says when the address cannot be used", async () => {
  const run = yeti(["--model", "ollama/a", "--host", "192.0.2.1"], { YETI_KEY: "fake-gateway-key" });
  expect(await run.exit).toBe(1);
  expect(run.out.stderr).toMatch(/^yeti: .*192\.0\.2\.1.*--host.*\n$/);
});

test.each(["SIGINT", "SIGTERM"] as const)("starts, streams, and stops cleanly on %s", async (signal) => {
  const provider = createServer((_, res) => void res.writeHead(200).write("data: private completion\n\n"));
  const port = await listen(provider);
  const run = yeti(["--model", "my-model", "--url", `http://127.0.0.1:${port}`, "--port", "0"], {
    YETI_KEY: "fake-gateway-key",
    YETI_UPSTREAM_KEY: "fake-upstream-key",
  });
  const url = await run.url();
  expect(run.out.stdout).toContain("my-model");

  const res = await fetch(`${url}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer fake-gateway-key" },
    body: JSON.stringify({ model: "my-model", stream: true, messages: [{ role: "user", content: "private prompt" }] }),
  });
  const reader = res.body!.getReader();
  await reader.read();
  const start = performance.now();
  const rest = reader.read().catch(() => {});
  run.child.kill(signal);
  setTimeout(() => run.child.kill(signal), 1);
  expect(await run.exit).toBe(0);
  expect(performance.now() - start).toBeLessThan(2000);
  await rest;
  expect(run.out.stderr).toContain("my-model 200 interrupted");
  expect(run.out.stdout + run.out.stderr).not.toMatch(/fake-|private/);
});

async function ask(url: string, count: number) {
  const reply = () =>
    fetch(`${url}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"model":"m"}',
    }).then((res) => res.status);
  return new Set(await Promise.all(Array.from({ length: count }, reply)));
}

async function waitingProvider() {
  const waiting: ServerResponse[] = [];
  const port = await listen(createServer((_, res) => void waiting.push(res)));
  return { waiting, args: ["--model", "m", "--url", `http://127.0.0.1:${port}`, "--port", "0"] };
}

test("sends 300 requests to the provider at once", async () => {
  const { waiting, args } = await waitingProvider();
  const statuses = ask(await yeti(args).url(), 300);
  await vi.waitFor(() => expect(waiting).toHaveLength(300), 4000);
  for (const res of waiting) res.end("{}");
  expect(await statuses).toEqual(new Set([200]));
}, 10_000);

test.runIf(onBun)("keeps a request limit the user has set", async () => {
  const { waiting, args } = await waitingProvider();
  void ask(await yeti(args, { BUN_CONFIG_MAX_HTTP_REQUESTS: "5" }).url(), 20).catch(() => {});
  await vi.waitFor(() => expect(waiting).toHaveLength(5));
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(waiting).toHaveLength(5);
});

test("never sends requests through a proxy from the environment", async () => {
  const proxied: string[] = [];
  const proxy = `http://127.0.0.1:${await listen(createServer((req, res) => (proxied.push(req.url!), res.end("{}"))))}`;
  const port = await listen(createServer((_, res) => res.writeHead(201).end("{}")));
  const run = yeti(["--model", "m", "--url", `http://127.0.0.1:${port}`, "--port", "0"], {
    HTTP_PROXY: proxy,
    http_proxy: proxy,
  });
  expect(await ask(await run.url(), 1)).toEqual(new Set([201]));
  expect(proxied).toEqual([]);
});

test("ignores bunfig.toml in the current folder", async () => {
  const folder = mkdtempSync(join(tmpdir(), "yeti-"));
  cleanups.push(() => rmSync(folder, { recursive: true }));
  writeFileSync(join(folder, "bunfig.toml"), 'preload = ["./preload.js"]\n');
  writeFileSync(join(folder, "preload.js"), 'require("node:fs").writeFileSync("ran", "");\n');
  const run = yeti(["--model", "ollama/a", "--port", "0"], {}, folder);
  expect((await fetch(`${await run.url()}/models`)).status).toBe(200);
  expect(existsSync(join(folder, "ran"))).toBe(false);
});

test("serves the web UI and prints its address", async () => {
  const run = yeti(["--model", "ollama/a", "--port", "0", "--ui"]);
  const url = await run.url();
  const ui = url.replace("/v1", "/");
  await vi.waitFor(() => expect(run.out.stdout).toContain(`Web UI: ${ui}\n`));
  expect(await (await fetch(ui)).text()).toContain("<title>Yeti</title>");
  const status = (await (await fetch(`${url}/status`)).json()) as any;
  expect(status.version).toBe("0.4.0");
  const [model] = status.models;
  expect(model).toMatchObject({ id: "ollama/a", runs_on: "Ollama", real_name: "a", fallback: null });

  const off = yeti(["--model", "ollama/a", "--port", "0"]);
  await off.url();
  expect(off.out.stdout).not.toContain("Web UI");
});

test("starts from a config file and sends each server only its own key", async () => {
  const folder = mkdtempSync(join(tmpdir(), "yeti-"));
  cleanups.push(() => rmSync(folder, { recursive: true }));
  const seen: unknown[] = [];
  const server = (name: string) =>
    listen(
      createServer(async (req, res) => {
        const body = JSON.parse(Buffer.concat(await req.toArray()).toString());
        seen.push([name, req.url, body.model, req.headers.authorization]);
        res.end("{}");
      }),
    );
  const config = `server:
  port: 0
  ui: true
models:
  - { name: fast, model: big-model, url: "http://127.0.0.1:${await server("a")}", key: "\${LAB_KEY}" }
  - { name: open, url: "http://127.0.0.1:${await server("b")}" }
`;
  writeFileSync(join(folder, "yeti.yaml"), config);
  const run = yeti(
    ["-c", "yeti.yaml"],
    { LAB_KEY: "fake-lab-key", OPENAI_API_KEY: "fake-openai-key", YETI_UPSTREAM_KEY: "fake-upstream-key" },
    folder,
  );
  const url = await run.url();
  for (const model of ["fast", "open"]) {
    await fetch(`${url}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer fake-client-key" },
      body: JSON.stringify({ model }),
    });
  }
  expect(seen).toEqual([
    ["a", "/v1/chat/completions", "big-model", "Bearer fake-lab-key"],
    ["b", "/v1/chat/completions", "open", undefined],
  ]);
  expect((await fetch(url.replace("/v1", "/"))).status).toBe(200);
  expect(run.out.stdout + run.out.stderr).not.toContain("fake-");
});

test("prints one line and exits 1 on a bad config file", async () => {
  const folder = mkdtempSync(join(tmpdir(), "yeti-"));
  cleanups.push(() => rmSync(folder, { recursive: true }));
  /* @info - a mapping used as a key makes the YAML package print a warning with its content */
  writeFileSync(join(folder, "yeti.yaml"), "models:\n  - name: a\n    url: http://pi\n    key: {{hunter2}}\n");
  const run = yeti(["--config", "yeti.yaml"], {}, folder);
  expect(await run.exit).toBe(1);
  expect(run.out.stdout).toBe("");
  expect(run.out.stderr).toMatch(/^yeti: yeti\.yaml: models\[0\]\.key must be an environment variable.*\n$/);
  expect(run.out.stderr).not.toContain("hunter2");
});

/** A folder with a model file and the fake llama-server on the PATH. */
function withLlama(...names: string[]) {
  const folder = mkdtempSync(join(tmpdir(), "yeti-"));
  cleanups.push(() => rmSync(folder, { recursive: true }));
  symlinkSync(fileURLToPath(new URL("../../core/test/fake-llama.mjs", import.meta.url)), join(folder, "llama-server"));
  for (const name of names) writeFileSync(join(folder, `${name}.gguf`), "");
  const env = { PATH: `${folder}:${process.env.PATH}`, TMPDIR: folder, OPENAI_API_KEY: "fake-openai" };
  const run = yeti(["--port", "0", ...names.flatMap((name) => ["--model", `${name}.gguf`])], env, folder);
  const pid = () => vi.waitFor(() => Number(readFileSync(join(folder, "leave-pid"), "utf8")) || Promise.reject(new Error("no pid")), 4000);
  const gone = (pid: number) => vi.waitFor(() => expect(existsSync(`/proc/${pid}`)).toBe(false), 4000);
  const leftovers = () => readdirSync(folder).filter((name) => name.startsWith("yeti-llama-"));
  return { ...run, pid, gone, leftovers };
}

test.each(["SIGINT", "SIGTERM", "SIGKILL"] as const)("runs a model file, and leaves no process on %s", async (signal) => {
  const run = withLlama("leave-pid");
  const url = await run.url();
  const pid = await run.pid();
  const res = await fetch(`${url}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: "leave-pid" }),
  });
  const seen = (await res.json()) as any;
  expect(seen).toMatchObject({ pid, model: "0-leave-pid" });
  expect(JSON.stringify(seen)).not.toContain("fake-openai");
  run.child.kill(signal);
  expect(await run.exit).toBe(signal === "SIGKILL" ? null : 0);
  await run.gone(pid);
  if (signal !== "SIGKILL") expect(run.leftovers()).toEqual([]);
});

test.each(["SIGINT", "SIGTERM", "SIGKILL"] as const)("leaves no process on %s while a model server starts", async (signal) => {
  const run = withLlama("leave-pid", "slow");
  const pid = await run.pid();
  expect(run.out.stdout).toBe("");
  run.child.kill(signal);
  await run.exit;
  await run.gone(pid);
  if (signal !== "SIGKILL") expect(run.leftovers()).toEqual([]);
});

test("Ctrl+C during the start also stops a model server that ignores SIGTERM", async () => {
  const run = withLlama("leave-pid", "slow", "stubborn");
  const pid = await run.pid();
  await new Promise((resolve) => setTimeout(resolve, 200));
  run.child.kill("SIGINT");
  expect(await run.exit).toBe(0);
  await run.gone(pid);
  expect([run.out, run.leftovers()]).toEqual([{ stdout: "", stderr: "" }, []]);
}, 12_000);

test("prints one line and exits 1 when the model server cannot start", async () => {
  const run = withLlama("crash");
  expect(await run.exit).toBe(1);
  expect(run.out.stderr).toBe("yeti: llama-server did not start: srv  server_run_r: subprocess is not enabled on this build\n");
  expect(run.leftovers()).toEqual([]);
});

test.each([[true, ["models", "cards"]], [false, ["models"]]])("asks for the graphics cards only in a terminal (%s)", async (terminal, asked) => {
  const folder = mkdtempSync(join(tmpdir(), "yeti-"));
  cleanups.push(() => rmSync(folder, { recursive: true }));
  const fake = fileURLToPath(new URL("../../core/test/fake-llama.mjs", import.meta.url));
  writeFileSync(join(folder, "a.gguf"), "");
  writeFileSync(join(folder, ".env"), "YETI_KEY=fake-yeti\n");
  writeFileSync(join(folder, "llama-server"), `#!/bin/sh\necho "$1" >> ${folder}/asked\nexec "${fake}" "$@"\n`, { mode: 0o755 });
  const env = { PATH: `${folder}:${process.env.PATH}`, HOME, TMPDIR: folder, TERM: "xterm", NO_COLOR: "1" };
  const line = [...command, "--port", "0", "--model", "a.gguf"];
  const child = terminal ? spawn("script", ["-qec", line.join(" "), "/dev/null"], { env, cwd: folder }) : spawn(line[0]!, line.slice(1), { env, cwd: folder });
  /* @info - Yeti gets the Ctrl+C from the terminal that script makes */
  const interrupt = () => (terminal ? child.stdin!.write("\x03") : child.kill("SIGINT"));
  cleanups.push(() => child.exitCode === null && interrupt());
  let out = "";
  child.stdout!.on("data", (chunk) => (out += chunk));
  await vi.waitFor(() => expect(out).toMatch(terminal ? /Ctrl\+C/ : /Models: a/), 4000);
  expect(out).toContain(terminal ? "YETI_KEY, from .env" : "Keys from .env: YETI_KEY");
  expect(out).not.toContain("fake-yeti");
  expect(out.includes("⡠⢒⡒⣭⡙⢿⣿   NVIDIA GeForce GTX 1050")).toBe(terminal);
  expect(readFileSync(join(folder, "asked"), "utf8").trim().split("\n").map((flag) => (flag === "--list-devices" ? "cards" : "models")).sort()).toEqual([...asked].sort());
  interrupt();
  await once(child, "close");
}, 10_000);

test("Ctrl+C while asking for the graphics cards leaves nothing behind", async () => {
  const folder = mkdtempSync(join(tmpdir(), "yeti-"));
  cleanups.push(() => rmSync(folder, { recursive: true }));
  const fake = fileURLToPath(new URL("../../core/test/fake-llama.mjs", import.meta.url));
  writeFileSync(join(folder, "a.gguf"), "");
  const lines = `[ "$1" = --list-devices ] || exec "${fake}" "$@"\ntrap "" TERM\necho $$ > ${folder}/pid\nsleep 47\nexit`;
  writeFileSync(join(folder, "llama-server"), `#!/bin/sh\n${lines}\n`, { mode: 0o755 });
  const env = { PATH: `${folder}:${process.env.PATH}`, HOME, TMPDIR: folder, TERM: "xterm" };
  const child = spawn("script", ["-qec", [...command, "--port", "0", "--model", "a.gguf"].join(" "), "/dev/null"], { env, cwd: folder });
  cleanups.push(() => child.exitCode === null && child.stdin.write("\x03"));
  const pid = await vi.waitFor(() => Number(readFileSync(join(folder, "pid"), "utf8")) || Promise.reject(new Error("no pid")), 4000);
  child.stdin.write("\x03");
  await once(child, "close");
  await vi.waitFor(() => expect(existsSync(`/proc/${pid}`)).toBe(false));
}, 10_000);

test("takes a key from the .env file next to the config file, and gives a model program nothing from it", async () => {
  const folder = mkdtempSync(join(tmpdir(), "yeti-"));
  cleanups.push(() => rmSync(folder, { recursive: true }));
  let authorization: string | undefined;
  const lab = await listen(createServer((req, res) => {
    authorization = req.headers.authorization;
    res.end("{}");
  }));
  const fake = fileURLToPath(new URL("../../core/test/fake-llama.mjs", import.meta.url));
  writeFileSync(join(folder, "a.gguf"), "");
  writeFileSync(join(folder, "yeti.yaml"), `llama: ${fake}\nserver: {port: 0}\nmodels:\n  - {name: a, file: a.gguf}\n  - {name: lab, url: "http://127.0.0.1:${lab}", key: "\${LAB_KEY}"}\n`);
  writeFileSync(join(folder, ".env"), "LAB_KEY=fake-lab\nCUDA_X=fake-cuda\nOPENAI_API_KEY=fake-openai\n");
  const run = yeti(["--config", join(folder, "yeti.yaml")], { PATH: process.env.PATH, TMPDIR: folder }, folder);
  const url = await run.url();
  const chat = (model: string) =>
    fetch(`${url}/chat/completions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model }) }).then((res) => res.text());
  /* Bun itself would load CUDA_X, and Yeti hands such variables on to the model program. */
  expect(await chat("a")).not.toMatch(/fake-(lab|cuda|openai)/);
  await chat("lab");
  expect(authorization).toBe("Bearer fake-lab");
  run.child.kill("SIGINT");
  await run.exit;
  expect(run.out.stdout).toContain("Models: a, lab\nKeys from .env: LAB_KEY\n");
  expect(run.out.stdout + run.out.stderr).not.toContain("fake-");
});

/** A provider, and what it takes to run Yetis that share one home folder. */
async function sharedHome() {
  const home = mkdtempSync(join(tmpdir(), "yeti-"));
  cleanups.push(() => rmSync(home, { recursive: true }));
  const port = await listen(createServer((_, res) => res.end('{"usage":{"prompt_tokens":30,"completion_tokens":4}}')));
  const start = (env = {}) => yeti(["--model", "m", "--url", `http://127.0.0.1:${port}`, "--port", "0"], { HOME: home, ...env });
  const total = async (url: string) => ((await (await fetch(`${url}/usage?range=24h`)).json()) as any).total;
  return { home, start, total };
}

test.each(["SIGINT", "SIGTERM"] as const)("usage is there again after %s and a new start", async (signal) => {
  const { home, start, total } = await sharedHome();
  const first = start();
  await ask(await first.url(), 3);
  first.child.kill(signal);
  expect(await first.exit).toBe(0);
  const second = start();
  expect(await total(await second.url())).toMatchObject({ requests: 3, input_tokens: 90, output_tokens: 12 });
  expect(existsSync(join(home, ".local/share/yeti/usage.db"))).toBe(true);
  expect(first.out.stderr + second.out.stderr).not.toContain("yeti:");
});

test("several Yetis that start and stop together lose nothing", async () => {
  const { home, start, total } = await sharedHome();
  const data = { XDG_DATA_HOME: join(home, "data") };
  const running = [1, 2, 3, 4].map(() => start(data));
  const urls = await Promise.all(running.map(({ url }) => url()));
  await Promise.all(urls.map((url) => ask(url, 5)));
  for (const { child } of running) child.kill("SIGTERM");
  expect(await Promise.all(running.map(({ exit }) => exit))).toEqual([0, 0, 0, 0]);
  expect(running.map(({ out }) => out.stderr).join("")).not.toContain("yeti:");
  expect(existsSync(join(home, ".local"))).toBe(false);
  expect(await total(await start(data).url())).toMatchObject({ requests: 20, output_tokens: 80 });
});

test("a broken usage file gives one warning, and Yeti works", async () => {
  const { home, start, total } = await sharedHome();
  mkdirSync(join(home, ".local/share/yeti"), { recursive: true });
  const file = join(home, ".local/share/yeti/usage.db");
  writeFileSync(file, "not a database ".repeat(100));
  const run = start();
  const url = await run.url();
  await vi.waitFor(() => expect(run.out.stderr).toContain("Cannot save usage"));
  await ask(url, 1);
  expect(await total(url)).toMatchObject({ requests: 1 });
  run.child.kill("SIGINT");
  expect(await run.exit).toBe(0);
  expect(run.out.stderr.match(/^yeti: .*$/gm)).toEqual([`yeti: Cannot save usage in ${file} (file is not a database). Trying again every minute. Until then, the counts are only in memory.`]);
  expect(readFileSync(file, "utf8")).toBe("not a database ".repeat(100));
});

test("without a home folder, Yeti says that it cannot save usage, and takes no folder from .env", async () => {
  const { home } = await sharedHome();
  writeFileSync(join(home, ".env"), `XDG_DATA_HOME=${home}/chosen\n`);
  const run = yeti(["--model", "ollama/a", "--port", "0"], { HOME: undefined }, home);
  await run.url();
  /* @info - Node 22 adds that its SQLite is experimental */
  expect(run.out.stderr.match(/^yeti: .*$/gm)).toEqual(["yeti: Cannot save usage, because HOME is not set. The counts are kept until Yeti stops."]);
  expect(existsSync(join(home, "chosen"))).toBe(false);
});
