import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const SCRIPT = fileURLToPath(new URL("../../../install.sh", import.meta.url));
let root: string;

const read = (path: string) => readFileSync(join(root, path), "utf8");

function command(path: string, body: string) {
  writeFileSync(join(root, path), `#!/bin/sh\n${body}\n`);
  chmodSync(join(root, path), 0o755);
}

/** A release for one processor, a fake curl that serves it, and a fake machine. */
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "yeti-install-"));
  for (const folder of ["fake", "release", "home"]) mkdirSync(join(root, folder));
  command("release/yeti", "echo 9.9.9");
  command("fake/uname", 'if [ "$1" = -s ]; then echo "${FAKE_OS:-Linux}"; else echo "${FAKE_CPU:-x86_64}"; fi');
  command("fake/getconf", 'if [ "$1" = LONG_BIT ]; then echo "${FAKE_BITS:-64}"; else [ -z "$FAKE_MUSL" ] && echo "glibc 2.39"; fi');
  command("fake/sleep", "exit 0");
  /* With FAKE_PART, the connection breaks after that many bytes, and -C - continues after what is there. */
  command(
    "fake/curl",
    `[ -z "$FAKE_OFFLINE" ] || { echo try >> "${root}/tries"; exit 6; }
resume=
while [ $# -gt 0 ]; do case "$1" in -C) resume=1; shift ;; -o) out=$2; shift ;; https://*) url=$1 ;; esac; shift; done
echo "$url" >> "${root}/urls"
from="${root}/release/\${url##*/}"
[ -n "$FAKE_PART" ] || { cp "$from" "$out"; exit; }
[ -n "$resume" ] || rm -f "$out"
have=$(cat "$out" 2>/dev/null | wc -c)
tail -c +$((have + 1)) "$from" | head -c "$FAKE_PART" >> "$out"
cmp -s "$from" "$out" || exit 56`,
  );
});
afterEach(() => rmSync(root, { recursive: true }));

function release(cpu: string) {
  const cwd = join(root, "release");
  execFileSync("tar", ["-czf", `yeti-linux-${cpu}.tar.gz`, "yeti"], { cwd });
  writeFileSync(join(cwd, "SHA256SUMS"), execFileSync("sha256sum", [`yeti-linux-${cpu}.tar.gz`], { cwd }));
}

function install(env = {}) {
  const run = spawnSync("sh", { input: readFileSync(SCRIPT), encoding: "utf8", env: { HOME: join(root, "home"), PATH: `${root}/fake:/usr/bin:/bin`, ...env } });
  return { code: run.status, out: run.stdout, err: run.stderr };
}

test.each([
  ["x86_64", "x64"],
  ["aarch64", "arm64"],
])("installs the program for %s, replacing an old one", (cpu, name) => {
  release(name);
  mkdirSync(join(root, "home/.local/bin"), { recursive: true });
  command("home/.local/bin/yeti", "echo old");
  const run = install({ FAKE_CPU: cpu });
  expect(run).toMatchObject({ code: 0, err: "" });
  expect(run.out).toContain("9.9.9");
  expect(run.out).toContain("PATH");
  expect(read("home/.local/bin/yeti")).toContain("9.9.9");
  expect(readdirSync(join(root, "home/.local/bin"))).toEqual(["yeti"]);
  expect(read("urls").trim().split("\n")).toEqual(
    [`yeti-linux-${name}.tar.gz`, "SHA256SUMS"].map((file) => `https://github.com/sp3c7r4/yeti/releases/latest/download/${file}`),
  );
});

test("continues a download when the connection breaks, as long as it gets further", () => {
  release("x64");
  const run = install({ FAKE_PART: "20" });
  expect(run).toMatchObject({ code: 0, err: "" });
  expect(run.out).toContain("The connection broke. Continuing");
  expect(read("urls").trim().split("\n").length).toBeGreaterThan(8);
  expect(read("home/.local/bin/yeti")).toContain("9.9.9");
});

test("gives up after three tries that bring nothing", () => {
  release("x64");
  const run = install({ FAKE_OFFLINE: "1" });
  expect(run.code).toBe(1);
  expect(run.err).toBe(
    "yeti: Could not download https://github.com/sp3c7r4/yeti/releases/latest/download/yeti-linux-x64.tar.gz. Check your connection, then try again.\n",
  );
  expect(read("tries")).toBe("try\ntry\ntry\n");
});

test("does not mention PATH when the folder is already in it", () => {
  release("x64");
  expect(install({ PATH: `${root}/fake:/usr/bin:/bin:${root}/home/.local/bin` }).out).not.toContain("PATH");
});

test.each([
  ["another system", { FAKE_OS: "Darwin" }, "Linux"],
  ["another processor", { FAKE_CPU: "riscv64" }, "riscv64"],
  ["a 32-bit system on a 64-bit processor", { FAKE_CPU: "aarch64", FAKE_BITS: "32" }, "64-bit"],
  ["Alpine", { FAKE_MUSL: "1" }, "glibc"],
])("refuses %s and changes nothing", (_, env, reason) => {
  release("x64");
  const run = install(env);
  expect(run.code).toBe(1);
  expect(run.err).toContain(reason);
  expect(readdirSync(join(root, "home"))).toEqual([]);
  expect(existsSync(join(root, "urls"))).toBe(false);
});

test.each([
  ["the download fails", { FAKE_OFFLINE: "1" }, () => {}, "download"],
  ["the checksum is wrong", {}, () => writeFileSync(join(root, "release/SHA256SUMS"), `${"0".repeat(64)}  yeti-linux-x64.tar.gz\n`), "checksum"],
  ["the checksum is missing", {}, () => writeFileSync(join(root, "release/SHA256SUMS"), ""), "checksum"],
  ["the program does not run", {}, () => (command("release/yeti", "exit 1"), release("x64")), "run"],
])("keeps the old version when %s", (_, env, breakIt, reason) => {
  release("x64");
  breakIt();
  mkdirSync(join(root, "home/.local/bin"), { recursive: true });
  command("home/.local/bin/yeti", "echo old");
  const run = install(env);
  expect(run.code).toBe(1);
  expect(run.err).toContain(reason);
  expect(read("home/.local/bin/yeti")).toContain("echo old");
  expect(readdirSync(join(root, "home/.local/bin"))).toEqual(["yeti"]);
});

test("refuses when a folder is in the way", () => {
  release("x64");
  mkdirSync(join(root, "home/.local/bin/yeti"), { recursive: true });
  const run = install();
  expect(run.code).toBe(1);
  expect(run.err).toContain("folder");
  expect(readdirSync(join(root, "home/.local/bin/yeti"))).toEqual([]);
});

test("cleans up when it is stopped during the download", async () => {
  command("fake/curl", `touch "${root}/started"; /bin/sleep 1`);
  const run = spawn("sh", [SCRIPT], { stdio: "ignore", env: { HOME: join(root, "home"), PATH: `${root}/fake:/usr/bin:/bin` } });
  const exit = once(run, "exit");
  await vi.waitFor(() => expect(existsSync(join(root, "started"))).toBe(true));
  run.kill("SIGTERM");
  expect(await exit).toEqual([1, null]);
  expect(readdirSync(join(root, "home/.local/bin"))).toEqual([]);
});

test("runs nothing when the script is cut off", () => {
  release("x64");
  const script = readFileSync(SCRIPT, "utf8");
  const cut = script.slice(0, script.lastIndexOf("main"));
  spawnSync("sh", { input: cut, env: { HOME: join(root, "home"), PATH: `${root}/fake:/usr/bin:/bin` } });
  expect(readdirSync(join(root, "home"))).toEqual([]);
});
