import { parseArgs } from "node:util";
import { isLoopback, type GatewayOptions, type Target } from "@yeti/core";
/* @info - import() here would add 15 MB to the program, because Bun then keeps parts Yeti never uses */
import { readConfig } from "./config.js";

export type Env = Record<string, string | undefined>;

export interface ServerSettings {
  host?: string;
  port?: number;
  chat?: boolean;
}

export const USAGE = `Yeti is a lightweight edge gateway for LLMs: one OpenAI-compatible address for any model.

Usage:
  yeti --model <name> [options]
  yeti --config <file> [options]

Examples:
  yeti --model ollama/llama3.1
  yeti --model ollama/llama3.1 --model openai/gpt-4o-mini
  yeti --model my-model --url http://127.0.0.1:8081
  yeti --config yeti.yaml

Options:
  --model <name>  ollama/<model>, openai/<model>, or any name with --url. Repeat for more models.
  --url <url>     Use another OpenAI-compatible server (one model only)
  -c, --config <file>
                  Read models and settings from a YAML file. --host, --port and --chat override it.
  --host <host>   Address to listen on (default 127.0.0.1). Other machines need YETI_KEY to be set.
  --port <port>   Port to listen on (default 8080)
  --chat          Also serve a page at /chat to test your models in the browser
  --help          Show this help
  --version       Show the version

Environment:
  OPENAI_API_KEY     Key for openai/ models
  YETI_KEY           Key your apps must send to use Yeti
  YETI_UPSTREAM_KEY  Key for the --url server, if it needs one`;

export function readKey(env: Env, name: string): string | undefined {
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
        config: { type: "string", short: "c" },
        host: { type: "string" },
        port: { type: "string" },
        chat: { type: "boolean" },
        help: { type: "boolean" },
        version: { type: "boolean" },
      },
    }).values;
  } catch (error) {
    throw new Error(`${(error as Error).message.split("\n")[0]} Run 'yeti --help' for usage.`);
  }
}

/** Undefined when the address is not a plain http or https one. */
export function parseBaseUrl(value: string): string | undefined {
  const url = URL.parse(value);
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password || url.search || url.hash) return;
  return `${url.origin}${url.pathname.replace(/\/+$/, "").replace(/\/v1$/, "")}/v1`;
}

const OLLAMA = "http://127.0.0.1:11434/v1";
const OPENAI = "https://api.openai.com/v1";

/** What a model name stands for, or undefined when the name already says it. */
export function behind(name: string, { baseUrl, model }: Target): string | undefined {
  const provider = baseUrl === OLLAMA ? "ollama" : baseUrl === OPENAI ? "openai" : undefined;
  if (provider) return name === `${provider}/${model}` ? undefined : `${provider}/${model}`;
  const { host } = new URL(baseUrl);
  return name === model ? host : `${model} at ${host}`;
}

/** Undefined when the name has no known provider. */
export function providerTarget(name: string, env: Env): Target | "no key" | undefined {
  const [, provider, model] = name.match(/^(ollama|openai)\/(.+)$/) ?? [];
  if (!provider || !model) return;
  if (provider === "ollama") return { baseUrl: OLLAMA, model };
  const apiKey = readKey(env, "OPENAI_API_KEY");
  return apiKey ? { baseUrl: OPENAI, model, apiKey } : "no key";
}

function flagTarget(name: string, url: string | undefined, env: Env): Target {
  if (url !== undefined) {
    const baseUrl = parseBaseUrl(url);
    if (!baseUrl) throw new Error("--url must be a plain http or https address, such as http://127.0.0.1:8081");
    return { baseUrl, model: name, apiKey: readKey(env, "YETI_UPSTREAM_KEY") };
  }
  const target = providerTarget(name, env);
  if (!target) throw new Error(`Unknown model '${name}'. Use ollama/<model>, openai/<model>, or add --url.`);
  if (target === "no key") throw new Error(`Set OPENAI_API_KEY to use '${name}'`);
  return target;
}

function parsePort(value: string): number {
  const port = Number(value);
  if (!/^\d+$/.test(value) || port > 65535) throw new Error("--port must be a number from 0 to 65535");
  return port;
}

/** The last step for flags and config file alike, so neither can open Yeti to a network without a key. */
export function gatewayOptions(models: GatewayOptions["models"], server: ServerSettings, env: Env): GatewayOptions {
  const key = readKey(env, "YETI_KEY");
  const host = (server.host ?? "127.0.0.1").replace(/^\[(.*)\]$/, "$1");
  if (!key && !isLoopback(host)) {
    throw new Error(`Set YETI_KEY to listen on '${host}', so that only your apps can use Yeti`);
  }
  return { models, host, port: server.port ?? 8080, key, chat: server.chat };
}

export function parseCli(argv: string[], env: Env): "help" | "version" | GatewayOptions {
  const flags = parseFlags(argv);
  if (flags.help || argv.length === 0) return "help";
  if (flags.version) return "version";

  const names = flags.model ?? [];
  const server = () => ({ host: flags.host, port: flags.port === undefined ? undefined : parsePort(flags.port), chat: flags.chat });
  if (flags.config !== undefined) {
    if (names.length > 0 || flags.url !== undefined) {
      throw new Error("--config cannot be combined with --model or --url. Put the models in the file.");
    }
    return readConfig(flags.config, server(), env);
  }
  if (names.length === 0) throw new Error("Pass at least one --model, such as --model ollama/llama3.1, or a --config file");
  if (flags.url !== undefined && names.length > 1) throw new Error("--url works with exactly one --model");

  const models = new Map<string, Target>();
  for (const name of names) {
    if (models.has(name)) throw new Error(`--model '${name}' is given more than once`);
    models.set(name, flagTarget(name, flags.url, env));
  }
  return gatewayOptions(models, server(), env);
}
