import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, expect, test, vi } from "vitest";
import { FIELDS } from "../src/usage-file.js";
import { Usage, type Range } from "../src/usage.js";

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 27, 14, 20);
const cleanups: (() => unknown)[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const cleanup of cleanups.splice(0).reverse()) cleanup();
});

function place() {
  const folder = mkdtempSync(join(tmpdir(), "yeti-usage-"));
  cleanups.push(() => rmSync(folder, { recursive: true }));
  return join(folder, "yeti", "usage.db");
}

function open(file?: string, names = ["a", "b"]) {
  const warnings: string[] = [];
  return { usage: new Usage(names, file, (message) => warnings.push(message)), warnings };
}

const at = (time: number) => vi.spyOn(Date, "now").mockReturnValue(time);
const one = { requests: 1, answers: 1, first_ms: 100, input_tokens: 30, output_tokens: 4, app_answered: 1 };
const requests = (usage: Usage, range: Range = "24h") => (usage.report(range) as any).total.requests;

/** Changes the file as another program would. */
function sql(file: string, text: string) {
  const db = new DatabaseSync(file);
  db.exec(text);
  db.close();
}

test("counts are there after a restart, only for their owner, and hold no more than names and numbers", () => {
  at(NOW);
  const file = place();
  const before = open(file);
  before.usage.add("a", one);
  before.usage.add("b", { requests: 1, failed: 1, app_failed: 1 });
  before.usage.save();

  const { usage, warnings } = open(file);
  usage.save();
  const report = usage.report("7d") as any;
  expect(report).toMatchObject({ object: "usage", range: "7d", saved: true });
  expect(report.total).toEqual({ requests: 2, failed: 1, average_first_ms: 100, input_tokens: 30, output_tokens: 4, uncounted: 0 });
  expect(report.models[0]).toMatchObject({ id: "a", requests: 1, failed: 0, average_first_ms: 100, input_tokens: 30, output_tokens: 4 });
  expect(report.steps.values.at(-1)).toEqual({ answered: 1, by_backup: 0, failed: 1, input_tokens: 30, output_tokens: 4 });
  expect((usage.report() as any).total.requests).toBe(0);
  expect((usage.report("1h") as any).total.requests).toBe(0);
  expect([...before.warnings, ...warnings]).toEqual([]);
  expect([statSync(join(file, "..")).mode & 0o777, statSync(file).mode & 0o777]).toEqual([0o700, 0o600]);
  expect(readdirSync(join(file, ".."))).toEqual(["usage.db"]);
  const db = new DatabaseSync(file);
  expect(db.prepare("select name from sqlite_schema").all().map(({ name }) => name)).toEqual(["usage"]);
  const [row] = db.prepare("select * from usage order by model").all() as [object];
  expect(Object.entries(row).filter(([, value]) => typeof value !== "number")).toEqual([["model", "a"]]);
  db.close();
});

test("a second save adds to every count", () => {
  at(NOW);
  const file = place();
  const { usage } = open(file);
  const more = Object.fromEntries(FIELDS.map((field, index) => [field, index + 1]));
  for (let i = 0; i < 2; i++) {
    usage.add("a", more);
    usage.save();
  }
  const db = new DatabaseSync(file);
  expect(db.prepare("select * from usage").all()).toEqual([{ hour: Math.floor(NOW / HOUR), model: "a", ...Object.fromEntries(FIELDS.map((field, index) => [field, 2 * (index + 1)])) }]);
  db.close();
});

test("a save that breaks off in the middle leaves nothing behind, and the next one counts once", () => {
  const file = place();
  const { usage } = open(file);
  usage.save();
  sql(file, "create trigger stop before insert on usage when new.model = 'b' begin select raise(abort, 'stopped'); end");
  usage.add("a", one);
  usage.add("b", one);
  usage.save();
  expect(requests(open(file).usage)).toBe(0);
  sql(file, "drop trigger stop");
  usage.save();
  expect(requests(open(file).usage)).toBe(2);
});

