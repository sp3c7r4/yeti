import { once } from "node:events";
import { request, type IncomingMessage } from "node:http";
import { createServer, type AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test, vi } from "vitest";
import { startGateway, type GatewayOptions, type RequestLog } from "../src/index.js";

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** Counts connections, and says nothing. */
async function server() {
  let connections = 0;
  const running = createServer((socket) => {
    connections++;
    socket.on("error", () => {});
  });
  await once(running.listen(0, "127.0.0.1"), "listening");
  const close = () => new Promise((resolve) => running.close(resolve));
  cleanups.push(() => running.listening && close());
  return { baseUrl: `http://127.0.0.1:${(running.address() as AddressInfo).port}/v1`, connections: () => connections, close };
}

async function start(models: [string, any][], options: Partial<GatewayOptions> = {}) {
  const logs: RequestLog[] = [];
  const running = await startGateway({ models: new Map(models), host: "127.0.0.1", port: 0, log: (entry) => logs.push(entry), ...options });
  cleanups.push(() => running.stop());
  const url = `http://127.0.0.1:${running.port}`;
  const status = async () => (await (await fetch(`${url}/v1/status`)).json()) as any;
  return { url, status, logs };
}
const reachable = ({ models }: any) => models.map((model: any) => model.reachable);

test("says where each model runs and whether its server can be reached", async () => {
  const up = await server();
  const { status } = await start(
    [
      ["file", { file: "/secret/place/a.gguf", fallback: "up" }],
      ["up", { baseUrl: up.baseUrl, model: "x", apiKey: "fake-key" }],
      ["down", { baseUrl: "http://127.0.0.1:9/v1", model: "y" }],
    ],
    {
      llama: fileURLToPath(new URL("fake-llama.mjs", import.meta.url)),
      version: "1.2.3",
      describe: (model) => ("file" in model ? ["This machine", "a.gguf"] : ["somewhere", model.model]),
    },
  );
  const answer = await status();
  expect(answer).toEqual({
    object: "status",
    version: "1.2.3",
    models: [
      { id: "file", runs_on: "This machine", real_name: "a.gguf", fallback: "up", reachable: true, down_since: null },
      { id: "up", runs_on: "somewhere", real_name: "x", fallback: null, reachable: true, down_since: null },
      { id: "down", runs_on: "somewhere", real_name: "y", fallback: null, reachable: false, down_since: expect.any(String) },
    ],
  });
});

test("checks each server at most once in 10 seconds, and only when someone asks", async () => {
  const one = await server();
  const { status } = await start([["a", { baseUrl: one.baseUrl, model: "a" }], ["b", { baseUrl: one.baseUrl, model: "b" }]]);
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(one.connections()).toBe(0);
  const all = await Promise.all(Array.from({ length: 20 }, status));
  expect(all.map(reachable)).toEqual(Array(20).fill([true, true]));
  expect(one.connections()).toBe(1);

  await one.close();
  expect(reachable(await status())).toEqual([true, true]);
  const now = performance.now();
  vi.spyOn(performance, "now").mockReturnValue(now + 10_001);
  const down = await status();
  expect(reachable(down)).toEqual([false, false]);
  vi.spyOn(performance, "now").mockReturnValue(now + 20_002);
  expect((await status()).models[0].down_since).toBe(down.models[0].down_since);
});

test("says since when a model file is down", async () => {
  const { url, status } = await start([["a", { file: "/a.gguf" }]], { llama: fileURLToPath(new URL("fake-llama.mjs", import.meta.url)) });
  expect((await status()).models[0]).toMatchObject({ reachable: true, down_since: null });
  await fetch(`${url}/v1/chat/completions`, { method: "POST", headers: { "content-type": "application/json" }, body: '{"model":"a","say":"die"}' });
  await vi.waitFor(async () => expect((await status()).models[0]).toMatchObject({ reachable: false, down_since: expect.any(String) }));
  await vi.waitFor(async () => expect((await status()).models[0]).toMatchObject({ reachable: true, down_since: null }), 5000);
}, 10_000);

test("follows the rules of the other routes, and logs only refused requests", async () => {
  const locked = await start([["a", { baseUrl: "http://127.0.0.1:9/v1", model: "a" }]], { key: "fake-gateway-key" });
  const ask = async (path: string, key?: string) =>
    (await fetch(`${locked.url}/v1/${path}`, { headers: key ? { authorization: `Bearer ${key}` } : {} })).status;
  expect([await ask("status"), await ask("status", "wrong"), await ask("status", "fake-gateway-key"), await ask("usage", "fake-gateway-key")]).toEqual([401, 401, 200, 200]);
  await ask("models", "fake-gateway-key");
  await vi.waitFor(() => expect(locked.logs.map(({ path, status }) => [path, status])).toEqual([["/v1/status", 401], ["/v1/status", 401], ["/v1/models", 200]]));

  const open = await start([["a", { baseUrl: "http://127.0.0.1:9/v1", model: "a" }]]);
  const foreign = request(`${open.url}/v1/status`, { headers: { host: "evil.example" } }).end();
  const [res] = (await once(foreign, "response")) as [IncomingMessage];
  expect(res.resume().statusCode).toBe(403);
});
