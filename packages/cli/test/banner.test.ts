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

test("shows the chat address only when it is on", () => {
  expect(plain(banner(info, 100, true))).not.toContain("Chat");
  expect(plain(banner({ ...info, chat: "http://127.0.0.1:8080/chat" }, 100, true))).toContain("http://127.0.0.1:8080/chat");
});

test("leaves out the logo when it does not fit", () => {
  const screen = plain(banner(info, 50, true));
  expect(screen).not.toContain(LOGO);
  expect(screen).toContain(info.url);
  const long = { ...info, models: new Map([["x".repeat(80), ollama("a")]]) };
  expect(plain(banner(long, 100, true))).not.toContain(LOGO);
});

test("shows what is behind a model that has its own name", () => {
  const server = { baseUrl: "http://192.168.1.20:8081/v1", apiKey: "fake-lab" };
  const models = new Map<string, Target | LocalModel>([
    ["ollama/a", ollama("a")],
    ["fast", openai("b")],
    ["claude", { baseUrl: "https://api.anthropic.com/v1", model: "claude-opus-5-6", apiKey: "fake-anthropic" }],
    ["qwen", { file: "/models/qwen2.5.gguf", fallback: "claude" }],
    ["lab-two", { ...server, model: "my-model" }],
    ["same", { ...server, model: "same", fallback: "fast" }],
    ["openai/b", { ...openai("b"), fallback: "fast" }],
  ]);
  const screen = plain(banner({ ...info, models }, 120, true));
  const start = screen.split("\n").find((line) => line.includes("Models"))!.indexOf("ollama/a");
  expect(screen.split("\n").slice(5, 12).map((line) => line.slice(start))).toEqual([
    "ollama/a",
    "fast      →  openai/b",
    "claude    →  anthropic/claude-opus-5-6",
    "qwen      →  qwen2.5.gguf, on this machine, then claude",
    "lab-two   →  my-model at 192.168.1.20:8081",
    "same      →  192.168.1.20:8081, then fast",
    "openai/b  →  then fast",
  ]);
  expect(screen).not.toContain("fake-");
});

test("uses no color codes without color", () => {
  expect(banner(info, 100, false)).toBe(plain(banner(info, 100, true)));
});

test("shows the graphics cards, with a logo for NVIDIA and AMD", () => {
  const nvidia = { name: "NVIDIA GeForce GTX 1050", megabytes: 3071 };
  const show = (cards?: { name: string; megabytes: number }[]) =>
    plain(banner({ ...info, cards }, 40, true)).split("\n").slice(8, -2).map((line) => line.slice(2));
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
