import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import { createServer, request, STATUS_CODES, type IncomingHttpHeaders, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test, vi } from "vitest";
import { startGateway, type GatewayOptions, type RequestLog } from "../src/index.js";

type Received = { path?: string; headers: IncomingHttpHeaders; body: any };
const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function fakeProvider(reply: (res: ServerResponse) => void = (res) => res.end("{}")) {
  const received: Received[] = [];
  const server = createServer(async (req, res) => {
    let text = "";
    for await (const chunk of req) text += chunk;
    received.push({ path: req.url, headers: req.headers, body: JSON.parse(text) });
    reply(res);
  });
  await once(server.listen(0, "127.0.0.1"), "listening");
  const close = () => {
    server.closeAllConnections();
    server.close();
  };
  cleanups.push(close);
  return { received, close, baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1` };
}

async function gateway(baseUrl: string, options: Partial<GatewayOptions> = {}) {
  const logs: RequestLog[] = [];
  const running = await startGateway({
    models: new Map([
      ["ollama/llama3.1", { baseUrl, model: "llama3.1" }],
      ["openai/gpt", { baseUrl, model: "gpt", apiKey: "fake-provider-key" }],
    ]),
    host: "127.0.0.1",
    port: 0,
    log: (entry) => logs.push(entry),
    ...options,
  });
  cleanups.push(() => running.stop());
  const url = `http://127.0.0.1:${running.port}`;
  const chat = (body: unknown, headers: Record<string, string> = {}, signal?: AbortSignal) =>
    fetch(`${url}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
      signal,
    });
  return { url, logs, chat };
}

const hello = { model: "ollama/llama3.1", messages: [{ role: "user", content: "private prompt" }], seed: 7 };
const errorCode = async (res: Response) => ((await res.json()) as any).error.code;

test("forwards the request, changing only the model name", async () => {
  const provider = await fakeProvider((res) =>
    res.writeHead(200, { "content-type": "application/json" }).end('{"id": "1",  "choices": []}'),
  );
  const { chat } = await gateway(provider.baseUrl);
  const res = await chat(hello);
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toBe("application/json");
  expect(await res.text()).toBe('{"id": "1",  "choices": []}');
  expect(provider.received[0]).toMatchObject({ path: "/v1/chat/completions", body: { ...hello, model: "llama3.1" } });
});

test("passes provider errors through", async () => {
  const provider = await fakeProvider((res) => res.writeHead(429, { "retry-after": "5" }).end('{"error":"slow down"}'));
  const { chat } = await gateway(provider.baseUrl);
  const res = await chat(hello);
  expect(res.status).toBe(429);
  expect(res.headers.get("retry-after")).toBe("5");
  expect(await res.text()).toBe('{"error":"slow down"}');
});

test("streams the first chunk before the provider finishes", async () => {
  let finish = () => {};
  const provider = await fakeProvider((res) => {
    res.writeHead(200, { "content-type": "text/event-stream" }).write("data: one\n\n");
    finish = () => res.end("data: [DONE]\n\n");
  });
  const { chat } = await gateway(provider.baseUrl);
  const res = await chat({ ...hello, stream: true });
  expect(res.headers.get("content-type")).toBe("text/event-stream");
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  expect((await reader.read()).value).toBe("data: one\n\n");
  finish();
  expect((await reader.read()).value).toBe("data: [DONE]\n\n");
  expect((await reader.read()).done).toBe(true);
});

test("cancels the provider request when the client disconnects", async () => {
  const closed = vi.fn();
  const provider = await fakeProvider((res) => {
    res.on("close", closed);
    res.writeHead(200).write("data: one\n\n");
  });
  const { chat, logs } = await gateway(provider.baseUrl);
  const client = new AbortController();
  const res = await chat({ ...hello, stream: true }, {}, client.signal);
  await res.body!.getReader().read();
  expect(closed).not.toHaveBeenCalled();
  client.abort();
  await vi.waitFor(() => expect(closed).toHaveBeenCalled());
  await vi.waitFor(() => expect(logs).toEqual([expect.objectContaining({ model: "ollama/llama3.1", status: 200, interrupted: true })]));
});

test("cancels the provider request when the client leaves before any answer", async () => {
  const [arrived, closed] = [vi.fn(), vi.fn()];
  const provider = await fakeProvider((res) => {
    res.on("close", closed);
    arrived();
  });
  const { chat, logs } = await gateway(provider.baseUrl);
  const client = new AbortController();
  const pending = chat(hello, {}, client.signal).catch(() => {});
  await vi.waitFor(() => expect(arrived).toHaveBeenCalled());
  client.abort();
  await pending;
  await vi.waitFor(() => expect(closed).toHaveBeenCalled());
  await vi.waitFor(() => expect(logs).toEqual([expect.objectContaining({ model: "ollama/llama3.1", status: undefined, interrupted: true })]));
});

test("never prints a broken provider stream", async () => {
  const printed = [vi.spyOn(console, "error"), vi.spyOn(console, "info")].map((spy) => spy.mockImplementation(() => {}));
  cleanups.push(() => vi.restoreAllMocks());
  const provider = await fakeProvider((res) => {
    res.writeHead(200).write("data: one\n\n");
    setTimeout(() => res.socket!.end("zz\r\ndata: private completion\r\n"), 50);
  });
  const { chat, logs } = await gateway(provider.baseUrl);
  await expect((await chat({ ...hello, stream: true })).text()).rejects.toThrow();
  await vi.waitFor(() => expect(logs).toHaveLength(1));
  for (const spy of printed) expect(spy).not.toHaveBeenCalled();
});

test.each([301, 307])("returns a %i redirect without following it", async (status) => {
  const other = await fakeProvider();
  const provider = await fakeProvider((res) => res.writeHead(status, { location: other.baseUrl }).end(STATUS_CODES[status]));
  const { chat } = await gateway(provider.baseUrl);
  const res = await chat(hello);
  expect(res.status).toBe(status);
  expect(await res.text()).toBe(STATUS_CODES[status]);
  expect(other.received).toHaveLength(0);
});

test("ends the client stream when the provider breaks, and keeps serving", async () => {
  let calls = 0;
  const provider = await fakeProvider((res) => {
    if (calls++ > 0) return res.end("{}");
    res.writeHead(200).write("data: one\n\n");
    setTimeout(() => res.destroy(), 50);
  });
  const { chat } = await gateway(provider.baseUrl);
  const res = await chat({ ...hello, stream: true });
  await expect(res.text()).rejects.toThrow();
  expect((await chat(hello)).status).toBe(200);
});

test.each(["not json", "null", "[]", "{}", '{"model":5}'])("rejects the body %s", async (body) => {
  const { chat } = await gateway("http://127.0.0.1:1/v1");
  const res = await chat(body);
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({
    error: { message: expect.any(String), type: "invalid_request_error", code: expect.any(String) },
  });
});

test("reports unknown models, oversized bodies and unreachable providers", async () => {
  const { chat } = await gateway("http://127.0.0.1:1/v1");
  const unknown = await chat({ model: "nope" });
  expect(unknown.status).toBe(404);
  expect(await errorCode(unknown)).toBe("model_not_found");

  expect((await chat({ ...hello, pad: "x".repeat(32 * 1024 * 1024) })).status).toBe(413);

  const unreachable = await chat(hello);
  expect(unreachable.status).toBe(502);
  expect(await unreachable.json()).toMatchObject({ error: { type: "api_error", code: "upstream_unreachable" } });
});

test("accepts a body just under the limit", async () => {
  const { chat } = await gateway((await fakeProvider()).baseUrl);
  expect((await chat({ ...hello, pad: "x".repeat(32 * 1024 * 1024 - 200) })).status).toBe(200);
}, 20_000);

test("lists models and reports health", async () => {
  const { url } = await gateway("http://127.0.0.1:1/v1");
  const models = (await (await fetch(`${url}/v1/models`)).json()) as any;
  expect(models.object).toBe("list");
  expect(models.data.map((m: any) => m.id)).toEqual(["ollama/llama3.1", "openai/gpt"]);
  const health = await fetch(`${url}/health`);
  expect(health.status).toBe(200);
  expect(await health.json()).toEqual({ status: "ok" });
});

test("serves the web UI only when asked, and it can run only its own script", async () => {
  const off = await gateway("http://127.0.0.1:1/v1");
  expect((await fetch(`${off.url}/`)).status).toBe(404);

  const { url } = await gateway("http://127.0.0.1:1/v1", { ui: true, key: "fake-gateway-key" });
  const res = await fetch(`${url}/`);
  const html = await res.text();
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toMatch(/^text\/html/);
  expect([res.headers.get("x-content-type-options"), res.headers.get("referrer-policy")]).toEqual(["nosniff", "no-referrer"]);
  expect(html).not.toContain("fake-gateway-key");
  const inline = (tag: string) => html.match(new RegExp(`(?<=<${tag}>)[^]*(?=</${tag}>)`))![0];
  const hash = (tag: string) => `'sha256-${createHash("sha256").update(inline(tag)).digest("base64")}'`;
  expect(res.headers.get("content-security-policy")).toBe(
    `default-src 'none'; script-src ${hash("script")}; style-src ${hash("style")}; connect-src 'self'; img-src 'self'; font-src data:; ` +
      "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  );
  expect(() => new Function(inline("script"))).not.toThrow();
  /* names of models and texts of providers are not trusted */
  expect(inline("script")).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  expect(html.replaceAll("http://www.w3.org/2000/svg", "")).not.toMatch(/https?:\/\//);
  expect((await fetch(`${url}/v1/models`)).status).toBe(401);
});

test("serves the icon without the chat page", async () => {
  const { url } = await gateway(DEAD);
  expect((await fetch(`${url}/favicon.ico`)).status).toBe(200);
});

test("uses the README logo as the icon and in the chat page", async () => {
  const logo = readFileSync(new URL("../../../docs/assets/logo.svg", import.meta.url), "utf8").trim();
  const { url } = await gateway("http://127.0.0.1:1/v1", { ui: true, key: "fake-gateway-key" });
  const icon = await fetch(`${url}/favicon.ico`);
  expect(icon.status).toBe(200);
  expect(icon.headers.get("content-type")).toBe("image/svg+xml");
  expect(await icon.text()).toBe(logo);
  const html = await (await fetch(`${url}/`)).text();
  expect(html).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.ico">');
  expect(html).toContain(logo.match(/<path [^>]+>/)![0]);
});

test("requires the gateway key on every /v1 route", async () => {
  const provider = await fakeProvider();
  const { url, chat } = await gateway(provider.baseUrl, { key: "fake-gateway-key" });
  for (const res of [await chat(hello), await chat(hello, { authorization: "Bearer wrong" }), await fetch(`${url}/v1/models`)]) {
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: { type: "authentication_error", code: "invalid_api_key" } });
  }
  expect(provider.received).toHaveLength(0);
  expect((await chat(hello, { authorization: "Bearer fake-gateway-key" })).status).toBe(200);
  expect((await fetch(`${url}/health`)).status).toBe(200);
});

test("sends the provider its own key and never the client's", async () => {
  const provider = await fakeProvider();
  const { chat } = await gateway(provider.baseUrl);
  await chat(hello, { authorization: "Bearer client-secret" });
  await chat({ ...hello, model: "openai/gpt" }, { authorization: "Bearer client-secret" });
  expect(provider.received.map((r) => r.headers.authorization)).toEqual([undefined, "Bearer fake-provider-key"]);
});

test("refuses form posts and sends no CORS headers", async () => {
  const provider = await fakeProvider();
  const { chat } = await gateway(provider.baseUrl);
  const post = await chat(hello, { "content-type": "text/plain", origin: "https://evil.example" });
  expect(post.status).toBe(415);
  expect(provider.received).toHaveLength(0);
  const ok = await chat(hello, { "content-type": "application/json; charset=utf-8", origin: "https://evil.example" });
  expect(ok.status).toBe(200);
  expect(ok.headers.get("access-control-allow-origin")).toBeNull();
});

test("refuses foreign host names unless a key is set", async () => {
  const status = async (url: string, host: string, authorization = "", path = "/v1/models") => {
    const method = path === "/v1/models" ? "GET" : "POST";
    const req = request(url + path, { method, headers: { host, authorization, "content-type": "application/json" } });
    req.end(method === "POST" ? JSON.stringify(hello) : undefined);
    const [res] = await once(req, "response");
    res.resume();
    return res.statusCode;
  };
  const provider = await fakeProvider();
  const open = await gateway(provider.baseUrl);
  expect(await status(open.url, "evil.example")).toBe(403);
  expect(await status(open.url, "evil.example", "", "/v1/chat/completions")).toBe(403);
  expect(provider.received).toHaveLength(0);
  expect(await status(open.url, "127.0.0.1.evil.example")).toBe(403);
  expect(await status(open.url, "localhost:8080")).toBe(200);
  expect(await status(open.url, "[::1]:8080")).toBe(200);
  const keyed = await gateway("http://127.0.0.1:1/v1", { key: "fake-gateway-key" });
  expect(await status(keyed.url, "my-server", "Bearer fake-gateway-key")).toBe(200);
});

test("logs model, status and time, but no content or key", async () => {
  const provider = await fakeProvider((res) => res.end('{"text":"private completion"}'));
  const { chat, logs } = await gateway(provider.baseUrl);
  await (await chat(hello, { authorization: "Bearer client-secret" })).text();
  await (await chat({ model: "made-up\nname" })).text();
  await vi.waitFor(() => expect(logs).toHaveLength(2));
  const path = "/v1/chat/completions";
  const times = { firstMs: expect.any(Number), totalMs: expect.any(Number) };
  expect(logs).toEqual([
    { path, model: "ollama/llama3.1", status: 200, interrupted: false, ...times },
    { path, model: undefined, status: 404, interrupted: false, ...times },
  ]);
});

test("logs rejected and failed requests the same way", async () => {
  const { chat, logs } = await gateway("http://127.0.0.1:1/v1", { key: "fake-gateway-key" });
  await (await chat(hello, { authorization: "Bearer wrong-secret" })).text();
  await vi.waitFor(() => expect(logs).toHaveLength(1));
  await (await chat({ ...hello, model: "openai/gpt" }, { authorization: "Bearer fake-gateway-key" })).text();
  await vi.waitFor(() => expect(logs).toHaveLength(2));
  expect(logs).toMatchObject([
    { model: undefined, status: 401 },
    { model: "openai/gpt", status: 502 },
  ]);
});

test("logs every path but /health, as it was sent and without the query", async () => {
  const { url, logs } = await gateway("http://127.0.0.1:1/v1");
  for (const path of ["/health", "/v1/models?key=fake-secret", "/nope/%1b%5b2J?a"]) await (await fetch(url + path)).text();
  await vi.waitFor(() => expect(logs).toHaveLength(2));
  expect(logs).toMatchObject([
    { path: "/v1/models", status: 200 },
    { path: "/nope/%1b%5b2J", status: 404 },
  ]);

  /* Forms that fetch cannot send */
  const { port } = new URL(url);
  for (const path of ["http://user:fake-secret@pi/v1/models", "/v1/models#key=fake-secret", `/${"x".repeat(5000)}`]) {
    const [res] = await once(request({ port, path, headers: { host: "localhost" } }).end(), "response");
    res.resume();
  }
  await vi.waitFor(() => expect(logs).toHaveLength(5));
  expect(logs.slice(2, 4).map(({ path }) => path)).toEqual(["/v1/models", "/v1/models"]);
  expect(logs[4]!.path).toHaveLength(200);
});

test("logs when a streamed answer started and when it ended", async () => {
  const provider = await fakeProvider((res) => {
    res.writeHead(200);
    res.flushHeaders();
    setTimeout(() => res.write("data: 1\n\n"), 100);
    setTimeout(() => res.end("data: 2\n\n"), 300);
  });
  const { chat, logs } = await gateway(provider.baseUrl);
  await (await chat({ ...hello, stream: true })).text();
  await vi.waitFor(() => expect(logs).toHaveLength(1));
  expect(logs[0]!.firstMs).toBeGreaterThan(80);
  expect(logs[0]!.totalMs - logs[0]!.firstMs).toBeGreaterThan(120);
});

test("reports a port that is in use", async () => {
  const { url } = await gateway("http://127.0.0.1:1/v1");
  await expect(gateway("http://127.0.0.1:1/v1", { port: Number(new URL(url).port) })).rejects.toMatchObject({
    code: "EADDRINUSE",
  });
});

const DEAD = "http://127.0.0.1:1/v1";
const answer = (status: number, body = "{}") => (res: ServerResponse) => void res.writeHead(status, { "content-type": "application/json" }).end(body);

/** `fast` at the first address, then `cloud` at the second one. */
async function pair(first: string, second: string) {
  const models = new Map([
    ["fast", { baseUrl: first, model: "small", apiKey: "fake-first-key", fallback: "cloud" }],
    ["cloud", { baseUrl: second, model: "large", apiKey: "fake-second-key" }],
  ]);
  const running = await gateway(first, { models });
  const ask = (more = {}) => running.chat({ ...hello, model: "fast", ...more });
  return { ...running, ask };
}

test.each([429, 500, 502, 503, 504, 529])("moves to the fallback on %i, with its own model name and key", async (status) => {
  const first = await fakeProvider(answer(status));
  const second = await fakeProvider(answer(200, '{"from":"cloud"}'));
  const { ask, logs } = await pair(first.baseUrl, second.baseUrl);
  const res = await ask();
  expect(res.status).toBe(200);
  expect(res.headers.get("x-yeti-model")).toBe("cloud");
  expect(await res.text()).toBe('{"from":"cloud"}');
  expect(first.received).toHaveLength(1);
  expect(first.received[0]!.headers.authorization).toBe("Bearer fake-first-key");
  expect(second.received).toMatchObject([{ body: { ...hello, model: "large" }, headers: { authorization: "Bearer fake-second-key" } }]);
  expect(JSON.stringify(second.received)).not.toContain("fake-first-key");
  await vi.waitFor(() => expect(logs).toMatchObject([{ model: `fast ${status} > cloud`, status: 200 }]));
  await (await ask()).text();
  expect(first.received, "asked first again").toHaveLength(2);
});

test("moves to the fallback when the first model is down or hangs up, also for a stream", async () => {
  const second = await fakeProvider((res) => res.writeHead(200, { "content-type": "text/event-stream" }).end("data: hi\n\n"));
  const hangsUp = await fakeProvider((res) => res.destroy());
  for (const first of [DEAD, "http://nope.invalid/v1", hangsUp.baseUrl]) {
    const { ask, logs } = await pair(first, second.baseUrl);
    expect(await (await ask({ stream: true })).text()).toBe("data: hi\n\n");
    await vi.waitFor(() => expect(logs).toMatchObject([{ model: "fast unreachable > cloud", status: 200 }]));
  }
});

test("does not cut off a model that is slow to answer", async () => {
  const first = await fakeProvider((res) => void setTimeout(() => res.end('{"from":"fast"}'), 3300));
  const second = await fakeProvider();
  const { ask } = await pair(first.baseUrl, second.baseUrl);
  const res = await ask();
  expect(await res.text()).toBe('{"from":"fast"}');
  expect(res.headers.get("x-yeti-model")).toBe("fast");
  expect(second.received).toEqual([]);
}, 10_000);

test.each([200, 302, 400, 401, 403, 404])("returns %i from the first model unchanged", async (status) => {
  const first = await fakeProvider(answer(status, '{"from":"fast"}'));
  const second = await fakeProvider();
  const { url } = await pair(first.baseUrl, second.baseUrl);
  const init = { method: "POST", headers: { "content-type": "application/json" }, body: '{"model":"fast"}', redirect: "manual" } as const;
  const res = await fetch(`${url}/v1/chat/completions`, init);
  expect(res.status).toBe(status);
  expect(await res.text()).toBe('{"from":"fast"}');
  expect(second.received).toEqual([]);
});

test("never joins two answers when a stream breaks", async () => {
  const first = await fakeProvider((res) => void res.writeHead(200).write("data: 1\n\n", () => setTimeout(() => res.destroy(), 50)));
  const second = await fakeProvider();
  const { ask } = await pair(first.baseUrl, second.baseUrl);
  await expect((await ask({ stream: true })).text()).rejects.toThrow();
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(second.received).toEqual([]);
});

test("stops reading a failed answer that never ends", async () => {
  const closed = vi.fn();
  const first = await fakeProvider((res) => void res.on("close", closed).writeHead(503).write("busy"));
  const second = await fakeProvider();
  const { ask } = await pair(first.baseUrl, second.baseUrl);
  expect((await ask()).status).toBe(200);
  await vi.waitFor(() => expect(closed).toHaveBeenCalled());
});

test("does not ask the fallback after the client has left", async () => {
  const first = await fakeProvider(() => {});
  const second = await fakeProvider();
  const { chat, logs } = await pair(first.baseUrl, second.baseUrl);
  const client = new AbortController();
  const res = chat({ ...hello, model: "fast" }, {}, client.signal).catch(() => {});
  await vi.waitFor(() => expect(first.received).toHaveLength(1));
  client.abort();
  await res;
  await vi.waitFor(() => expect(logs).toMatchObject([{ model: "fast", interrupted: true }]));
  expect(second.received).toEqual([]);
});

test("follows several fallbacks, and returns the last failure when all fail", async () => {
  const busy = await fakeProvider(answer(503));
  const last = await fakeProvider(answer(500, '{"from":"last"}'));
  const models = new Map([
    ["a", { baseUrl: DEAD, model: "a", fallback: "b" }],
    ["b", { baseUrl: busy.baseUrl, model: "b", fallback: "c" }],
    ["c", { baseUrl: last.baseUrl, model: "c" }],
  ]);
  const { chat, logs } = await gateway(DEAD, { models });
  const res = await chat({ ...hello, model: "a" });
  expect(res.status).toBe(500);
  expect(await res.text()).toBe('{"from":"last"}');
  await vi.waitFor(() => expect(logs).toMatchObject([{ model: "a unreachable > b 503 > c", status: 500 }]));

  const down = await pair(DEAD, DEAD);
  const none = await down.ask();
  expect(none.status).toBe(502);
  expect(await errorCode(none)).toBe("upstream_unreachable");
});

test("names an answering model that a header cannot hold as it is", async () => {
  const { baseUrl } = await fakeProvider();
  const models = new Map([
    ["ollama/a:1", { baseUrl: DEAD, model: "a", fallback: "modèle" }],
    ["modèle", { baseUrl, model: "b" }],
    ["odd\ud800", { baseUrl, model: "c", fallback: "modèle" }],
  ]);
  const { chat } = await gateway(DEAD, { models });
  expect((await chat({ ...hello, model: "odd\ud800" })).status).toBe(200);
  const res = await chat({ ...hello, model: "ollama/a:1" });
  expect(res.status).toBe(200);
  expect(res.headers.get("x-yeti-model")).toBe("mod%C3%A8le");
});

test("without a fallback, nothing changes", async () => {
  const first = await fakeProvider(answer(503));
  const { chat, logs } = await gateway(first.baseUrl);
  const res = await chat(hello);
  expect(res.status).toBe(503);
  expect(res.headers.has("x-yeti-model")).toBe(false);
  await vi.waitFor(() => expect(logs).toMatchObject([{ model: "ollama/llama3.1", status: 503 }]));
});

const SSE = { "content-type": "text/event-stream" };

/** A model with a time limit, whose fallback answers at once. Also resolves when the first provider loses the request. */
async function limited(reply: (res: ServerResponse) => void, timeout = 0.2, fallback = "cloud") {
  let stopped = false;
  const slow = await fakeProvider((res) => {
    res.once("close", () => (stopped ||= !res.writableFinished));
    reply(res);
  });
  const cloud = await fakeProvider((res) => res.end('{"from":"cloud"}'));
  const models = new Map([
    ["slow", { baseUrl: slow.baseUrl, model: "s", timeout, fallback }],
    ["cloud", { baseUrl: cloud.baseUrl, model: "c" }],
  ]);
  return { ...(await gateway("", { models })), cloud, stopped: () => stopped };
}

test.each<[string, boolean, (res: ServerResponse) => void]>([
  ["nothing at all", false, () => {}],
  ["only headers of a whole answer", false, (res) => res.writeHead(200, { "content-type": "application/json" }).flushHeaders()],
  ["only headers", true, (res) => res.writeHead(200, SSE).flushHeaders()],
  ["only comments", true, (res) => {
    res.writeHead(200, SSE).write(":\n\n");
    const timer = setInterval(() => res.write(": still here\r\n\r\n"), 30);
    res.once("close", () => clearInterval(timer));
  }],
])("moves to the fallback when a model sends %s in time", async (_, stream, reply) => {
  const { chat, logs, stopped } = await limited(reply);
  const res = await chat({ model: "slow", stream });
  expect([res.headers.get("x-yeti-model"), await res.json()]).toEqual(["cloud", { from: "cloud" }]);
  await vi.waitFor(() => expect(stopped()).toBe(true));
  await vi.waitFor(() => expect(logs[0]).toMatchObject({ model: "slow timeout > cloud", status: 200, interrupted: false }));
});

test("answers 504 when the last model takes too long", async () => {
  const { chat, stopped } = await limited(() => {}, 0.2, "");
  const res = await chat({ model: "slow" });
  expect([res.status, await res.json()]).toEqual([
    504,
    { error: { message: "The model did not start to answer within 0.2 s", type: "api_error", code: "upstream_timeout" } },
  ]);
  await vi.waitFor(() => expect(stopped()).toBe(true));
});

test("a stream that starts in time may run longer than the limit, and arrives whole", async () => {
  const { chat, logs, cloud } = await limited((res) => {
    res.writeHead(200, SSE).write(": wait\n");
    setTimeout(() => res.write("\ndata: 1\n\n"), 60);
    setTimeout(() => res.write(": wait\n\n"), 1300);
    setTimeout(() => res.end("data: [DONE]\n\n"), 1600);
  }, 1);
  const res = await chat({ model: "slow", stream: true });
  expect(res.headers.get("content-type")).toBe("text/event-stream");
  expect(await res.text()).toBe(": wait\n\ndata: 1\n\n: wait\n\ndata: [DONE]\n\n");
  expect(cloud.received).toHaveLength(0);
  await vi.waitFor(() => expect(logs[0]!.totalMs - logs[0]!.firstMs).toBeGreaterThan(1000));
});

test("passes on errors, empty answers and quick answers of a model with a time limit", async () => {
  const replies = [
    (res: ServerResponse) => res.writeHead(401).end("no"),
    (res: ServerResponse) => res.writeHead(200).end(),
    (res: ServerResponse) => res.writeHead(200, SSE).end(": only a comment\n\n"),
    (res: ServerResponse) => res.writeHead(200).end(": not a stream"),
  ];
  const { chat } = await limited((res) => replies.shift()!(res), 5);
  const seen = [];
  for (let i = 0; i < 4; i++) {
    const res = await chat({ model: "slow" });
    seen.push([res.status, await res.text()]);
  }
  expect(seen).toEqual([[401, "no"], [200, ""], [200, ": only a comment\n\n"], [200, ": not a stream"]]);
});

test("a client that leaves while a model with a time limit is silent stops the request, without a fallback", async () => {
  const leaving = new AbortController();
  const { chat, cloud, logs, stopped } = await limited((res) => {
    res.writeHead(200, SSE).flushHeaders();
    setTimeout(() => leaving.abort(), 50);
  }, 30);
  await expect(chat({ model: "slow", stream: true }, {}, leaving.signal)).rejects.toThrow();
  await vi.waitFor(() => expect(stopped()).toBe(true));
  await vi.waitFor(() => expect(logs).toHaveLength(1));
  expect(cloud.received).toHaveLength(0);
  expect(logs).toMatchObject([{ model: "slow", interrupted: true }]);
});

test("a stream that breaks after its first part still ends the connection, with a time limit", async () => {
  const { chat, cloud } = await limited((res) => {
    res.writeHead(200, SSE).write("data: 1\n\n");
    setTimeout(() => res.destroy(), 50);
  }, 5);
  const res = await chat({ model: "slow", stream: true });
  await expect(res.text()).rejects.toThrow();
  expect(cloud.received).toHaveLength(0);
});

test("each model in a row has its own time", async () => {
  const silent = [await fakeProvider(() => {}), await fakeProvider(() => {})];
  const { chat, logs } = await gateway("", {
    models: new Map([
      ["a", { baseUrl: silent[0]!.baseUrl, model: "a", timeout: 0.3, fallback: "b" }],
      ["b", { baseUrl: silent[1]!.baseUrl, model: "b", timeout: 0.6 }],
    ]),
  });
  const start = performance.now();
  expect((await chat({ model: "a" })).status).toBe(504);
  expect(performance.now() - start).toBeGreaterThan(850);
  await vi.waitFor(() => expect(logs[0]).toMatchObject({ model: "a timeout > b", status: 504 }));
});

test("does not hold back more than 8 KB of comments", async () => {
  const { chat } = await limited((res) => res.writeHead(200, SSE).write(`:${"x".repeat(9000)}`), 2);
  const res = await chat({ model: "slow", stream: true });
  expect(res.headers.get("x-yeti-model")).toBe("slow");
  await res.body!.cancel();
});

test("an error counts as soon as its headers arrive, so a wrong key is not hidden", async () => {
  const replies = [401, 503];
  const { chat, logs } = await limited((res) => res.writeHead(replies.shift()!).flushHeaders(), 2);
  const wrongKey = await chat({ model: "slow" });
  expect([wrongKey.status, wrongKey.headers.get("x-yeti-model")]).toEqual([401, "slow"]);
  await wrongKey.body!.cancel();
  await chat({ model: "slow" });
  await vi.waitFor(() => expect(logs.at(-1)).toMatchObject({ model: "slow 503 > cloud", status: 200 }));
});
