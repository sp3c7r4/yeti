import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer, request, STATUS_CODES, type IncomingHttpHeaders, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test, vi } from "vitest";
import { startGateway, type GatewayOptions } from "../src/index.js";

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
  const logs: string[] = [];
  const running = await startGateway({
    models: new Map([
      ["ollama/llama3.1", { baseUrl, model: "llama3.1" }],
      ["openai/gpt", { baseUrl, model: "gpt", apiKey: "fake-provider-key" }],
    ]),
    host: "127.0.0.1",
    port: 0,
    log: (line) => logs.push(line),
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
  await vi.waitFor(() => expect(logs).toEqual([expect.stringMatching(/^ollama\/llama3\.1 200 interrupted \d+ms$/)]));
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
  await vi.waitFor(() => expect(logs).toEqual([expect.stringMatching(/^ollama\/llama3\.1 - interrupted \d+ms$/)]));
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
});

test("lists models and reports health", async () => {
  const { url } = await gateway("http://127.0.0.1:1/v1");
  const models = (await (await fetch(`${url}/v1/models`)).json()) as any;
  expect(models.object).toBe("list");
  expect(models.data.map((m: any) => m.id)).toEqual(["ollama/llama3.1", "openai/gpt"]);
  const health = await fetch(`${url}/health`);
  expect(health.status).toBe(200);
  expect(await health.json()).toEqual({ status: "ok" });
});

test("serves the chat page only when asked, and it can run only its own script", async () => {
  const off = await gateway("http://127.0.0.1:1/v1");
  expect((await fetch(`${off.url}/chat`)).status).toBe(404);

  const { url } = await gateway("http://127.0.0.1:1/v1", { chat: true, key: "fake-gateway-key" });
  const res = await fetch(`${url}/chat`);
  const html = await res.text();
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toMatch(/^text\/html/);
  expect(html).not.toContain("fake-gateway-key");
  const inline = (tag: string) => html.match(new RegExp(`(?<=<${tag}>)[^]*(?=</${tag}>)`))![0];
  const hash = (tag: string) => `'sha256-${createHash("sha256").update(inline(tag)).digest("base64")}'`;
  expect(res.headers.get("content-security-policy")).toBe(
    `default-src 'none'; script-src ${hash("script")}; style-src ${hash("style")}; connect-src 'self'; ` +
      "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  );
  expect(() => new Function(inline("script"))).not.toThrow();
  expect((await fetch(`${url}/v1/models`)).status).toBe(401);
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
  expect(logs[0]).toMatch(/^ollama\/llama3\.1 200 \d+ms$/);
  expect(logs[1]).toMatch(/^unknown 404 \d+ms$/);
});

test("logs rejected and failed requests the same way", async () => {
  const { chat, logs } = await gateway("http://127.0.0.1:1/v1", { key: "fake-gateway-key" });
  await (await chat(hello, { authorization: "Bearer wrong-secret" })).text();
  await vi.waitFor(() => expect(logs).toHaveLength(1));
  await (await chat({ ...hello, model: "openai/gpt" }, { authorization: "Bearer fake-gateway-key" })).text();
  await vi.waitFor(() => expect(logs).toHaveLength(2));
  expect(logs[0]).toMatch(/^unknown 401 \d+ms$/);
  expect(logs[1]).toMatch(/^openai\/gpt 502 \d+ms$/);
});

test("reports a port that is in use", async () => {
  const { url } = await gateway("http://127.0.0.1:1/v1");
  await expect(gateway("http://127.0.0.1:1/v1", { port: Number(new URL(url).port) })).rejects.toMatchObject({
    code: "EADDRINUSE",
  });
});
