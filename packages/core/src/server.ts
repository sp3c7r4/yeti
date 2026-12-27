import { createHash, timingSafeEqual } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createAdaptorServer, type HttpBindings } from "@hono/node-server";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { startLlama, type LocalModel } from "./llama.js";
import { LOGO } from "./logo.js";
import { reachable, sendChat, type Target } from "./provider.js";
import { askForTokens, isRange, Usage, watchAnswer, watchStream, type Tokens, type Watcher } from "./usage.js";
import { UI_HEADERS, UI_PAGE } from "./ui.js";

/** A finished request. Holds no content, key or query. */
export interface RequestLog {
  path: string;
  /** With a fallback also what failed, as in `fast 503 > cloud`. Undefined when no known model was requested. */
  model?: string;
  /** Undefined when the client left before any answer. */
  status?: number;
  interrupted: boolean;
  /** Until the first part of the answer. */
  firstMs: number;
  totalMs: number;
  /** What the provider reported. */
  tokens?: Tokens;
}

/** The model that a request went to last. */
interface Try {
  model: string;
  startedAt: number;
  works: boolean;
  asFallback: boolean;
  /** The provider stopped in the middle of its answer. */
  broken?: boolean;
  /** Why it failed, for people. */
  reason: string;
  tokens?: Tokens;
}

export interface GatewayOptions {
  /** Gateway model name to provider or model file. */
  models: ReadonlyMap<string, Target | LocalModel>;
  /** The `llama-server` program. Needed when a model is a file. */
  llama?: string;
  host: string;
  /** 0 picks a free port. */
  port: number;
  /** When set, every /v1 request needs it as a Bearer token. */
  key?: string;
  /** Serves the web UI at /. */
  ui?: boolean;
  /** For people: where a model runs, and its name there. */
  describe?: (model: Target | LocalModel) => [place: string, realName: string];
  /** Shown in the web UI. */
  version?: string;
  /** Keeps the counts of 90 days in this SQLite file. Without it, they are gone when the gateway stops. */
  usageFile?: string;
  log?: (request: RequestLog) => void;
  /** For problems outside a request, such as a local model server that stopped. */
  warn?: (message: string) => void;
  /** Gives up a start that is still going on, such as at Ctrl+C. */
  signal?: AbortSignal;
}

export interface Gateway {
  port: number;
  stop(): Promise<void>;
}

const STATUS_MS = 10_000;
const SAVE_MS = 60_000;
const MAX_BODY_BYTES = 32 * 1024 * 1024;

export function isLoopback(host: string): boolean {
  return host === "localhost" || host === "::1" || host === "[::1]" || /^127(\.\d{1,3}){3}$/.test(host);
}

function hostName(header = ""): string {
  return URL.parse(`http://${header}`)?.hostname ?? "";
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

function fail(c: Context, status: 400 | 401 | 403 | 404 | 413 | 415 | 500 | 502 | 504, code: string, message: string) {
  const type = status === 401 ? "authentication_error" : status >= 500 ? "api_error" : "invalid_request_error";
  return c.json({ error: { message, type, code } }, status);
}

/**
 * The provider's stream, except that a break closes the client connection instead of raising an error. With `ending`, a
 * stream that finishes without it counts as broken.
 */
function relay(
  source: ReadableStream<Uint8Array>,
  onData: () => void,
  onBreak: () => void,
  ending = "",
  watcher?: Watcher,
): ReadableStream<Uint8Array> {
  const reader = source.getReader();
  let tail = "";
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        try {
          let next: Uint8Array | undefined;
          let ended = false;
          while (!next && !ended) {
            const { done, value } = await reader.read();
            ended = done;
            if (value && ending) tail = (tail + Buffer.from(value).toString("latin1")).slice(-32);
            next = done ? watcher?.end() : watcher ? watcher.push(value) : value;
          }
          if (next) {
            onData();
            controller.enqueue(next);
          } else if (!tail.includes(ending)) onBreak();
          else controller.close();
        } catch {
          /* @info - the server adapter prints errors it sees, and these can contain part of the completion */
          onBreak();
        }
      },
      cancel: () => reader.cancel().catch(() => {}),
    },
    { highWaterMark: 0 },
  );
}

const SSE_COMMENTS = /^(?:[\r\n]|:[^\r\n]*(?=[\r\n]|$))*$/;
const MAX_COMMENT_BYTES = 8192;

