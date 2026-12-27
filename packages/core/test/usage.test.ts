import { once } from "node:events";
import { createServer, request, type IncomingMessage, type ServerResponse } from "node:http";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { startGateway, type GatewayOptions, type RequestLog } from "../src/index.js";
import { askForTokens, Usage, watchStream } from "../src/usage.js";

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const SSE = { "content-type": "text/event-stream" };
const USAGE = { prompt_tokens: 30, completion_tokens: 4, total_tokens: 34 };
const REPORT = `data: ${JSON.stringify({ choices: [], usage: USAGE })}\n\n`;
const part = (content: string) => `data: ${JSON.stringify({ choices: [{ delta: { content } }], usage: null })}\n\n`;
const zero = { requests: 0, failed: 0, interrupted: 0, as_fallback: 0, average_first_ms: null, input_tokens: 0, output_tokens: 0, uncounted: 0, problem: null };
const noTotal = { requests: 0, failed: 0, average_first_ms: null, input_tokens: 0, output_tokens: 0, uncounted: 0 };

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
  const usage = async (range = "") => (await (await fetch(`${url}/usage${range && `?range=${range}`}`)).json()) as any;
  const counts = async (id: string) => (await usage()).models.find((model: any) => model.id === id);
  /* A request is counted when its connection to the client is done, slightly after the client has the answer. */
  const counted = (id: string, expected: object) => vi.waitFor(async () => expect(await counts(id)).toMatchObject(expected));
  return { url, chat, usage, counted, logs };
}