test("says that nothing is saved while the file can only be read", () => {
  const file = place();
  open(file).usage.save();
  const { usage, warnings } = open(file);
  chmodSync(join(file, ".."), 0o500);
  usage.add("a", one);
  usage.save();
  for (let i = 0; i < 2; i++) expect(usage.report("7d")).toMatchObject({ saved: false, total: { requests: 1 } });
  chmodSync(join(file, ".."), 0o700);
  expect(warnings).toHaveLength(1);
  usage.save();
  expect(usage.report("7d")).toMatchObject({ saved: true, total: { requests: 1 } });
});

test("a locked file holds up only the first of many looks, and gives no warning when the next save works", () => {
  const file = place();
  const { usage, warnings } = open(file);
  usage.add("a", one);
  usage.save();
  const other = new DatabaseSync(file);
  other.exec("begin exclusive");
  const began = performance.now();
  for (let i = 0; i < 10; i++) expect(usage.report("24h")).toMatchObject({ saved: false });
  expect(performance.now() - began).toBeLessThan(1000);
  other.exec("rollback");
  other.close();
  usage.save();
  expect(usage.report("24h")).toMatchObject({ saved: true, total: { requests: 1 } });
  expect(warnings).toEqual([]);
});

test("a pipe where the file should be does not hang", () => {
  const file = place();
  open(file).usage.save();
  rmSync(file);
  execFileSync("mkfifo", [file]);
  const { usage, warnings } = open(file);
  usage.save();
  expect(warnings).toEqual([expect.stringContaining("(ENXIO)")]);
});

test("several saves and several Yetis add up, and nothing counts twice", () => {
  const file = place();
  const [first, second] = [open(file).usage, open(file).usage];
  first.add("a", one);
  first.save();
  first.save();
  second.add("a", one);
  first.add("a", one);
  expect([requests(first), requests(second)]).toEqual([2, 2]);
  second.save();
  first.save();
  expect([requests(first), requests(second), requests(open(file).usage)]).toEqual([3, 3, 3]);
});

test.each([["1h", 20, 3], ["24h", 24, 60], ["7d", 28, 360], ["30d", 30, 1440]] as const)("%s has %i steps of %i minutes, with exact edges", (range, count, minutes) => {
  const file = place();
  const unit = range === "1h" ? 3 * 60_000 : HOUR;
  const end = (Math.floor(NOW / unit) + 1) * unit;
  const start = end - count * minutes * 60_000;
  const { usage } = open(file);
  const clock = at(start - 1);
  usage.add("a", one);
  clock.mockReturnValue(start);
  usage.add("a", one);
  usage.add("a", one);
  clock.mockReturnValue(start + minutes * 60_000);
  usage.add("a", { ...one, app_answered: 0, app_by_backup: 1 });
  clock.mockReturnValue(NOW);
  usage.add("b", { requests: 1, failed: 1, app_failed: 1 });

  for (const saved of [false, true]) {
    if (saved) usage.save();
    const report = usage.report(range) as any;
    expect(report.since).toBe(new Date(start).toISOString());
    expect([report.steps.minutes, report.steps.since, report.steps.values.length]).toEqual([minutes, report.since, count]);
    const values = report.steps.values.map((step: any) => [step.answered, step.by_backup, step.failed].join());
    expect(values).toEqual(["2,0,0", "0,1,0", ...Array(count - 3).fill("0,0,0"), "0,0,1"]);
    expect(report.total).toMatchObject({ requests: 4, failed: 1, input_tokens: 90 });
    expect(report.models.map((model: any) => model.requests)).toEqual([3, 1]);
  }
});

test("a clock that went back shows nothing from the future", () => {
  const file = place();
  const { usage } = open(file);
  const clock = at(NOW + 5 * HOUR);
  usage.add("a", one);
  usage.save();
  usage.add("a", one);
  clock.mockReturnValue(NOW);
  for (const range of ["1h", "24h", "30d"] as const) expect(requests(usage, range)).toBe(0);
});

test("keeps 90 days", () => {
  const file = place();
  const { usage } = open(file);
  const clock = at(NOW - 90 * 24 * HOUR);
  usage.add("a", one);
  clock.mockReturnValue(NOW - 89 * 24 * HOUR);
  usage.add("a", one);
  usage.save();
  clock.mockReturnValue(NOW);
  usage.add("a", one);
  usage.save();
  const db = new DatabaseSync(file);
  expect(db.prepare("select hour from usage order by hour").all().map(({ hour }) => hour)).toEqual([Math.floor(NOW / HOUR) - 89 * 24, Math.floor(NOW / HOUR)]);
  db.close();
});

