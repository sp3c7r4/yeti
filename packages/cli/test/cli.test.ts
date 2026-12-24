import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test, vi } from "vitest";

const bin = fileURLToPath(new URL("../dist/index.js", import.meta.url));
const cleanups: (() => unknown)[] = [];
afterEach(() => cleanups.splice(0).forEach((cleanup) => cleanup()));

function yeti(args: string[], env = {}) {
  const child = spawn(process.execPath, [bin, ...args], { env: { PATH: process.env.PATH, ...env } });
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
    }, 4000);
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
  }
  const version = yeti(["--version"]);
  expect(await version.exit).toBe(0);
  expect(version.out.stdout).toBe("0.1.0\n");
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