test("counts requests and tokens for each model", async () => {
  const { baseUrl } = await provider((res) => res.end(JSON.stringify({ choices: [], usage: USAGE })));
  const { chat, usage, counted, logs } = await start([["a", { baseUrl, model: "x" }], ["b", { baseUrl, model: "y" }]]);
  const before = await usage();
  expect(before).toEqual({ object: "usage", started: before.since, since: expect.any(String), saved: false, total: noTotal, models: [{ id: "a", ...zero }, { id: "b", ...zero }] });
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
  const problem = (reason: string) => ({ reason, since: expect.any(String) });
  await counted("fast", { ...zero, requests: 1, failed: 1, problem: problem("503") });
  await counted("cloud", { requests: 2, failed: 0, as_fallback: 1, input_tokens: 60, output_tokens: 8, uncounted: 0 });
  await counted("down", { ...zero, requests: 1, failed: 1, problem: problem("unreachable") });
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

test("remembers why a model fails until it works again, but not a mistake of the app", async () => {
  const replies = [401, 401, 400, 200, 422];
  const { baseUrl } = await provider((res) => res.writeHead(replies.shift()!).end("{}"));
  const { chat, usage } = await start([["a", { baseUrl, model: "x" }]]);
  const seen: any[] = [];
  for (let i = 0; i < 5; i++) {
    await (await chat({ model: "a" })).text();
    await vi.waitFor(async () => expect((await usage()).models[0].requests).toBe(i + 1));
    await vi.waitFor(async () => expect((await usage()).models[0]).toMatchObject({ failed: [1, 2, 3, 3, 4][i] }));
    seen.push((await usage()).models[0].problem);
  }
  expect(seen.map((problem) => problem?.reason)).toEqual(["401", "401", "401", undefined, undefined]);
  expect(new Set(seen.slice(0, 3).map(({ since }) => since)).size).toBe(1);
});

test("names a model that takes too long", async () => {
  const { baseUrl } = await provider(() => {});
  const { chat, counted } = await start([["a", { baseUrl, model: "x", timeout: 0.1 }]]);
  await (await chat({ model: "a" })).text();
  await counted("a", { failed: 1, problem: { reason: "timeout", since: expect.any(String) } });
});

test("keeps the last hour in steps of 3 minutes, with one entry for each request of an app", async () => {
  const busy = await provider((res) => res.writeHead(503).end());
  const good = await provider((res) => res.end(JSON.stringify({ usage: USAGE })));
  const { chat, usage } = await start([
    ["fast", { baseUrl: busy.baseUrl, model: "f", fallback: "good" }],
    ["good", { baseUrl: good.baseUrl, model: "g" }],
    ["busy", { baseUrl: busy.baseUrl, model: "b" }],
  ]);
  const hour = async () => (await usage("1h")).steps;
  for (const model of ["good", "good", "fast", "busy"]) await (await chat({ model })).text();
  const now = { answered: 2, by_backup: 1, failed: 1, input_tokens: 90, output_tokens: 12 };
  await vi.waitFor(async () => expect((await hour()).values.at(-1)).toEqual(now));
  const none = { answered: 0, by_backup: 0, failed: 0, input_tokens: 0, output_tokens: 0 };
  const first = Date.parse((await hour()).since);
  expect([first % 180_000, Math.floor((Date.now() - first) / 180_000)]).toEqual([0, 19]);
  expect(await hour()).toEqual({ since: expect.any(String), minutes: 3, values: [...Array(19).fill(none), now] });

  const began = Date.now();
  const clock = vi.spyOn(Date, "now");
  clock.mockReturnValue(began + 6 * 60_000);
  expect((await hour()).values.at(-3)).toEqual(now);
  clock.mockReturnValue(began + 57 * 60_000);
  expect((await hour()).values[0]).toEqual(now);
  clock.mockReturnValue(began + 60 * 60_000);
  expect((await hour()).values).toEqual(Array(20).fill(none));
  clock.mockRestore();
});

test("an answer that the provider breaks off has failed, before and after its first text", async () => {
  const { baseUrl } = await provider((res, { early }) => {
    res.writeHead(200, SSE).flushHeaders();
    if (!early) res.write(part("hi"));
    setTimeout(() => res.destroy(), 50);
  });
  const { chat, usage, counted } = await start([["a", { baseUrl, model: "x" }]]);
  for (const early of [true, false]) await chat({ model: "a", stream: true, early }).then((res) => res.text()).catch(() => {});
  await counted("a", { requests: 2, failed: 2, interrupted: 0, uncounted: 2, problem: { reason: "broken", since: expect.any(String) } });
  expect((await usage("1h")).steps.values.at(-1)).toMatchObject({ answered: 0, failed: 2 });
});

test("a client that leaves counts in the last hour only when it had some text", async () => {
  const { baseUrl } = await provider((res, { early }) => {
    res.writeHead(200, SSE).flushHeaders();
    if (!early) res.write(part("hi"));
  });
  const { chat, usage, counted } = await start([["a", { baseUrl, model: "x" }]]);
  for (const early of [true, false]) {
    const leaving = new AbortController();
    const res = await chat({ model: "a", stream: true, early }, leaving.signal);
    if (!early) await res.body!.getReader().read();
    leaving.abort();
  }
  await counted("a", { requests: 2, failed: 0, interrupted: 2, problem: null });
  expect((await usage("1h")).steps.values.at(-1)).toMatchObject({ answered: 1, by_backup: 0, failed: 0 });
});

test("a long answer that ends after a newer failure does not hide it", async () => {
  let finish = () => {};
  const { baseUrl } = await provider((res, { long }) => {
    if (!long) return res.writeHead(401).end("{}");
    finish = () => res.end("{}");
  });
  const { chat, counted } = await start([["a", { baseUrl, model: "x" }]]);
  const long = chat({ model: "a", long: true });
  await vi.waitFor(async () => counted("a", { requests: 1 }));
  await (await chat({ model: "a" })).text();
  await counted("a", { failed: 1 });
  finish();
  await (await long).text();
  await counted("a", { requests: 2, average_first_ms: expect.any(Number), problem: { reason: "401", since: expect.any(String) } });
});

test.each([403, 404, 408, 429, 500, 529])("%i is a problem of the model", async (status) => {
  const { baseUrl } = await provider((res) => res.writeHead(status).end("{}"));
  const { chat, counted } = await start([["a", { baseUrl, model: "x" }]]);
  await (await chat({ model: "a" })).text();
  await counted("a", { failed: 1, problem: { reason: String(status), since: expect.any(String) } });
});

test("totals count each request of an app once, and only failures that reached it", async () => {
  const busy = await provider((res) => res.writeHead(503).end());
  const good = await provider((res) => res.end(JSON.stringify({ usage: USAGE })));
  const { chat, usage } = await start([
    ["fast", { baseUrl: busy.baseUrl, model: "f", fallback: "good" }],
    ["good", { baseUrl: good.baseUrl, model: "g" }],
    ["busy", { baseUrl: busy.baseUrl, model: "b" }],
  ]);
  for (const model of ["good", "fast", "busy"]) await (await chat({ model })).text();
  for (const range of ["", "1h", "24h"]) {
    await vi.waitFor(async () => expect((await usage(range)).total).toEqual({ ...noTotal, requests: 3, failed: 1, average_first_ms: expect.any(Number), input_tokens: 60, output_tokens: 8 }));
  }
});

test.each(["", "2h", "1H", "constructor"])("refuses the range '%s'", async (range) => {
  const { url, logs } = await start([["a", { baseUrl: "http://127.0.0.1:9/v1", model: "x" }]]);
  const res = await fetch(`${url}/usage?range=${range}`);
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: { type: "invalid_request_error", code: "invalid_range", message: "'range' must be 1h, 24h, 7d or 30d" } });
  await (await fetch(`${url}/usage?range=7d`)).text();
  await vi.waitFor(() => expect(logs.map(({ path, status }) => [path, status])).toEqual([["/v1/usage", 400]]));
});

