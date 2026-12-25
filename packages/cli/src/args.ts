import { accessSync, constants, statSync } from "node:fs";
import { basename, delimiter, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { isLoopback, type GatewayOptions, type LocalModel, type Target } from "@yeti/core";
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
  yeti --model anthropic/claude-opus-5-6
  yeti --model ./qwen.gguf
  yeti --model my-model --url http://127.0.0.1:8081
  yeti --config yeti.yaml

Options:
  --model <name>  ollama/<model>, openai/<model>, anthropic/<model>, a .gguf model file, or any name
                  with --url. Repeat for more models. Model files need llama-server from llama.cpp.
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
  ANTHROPIC_API_KEY  Key for anthropic/ models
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

const PROVIDERS: { name: string; baseUrl: string; keyName?: string }[] = [
  { name: "ollama", baseUrl: "http://127.0.0.1:11434/v1" },
  { name: "openai", baseUrl: "https://api.openai.com/v1", keyName: "OPENAI_API_KEY" },
  /* @info - Anthropic's OpenAI-compatible address, so requests need no translation. It has no prompt caching. */
  { name: "anthropic", baseUrl: "https://api.anthropic.com/v1", keyName: "ANTHROPIC_API_KEY" },
];

/** For error messages: `ollama/<model>, openai/<model>, ...` */
export const providerNames = () => PROVIDERS.map(({ name }) => `${name}/<model>`).join(", ");

/** What a model name stands for, or undefined when the name already says it. */
export function behind(name: string, target: Target | LocalModel): string | undefined {
  if ("file" in target) return `${basename(target.file)}, on this machine`;
  const { baseUrl, model } = target;
  const provider = PROVIDERS.find((provider) => provider.baseUrl === baseUrl)?.name;
  if (provider) return name === `${provider}/${model}` ? undefined : `${provider}/${model}`;
  const { host } = new URL(baseUrl);
  return name === model ? host : `${model} at ${host}`;
}

/** Undefined when the name has no known provider, and the name of the variable when its key is not set. */
export function providerTarget(name: string, env: Env): Target | string | undefined {
  const [, prefix, model] = name.match(/^([^/]+)\/(.+)$/) ?? [];
  const provider = PROVIDERS.find((provider) => provider.name === prefix);
  if (!provider || !model) return;
  const { baseUrl, keyName } = provider;
  if (!keyName) return { baseUrl, model };
  const apiKey = readKey(env, keyName);
  return apiKey ? { baseUrl, model, apiKey } : keyName;
}

/** The full path of a model file. */
export function modelFile(path: string): string {
  const file = resolve(path);
  if (/[;#\p{Cc}]|\s$/u.test(file)) throw new Error("cannot contain ; or # or line breaks, or end in a space. Rename the file.");
  try {
    accessSync(file, constants.R_OK);
    if (statSync(file).isFile()) return file;
  } catch (error) {
    throw new Error(`cannot be read (${(error as NodeJS.ErrnoException).code}). Check the path.`);
  }
  throw new Error("must be a file");
}

export function canRun(program: string): boolean {
  try {
    accessSync(program, constants.X_OK);
    return statSync(program).isFile();
  } catch {
    return false;
  }
}

/** The program that runs model files: the first on the PATH. */
function findLlama(env: Env): string {
  const places = (env.PATH ?? "").split(delimiter).filter(Boolean).map((folder) => join(folder, "llama-server"));
  const found = places.find(canRun);
  if (found) return found;
  throw new Error("Running a model file needs llama-server from llama.cpp. Install it, or set 'llama' in the config file.");
}

function flagTarget(name: string, url: string | undefined, env: Env): [string, Target | LocalModel] {
  if (url !== undefined) {
    const baseUrl = parseBaseUrl(url);
    if (!baseUrl) throw new Error("--url must be a plain http or https address, such as http://127.0.0.1:8081");
    return [name, { baseUrl, model: name, apiKey: readKey(env, "YETI_UPSTREAM_KEY") }];
  }
  const target = providerTarget(name, env);
  if (!target && /[^/]\.gguf$/.test(name)) {
    try {
      return [basename(name, ".gguf"), { file: modelFile(name) }];
    } catch (error) {
      throw new Error(`The model file '${name.replace(/\p{Cc}/gu, "?")}' ${(error as Error).message}`);
    }
  }
  if (!target) throw new Error(`Unknown model '${name}'. Use ${providerNames()}, or add --url.`);
  if (typeof target === "string") throw new Error(`Set ${target} to use '${name}'`);
  return [name, target];
}

function parsePort(value: string): number {
  const port = Number(value);
  if (!/^\d+$/.test(value) || port > 65535) throw new Error("--port must be a number from 0 to 65535");
  return port;
}

/** The last step for flags and config file alike, so neither can open Yeti to a network without a key. */
export function gatewayOptions(models: GatewayOptions["models"], server: ServerSettings, env: Env, llama?: string): GatewayOptions {
  const key = readKey(env, "YETI_KEY");
  const host = (server.host ?? "127.0.0.1").replace(/^\[(.*)\]$/, "$1");
  if (!key && !isLoopback(host)) {
    throw new Error(`Set YETI_KEY to listen on '${host}', so that only your apps can use Yeti`);
  }
  const local = [...models.values()].some((model) => "file" in model);
  return { models, host, port: server.port ?? 8080, key, chat: server.chat, llama: local ? (llama ?? findLlama(env)) : undefined };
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

  const models = new Map<string, Target | LocalModel>();
  for (const flag of names) {
    const [name, target] = flagTarget(flag, flags.url, env);
    if (models.has(name) && "file" in target) {
      throw new Error(`More than one model file would be named '${name}'. Name them yourself in a config file.`);
    }
    if (models.has(name)) throw new Error(`--model '${name}' is given more than once`);
    models.set(name, target);
  }
  return gatewayOptions(models, server(), env);
}
