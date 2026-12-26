import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { GatewayOptions, LocalModel, Target } from "@yeti/core";
import { parseDocument } from "yaml";
import * as z from "zod";
import { canRun, gatewayOptions, modelFile, parseBaseUrl, providerNames, providerTarget, readKey, type Env, type ServerSettings } from "./args.js";

const text = (example: string) => {
  const error = `must be text without spaces, such as ${example}`;
  /* @info - YAML joins a wrongly indented next line to a value, or uses it as the value, and that line can hold a key */
  return z.string({ error }).regex(/^(?!key[:=])[^\s\p{Cc}]+$/u, { error });
};
const settings = <T extends z.core.$ZodLooseShape>(example: string, shape: T) =>
  z.strictObject(shape, {
    error: (issue) => (issue.code === "invalid_type" ? `must hold settings, such as ${example}` : undefined),
  });

/* @info - a path can hold spaces, but not a joined next line that holds a key */
const path = (example: string) => {
  const error = `must be a path, such as ${example}`;
  return z.string({ error }).regex(/^(?!key[:=])(?!.* key[:=])[^\p{Cc}]+$/u, { error });
};

const CONTEXT = { error: "must be a whole number of at least 256" };
const TIMEOUT = { error: "must be a whole number of seconds from 1 to 3600" };
const PORT = { error: "must be a whole number from 0 to 65535" };
const MODELS = { error: "must list at least one model" };

const Model = settings("name: ollama/llama3.1", {
  /** The name apps use. */
  name: text("ollama/llama3.1"),
  /** The name the provider uses. The same as `name` when missing. */
  model: text("ollama/llama3.1").optional(),
  url: z
    .unknown()
    .transform((value, context) => {
      const url = typeof value === "string" && !/\s/.test(value) ? parseBaseUrl(value) : undefined;
      if (url) return url;
      context.addIssue("must be a plain http or https address, such as http://127.0.0.1:8081");
      return z.NEVER;
    })
    .optional(),
  /** `${NAME}`, read as NAME, so that a key never has to be in the file. Capitals only: errors show the name, and a
   * real key pasted between the brackets has small letters. */
  key: z
    .unknown()
    .transform((value, context) => {
      const name = typeof value === "string" ? value.match(/^\$\{([A-Z_][A-Z0-9_]*)\}$/)?.[1] : undefined;
      if (name && name !== "YETI_KEY") return name;
      context.addIssue(name ? "cannot be YETI_KEY, which is for your own apps" : "must be an environment variable in capitals, such as ${LAB_KEY}");
      return z.NEVER;
    })
    .optional(),
  /** A model file that Yeti runs. */
  file: path("models/qwen.gguf").optional(),
  /** Tokens of conversation, for a `file`. */
  context: z.int(CONTEXT).min(256, CONTEXT).optional(),
  /** Seconds to wait for the answer to start. */
  timeout: z.int(TIMEOUT).min(1, TIMEOUT).max(3600, TIMEOUT).optional(),
  /** The `name` of the model that answers when this one cannot. */
  fallback: text("cloud").optional(),
});

const Config = settings("models", {
  version: z.literal(1, { error: "must be 1" }).optional(),
  /* @info - null is what YAML gives for `server:` when every line under it is a comment */
  server: settings("port", {
    host: text("127.0.0.1").optional(),
    port: z.int(PORT).min(0, PORT).max(65535, PORT).optional(),
    ui: z.boolean({ error: "must be true or false" }).optional(),
  }).nullish(),
  /** The `llama-server` program, when it is not on the PATH. */
  llama: path("/opt/llama.cpp/llama-server").optional(),
  models: z.array(Model, MODELS).min(1, MODELS),
});

function parseYaml(source: string): unknown {
  /* @info - the package's own messages and warnings show parts of the file, which can hold a key */
  const document = parseDocument(source, { logLevel: "error" });
  const position = document.errors[0]?.linePos?.[0];
  const invalid = `${position ? `line ${position.line}` : "the file"} is not valid YAML. Check the spaces and quotes.`;
  if (document.errors.length > 0) throw new Error(invalid);
  try {
    return document.toJS() ?? {};
  } catch {
    throw new Error(invalid);
  }
}

