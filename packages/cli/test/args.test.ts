import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { parseCli, usageFile } from "../src/args.js";

const parse = (args: string, env = {}) => {
  const result = parseCli(args.split(" ").filter(Boolean), env);
  if (typeof result === "string") throw new Error(`expected options, got ${result}`);
  return result;
};

test("one Ollama model with defaults", () => {
  expect(parse("--model ollama/llama3.1")).toEqual({
    models: new Map([["ollama/llama3.1", { baseUrl: "http://127.0.0.1:11434/v1", asksUsage: true, model: "llama3.1" }]]),
    host: "127.0.0.1",
    port: 8080,
    key: undefined,
    envKeys: [],
  });
});

test("several models, and OpenAI with its key", () => {
  const { models } = parse("--model ollama/a --model openai/gpt-4o-mini", { OPENAI_API_KEY: " fake-openai\n" });
  expect([...models.keys()]).toEqual(["ollama/a", "openai/gpt-4o-mini"]);
  expect(models.get("openai/gpt-4o-mini")).toEqual({
    baseUrl: "https://api.openai.com/v1",
    asksUsage: true,
    model: "gpt-4o-mini",
    apiKey: "fake-openai",
  });
});

test("OpenAI and Anthropic each get only their own key", () => {
  const { models } = parse("--model openai/a --model anthropic/claude-opus-5-6", {
    OPENAI_API_KEY: "fake-openai",
    ANTHROPIC_API_KEY: " fake-anthropic\n",
  });
  expect([...models.values()]).toEqual([
    { baseUrl: "https://api.openai.com/v1", asksUsage: true, model: "a", apiKey: "fake-openai" },
    { baseUrl: "https://api.anthropic.com/v1", asksUsage: true, model: "claude-opus-5-6", apiKey: "fake-anthropic" },
  ]);
});

test("a model name can contain slashes", () => {
  for (const model of ["hf.co/user/model", "hf.co/user/model.gguf"]) {
    expect(parse(`--model ollama/${model}`).models.get(`ollama/${model}`)).toMatchObject({ model });
  }
});

test("names what is missing", () => {
  const openai = { OPENAI_API_KEY: "fake-openai" };
  expect(() => parse("--model anthropic/claude-opus-5-6", openai)).toThrow(/^Set ANTHROPIC_API_KEY to use 'anthropic\/claude-opus-5-6', in the terminal or in a \.env file$/);
  expect(() => parse("--model openai/a", { ANTHROPIC_API_KEY: "fake-anthropic" })).toThrow(/^Set OPENAI_API_KEY to use 'openai\/a', in the terminal or in a \.env file$/);
  expect(() => parse("--model x")).toThrow(/^Unknown model 'x'\. Use ollama\/<model>, openai\/<model>, anthropic\/<model>, or add --url\.$/);
});

test("--url wins over the anthropic/ prefix, and gets no Anthropic key", () => {
  const { models } = parse("--model anthropic/x --url http://pi", { ANTHROPIC_API_KEY: "fake-anthropic" });
  expect(models.get("anthropic/x")).toEqual({ baseUrl: "http://pi/v1", model: "anthropic/x", apiKey: undefined });
});

test.each(["http://pi:8081", "http://pi:8081/", "http://pi:8081/v1", "http://pi:8081/v1/"])("--url %s", (url) => {
  expect(parse(`--model openai/x --url ${url}`, { OPENAI_API_KEY: "fake-openai" }).models.get("openai/x")).toEqual({
    baseUrl: "http://pi:8081/v1",
    model: "openai/x",
    apiKey: undefined,
  });
});

test("--url keeps a path prefix and uses YETI_UPSTREAM_KEY", () => {
  const { models } = parse("--model m --url https://host.example/api", { YETI_UPSTREAM_KEY: "fake-upstream" });
  expect(models.get("m")).toMatchObject({ baseUrl: "https://host.example/api/v1", apiKey: "fake-upstream" });
});

test("host, port and gateway key", () => {
  expect(parse("--model ollama/a --host 0.0.0.0 --port 9000", { YETI_KEY: "fake-key" })).toMatchObject({
    host: "0.0.0.0",
    port: 9000,
    key: "fake-key",
  });
  expect(parse("--model ollama/a --host ::1").host).toBe("::1");
  expect(parse("--model ollama/a --host [::1]").host).toBe("::1");
});

test("--ui turns the web UI on, and --chat says so", () => {
  expect(parse("--model ollama/a --ui").ui).toBe(true);
  expect(parse("--model ollama/a").ui).toBeUndefined();
  expect(() => parse("--model ollama/a --chat")).toThrow(new Error("--chat is now --ui. The chat is part of the web UI."));
});

test("help and version", () => {
  expect(parseCli([], {})).toBe("help");
  expect(parseCli(["--help"], {})).toBe("help");
  expect(parseCli(["--version"], {})).toBe("version");
});