test("does not believe absurd token counts, which would stop every later save", async () => {
  const { baseUrl } = await provider((res) => res.end(JSON.stringify({ usage: { prompt_tokens: 9007199254740991, completion_tokens: 1 } })));
  const { chat, counted } = await start([["a", { baseUrl, model: "x" }]]);
  await (await chat({ model: "a" })).text();
  await counted("a", { requests: 1, input_tokens: 0, output_tokens: 0, uncounted: 1 });
});

test("saves every minute, and also what a stop interrupts, but nothing private", async () => {
  const folder = mkdtempSync(join(tmpdir(), "yeti-usage-"));
  cleanups.push(() => rmSync(folder, { recursive: true }));
  const usageFile = join(folder, "usage.db");
  const { baseUrl } = await provider((res, { stream }) => (stream ? void res.writeHead(200, SSE).write(part("private answer")) : res.end(JSON.stringify({ usage: USAGE, choices: [{ message: { content: "private answer" } }] }))));
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  cleanups.push(() => vi.useRealTimers());
  const gateway = await startGateway({ models: new Map([["a", { baseUrl, model: "secret-real-name", apiKey: "fake-provider-key" }]]), host: "127.0.0.1", port: 0, usageFile });
  const chat = (body: object) => fetch(`http://127.0.0.1:${gateway.port}/v1/chat/completions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: "a", messages: [{ role: "user", content: "private prompt" }], ...body }) });
  const saved = () => (new Usage(["a"], usageFile).report("24h") as any).models[0];
  await (await chat({})).text();
  expect(saved().requests).toBe(0);
  await new Promise((resolve) => setTimeout(resolve, 50));
  vi.advanceTimersByTime(60_000);
  expect(saved()).toMatchObject({ requests: 1, output_tokens: 4 });

  const reader = (await chat({ stream: true })).body!.getReader();
  await reader.read();
  const rest = reader.read().catch(() => {});
  await gateway.stop();
  await rest;
  expect(saved()).toMatchObject({ requests: 2, interrupted: 1 });
  expect(readFileSync(usageFile, "latin1")).not.toMatch(/private|fake-|secret|127\.0\.0\.1/);
});

test("saves when it stops, and shows the counts after the next start", async () => {
  const folder = mkdtempSync(join(tmpdir(), "yeti-usage-"));
  cleanups.push(() => rmSync(folder, { recursive: true }));
  const { baseUrl } = await provider((res) => res.end(JSON.stringify({ usage: USAGE })));
  const options = { models: new Map([["a", { baseUrl, model: "x" }]]), host: "127.0.0.1", port: 0, usageFile: join(folder, "usage.db") };
  const first = await startGateway(options);
  await (await fetch(`http://127.0.0.1:${first.port}/v1/chat/completions`, { method: "POST", headers: { "content-type": "application/json" }, body: '{"model":"a"}' })).text();
  await first.stop();
  const { usage } = await start([["a", { baseUrl, model: "x" }]], options);
  expect((await usage("24h")).models[0]).toMatchObject({ requests: 1, input_tokens: 30, output_tokens: 4 });
});
