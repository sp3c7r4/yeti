import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, test } from "vitest";
import { parseCli } from "../src/args.js";

let folder: string;
beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), "yeti-config-"));
  mkdirSync(join(folder, "models"));
  for (const name of ["models/qwen.gguf", "a b.gguf", "a#b.gguf", "llama-server", "plain"]) writeFileSync(join(folder, name), "");
  chmodSync(join(folder, "llama-server"), 0o755);
});
afterAll(() => rmSync(folder, { recursive: true }));

async function load(yaml: string, env = {}, flags: string[] = []) {
  const file = join(folder, "yeti.yaml");
  writeFileSync(file, yaml);
  const result = parseCli(["--config", file, ...flags], env);
  if (typeof result === "string") throw new Error(`expected options, got ${result}`);
  return result;
}

async function failure(yaml: string, env = {}, flags: string[] = []) {
  const { message } = await load(yaml, env, flags).then(
    () => new Error("it started"),
    (error: Error) => error,
  );
  expect(message).not.toContain("\n");
  expect(message).not.toContain("hunter2");
  return message.replace(`${folder}/`, "");
}

const ONE = "models:\n  - name: ollama/a\n";
/** Models as "name: fallback". */
const chain = (...pairs: string[]) =>
  `models:\n${pairs.map((pair) => {
    const [name, fallback] = pair.split(/: ?/);
    return `  - {name: ${name}, url: "http://pi"${fallback ? `, fallback: ${fallback}` : ""}}\n`;
  }).join("")}`;
/** One custom server with the given extra line. */
const lab = (line: string) => `models:\n  - name: lab\n    ${line}\n`;

const FULL = {
  envKeys: [],
  models: new Map([
    ["ollama/llama3.1", { baseUrl: "http://127.0.0.1:11434/v1", asksUsage: true, model: "llama3.1" }],
    ["fast", { baseUrl: "https://api.openai.com/v1", asksUsage: true, model: "gpt-4o-mini", apiKey: "fake-openai" }],
    ["claude", { baseUrl: "https://api.anthropic.com/v1", asksUsage: true, model: "claude-opus-5-6", apiKey: "fake-anthropic" }],
    ["lab", { baseUrl: "http://192.168.1.20:8081/v1", model: "my-model", apiKey: "fake-lab", fallback: "ollama/llama3.1" }],
  ]),
  host: "127.0.0.1",
  port: 8080,
  key: undefined,
  ui: true,
};
const KEYS = { OPENAI_API_KEY: "fake-openai", ANTHROPIC_API_KEY: "fake-anthropic", LAB_KEY: "fake-lab", YETI_UPSTREAM_KEY: "fake-upstream" };
const example = readFileSync(fileURLToPath(new URL("../../../examples/yeti.yaml", import.meta.url)), "utf8");