test.each([
  ["OPENAI_API_KEY", "--model openai/a"],
  ["ANTHROPIC_API_KEY", "--model anthropic/a"],
  ["YETI_UPSTREAM_KEY", "--model a --url http://pi"],
  ["YETI_KEY", "--model ollama/a"],
])("rejects an unusable %s without showing it", (name, args) => {
  for (const value of ["\u201chunter2\u201d", "hun\nter2"]) {
    expect(() => parse(args, { [name]: value })).toThrow(new RegExp(`^${name} (?!.*ter2)`));
  }
});

test.each([
  ["--port 9000", "--model"],
  ["--model ollama/a --model ollama/a", "ollama/a"],
  ["--model llama3.1", "llama3.1"],
  ["--model ollama/", "ollama/"],
  ["--model anthropic/", "Unknown model 'anthropic/'"],
  ["--model constructor/a", "constructor/a"],
  ["--model", "--model"],
  ["--model --port 9000", "--model"],
  ["--model ollama/a --nope", "--nope"],
  ["--model ollama/a extra", "extra"],
  ["--model ollama/a --port 99999", "--port"],
  ["--model ollama/a --port abc", "--port"],
  ["--model m --url nope", "--url"],
  ["--model m --url ftp://pi", "--url"],
  ["--model m --url http://user:hunter2@pi", "--url"],
  ["--model m --url http://pi/?a=b", "--url"],
  ["--model a --model b --url http://pi", "--url"],
  ["--model openai/gpt-4o-mini", "OPENAI_API_KEY"],
  ["--model ollama/a --host 0.0.0.0", "YETI_KEY"],
])("rejects: %s", (args, named) => {
  let message = "";
  try {
    parse(args, { YETI_KEY: " " });
  } catch (error) {
    message = (error as Error).message;
  }
  expect(message).toContain(named);
  expect(message).not.toContain("\n");
  expect(message).not.toContain("hunter2");
});

const folder = mkdtempSync(join(tmpdir(), "yeti-args-"));
afterAll(() => rmSync(folder, { recursive: true }));
const llama = join(folder, "llama-server");
writeFileSync(llama, "");
chmodSync(llama, 0o755);
for (const name of ["qwen.gguf", "a;b.gguf"]) writeFileSync(join(folder, name), "");
mkdirSync(join(folder, "folder.gguf"));
const NOT_INSTALLED = "Running a model file needs llama-server from llama.cpp. Install it, or set 'llama' in the config file.";

test("a model file is named after itself, and llama-server is found on the PATH", () => {
  const { models, llama: found } = parse(`--model ${folder}/qwen.gguf --model ollama/a`, { PATH: `/nope:${folder}` });
  expect([...models]).toEqual([
    ["qwen", { file: `${folder}/qwen.gguf` }],
    ["ollama/a", { baseUrl: "http://127.0.0.1:11434/v1", asksUsage: true, model: "a" }],
  ]);
  expect(found).toBe(llama);
});

test("llama-server is not needed without a model file, or with --url", () => {
  expect(parse("--model ollama/a").llama).toBeUndefined();
  expect(parse("--model x.gguf --url http://pi").models.get("x.gguf")).toMatchObject({ baseUrl: "http://pi/v1", model: "x.gguf" });
});

test.each([
  ["nope.gguf", `The model file '${folder}/nope.gguf' cannot be read (ENOENT). Check the path.`],
  ["folder.gguf", `The model file '${folder}/folder.gguf' must be a file`],
  ["a;b.gguf", `The model file '${folder}/a;b.gguf' cannot contain ; or # or line breaks, or end in a space. Rename the file.`],
  ["a\nb.gguf", `The model file '${folder}/a?b.gguf' cannot contain ; or # or line breaks, or end in a space. Rename the file.`],
  ["qwen.gguf", NOT_INSTALLED],
])("refuses the model file %s", (name, message) => {
  expect(() => parse(`--model ${folder}/${name}`, { PATH: "/nope" })).toThrow(new Error(message));
});

test("refuses two model files with one name, and a file without a name", () => {
  expect(() => parse(`--model ${folder}/qwen.gguf --model ${folder}/../${folder.split("/").at(-1)}/qwen.gguf`)).toThrow(
    new Error("More than one model file would be named 'qwen'. Name them yourself in a config file."),
  );
  expect(() => parse("--model .gguf")).toThrow(/^Unknown model '.gguf'/);
});

test.each([
  [{ HOME: "/home/me" }, "/home/me/.local/share/yeti/usage.db"],
  [{ HOME: "/home/me", XDG_DATA_HOME: "/data" }, "/data/yeti/usage.db"],
  [{ HOME: "/home/me", XDG_DATA_HOME: "data" }, "/home/me/.local/share/yeti/usage.db"],
  [{ HOME: "/home/me", XDG_DATA_HOME: "" }, "/home/me/.local/share/yeti/usage.db"],
  [{ HOME: "" }, undefined],
  [{}, undefined],
])("keeps the counts of %j in %s", (env, file) => {
  expect(usageFile(env)).toBe(file);
});
