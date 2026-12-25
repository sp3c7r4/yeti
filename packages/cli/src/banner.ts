import type { GatewayOptions } from "@yeti/core";
import { behind } from "./args.js";

const LOGO = [
  "           ▄▄▟▙▄",
  "         ▗▟██▛▀▀▀",
  "       ▄█████  ▀▝▙",
  "      ▟████▛██▄▖▗▛",
  "  ▗▄███▀▜███▖▝▜██",
  " ▗█████▙▖████  ▜█▙▄",
  " ▜███▛▘   ▜██▌  ▜██▙",
  "▄███▌ ▐███▄▝██▄ ▐██▛",
];

/** Light to deep blue, from the 256-color palette. */
const BLUES = [45, 39, 33, 27];
const TITLE = "Y E T I";
const TAGLINE = "Lightweight edge gateway for LLMs";
const LOGO_WIDTH = Math.max(...LOGO.map((line) => line.length)) + 4;

export interface BannerInfo {
  version: string;
  url: string;
  models: GatewayOptions["models"];
  access: string;
  chat?: string;
}

export function banner({ version, url, models, access, chat }: BannerInfo, columns: number, color: boolean): string {
  const paint = (code: string, text: string) => (color && text ? `\x1b[${code}m${text}\x1b[0m` : text);
  const blue = (text: string, row: number, rows: number) => paint(`38;5;${BLUES[Math.floor((row / rows) * BLUES.length)]}`, text);

  /* Each line as [visible text, painted text], because color codes have no width. */
  const field = (label: string, value: string, code: string, note = ""): [string, string] => {
    const start = `${label.padEnd(9)} `;
    return [start + value + note, paint("2", start) + paint(code, value) + paint("2", note)];
  };
  const named = [...models].map(([name, target]) => ({
    name,
    target: [behind(name, target), target.fallback && `then ${target.fallback}`].filter(Boolean).join(", "),
  }));
  const width = Math.max(...named.map(({ name, target }) => (target ? name.length : 0)));
  const title = TITLE.split(" ").map((letter, index) => paint(`1;38;5;${BLUES[index]}`, letter)).join(" ");
  const lines: [string, string][] = [
    [`${TITLE}  v${version}`, `${title}  ${paint("2", `v${version}`)}`],
    [TAGLINE, TAGLINE],
    ["", ""],
    field("Address", url, "1;4"),
    ...(chat ? [field("Chat", chat, "1;4")] : []),
    ...named.map(({ name, target }, index) => {
      const label = index ? "" : named.length > 1 ? "Models" : "Model";
      return field(label, name, "38;5;45", target && `${" ".repeat(width - name.length)}  →  ${target}`);
    }),
    field("Access", access, "0"),
    ["", ""],
    ["Press Ctrl+C to stop", paint("2", "Press Ctrl+C to stop")],
  ];

  const withLogo = LOGO_WIDTH + Math.max(...lines.map(([text]) => text.length)) + 2 <= columns;
  const rows = withLogo ? Math.max(LOGO.length, lines.length) : lines.length;
  const screen = Array.from({ length: rows }, (_, row) => {
    const logo = LOGO[row] ?? "";
    const left = withLogo ? blue(logo, row, LOGO.length) + " ".repeat(LOGO_WIDTH - logo.length) : "";
    return `  ${left}${lines[row]?.[1] ?? ""}`.trimEnd();
  });
  return `\n${screen.join("\n")}\n`;
}
