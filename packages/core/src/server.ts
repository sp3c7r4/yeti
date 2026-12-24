import { createHash, timingSafeEqual } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createAdaptorServer, type HttpBindings } from "@hono/node-server";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { CHAT_HEADERS, CHAT_PAGE } from "./chat.js";
import { sendChat, type Target } from "./provider.js";

export interface GatewayOptions {
  /** Gateway model name to provider. */
  models: ReadonlyMap<string, Target>;
  host: string;
  /** 0 picks a free port. */
  port: number;
  /** When set, every /v1 request needs it as a Bearer token. */
  key?: string;
  /** Serves the chat page at /chat. */
  chat?: boolean;
  log?: (line: string) => void;
}

export interface Gateway {
  port: number;
  stop(): Promise<void>;
}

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

function fail(c: Context, status: 400 | 401 | 403 | 404 | 413 | 415 | 500 | 502, code: string, message: string) {
  const type = status === 401 ? "authentication_error" : status >= 500 ? "api_error" : "invalid_request_error";
  return c.json({ error: { message, type, code } }, status);
}

/** The provider's stream, except that a break closes the client connection instead of raising an error. */
function relay(source: ReadableStream<Uint8Array>, onBreak: () => void): ReadableStream<Uint8Array> {
  const reader = source.getReader();
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        try {
          const { done, value } = await reader.read();
          if (done) controller.close();
          else controller.enqueue(value);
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

function createApp({ models, key, chat, log }: GatewayOptions) {
  const app = new Hono<{ Bindings: HttpBindings; Variables: { model?: string } }>();
  const keyHash = key ? sha256(key) : undefined;

  app.onError((_, c) => fail(c, 500, "internal_error", "Yeti hit an unexpected error"));
  app.notFound((c) => fail(c, 404, "not_found", `No route for ${c.req.method} ${c.req.path}`));

  app.get("/health", (c) => c.json({ status: "ok" }));
  if (chat) app.get("/chat", (c) => c.html(CHAT_PAGE, 200, CHAT_HEADERS));

  app.use("/v1/chat/completions", async (c, next) => {
    const { outgoing } = c.env;
    const start = performance.now();
    outgoing.once("close", () => {
      const status = outgoing.headersSent ? outgoing.statusCode : "-";
      const interrupted = outgoing.writableFinished ? "" : " interrupted";
      log?.(`${c.get("model") ?? "unknown"} ${status}${interrupted} ${Math.round(performance.now() - start)}ms`);
    });
    return next();
  });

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

  app.get("/v1/models", (c) =>
    c.json({
      object: "list",
      data: [...models.keys()].map((id) => ({ id, object: "model", created: 0, owned_by: "yeti" })),
    }),
  );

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
      const target = models.get(body.model);
      if (!target) {
        return fail(c, 404, "model_not_found", `Unknown model '${body.model}'. Available: ${[...models.keys()].join(", ")}`);
      }
      c.set("model", body.model);

      const upstreamBody = JSON.stringify({ ...body, model: target.model });
      let upstream: Response;
      try {
        upstream = await sendChat(target, upstreamBody, c.req.raw.signal);
      } catch {
        const { origin } = new URL(target.baseUrl);
        return fail(c, 502, "upstream_unreachable", `No answer from the provider at ${origin}. Is it running?`);
      }
      const headers = new Headers();
      for (const name of ["content-type", "retry-after"]) {
        const value = upstream.headers.get(name);
        if (value) headers.set(name, value);
      }
      const stream = upstream.body && relay(upstream.body, () => c.env.outgoing.destroy());
      return new Response(stream, { status: upstream.status, headers });
    },
  );

  return app;
}

/** Resolves once requests are accepted. Rejects if the address cannot be used. */
export async function startGateway(options: GatewayOptions): Promise<Gateway> {
  const server = createAdaptorServer({ fetch: createApp(options).fetch }) as Server;
  const openResponses = new Set<Promise<void>>();
  server.on("request", (_, res) => {
    const closed = new Promise<void>((resolve) => res.once("close", resolve));
    openResponses.add(closed);
    void closed.then(() => openResponses.delete(closed));
  });
  await once(server.listen(options.port, options.host), "listening");
  return {
    port: (server.address() as AddressInfo).port,
    async stop() {
      const closed = once(server, "close");
      server.close();
      server.closeAllConnections();
      /* @info - an interrupted response closes, and is logged, slightly after the server does */
      await Promise.all([closed, ...openResponses]);
    },
  };
}