test("the example works as it is, and with its commented models turned on", async () => {
  expect(await load(example)).toEqual({ ...FULL, models: new Map([...FULL.models].slice(0, 1)) });
  const all = example.replace(/^  # (?=- |  )/gm, "  ");
  expect(await load(all, KEYS)).toEqual(FULL);
});

test("the local models example works", async () => {
  const text = readFileSync(fileURLToPath(new URL("../../../examples/local-models.yaml", import.meta.url)), "utf8");
  writeFileSync(join(folder, "models/qwen2.5-0.5b.gguf"), "");
  const { models, llama } = await load(text, { PATH: folder });
  expect(models.get("qwen")).toEqual({ file: `${folder}/models/qwen2.5-0.5b.gguf`, context: 8192, timeout: 60, fallback: "ollama/llama3.1" });
  expect(llama).toBe(`${folder}/llama-server`);
  expect((await load(text.replace("# llama: /opt/llama.cpp/", "llama: "))).llama).toBe(`${folder}/llama-server`);
});

test("model files are found from the folder of the config file", async () => {
  const yaml = `llama: llama-server
models:
  - {name: qwen, file: models/qwen.gguf, context: 8192, timeout: 60, fallback: ollama/a}
  - {name: b, file: a b.gguf}
  - {name: ollama/a}
`;
  const { models, llama } = await load(yaml);
  expect([...models]).toEqual([
    ["qwen", { file: `${folder}/models/qwen.gguf`, context: 8192, timeout: 60, fallback: "ollama/a" }],
    ["b", { file: `${folder}/a b.gguf` }],
    ["ollama/a", { baseUrl: "http://127.0.0.1:11434/v1", asksUsage: true, model: "a" }],
  ]);
  expect(llama).toBe(`${folder}/llama-server`);
  expect((await load(yaml.replace(/^llama.*\n/, ""), { PATH: folder })).llama).toBe(`${folder}/llama-server`);
});

test("any model can have a time limit", async () => {
  const { models } = await load("models:\n  - {name: ollama/a, timeout: 1}\n  - {name: b, url: http://pi, timeout: 3600}\n  - {name: ollama/c}\n");
  expect([...models.values()].map(({ timeout }) => timeout)).toEqual([1, 3600, undefined]);
});

test("models can fall back to each other in a row, in any order", async () => {
  const { models } = await load(chain("a: b", "b: c", "c: ollama/d", "ollama/d:"));
  expect([...models.values()].map(({ fallback }) => fallback)).toEqual(["b", "c", "ollama/d", undefined]);
});

test("defaults", async () => {
  for (const yaml of [ONE, `server:\n${ONE}`]) {
    expect(await load(yaml)).toMatchObject({ host: "127.0.0.1", port: 8080 });
    expect((await load(yaml)).ui).toBeFalsy();
  }
});

test("a server without a key gets none from the environment", async () => {
  expect((await load(lab("url: http://pi"), KEYS)).models.get("lab")).toEqual({
    baseUrl: "http://pi/v1",
    model: "lab",
    apiKey: undefined,
  });
});

test.each(["openai/x", "anthropic/x"])("a url wins over the prefix of %s, and gets no provider key", async (name) => {
  expect((await load(`models:\n  - name: ${name}\n    url: http://pi\n`, KEYS)).models.get(name)).toEqual({
    baseUrl: "http://pi/v1",
    model: name,
    apiKey: undefined,
  });
});

test("flags override the file", async () => {
  const yaml = `server:\n  host: 0.0.0.0\n  port: 9000\n  ui: false\n${ONE}`;
  expect(await load(yaml, { YETI_KEY: "fake-key" })).toMatchObject({ host: "0.0.0.0", port: 9000, key: "fake-key" });
  const flags = ["--host", "127.0.0.1", "--port", "9001", "--ui"];
  expect(await load(yaml, {}, flags)).toMatchObject({ host: "127.0.0.1", port: 9001, ui: true });
});

test("needs YETI_KEY to listen on a network", async () => {
  expect(await failure(`server:\n  host: 0.0.0.0\n${ONE}`, { YETI_KEY: " " })).toContain("YETI_KEY");
  expect(await failure(ONE, {}, ["--host", "0.0.0.0"])).toContain("YETI_KEY");
});

test("says when llama-server is not installed", async () => {
  expect(await failure(file("models/qwen.gguf"), { PATH: "/nope" })).toBe(
    "Running a model file needs llama-server from llama.cpp. Install it, or set 'llama' in the config file.",
  );
});

test.each([["--model", "ollama/b"], ["--url", "http://pi"]])("refuses %s with a config file", async (...flags) => {
  expect(await failure(ONE, {}, flags)).toContain("--config cannot be combined with --model or --url");
});

test("names a file it cannot read", () => {
  expect(() => parseCli(["-c", "missing.yaml"], {})).toThrow("Cannot read missing.yaml (ENOENT). Check the path.");
  expect(() => parseCli(["-c", folder], {})).toThrow("(EISDIR)");
});

const file = (line: string) => `models:\n  - name: qwen\n    file: ${line}\n`;
const FILE = "models[0].file must be a path, such as models/qwen.gguf";
const CONTEXT = "models[0].context must be a whole number of at least 256";
const NAME = "models[0].name must be text without spaces, such as ollama/llama3.1";
const HOST = "server.host must be text without spaces, such as 127.0.0.1";
const FIELD = "has an unknown field. Check the spelling, and the space after each colon.";
const KEY = "models[0].key must be an environment variable in capitals, such as ${LAB_KEY}";
const URL_RULE = "models[0].url must be a plain http or https address, such as http://127.0.0.1:8081";
const PORT = "server.port must be a whole number from 0 to 65535";
const NO_MODELS = "models must list at least one model";

test.each([
  ["", NO_MODELS],
  ["models:\n", NO_MODELS],
  ["models: []\n", NO_MODELS],
  ["hello\n", "the file must hold settings, such as models"],
  ["- name: a\n", "the file must hold settings, such as models"],
  [`version: 2\n${ONE}`, "version must be 1"],
  [`modles: 1\n${ONE}`, "the file has an unknown field 'modles'"],
  [`server: 8080\n${ONE}`, "server must hold settings, such as port"],
  [`server:\n  prot: 1\n${ONE}`, "server has an unknown field 'prot'"],
  /* A key next to a small mistake, such as a missing space, must not be shown or sent. */
  [`"a\\e[2J\\nb": 1\n${ONE}`, `the file ${FIELD}`],
  ["models:\n  - {name: lab, url: 'http://pi', key:hunter2}\n", `models[0] ${FIELD}`],
  [lab("key=sk-hunter2: x"), `models[0] ${FIELD}`],
  [lab("  key:hunter2\n    url: http://pi"), NAME],
  [lab("model: my-model\n      key:hunter2\n    url: http://pi"), "models[0].model must be text without spaces, such as ollama/llama3.1"],
  ...["key:hunter2", "key=hunter2"].map((line) => [`models:\n  - name:\n      ${line}\n    url: http://pi\n`, NAME]),
  [lab("url: http://pi/v1\n      key:hunter2"), URL_RULE],
  [`server:\n  host: 127.0.0.1\n    key:hunter2\n${ONE}`, HOST],
  [`server:\n  host: 1\n${ONE}`, HOST],
  [`server:\n  host: ""\n${ONE}`, HOST],
  [`server:\n  ui: yes\n${ONE}`, "server.ui must be true or false"],
  [`server:\n  chat: true\n${ONE}`, "server.chat is now server.ui"],
  ...["-1", "65536", "80.5", '"8080"', ""].map((port) => [`server:\n  port: ${port}\n${ONE}`, PORT]),
  ["models:\n  - ollama/a\n", "models[0] must hold settings, such as name: ollama/llama3.1"],
  ["models:\n  - modle: x\n", "models[0] has an unknown field 'modle'"],
  ["models:\n  - model: ollama/a\n", NAME],
  ["models:\n  - name: 4\n", NAME],
  ['models:\n  - name: ""\n', NAME],
  [`${ONE}    model: 4\n`, "models[0].model must be text without spaces, such as ollama/llama3.1"],
  ...["0", "-1", "1.5", "3601", '"60"', ""].map((value) => [
    `${ONE}    timeout: ${value}\n`,
    "models[0].timeout must be a whole number of seconds from 1 to 3600",
  ]),
  [chain("a: nope"), "models[0].fallback must be the name of another model in this file"],
  [chain("a: a"), "models[0].fallback leads back to the same model"],
  [chain("a: b", "b: c", "c: b"), "models[1].fallback leads back to the same model"],
  [`${ONE}    fallback: 4\n`, "models[0].fallback must be text without spaces, such as cloud"],
  [`${ONE}  - name: ollama/a\n`, "models[1].name 'ollama/a' is already used"],
  ["models:\n  - name: llama3.1\n", "models[0].name 'llama3.1' must be ollama/<model>, openai/<model>, anthropic/<model>, or have a url"],
  ["models:\n  - name: a\n    model: b\n", "models[0].model 'b' must be ollama/<model>, openai/<model>, anthropic/<model>, or have a url"],
  ["models:\n  - name: a\n    model: openai/b\n", "models[0] needs OPENAI_API_KEY to be set, in the terminal or in a .env file next to it"],
  ["models:\n  - name: a\n    model: anthropic/b\n", "models[0] needs ANTHROPIC_API_KEY to be set, in the terminal or in a .env file next to it"],
  ...["nope", "http://user:hunter2@pi", "http://pi/?a=hunter2", "4", ""].map((url) => [lab(`url: ${url}`), URL_RULE]),
  ...["hunter2", "$hunter2", '"${LAB_KEY} hunter2"', "hunter2${LAB_KEY}", "${gsk_hunter2}", "${lab_key}", "[hunter2]", "4", ""].map((key) => [
    lab(`url: http://pi\n    key: ${key}`),
    KEY,
  ]),
  [lab("url: http://pi\n    key: ${YETI_KEY}"), "models[0].key cannot be YETI_KEY, which is for your own apps"],
  [`${ONE}    key: \${LAB_KEY}\n`, "models[0].key needs a url"],
  [lab("url: http://pi\n    key: ${LAB_KEY}"), "models[0].key needs LAB_KEY to be set, in the terminal or in a .env file next to it"],
  [file("nope.gguf"), "models[0].file cannot be read (ENOENT). Check the path."],
  [file("models"), "models[0].file must be a file"],
  [file("a#b.gguf"), "models[0].file cannot contain ; or # or line breaks, or end in a space. Rename the file."],
  [file('"models/qwen.gguf "'), "models[0].file cannot contain ; or # or line breaks, or end in a space. Rename the file."],
  ...["4", '""', '"a\\nhunter2"', "a b.gguf\n      key:hunter2", "key:hunter2"].map((value) => [file(value), FILE]),
  ...["model: x", "url: http://pi", "key: ${LAB_KEY}"].map((line) => [
    file(`models/qwen.gguf\n    ${line}`),
    "models[0].file cannot be combined with model, url or key",
  ]),
  ...["0", "255", "4096.5", '"4096"', ""].map((value) => [file(`models/qwen.gguf\n    context: ${value}`), CONTEXT]),
  [`${ONE}    context: 4096\n`, "models[0].context is only for a model with a file. Remove it, or add a file."],
  [`llama: plain\n${file("models/qwen.gguf")}`, "llama must be the path of the llama-server program"],
  [`llama: 4\n${ONE}`, "llama must be a path, such as /opt/llama.cpp/llama-server"],
  ["models:\n  - name: 'hunter2\n", "line 3 is not valid YAML. Check the spaces and quotes."],
  ["models:\n\t- name: hunter2\n", "line 2 is not valid YAML. Check the spaces and quotes."],
  [`${ONE}    name: hunter2\n`, "line 3 is not valid YAML. Check the spaces and quotes."],
  ["models: *hunter2\n", "the file is not valid YAML. Check the spaces and quotes."],
])("rejects %j", async (yaml, message) => {
  expect(await failure(yaml!)).toBe(`yeti.yaml: ${message}`);
});

test("rejects an unusable key without showing it", async () => {
  const message = await failure(lab("url: http://pi\n    key: ${LAB_KEY}"), { LAB_KEY: "\u201chunter2\u201d" });
  expect(message).toContain("LAB_KEY contains spaces or special characters");
});
