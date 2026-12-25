import { expect, test } from "vitest";
import { logLine, wantsColor } from "../src/log.js";

const entry = { path: "/v1/chat/completions", model: "fast", status: 200, interrupted: false, firstMs: 103, totalMs: 103 };
const GREEN = "\x1b[30;42m";
const YELLOW = "\x1b[30;43m";
const RED = "\x1b[97;41m";

test.each([
  [entry, GREEN, " 103ms /v1/chat/completions fast 200"],
  [{ ...entry, totalMs: 1234 }, GREEN, " 103ms /v1/chat/completions fast 200 total 1.2s"],
  [{ ...entry, totalMs: 203 }, GREEN, " 103ms /v1/chat/completions fast 200 total 203ms"],
  [{ ...entry, totalMs: 202 }, GREEN, " 103ms /v1/chat/completions fast 200"],
  [{ ...entry, firstMs: 999, totalMs: 999 }, GREEN, " 999ms /v1/chat/completions fast 200"],
  [{ ...entry, firstMs: 1000, totalMs: 1000 }, YELLOW, "  1.0s /v1/chat/completions fast 200"],
  [{ ...entry, firstMs: 4999, totalMs: 4999 }, YELLOW, "  5.0s /v1/chat/completions fast 200"],
  [{ ...entry, firstMs: 5000, totalMs: 5000 }, RED, "  5.0s /v1/chat/completions fast 200"],
  [{ ...entry, interrupted: true }, GREEN, " 103ms /v1/chat/completions fast 200 interrupted"],
  [{ ...entry, tokens: { input: 30, output: 4 } }, GREEN, " 103ms /v1/chat/completions fast 200 30 in, 4 out"],
  [{ ...entry, totalMs: 1234, tokens: { input: 12345, output: 0 } }, GREEN, " 103ms /v1/chat/completions fast 200 total 1.2s 12345 in, 0 out"],
  [{ ...entry, status: 502, firstMs: 3, totalMs: 3 }, RED, "   3ms /v1/chat/completions fast 502"],
  [{ ...entry, status: 401, firstMs: 3, totalMs: 3 }, RED, "   3ms /v1/chat/completions fast 401"],
  [{ ...entry, status: undefined, model: undefined, interrupted: true }, RED, " 103ms /v1/chat/completions no answer"],
])("%j", (request, color, text) => {
  expect(logLine(request, false)).toBe(text);
  const painted = logLine(request, true);
  expect(painted.startsWith(color)).toBe(true);
  expect(painted.replace(/\x1b\[[\d;]*m/g, "").replace(/ +/g, " ").trim()).toBe(text.trim());
});

test("no color with NO_COLOR or a simple terminal", () => {
  expect(wantsColor({ TERM: "xterm" })).toBe(true);
  expect(wantsColor({ NO_COLOR: "1" })).toBe(false);
  expect(wantsColor({ TERM: "dumb" })).toBe(false);
});