function describe({ issues }: z.ZodError): string {
  /* @info - a typing mistake in a required field also makes that field missing, so the unknown name comes first */
  const issue = issues.find(({ code }) => code === "unrecognized_keys") ?? issues[0]!;
  const path = issue.path.map((part) => (typeof part === "number" ? `[${part}]` : `.${String(part)}`)).join("");
  const place = path.slice(1) || "the file";
  if (issue.code !== "unrecognized_keys") return `${place} ${issue.message}`;
  /* @info - with a missing space, as in `key:abc`, YAML reads the key as part of the field name */
  const field = issue.keys.find((name) => /^[A-Za-z_]{1,20}$/.test(name));
  if (place === "server" && field === "chat") return "server.chat is now server.ui";
  return field ? `${place} has an unknown field '${field}'` : `${place} has an unknown field. Check the spelling, and the space after each colon.`;
}

function readModels(source: string, folder: string, env: Env) {
  const result = Config.safeParse(parseYaml(source));
  if (!result.success) throw new Error(describe(result.error));

  const models = new Map<string, Target | LocalModel>();
  for (const [index, { name, model: written, url, key, file, context, timeout, fallback }] of result.data.models.entries()) {
    const place = `models[${index}]`;
    if (models.has(name)) throw new Error(`${place}.name '${name}' is already used`);
    if (file !== undefined) {
      if (written || url || key) throw new Error(`${place}.file cannot be combined with model, url or key`);
      try {
        models.set(name, { file: modelFile(resolve(folder, file)), context, timeout, fallback });
      } catch (error) {
        throw new Error(`${place}.file ${(error as Error).message}`);
      }
      continue;
    }
    if (context) throw new Error(`${place}.context is only for a model with a file. Remove it, or add a file.`);
    const model = written ?? name;
    if (key && !url) throw new Error(`${place}.key needs a url`);
    const apiKey = key && readKey(env, key);
    if (key && !apiKey) throw new Error(`${place}.key needs ${key} to be set, in the terminal or in a .env file next to it`);
    const target = url ? { baseUrl: url, model, apiKey } : providerTarget(model, env);
    if (!target) {
      const field = model === name ? "name" : "model";
      throw new Error(`${place}.${field} '${model}' must be ${providerNames()}, or have a url`);
    }
    if (typeof target === "string") throw new Error(`${place} needs ${target} to be set, in the terminal or in a .env file next to it`);
    models.set(name, { ...target, timeout, fallback });
  }
  for (const [index, { name, fallback }] of result.data.models.entries()) {
    const seen = new Set<string>();
    for (let next = fallback; next !== undefined && !seen.has(next); next = models.get(next)?.fallback) seen.add(next);
    if (fallback && !models.has(fallback)) {
      throw new Error(`models[${index}].fallback must be the name of another model in this file`);
    }
    if (seen.has(name)) throw new Error(`models[${index}].fallback leads back to the same model`);
  }
  const llama = result.data.llama && resolve(folder, result.data.llama);
  if (llama && !canRun(llama)) throw new Error("llama must be the path of the llama-server program");
  return { models, server: result.data.server, llama };
}

/** Reads the file. Settings given as flags win. */
export function readConfig(file: string, flags: ServerSettings, env: Env): GatewayOptions {
  let source: string;
  try {
    source = readFileSync(file, "utf8");
  } catch (error) {
    throw new Error(`Cannot read ${file} (${(error as NodeJS.ErrnoException).code}). Check the path.`);
  }
  let config: ReturnType<typeof readModels>;
  try {
    config = readModels(source, dirname(file), env);
  } catch (error) {
    throw new Error(`${file}: ${(error as Error).message}`);
  }
  const { host = config.server?.host, port = config.server?.port, ui = config.server?.ui } = flags;
  return gatewayOptions(config.models, { host, port, ui }, env, config.llama);
}