test("a model that is no longer configured counts only in the totals", () => {
  at(NOW);
  const file = place();
  const old = open(file, ["old"]).usage;
  old.add("old", one);
  old.save();
  const report = open(file, ["a"]).usage.report("24h") as any;
  expect([report.total.requests, report.steps.values.at(-1).answered]).toEqual([1, 1]);
  expect(report.models.map(({ id, requests }: any) => [id, requests])).toEqual([["a", 0]]);
});

test.each([
  ["broken", (file: string) => writeFileSync(file, "my notes, not a database, and long enough to be one".repeat(40)), /not a database/],
  ["made by a newer Yeti", (file: string) => sql(file, "pragma user_version = 2"), /newer Yeti/],
  ["made by another program", (file: string) => sql(file, "create table songs (name)"), /another program/],
])("a file that is %s stays as it is, with one warning", (_, make, reason) => {
  const file = place();
  open(file).usage.save();
  rmSync(file);
  make(file);
  const content = readFileSync(file);
  const { usage, warnings } = open(file);
  usage.save();
  usage.add("a", one);
  usage.save();
  usage.save();
  expect(usage.report("24h")).toMatchObject({ saved: false, total: { requests: 1 } });
  expect(warnings).toEqual([expect.stringMatching(reason)]);
  expect(warnings[0]).toContain(`Cannot save usage in ${file} (`);
  expect(warnings[0]).toMatch(/\)\. Trying again every minute\. Until then, the counts are only in memory\.$/);
  expect(readFileSync(file).equals(content)).toBe(true);
});

test.each([["cannot be written", 0o500, "EACCES"], ["is a file", undefined, "E(NOTDIR|EXIST)"]])("counts in memory when the folder %s", (_, mode, reason) => {
  const file = place();
  const parent = join(file, "../..");
  if (mode) chmodSync(parent, mode);
  else writeFileSync(join(parent, "yeti"), "");
  const { usage, warnings } = open(file);
  usage.add("a", one);
  usage.save();
  expect(usage.report("24h")).toMatchObject({ saved: false, total: { requests: 1 } });
  expect(warnings).toEqual([expect.stringMatching(new RegExp(`^Cannot save usage in ${file} \\(${reason}\\)\\.`))]);
  chmodSync(parent, 0o700);
});

test("a read-only file is left alone", () => {
  const file = place();
  const { usage, warnings } = open(file);
  usage.save();
  chmodSync(file, 0o400);
  usage.add("a", one);
  usage.save();
  chmodSync(file, 0o600);
  expect(warnings).toEqual([expect.stringContaining("(EACCES)")]);
  expect(usage.report()).toMatchObject({ saved: false });
  usage.save();
  expect(usage.report()).toMatchObject({ saved: true });
  expect(requests(open(file).usage)).toBe(1);
});

test("a save that fails is made up for by the next one, also after the file is gone", () => {
  const file = place();
  const { usage, warnings } = open(file);
  usage.add("a", one);
  usage.save();
  const other = new DatabaseSync(file);
  other.exec("begin exclusive");
  usage.add("a", one);
  const began = performance.now();
  usage.save();
  expect(performance.now() - began).toBeLessThan(1000);
  usage.add("a", one);
  other.exec("rollback");
  other.close();
  usage.save();
  expect(requests(open(file).usage)).toBe(3);
  expect(warnings).toEqual([expect.stringContaining("database is locked")]);

  rmSync(file);
  usage.add("a", one);
  usage.save();
  expect(existsSync(file)).toBe(true);
  expect(requests(usage)).toBe(1);
  expect(warnings).toHaveLength(1);
});

test("without a file, longer ranges come from memory", () => {
  const { usage, warnings } = open();
  usage.add("a", one);
  usage.save();
  expect(usage.report("30d")).toMatchObject({ saved: false, total: { requests: 1 } });
  expect(warnings).toEqual([]);
});
