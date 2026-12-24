import { expect, test } from "vitest";
import { banner } from "../src/banner.js";

const info = { version: "1.2.3", url: "http://127.0.0.1:8080/v1", models: ["ollama/a", "openai/b"], access: "This machine only" };
const plain = (text: string) => text.replace(/\x1b\[[\d;]*m/g, "");
const LOGO = "▟█";

test("shows the logo beside the address, models and access", () => {
  const screen = banner(info, 100, true);
  expect(screen).toContain("\x1b[");
  for (const text of [LOGO, "Y E T I", "1.2.3", info.url, "ollama/a", "openai/b", info.access, "Ctrl+C"]) expect(plain(screen)).toContain(text);
  expect(Math.max(...plain(screen).split("\n").map((line) => line.length))).toBeLessThanOrEqual(100);
});

test("shows the chat address only when it is on", () => {
  expect(plain(banner(info, 100, true))).not.toContain("Chat");
  expect(plain(banner({ ...info, chat: "http://127.0.0.1:8080/chat" }, 100, true))).toContain("http://127.0.0.1:8080/chat");
});

test("leaves out the logo when it does not fit", () => {
  const screen = plain(banner(info, 50, true));
  expect(screen).not.toContain(LOGO);
  expect(screen).toContain(info.url);
  const long = { ...info, models: ["x".repeat(80)] };
  expect(plain(banner(long, 100, true))).not.toContain(LOGO);
});

test("uses no color codes without color", () => {
  expect(banner(info, 100, false)).toBe(plain(banner(info, 100, true)));
});
