import { accessSync, constants, readFileSync, statSync } from "node:fs";
import { basename, delimiter, dirname, isAbsolute, join, resolve } from "node:path";
import { parseArgs, parseEnv } from "node:util";
import { isLoopback, type GatewayOptions, type LocalModel, type Target } from "@yeti/core";
/* @info - import() here would add 15 MB to the program, because Bun then keeps parts Yeti never uses */
import { readConfig } from "./config.js";

export type Env = Record<string, string | undefined>;

export interface CliOptions extends GatewayOptions {
  /** Names of the keys that came from the .env file. */
  envKeys: string[];
  /** Why the .env file was not used. */
  envProblem?: string;
}

export interface ServerSettings {
  host?: string;
  port?: number;
  ui?: boolean;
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
                  Read models and settings from a YAML file. --host, --port and --ui override it.
  --host <host>   Address to listen on (default 127.0.0.1). Other machines need YETI_KEY to be set.
  --port <port>   Port to listen on (default 8080)
  --ui            Also serve the web UI: your models, their usage and a chat
  --help          Show this help
  --version       Show the version

Environment:
  OPENAI_API_KEY     Key for openai/ models
  ANTHROPIC_API_KEY  Key for anthropic/ models
  YETI_KEY           Key your apps must send to use Yeti
  YETI_UPSTREAM_KEY  Key for the --url server, if it needs one

Keys can also be in a file named .env, next to the config file or in the current folder.`;

/** The environment, and under it the keys of the folder's .env file. */
function withEnvFile(folder: string, env: Env) {
  const file = join(folder, ".env");
  const used = new Set<string>();
  let text = "";
  let problem: string | undefined;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code !== "ENOENT" && code !== "EISDIR") problem = `Cannot read ${file} (${code}), so its keys are not used.`;
  }
  const keys = { ...env };
  for (const [name, value] of Object.entries(parseEnv(text.replace(/^\uFEFF/, "")))) {
    /* @info - PATH decides which llama-server runs, and a file must not choose a program. Names of keys have capitals only. */
    if (name === "PATH" || !/^[A-Z_][A-Z0-9_]*$/.test(name) || env[name]?.trim() || !value?.trim()) continue;
    Object.defineProperty(keys, name, {
      get() {
        used.add(name);
        return value;
      },
    });
  }
  /* @info - read when the options are complete, because used fills while they are made */
  const origin = () => ({ envKeys: [...used], envProblem: problem });
  return { env: keys, origin };
}

/** Where the counts are kept. Undefined without a home folder. */
export function usageFile({ XDG_DATA_HOME: data = "", HOME: home = "" }: Env): string | undefined {
  /* @info - the XDG rules say to ignore a path that does not start at the root */
  if (isAbsolute(data)) return join(data, "yeti", "usage.db");
  return isAbsolute(home) ? join(home, ".local", "share", "yeti", "usage.db") : undefined;
}

export function readKey(env: Env, name: string): string | undefined {
  const key = env[name]?.trim() || undefined;
  if (key && !/^[\x21-\x7e]+$/.test(key)) {
    throw new Error(`${name} contains spaces or special characters, such as curly quotes. Copy the key again.`);
  }
  return key;
}

function parseFlags(argv: string[]) {
  if (argv.includes("--chat")) throw new Error("--chat is now --ui. The chat is part of the web UI.");
  try {
    return parseArgs({
      args: argv,
      options: {
        model: { type: "string", multiple: true },
        url: { type: "string" },
        config: { type: "string", short: "c" },
        host: { type: "string" },
        port: { type: "string" },
        ui: { type: "boolean" },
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

const PROVIDERS: { name: string; label: string; baseUrl: string; keyName?: string }[] = [
  { name: "ollama", label: "Ollama", baseUrl: "http://127.0.0.1:11434/v1" },
  { name: "openai", label: "OpenAI", baseUrl: "https://api.openai.com/v1", keyName: "OPENAI_API_KEY" },
  /* @info - Anthropic's OpenAI-compatible address, so requests need no translation. It has no prompt caching. */
  { name: "anthropic", label: "Anthropic", baseUrl: "https://api.anthropic.com/v1", keyName: "ANTHROPIC_API_KEY" },
];

/** For error messages: `ollama/<model>, openai/<model>, ...` */
export const providerNames = () => PROVIDERS.map(({ name }) => `${name}/<model>`).join(", ");

/** Where a model runs, and its name there. */
export function behind(target: Target | LocalModel): [place: string, realName: string] {
  if ("file" in target) return ["This machine", basename(target.file)];
  const provider = PROVIDERS.find(({ baseUrl }) => baseUrl === target.baseUrl);
  return [provider?.label ?? new URL(target.baseUrl).host, target.model];
}

/** Undefined when the name has no known provider, and the name of the variable when its key is not set. */
export function providerTarget(name: string, env: Env): Target | string | undefined {
  const [, prefix, model] = name.match(/^([^/]+)\/(.+)$/) ?? [];
  const provider = PROVIDERS.find((provider) => provider.name === prefix);
  if (!provider || !model) return;
  const { baseUrl, keyName } = provider;
  if (!keyName) return { baseUrl, asksUsage: true, model };
  const apiKey = readKey(env, keyName);
  return apiKey ? { baseUrl, asksUsage: true, model, apiKey } : keyName;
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
  if (typeof target === "string") throw new Error(`Set ${target} to use '${name}', in the terminal or in a .env file`);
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
  return { models, host, port: server.port ?? 8080, key, ui: server.ui, llama: local ? (llama ?? findLlama(env)) : undefined };
}

export function parseCli(argv: string[], terminal: Env): "help" | "version" | CliOptions {
  const flags = parseFlags(argv);
  if (flags.help || argv.length === 0) return "help";
  if (flags.version) return "version";

  const { env, origin } = withEnvFile(flags.config === undefined ? process.cwd() : dirname(flags.config), terminal);
  const names = flags.model ?? [];
  const server = () => ({ host: flags.host, port: flags.port === undefined ? undefined : parsePort(flags.port), ui: flags.ui });
  if (flags.config !== undefined) {
    if (names.length > 0 || flags.url !== undefined) {
      throw new Error("--config cannot be combined with --model or --url. Put the models in the file.");
    }
    return { ...readConfig(flags.config, server(), env), ...origin() };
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
  return { ...gatewayOptions(models, server(), env), ...origin() };
}
