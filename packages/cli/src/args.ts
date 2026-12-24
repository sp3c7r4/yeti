import { parseArgs } from "node:util";
import { isLoopback, type GatewayOptions, type Target } from "@yeti/core";

type Env = Record<string, string | undefined>;

export const USAGE = `Yeti is a lightweight edge gateway for LLMs: one OpenAI-compatible address for any model.

Usage:
  yeti --model <name> [options]

Examples:
  yeti --model ollama/llama3.1
  yeti --model ollama/llama3.1 --model openai/gpt-4o-mini
  yeti --model my-model --url http://127.0.0.1:8081

Options:
  --model <name>  ollama/<model>, openai/<model>, or any name with --url. Repeat for more models.
  --url <url>     Use another OpenAI-compatible server (one model only)
  --host <host>   Address to listen on (default 127.0.0.1). Other machines need YETI_KEY to be set.
  --port <port>   Port to listen on (default 8080)
  --chat          Also serve a page at /chat to test your models in the browser
  --help          Show this help
  --version       Show the version

Environment:
  OPENAI_API_KEY     Key for openai/ models
  YETI_KEY           Key your apps must send to use Yeti
  YETI_UPSTREAM_KEY  Key for the --url server, if it needs one`;

function readKey(env: Env, name: string): string | undefined {
  const key = env[name]?.trim() || undefined;
  if (key && !/^[\x21-\x7e]+$/.test(key)) {
    throw new Error(`${name} contains spaces or special characters, such as curly quotes. Copy the key again.`);
  }
  return key;
}

function parseFlags(argv: string[]) {
  try {
    return parseArgs({
      args: argv,
      options: {
        model: { type: "string", multiple: true },
        url: { type: "string" },
        host: { type: "string", default: "127.0.0.1" },
        port: { type: "string", default: "8080" },
        chat: { type: "boolean" },
        help: { type: "boolean" },
        version: { type: "boolean" },
      },
    }).values;
  } catch (error) {
    throw new Error(`${(error as Error).message.split("\n")[0]} Run 'yeti --help' for usage.`);
  }
}

function parseBaseUrl(value: string): string {
  const url = URL.parse(value);
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error("--url must be a plain http or https address, such as http://127.0.0.1:8081");
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, "").replace(/\/v1$/, "")}/v1`;
}

function parseTarget(name: string, env: Env): Target {
  const [, provider, model] = name.match(/^(ollama|openai)\/(.+)$/) ?? [];
  if (!provider || !model) {
    throw new Error(`Unknown model '${name}'. Use ollama/<model>, openai/<model>, or add --url.`);
  }
  if (provider === "ollama") return { baseUrl: "http://127.0.0.1:11434/v1", model };
  const apiKey = readKey(env, "OPENAI_API_KEY");
  if (!apiKey) throw new Error(`Set OPENAI_API_KEY to use '${name}'`);
  return { baseUrl: "https://api.openai.com/v1", model, apiKey };
}

export function parseCli(argv: string[], env: Env): "help" | "version" | GatewayOptions {
  const flags = parseFlags(argv);
  if (flags.help || argv.length === 0) return "help";
  if (flags.version) return "version";

  const names = flags.model ?? [];
  if (names.length === 0) throw new Error("Pass at least one --model, such as --model ollama/llama3.1");
  if (flags.url !== undefined && names.length > 1) throw new Error("--url works with exactly one --model");

  const models = new Map<string, Target>();
  for (const name of names) {
    if (models.has(name)) throw new Error(`--model '${name}' is given more than once`);
    models.set(
      name,
      flags.url === undefined
        ? parseTarget(name, env)
        : { baseUrl: parseBaseUrl(flags.url), model: name, apiKey: readKey(env, "YETI_UPSTREAM_KEY") },
    );
  }

  const port = Number(flags.port);
  if (!/^\d+$/.test(flags.port) || port > 65535) throw new Error("--port must be a number from 0 to 65535");

  const key = readKey(env, "YETI_KEY");
  const host = flags.host.replace(/^\[(.*)\]$/, "$1");
  if (!key && !isLoopback(host)) {
    throw new Error(`Set YETI_KEY to listen on '${host}', so that only your apps can use Yeti`);
  }
  return { models, host, port, key, chat: flags.chat };
}
