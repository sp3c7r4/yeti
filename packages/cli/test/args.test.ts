import { expect, test } from "vitest";
import { parseCli } from "../src/args.js";

const parse = (args: string, env = {}) => {
  const result = parseCli(args.split(" ").filter(Boolean), env);
  if (typeof result === "string") throw new Error(`expected options, got ${result}`);
  return result;
};

test("one Ollama model with defaults", () => {
  expect(parse("--model ollama/llama3.1")).toEqual({
    models: new Map([["ollama/llama3.1", { baseUrl: "http://127.0.0.1:11434/v1", model: "llama3.1" }]]),
    host: "127.0.0.1",
    port: 8080,
    key: undefined,
  });
});

test("several models, and OpenAI with its key", () => {
  const { models } = parse("--model ollama/a --model openai/gpt-4o-mini", { OPENAI_API_KEY: " fake-openai\n" });
  expect([...models.keys()]).toEqual(["ollama/a", "openai/gpt-4o-mini"]);
  expect(models.get("openai/gpt-4o-mini")).toEqual({
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    apiKey: "fake-openai",
  });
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

test("--chat turns the chat page on", () => {
  expect(parse("--model ollama/a --chat").chat).toBe(true);
  expect(parse("--model ollama/a").chat).toBeFalsy();
});

test("help and version", () => {
  expect(parseCli([], {})).toBe("help");
  expect(parseCli(["--help"], {})).toBe("help");
  expect(parseCli(["--version"], {})).toBe("version");
});

test.each([
  ["OPENAI_API_KEY", "--model openai/a"],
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
