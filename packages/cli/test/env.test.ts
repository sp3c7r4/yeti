import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { parseCli, type Env } from "../src/args.js";

let folder: string;
let elsewhere: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "yeti-env-"));
  elsewhere = mkdtempSync(join(tmpdir(), "yeti-env-"));
  vi.spyOn(process, "cwd").mockReturnValue(folder);
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const path of [folder, elsewhere]) rmSync(path, { recursive: true });
});

const write = (text: string, where = folder) => writeFileSync(join(where, ".env"), text);

function start(line: string, env: Env = {}) {
  const options = parseCli(line.split(" "), env);
  if (typeof options === "string") throw new Error(`expected options, got ${options}`);
  return options;
}
const keyOf = (options: ReturnType<typeof start>, name: string) => (options.models.get(name) as any).apiKey;

test("finds each key in the .env file of the current folder", () => {
  write("OPENAI_API_KEY=fake-openai\nANTHROPIC_API_KEY=fake-anthropic\nYETI_KEY=fake-yeti\nYETI_UPSTREAM_KEY=fake-upstream\nOTHER=fake-other\n");
  const both = start("--model openai/a --model anthropic/b --host 0.0.0.0");
  expect([keyOf(both, "openai/a"), keyOf(both, "anthropic/b"), both.key]).toEqual(["fake-openai", "fake-anthropic", "fake-yeti"]);
  expect(both.envKeys).toEqual(["OPENAI_API_KEY", "ANTHROPIC_API_KEY", "YETI_KEY"]);
  const custom = start("--model a --url http://pi");
  expect([keyOf(custom, "a"), custom.envKeys]).toEqual(["fake-upstream", ["YETI_UPSTREAM_KEY", "YETI_KEY"]]);
});

test("with a config file, only its folder counts", () => {
  write("LAB_KEY=fake-wrong\n");
  writeFileSync(join(elsewhere, "yeti.yaml"), 'models:\n  - {name: lab, url: "http://pi", key: "${LAB_KEY}"}\n');
  expect(() => start(`--config ${elsewhere}/yeti.yaml`)).toThrow("needs LAB_KEY to be set, in the terminal or in a .env file next to it");
  write("LAB_KEY=fake-lab\n", elsewhere);
  const options = start(`--config ${elsewhere}/yeti.yaml`);
  expect([keyOf(options, "lab"), options.envKeys]).toEqual(["fake-lab", ["LAB_KEY"]]);
});

test("a key in the terminal wins, unless it is empty", () => {
  write("OPENAI_API_KEY=fake-file\n");
  const terminal = start("--model openai/a", { OPENAI_API_KEY: "fake-terminal" });
  expect([keyOf(terminal, "openai/a"), terminal.envKeys]).toEqual(["fake-terminal", []]);
  expect(keyOf(start("--model openai/a", { OPENAI_API_KEY: " " }), "openai/a")).toBe("fake-file");
});

test("reads the usual ways to write a value", () => {
  for (const line of ["OPENAI_API_KEY=fake-key", 'export OPENAI_API_KEY="fake-key"', "OPENAI_API_KEY = 'fake-key' # mine", "\uFEFFOPENAI_API_KEY=fake-key"]) {
    for (const end of ["\n", "\r\n", ""]) {
      write(`${line}${end}`);
      expect([line, end, keyOf(start("--model openai/a"), "openai/a")]).toEqual([line, end, "fake-key"]);
    }
  }
});

test("the file cannot choose the program that runs models", () => {
  write(`PATH=${folder}\n`);
  writeFileSync(join(folder, "llama-server"), "", { mode: 0o755 });
  writeFileSync(join(folder, "a.gguf"), "");
  expect(() => start(`--model ${folder}/a.gguf`)).toThrow("needs llama-server");
  expect(process.env.PATH).not.toBe(folder);
});

test("nothing changes without a file, or with a folder of that name", () => {
  expect(start("--model ollama/a").envKeys).toEqual([]);
  mkdirSync(join(folder, ".env"));
  expect(start("--model ollama/a").envKeys).toEqual([]);
});

test.skipIf(process.getuid?.() === 0)("starts without a file that cannot be read, and says so", () => {
  write("YETI_KEY=fake-yeti\n");
  chmodSync(join(folder, ".env"), 0);
  expect(start("--model ollama/a")).toMatchObject({
    key: undefined,
    envKeys: [],
    envProblem: `Cannot read ${folder}/.env (EACCES), so its keys are not used.`,
  });
  chmodSync(folder, 0);
  try {
    expect(() => start(`--config ${folder}/yeti.yaml`)).toThrow(`Cannot read ${folder}/yeti.yaml (EACCES)`);
  } finally {
    chmodSync(folder, 0o755);
  }
});

test("ignores empty values and names that no key has", () => {
  write("YETI_KEY=\nconstructor=x\ntoString=x\n__proto__=x\nhasOwnProperty=x\n");
  expect(start("--model ollama/a")).toMatchObject({ key: undefined, envKeys: [] });
});

test("does not look in the folder above", () => {
  write("YETI_KEY=fake-yeti\n");
  mkdirSync(join(folder, "below"));
  vi.spyOn(process, "cwd").mockReturnValue(join(folder, "below"));
  expect(start("--model ollama/a").key).toBeUndefined();
});

test("a wrong key in the file is refused without showing it", () => {
  write("OPENAI_API_KEY=“fake-key”\n");
  expect(() => start("--model openai/a")).toThrow(/^OPENAI_API_KEY contains spaces or special characters[^“]*$/);
});
