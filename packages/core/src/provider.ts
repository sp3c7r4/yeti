import { connect } from "node:net";

const CONNECT_MS = 3000;

export interface Target {
  /** Ends in /v1. Empty while a local model server is down. */
  baseUrl: string;
  /** The provider's own name for the model. */
  model: string;
  apiKey?: string;
  /** The gateway name of the model that answers when this one cannot. Fallbacks must not form a circle. */
  fallback?: string;
  /** Seconds to wait for the answer to start. No limit when missing. */
  timeout?: number;
  /** Knows `stream_options.include_usage`. Other servers can refuse a field they do not know. */
  asksUsage?: boolean;
  /** Runs from a model file through llama.cpp. */
  local?: boolean;
}

/**
 * Whether the provider accepts a connection within 3 seconds. fetch has no such limit that works on both Bun and Node,
 * and waits for minutes when a machine is off. A busy provider still passes, because its system accepts the connection.
 */
export function reachable({ baseUrl }: Target, signal: AbortSignal): Promise<boolean> {
  const { protocol, hostname, port } = new URL(baseUrl);
  return new Promise((resolve) => {
    const socket = connect({
      host: hostname.replace(/^\[(.*)\]$/, "$1"),
      port: Number(port) || (protocol === "https:" ? 443 : 80),
    });
    const end = (result: boolean) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      socket.destroy();
      resolve(result);
    };
    const stop = () => end(false);
    const timer = setTimeout(stop, CONNECT_MS);
    signal.addEventListener("abort", stop);
    socket.on("error", stop);
    socket.on("connect", () => end(true));
    if (signal.aborted) stop();
  });
}

export function sendChat(target: Target, body: string, signal: AbortSignal): Promise<Response> {
  return fetch(`${target.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(target.apiKey && { authorization: `Bearer ${target.apiKey}` }),
    },
    body,
    /* @info - following a redirect could send the prompt to a server the user never chose */
    redirect: "manual",
    signal,
    /* @info - Bun would otherwise use HTTP_PROXY even for local servers, which exposes prompts and keys. Node ignores it. */
    proxy: false,
  } as RequestInit);
}
