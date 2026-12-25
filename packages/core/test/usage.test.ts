import { once } from "node:events";
import { createServer, request, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test, vi } from "vitest";
import { startGateway, type GatewayOptions, type RequestLog } from "../src/index.js";
import { askForTokens, watchStream } from "../src/usage.js";

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const SSE = { "content-type": "text/event-stream" };
const USAGE = { prompt_tokens: 30, completion_tokens: 4, total_tokens: 34 };
const REPORT = `data: ${JSON.stringify({ choices: [], usage: USAGE })}\n\n`;
const part = (content: string) => `data: ${JSON.stringify({ choices: [{ delta: { content } }], usage: null })}\n\n`;
const zero = { requests: 0, failed: 0, interrupted: 0, as_fallback: 0, average_first_ms: null, input_tokens: 0, output_tokens: 0, uncounted: 0 };

async function provider(reply: (res: ServerResponse, body: any) => void) {
  const received: any[] = [];
  const server = createServer(async (req: IncomingMessage, res) => {
    let text = "";
    for await (const chunk of req) text += chunk;
    received.push(JSON.parse(text));
    reply(res, JSON.parse(text));
  });
  await once(server.listen(0, "127.0.0.1"), "listening");
  cleanups.push(() => {
    server.closeAllConnections();
    server.close();
  });
  return { received, baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1` };
}

async function start(models: [string, any][], options: Partial<GatewayOptions> = {}) {
  const logs: RequestLog[] = [];
  const running = await startGateway({ models: new Map(models), host: "127.0.0.1", port: 0, log: (entry) => logs.push(entry), ...options });
  cleanups.push(() => running.stop());
  const url = `http://127.0.0.1:${running.port}/v1`;
  const chat = (body: object, signal?: AbortSignal) =>
    fetch(`${url}/chat/completions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
  const usage = async () => (await (await fetch(`${url}/usage`)).json()) as any;
  const counts = async (id: string) => (await usage()).models.find((model: any) => model.id === id);
  /* A request is counted when its connection to the client is done, slightly after the client has the answer. */
  const counted = (id: string, expected: object) => vi.waitFor(async () => expect(await counts(id)).toMatchObject(expected));
  return { url, chat, usage, counted, logs };
}

test("counts requests and tokens for each model", async () => {
  const { baseUrl } = await provider((res) => res.end(JSON.stringify({ choices: [], usage: USAGE })));
  const { chat, usage, counted, logs } = await start([["a", { baseUrl, model: "x" }], ["b", { baseUrl, model: "y" }]]);
  const before = await usage();
  expect(before).toEqual({ object: "usage", since: expect.any(String), models: [{ id: "a", ...zero }, { id: "b", ...zero }] });
  expect(Math.abs(Date.now() - Date.parse(before.since))).toBeLessThan(5000);

  for (let i = 0; i < 2; i++) await (await chat({ model: "a" })).text();
  await counted("a", { ...zero, requests: 2, average_first_ms: expect.any(Number), input_tokens: 60, output_tokens: 8 });
  await counted("b", zero);
  expect(logs.find(({ model }) => model === "a")).toMatchObject({ tokens: { input: 30, output: 4 } });
  expect((await usage()).since).toBe(before.since);
});

test("counts failures, and answers given as a fallback", async () => {
  const busy = await provider((res) => res.writeHead(503).end());
  const refusing = await provider((res) => res.writeHead(400).end(JSON.stringify({ usage: USAGE })));
  const good = await provider((res) => res.end(JSON.stringify({ usage: USAGE })));
  const { chat, counted } = await start([
    ["fast", { baseUrl: busy.baseUrl, model: "f", fallback: "cloud" }],
    ["cloud", { baseUrl: good.baseUrl, model: "c" }],
    ["down", { baseUrl: "http://127.0.0.1:9/v1", model: "d" }],
    ["refusing", { baseUrl: refusing.baseUrl, model: "r" }],
  ]);
  for (const model of ["fast", "cloud", "down", "refusing"]) await (await chat({ model })).text();
  await counted("fast", { ...zero, requests: 1, failed: 1 });
  await counted("cloud", { requests: 2, failed: 0, as_fallback: 1, input_tokens: 60, output_tokens: 8, uncounted: 0 });
  await counted("down", { ...zero, requests: 1, failed: 1 });
  await counted("refusing", { ...zero, requests: 1, failed: 1 });
});

test("the average wait of a fallback starts when it is asked", async () => {
  const silent = await provider(() => {});
  const good = await provider((res) => res.end("{}"));
  const { chat, counted, usage } = await start([
    ["slow", { baseUrl: silent.baseUrl, model: "s", timeout: 0.5, fallback: "good" }],
    ["good", { baseUrl: good.baseUrl, model: "g" }],
  ]);
  await (await chat({ model: "slow" })).text();
  await counted("good", { requests: 1, uncounted: 1, average_first_ms: expect.any(Number) });
  expect((await usage()).models[1].average_first_ms).toBeLessThan(400);
});

test("the average wait ends at the first part, not at the end", async () => {
  const { baseUrl } = await provider((res) => {
    setTimeout(() => res.writeHead(200, SSE).write(part("hi")), 100);
    setTimeout(() => res.end(), 700);
  });
  const { chat, counted, usage } = await start([["a", { baseUrl, model: "x" }]]);
  await Promise.all([1, 2, 3].map(async () => (await chat({ model: "a", stream: true })).text()));
  await counted("a", { requests: 3 });
  const [{ average_first_ms }] = (await usage()).models;
  expect(average_first_ms).toBeGreaterThan(80);
  expect(average_first_ms).toBeLessThan(600);
});

test("counts nothing for a request that reaches no model", async () => {
  const { baseUrl } = await provider((res) => res.end("{}"));
  const { chat, url, usage } = await start([["a", { baseUrl, model: "x" }]]);
  expect((await chat({ model: "nope" })).status).toBe(404);
  expect((await chat({})).status).toBe(400);
  expect((await fetch(`${url}/models`)).status).toBe(200);
  expect((await usage()).models).toEqual([{ id: "a", ...zero }]);
});

test("a client that leaves is interrupted and uncounted, during a stream and before an answer", async () => {
  const { baseUrl } = await provider((res, { model }) => model === "s" && res.writeHead(200, SSE).write(part("hi")));
  const { chat, counted } = await start([["stream", { baseUrl, model: "s", asksUsage: true }], ["silent", { baseUrl, model: "q" }]]);
  const leaving = new AbortController();
  const res = await chat({ model: "stream", stream: true }, leaving.signal);
  await res.body!.getReader().read();
  leaving.abort();
  await counted("stream", { requests: 1, failed: 0, interrupted: 1, uncounted: 1, input_tokens: 0 });
  await expect(chat({ model: "silent" }, AbortSignal.timeout(100))).rejects.toThrow();
  await counted("silent", { ...zero, requests: 1, interrupted: 1, uncounted: 1 });
});

test("asks known providers for the tokens of a stream, and hides the report from an app that did not ask", async () => {
  const parts = [": comment\n\n", part("Hé"), part("lo"), REPORT, "data: [DONE]\n\n"];
  const { baseUrl, received } = await provider((res) => res.writeHead(200, SSE).end(parts.join("")));
  const { chat, counted } = await start([["known", { baseUrl, model: "k", asksUsage: true }], ["other", { baseUrl, model: "o" }]]);
  const hidden = parts.filter((text) => text !== REPORT).join("");
  const text = async (body: object) => (await chat({ stream: true, ...body })).text();

  expect(await text({ model: "known" })).toBe(hidden);
  expect(await text({ model: "known", stream_options: { include_usage: false, x: 1 } })).toBe(hidden);
  expect(await text({ model: "known", stream_options: { include_usage: true } })).toBe(parts.join(""));
  expect(await text({ model: "other" })).toBe(parts.join(""));
  await (await chat({ model: "known" })).text();
  expect(received.map(({ stream_options }) => stream_options)).toEqual([
    { include_usage: true },
    { include_usage: true, x: 1 },
    { include_usage: true },
    undefined,
    undefined,
  ]);
  await counted("known", { requests: 4, input_tokens: 120, output_tokens: 16, uncounted: 0 });
  await counted("other", { requests: 1, input_tokens: 30, output_tokens: 4 });
});

test.each(["\n", "\r\n"])("a stream cut at any byte arrives the same (%j)", async (newline) => {
  const parts = [part("Hé"), REPORT, "data: [DONE]\n\n"].map((text) => text.replaceAll("\n", newline));
  const whole = Buffer.from(parts.join(""));
  const { baseUrl } = await provider((res, { cut }) => {
    res.writeHead(200, SSE).write(whole.subarray(0, cut));
    setTimeout(() => res.end(whole.subarray(cut)), 5);
  });
  const { chat, counted } = await start([["a", { baseUrl, model: "x", asksUsage: true }]]);
  const cuts = Array.from({ length: whole.length - 1 }, (_, index) => index + 1);
  const seen = await Promise.all(cuts.map(async (cut) => (await chat({ model: "a", stream: true, cut })).text()));
  expect(new Set(seen)).toEqual(new Set([parts[0]! + parts[2]!]));
  await counted("a", { requests: cuts.length, input_tokens: 30 * cuts.length, uncounted: 0 });
});

test("text that looks like a report changes nothing", async () => {
  const answers = [part(REPORT), 'data: {"usage":"none"}\n\n', 'data: {"choices":[],"usage":{"prompt_tokens":-1,"completion_tokens":"9"}}\n\n', "data: not json usage\n\n"];
  const { baseUrl } = await provider((res) => res.writeHead(200, SSE).end(answers.join("")));
  const { chat, counted } = await start([["a", { baseUrl, model: "x", asksUsage: true }]]);
  expect(await (await chat({ model: "a", stream: true })).text()).toBe(answers.join(""));
  await counted("a", { requests: 1, input_tokens: 0, output_tokens: 0, uncounted: 1 });
});

test("very large parts and answers arrive whole", async () => {
  const large = part("x".repeat(200_000));
  const whole = JSON.stringify({ text: "x".repeat(1_100_000), usage: USAGE });
  const { baseUrl } = await provider((res, { stream }) => (stream ? res.writeHead(200, SSE).end(large + REPORT) : res.end(whole)));
  const { chat, counted } = await start([["a", { baseUrl, model: "x", asksUsage: true }]]);
  expect(await (await chat({ model: "a", stream: true })).text()).toBe(large);
  await counted("a", { requests: 1, input_tokens: 30, uncounted: 0 });
  expect(await (await chat({ model: "a" })).text()).toBe(whole);
  await counted("a", { requests: 2, input_tokens: 30, uncounted: 1 });
});

test("passes on a part at once when it is complete, and the rest of a stream without an end", async () => {
  const { baseUrl } = await provider((res) => {
    res.writeHead(200, SSE).write(part("now") + "data: half");
    setTimeout(() => res.end(), 300);
  });
  const { chat } = await start([["a", { baseUrl, model: "x", asksUsage: true }]]);
  const reader = (await chat({ model: "a", stream: true })).body!.getReader();
  const begun = performance.now();
  expect(Buffer.from((await reader.read()).value!).toString()).toBe(part("now"));
  expect(performance.now() - begun).toBeLessThan(200);
  expect(Buffer.from((await reader.read()).value!).toString()).toBe("data: half");
});

test("the usage route follows the rules of the other routes", async () => {
  const { baseUrl } = await provider((res) => res.end("{}"));
  const locked = await start([["a", { baseUrl, model: "x" }]], { key: "fake-gateway-key" });
  const status = async (authorization?: string) => (await fetch(`${locked.url}/usage`, { headers: authorization ? { authorization } : {} })).status;
  expect((await locked.chat({ model: "a" })).status).toBe(401);
  expect([await status(), await status("Bearer wrong"), await status("Bearer fake-gateway-key")]).toEqual([401, 401, 200]);
  const allowed = await fetch(`${locked.url}/usage`, { headers: { authorization: "Bearer fake-gateway-key" } });
  expect(((await allowed.json()) as any).models).toEqual([{ id: "a", ...zero }]);
  const open = await start([["a", { baseUrl, model: "x" }]]);
  const foreign = request(`${open.url}/usage`, { headers: { host: "evil.example" } }).end();
  const [res] = (await once(foreign, "response")) as [IncomingMessage];
  expect(res.resume().statusCode).toBe(403);
});

test("a fallback with a url does not get the wish for tokens", async () => {
  const busy = await provider((res) => res.writeHead(503).end());
  const other = await provider((res) => res.writeHead(200, SSE).end(part("hi") + REPORT));
  const { chat } = await start([["a", { baseUrl: busy.baseUrl, model: "x", asksUsage: true, fallback: "b" }], ["b", { baseUrl: other.baseUrl, model: "y" }]]);
  expect(await (await chat({ model: "a", stream: true })).text()).toBe(part("hi") + REPORT);
  expect([busy.received[0].stream_options, "stream_options" in other.received[0]]).toEqual([{ include_usage: true }, false]);
});

test.each([
  [{ stream: true }, { include_usage: true }],
  [{ stream: true, stream_options: null }, { include_usage: true }],
  [{ stream: true, stream_options: { include_usage: "yes" } }, undefined],
  [{ stream: true, stream_options: ["q"] }, undefined],
  [{ stream: true, stream_options: "q" }, undefined],
  [{ stream: "true" }, undefined],
  [{}, undefined],
])("asks for the tokens of %j only when that is sensible", (body, options) => {
  expect(askForTokens(body)).toEqual(options && { ...body, stream_options: options });
});

function watch(hide: boolean, chunks: string[]) {
  const tokens: unknown[] = [];
  const watcher = watchStream((found) => tokens.push(found), hide);
  const passed = [...chunks.map((chunk) => watcher.push(Buffer.from(chunk))), watcher.end()].map((bytes) => bytes && Buffer.from(bytes).toString());
  return { passed, tokens };
}

test("a part that is too large to hold passes on, and the report after it is still hidden", () => {
  for (const end of ["\n\n", "\r\n\r\n"]) {
    for (let cut = 0; cut <= end.length; cut++) {
      const { passed, tokens } = watch(true, [`data: ${"x".repeat(70_000)}`, `y${end.slice(0, cut)}`, end.slice(cut) + REPORT, "data: [DONE]\n\n"]);
      expect(passed[0]!.length).toBeGreaterThan(69_000);
      expect(passed.join("")).toBe(`data: ${"x".repeat(70_000)}y${end}data: [DONE]\n\n`);
      expect(tokens).toEqual([{ input: 30, output: 4 }]);
    }
  }
});

test("holds nothing back when there is nothing to hide", () => {
  const chunks = [": ping\n", ": ping\n", REPORT.slice(0, 20), REPORT.slice(20)];
  expect(watch(false, chunks)).toEqual({ passed: [...chunks, undefined], tokens: [{ input: 30, output: 4 }] });
});

test("a report that comes with text is counted and stays", () => {
  const both = `data: {"choices": [{"delta": {"content": "hi"}}], "usage": {"prompt_tokens": 30, "completion_tokens": 4}}\n\n`;
  expect(watch(true, [both])).toEqual({ passed: [both, undefined], tokens: [{ input: 30, output: 4 }] });
});