/**
 * Resolves when the answer has started, with the same answer. The headers of a stream do not count, and neither do comments,
 * which llama.cpp sends as a sign of life while it still reads the prompt.
 */
async function started(res: Response): Promise<Response> {
  if (!res.body) return res;
  const reader = res.body.getReader();
  const isStream = res.headers.get("content-type")?.startsWith("text/event-stream");
  const held: Uint8Array[] = [];
  for (let text = ""; SSE_COMMENTS.test(text) && text.length < MAX_COMMENT_BYTES; ) {
    const { done, value } = await reader.read();
    if (done) break;
    held.push(value);
    if (!isStream) break;
    text += Buffer.from(value).toString("latin1");
  }
  const body = new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        const { done, value } = held.length > 0 ? { done: false, value: held.shift() } : await reader.read();
        if (done) controller.close();
        else controller.enqueue(value!);
      },
      cancel: (reason) => reader.cancel(reason),
    },
    { highWaterMark: 0 },
  );
  return new Response(body, { status: res.status, headers: res.headers });
}

/** Undefined when the provider cannot be reached. */
async function ask(target: Target, body: string, signal: AbortSignal): Promise<Response | undefined> {
  for (let attempt = 1; ; attempt++) {
    const res = await sendChat(target, body, signal).catch(() => undefined);
    if (!target.local || res?.status !== 400) return res;
    /* @info - llama.cpp blames the request when it swapped the model out just before. Asking again loads it. */
    const text = await res.text().catch(() => "");
    const swapped = /"model name=\S+ is not running"/.test(text);
    if (!swapped || attempt === 2) return new Response(text, { status: swapped ? 503 : 400, headers: res.headers });
  }
}

/** Whether each model's server accepts a connection, and since when not. Asked only when someone wants to know, at most every 10 seconds. */
function statusChecker(models: ReadonlyMap<string, Target>) {
  let checkedAt = -Infinity;
  let checks = new Map<string, Promise<boolean>>();
  const downSince = new Map<string, string>();
  const isUp = ({ baseUrl, local }: Target): boolean | Promise<boolean> => {
    if (local) return baseUrl !== "";
    if (performance.now() - checkedAt > STATUS_MS) {
      checkedAt = performance.now();
      checks = new Map();
      for (const target of models.values()) {
        const { origin } = target.local ? { origin: "" } : new URL(target.baseUrl);
        if (origin && !checks.has(origin)) checks.set(origin, reachable(target, new AbortController().signal));
      }
    }
    return checks.get(new URL(baseUrl).origin)!;
  };
  return async (id: string, target: Target) => {
    const up = await isUp(target);
    if (up) downSince.delete(id);
    else if (!downSince.has(id)) downSince.set(id, new Date().toISOString());
    return { reachable: up, down_since: downSince.get(id) ?? null };
  };
}

