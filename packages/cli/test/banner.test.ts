import type { LocalModel, Target } from "@yeti/core";
import { expect, test } from "vitest";
import { banner } from "../src/banner.js";

const ollama = (model: string) => ({ baseUrl: "http://127.0.0.1:11434/v1", model });
const openai = (model: string) => ({ baseUrl: "https://api.openai.com/v1", model, apiKey: "fake-openai" });

const info = { version: "1.2.3", url: "http://127.0.0.1:8080/v1", models: new Map([["ollama/a", ollama("a")], ["openai/b", openai("b")]]), access: "This machine only" };
const plain = (text: string) => text.replace(/\x1b\[[\d;]*m/g, "");
const LOGO = "▟█";

test("shows the logo beside the address, models and access", () => {
  const screen = banner(info, 100, true);
  expect(screen).toContain("\x1b[");
  for (const text of [LOGO, "Y E T I", "1.2.3", info.url, "ollama/a", "openai/b", info.access, "Ctrl+C"]) expect(plain(screen)).toContain(text);
  expect(Math.max(...plain(screen).split("\n").map((line) => line.length))).toBeLessThanOrEqual(100);
});

test("shows the web UI address only when it is on", () => {
  expect(plain(banner(info, 100, true))).not.toContain("Web UI");
  expect(plain(banner({ ...info, ui: "http://127.0.0.1:8080/" }, 100, true))).toContain("Web UI    http://127.0.0.1:8080/\n");
});

test("leaves out the logo when it does not fit", () => {
  const screen = plain(banner(info, 50, true));
  expect(screen).not.toContain(LOGO);
  expect(screen).toContain(info.url);
});

test("shows every model in a table, below the logo", () => {
  const server = { baseUrl: "http://192.168.1.20:8081/v1", apiKey: "fake-lab" };
  const models = new Map<string, Target | LocalModel>([
    ["ollama/a", ollama("a")],
    ["fast", openai("b")],
    ["claude", { baseUrl: "https://api.anthropic.com/v1", model: "claude-opus-5-6", apiKey: "fake-anthropic" }],
    ["qwen", { file: "/models/sha256-c5396e06af294bd101b30dce59131a76.gguf", fallback: "claude" }],
    ["lab-two", { ...server, model: "my-model" }],
  ]);
  const table = [
    "┌──────────┬───────────────────┬────────────────────────────────┬────────┐",
    "│ Model    │ Runs on           │ Real name                      │ Backup │",
    "├──────────┼───────────────────┼────────────────────────────────┼────────┤",
    "│ ollama/a │ Ollama            │ a                              │        │",
    "│ fast     │ OpenAI            │ b                              │        │",
    "│ claude   │ Anthropic         │ claude-opus-5-6                │        │",
    "│ qwen     │ This machine      │ sha256-c5396e06af2…131a76.gguf │ claude │",
    "│ lab-two  │ 192.168.1.20:8081 │ my-model                       │        │",
    "└──────────┴───────────────────┴────────────────────────────────┴────────┘",
  ];
  const lines = plain(banner({ ...info, models }, 80, true)).split("\n");
  expect(lines.slice(10, -3).map((line) => line.slice(2))).toEqual(table);
  expect(lines.join()).toContain(LOGO);
  expect(lines.join()).not.toContain("fake-");
  const narrow = plain(banner({ ...info, models }, 75, true)).split("\n");
  expect(narrow.slice(-9)).toEqual(["  Models", ...[...models.keys()].map((name) => `  ${name}`), "", "  Press Ctrl+C to stop", ""]);
});

test("leaves out the backup column when no model has one", () => {
  expect(plain(banner(info, 100, true))).toContain("│ Model    │ Runs on │ Real name │\n");
});

test("uses no color codes without color", () => {
  expect(banner(info, 100, false)).toBe(plain(banner(info, 100, true)));
});

test("shows the graphics cards, with a logo for NVIDIA and AMD", () => {
  const nvidia = { name: "NVIDIA GeForce GTX 1050", megabytes: 3071 };
  const show = (cards?: { name: string; megabytes: number }[]) =>
    plain(banner({ ...info, cards }, 40, true)).split("\n").slice(6, -9).map((line) => line.slice(2));
  expect(show([nvidia])).toEqual(["", "⡠⢒⡒⣭⡙⢿⣿   NVIDIA GeForce GTX 1050", "⠑⠬⠥⣋⣴⣿⣿   3 GB", ""]);
  expect(show([{ name: "AMD Radeon RX 7600", megabytes: 8176 }])).toEqual(["", "⢙⠛⠛⣿   AMD Radeon RX 7600", "⣿⣤⠄⠻   8 GB", ""]);
  expect(show([nvidia, { name: "Intel Arc A770", megabytes: 16225 }])).toEqual([
    "", "⡠⢒⡒⣭⡙⢿⣿   NVIDIA GeForce GTX 1050", "⠑⠬⠥⣋⣴⣿⣿   3 GB", "", "Intel Arc A770", "16 GB", "",
  ]);
  expect(show([])).toEqual(["Runs on   Processor (no graphics card found)", ""]);
  expect(show(undefined)).toEqual([""]);
  const colored = banner({ ...info, cards: [nvidia] }, 40, true);
  expect(colored).toContain("\x1b[38;5;112m⡠⢒⡒⣭⡙⢿⣿\x1b[0m   NVIDIA");
});

test("names the keys that came from a .env file", () => {
  expect(plain(banner({ ...info, envKeys: ["OPENAI_API_KEY", "YETI_KEY"] }, 100, true))).toMatch(/Keys {6}OPENAI_API_KEY, YETI_KEY, from \.env\n/);
  expect(plain(banner(info, 100, true))).not.toContain(".env");
});