function createApp({ key, ui, describe, version, log, models: described }: GatewayOptions, models: ReadonlyMap<string, Target>, usage: Usage) {
  const app = new Hono<{ Bindings: HttpBindings; Variables: { model?: string; firstAt?: number; last?: Try } }>();
  const check = statusChecker(models);
  const keyHash = key ? sha256(key) : undefined;

  app.onError((_, c) => fail(c, 500, "internal_error", "Yeti hit an unexpected error"));
  app.notFound((c) => fail(c, 404, "not_found", `No route for ${c.req.method} ${c.req.path}`));

  app.get("/health", (c) => c.json({ status: "ok" }));

  app.use(async (c, next) => {
    const { incoming, outgoing } = c.env;
    const start = performance.now();
    outgoing.once("close", () => {
      const end = performance.now();
      const interrupted = !outgoing.writableFinished;
      const firstAt = c.get("firstAt");
      const last = c.get("last");
      if (last) {
        const { model, tokens } = last;
        const failed = last.broken || (!last.works && !interrupted);
        if (failed) usage.fail(model, last.broken ? "broken" : last.reason, last.startedAt);
        else if (!interrupted) usage.succeed(model, last.startedAt);
        const waited = last.works && firstAt ? Math.round(firstAt - last.startedAt) : undefined;
        usage.add(model, {
          interrupted: Number(interrupted && !failed),
          app_failed: Number(failed),
          [last.asFallback ? "app_by_backup" : "app_answered"]: Number(!failed && Boolean(!interrupted || firstAt)),
          answers: Number(waited !== undefined),
          first_ms: waited,
          input_tokens: tokens?.input,
          output_tokens: tokens?.output,
          uncounted: Number((interrupted || last.works) && !tokens),
        });
      }
      /* @info - the web UI asks for these every few seconds, which would bury the other lines */
      if (outgoing.statusCode === 200 && /^\/v1\/(status|usage)(\?|$)/.test(incoming.url ?? "")) return;
      log?.({
        /* @info - the raw path, because the decoded one can hold codes that control a terminal */
        path: (incoming.url ?? "")
          .replace(/^https?:\/\/[^/?#]*/i, "")
          .replace(/[?#].*/s, "")
          .replace(/[^\x21-\x7e]/g, "?")
          .slice(0, 200),
        model: c.get("model"),
        status: outgoing.headersSent ? outgoing.statusCode : undefined,
        interrupted,
        firstMs: Math.round((firstAt ?? end) - start),
        totalMs: Math.round(end - start),
        tokens: last?.tokens,
      });
    });
    return next();
  });

  if (ui) app.get("/", (c) => c.html(UI_PAGE, 200, UI_HEADERS));

  app.use("/v1/*", async (c, next) => {
    if (keyHash) {
      const token = c.req.header("authorization")?.match(/^Bearer (.+)$/i)?.[1] ?? "";
      if (!timingSafeEqual(keyHash, sha256(token))) {
        return fail(c, 401, "invalid_api_key", "Missing or wrong API key. Send YETI_KEY as a Bearer token.");
      }
    } else if (!isLoopback(hostName(c.req.header("host")))) {
      /* @info - a website can point its own domain at 127.0.0.1 (DNS rebinding) to reach a gateway without a key */
      return fail(c, 403, "host_not_allowed", "Without YETI_KEY, use localhost or 127.0.0.1 to reach Yeti");
    }
    return next();
  });

  app.get("/favicon.ico", (c) => c.body(LOGO, 200, { "content-type": "image/svg+xml" }));

  app.get("/v1/models", (c) =>
    c.json({
      object: "list",
      data: [...models.keys()].map((id) => ({ id, object: "model", created: 0, owned_by: "yeti" })),
    }),
  );

  app.get("/v1/usage", (c) => {
    const range = c.req.query("range");
    if (range !== undefined && !isRange(range)) return fail(c, 400, "invalid_range", "'range' must be 1h, 24h, 7d or 30d");
    return c.json(usage.report(range));
  });

  app.get("/v1/status", async (c) => {
    const status = [...models].map(async ([id, target]) => {
      const [place, realName] = describe?.(described.get(id)!) ?? [null, null];
      return { id, runs_on: place, real_name: realName, fallback: target.fallback ?? null, ...(await check(id, target)) };
    });
    return c.json({ object: "status", version: version ?? null, models: await Promise.all(status) });
  });

  app.post(
    "/v1/chat/completions",
    async (c, next) => {
      /* @info - browsers can send other content types to localhost from any website without asking */
      if (!/^application\/json\s*(;|$)/i.test(c.req.header("content-type") ?? "")) {
        return fail(c, 415, "unsupported_content_type", "Set the Content-Type header to application/json");
      }
      return next();
    },
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) => fail(c, 413, "body_too_large", "The request body is larger than 32 MB"),
    }),
    async (c) => {
      const body: unknown = await c.req.json().catch(() => undefined);
      if (typeof body !== "object" || body === null || Array.isArray(body)) {
        return fail(c, 400, "invalid_json", "The request body must be a JSON object");
      }
      if (!("model" in body) || typeof body.model !== "string") {
        return fail(c, 400, "missing_model", "'model' is required and must be a string");
      }
      const { signal } = c.req.raw;
      const requested = models.get(body.model);
      if (!requested) {
        return fail(c, 404, "model_not_found", `Unknown model '${body.model}'. Available: ${[...models.keys()].join(", ")}`);
      }
      let name = body.model;
      let target: Target = requested;
      c.set("model", name);

      const headers = new Headers();
      let upstream: Response | undefined;
      let late: boolean;
      let last: Try;
      let hidesReport: boolean;
      for (let failed = ""; ; ) {
        last = { model: name, startedAt: performance.now(), works: false, asFallback: failed !== "", reason: "" };
        c.set("last", last);
        usage.add(name, { requests: 1, as_fallback: Number(failed !== "") });
        const asking = target.asksUsage ? askForTokens(body) : undefined;
        hidesReport = asking !== undefined;
        const fallback = models.get(target.fallback ?? "");
        const limit = new AbortController();
        const timer = target.timeout && setTimeout(() => limit.abort(), target.timeout * 1000);
        const either = timer ? AbortSignal.any([signal, limit.signal]) : signal;
        if (target.baseUrl && (!fallback || (await reachable(target, either)))) {
          upstream = await ask(target, JSON.stringify({ ...(asking ?? body), model: target.model }), either);
          if (timer && upstream?.ok) upstream = await started(upstream).catch(() => undefined);
        }
        clearTimeout(timer);
        late = limit.signal.aborted;
        if (late) upstream = undefined;
        last.reason = late ? "timeout" : String(upstream?.status ?? "unreachable");
        if (failed || fallback) headers.set("x-yeti-model", encodeURI(name.replace(/\p{Cs}/gu, "?")));
        /* @info - other errors, such as a wrong key, go to the app: a fallback would hide the mistake */
        const works = upstream && upstream.status !== 429 && upstream.status < 500;
        if (works || !fallback || signal.aborted) break;

        usage.fail(name, last.reason, last.startedAt);
        failed += `${name} ${last.reason} > `;
        void upstream?.body?.cancel().catch(() => {});
        upstream = undefined;
        name = target.fallback!;
        target = fallback;
        c.set("model", failed + name);
      }
      if (!upstream) {
        if (late) return fail(c, 504, "upstream_timeout", `The model did not start to answer within ${target.timeout} s`);
        if (target.local) return fail(c, 502, "upstream_unreachable", "The local model server stopped. Yeti is starting it again.");
        const { origin } = new URL(target.baseUrl);
        return fail(c, 502, "upstream_unreachable", `No answer from the provider at ${origin}. Is it running?`);
      }
      for (const name of ["content-type", "retry-after"]) {
        const value = upstream.headers.get(name);
        if (value) headers.set(name, value);
      }
      last.works = upstream.ok;
      const isStream = headers.get("content-type")?.startsWith("text/event-stream");
      const onTokens = (tokens: Tokens) => void (last.tokens = tokens);
      const watcher = isStream ? watchStream(onTokens, hidesReport) : watchAnswer(onTokens);
      const stream = upstream.body && relay(
        upstream.body,
        () => c.get("firstAt") ?? c.set("firstAt", performance.now()),
        () => {
          last.broken = true;
          c.env.outgoing.destroy();
        },
        /* @info - when a model crashes midway, llama.cpp ends the stream as if the answer were complete */
        target.local && isStream ? "[DONE]" : "",
        upstream.ok ? watcher : undefined,
      );
      return new Response(stream, { status: upstream.status, headers });
    },
  );

  return app;
}

/** Resolves once requests are accepted. Rejects if the address cannot be used, or `llama-server` does not start. */
export async function startGateway(options: GatewayOptions): Promise<Gateway> {
  const models = new Map<string, Target>();
  const files = new Map<string, LocalModel>();
  for (const [name, model] of options.models) {
    if ("file" in model) files.set(name, model);
    else models.set(name, model);
  }
  const { llama: program = "llama-server", warn = () => {}, signal } = options;
  const llama = files.size > 0 ? await startLlama(program, files, warn, signal) : undefined;
  /* @info - in the order the user wrote them, which /v1/models and the chat page show */
  const targets = new Map([...options.models.keys()].map((name) => [name, (llama?.targets.get(name) ?? models.get(name))!]));
  const usage = new Usage(targets.keys(), options.usageFile, warn);
  const server = createAdaptorServer({ fetch: createApp(options, targets, usage).fetch }) as Server;
  const openResponses = new Set<Promise<void>>();
  server.on("request", (_, res) => {
    const closed = new Promise<void>((resolve) => res.once("close", resolve));
    openResponses.add(closed);
    void closed.then(() => openResponses.delete(closed));
  });
  try {
    await once(server.listen(options.port, options.host), "listening");
  } catch (error) {
    await llama?.stop();
    throw error;
  }
  /* @info - now, so that a broken file is known from the start */
  usage.save();
  const saving = setInterval(() => usage.save(), SAVE_MS);
  return {
    port: (server.address() as AddressInfo).port,
    async stop() {
      const closed = once(server, "close");
      server.close();
      server.closeAllConnections();
      /* @info - an interrupted response closes, and is logged, slightly after the server does */
      await Promise.all([llama?.stop(), closed, ...openResponses]);
      clearInterval(saving);
      usage.save(2000, "The counts since the last save are lost.");
    },
  };
}
