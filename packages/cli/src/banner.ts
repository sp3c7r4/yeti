import type { GatewayOptions, GraphicsCard } from "@yeti/core";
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

/** Drawn for two lines of text. The color is from the 256-color palette. */
const CARD_LOGOS = [
  { maker: /nvidia/i, color: 112, logo: ["⡠⢒⡒⣭⡙⢿⣿", "⠑⠬⠥⣋⣴⣿⣿"] },
  { maker: /\bamd\b|radeon/i, color: 196, logo: ["⢙⠛⠛⣿", "⣿⣤⠄⠻"] },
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
  /** Names of the keys that came from a .env file. */
  envKeys?: string[];
  /** Undefined when unknown, or when no model is a file. */
  cards?: GraphicsCard[];
}

const shorten = (text: string) => (text.length > 30 ? `${text.slice(0, 18)}…${text.slice(-11)}` : text);

/** With headings. shortcut: counts characters, so wide ones such as emoji move the border. Measure them if people use them. */
function modelRows(models: BannerInfo["models"]): string[][] {
  const rows = [...models].map(([name, target]) => [name, ...behind(target).map(shorten), target.fallback ?? ""]);
  const table = [["Model", "Runs on", "Real name", "Backup"], ...rows];
  return rows.some((row) => row[3]) ? table : table.map((row) => row.slice(0, 3));
}

export function banner({ version, url, models, access, chat, envKeys = [], cards }: BannerInfo, columns: number, color: boolean): string {
  const paint = (code: string, text: string) => (color && text ? `\x1b[${code}m${text}\x1b[0m` : text);
  const blue = (text: string, row: number, rows: number) => paint(`38;5;${BLUES[Math.floor((row / rows) * BLUES.length)]}`, text);

  /* Each line as [visible text, painted text], because color codes have no width. */
  const field = (label: string, value: string, code: string, note = ""): [string, string] => {
    const start = `${label.padEnd(9)} `;
    return [start + value + note, paint("2", start) + paint(code, value) + paint("2", note)];
  };
  const title = TITLE.split(" ").map((letter, index) => paint(`1;38;5;${BLUES[index]}`, letter)).join(" ");
  const cardLines = ({ name, megabytes }: GraphicsCard): [string, string][] => {
    const known = CARD_LOGOS.find(({ maker }) => maker.test(name));
    const rows = [name, `${Math.max(1, Math.round(megabytes / 1024))} GB`].map((text, row): [string, string] => {
      if (!known) return [text, text];
      const logo = known.logo[row]!;
      return [`${logo}   ${text}`, `${paint(`38;5;${known.color}`, logo)}   ${text}`];
    });
    return [["", ""], ...rows];
  };
  const lines: [string, string][] = [
    [`${TITLE}  v${version}`, `${title}  ${paint("2", `v${version}`)}`],
    [TAGLINE, TAGLINE],
    ["", ""],
    field("Address", url, "1;4"),
    ...(chat ? [field("Chat", chat, "1;4")] : []),
    field("Access", access, "0"),
    ...(envKeys.length > 0 ? [field("Keys", envKeys.join(", "), "0", ", from .env")] : []),
    ...(cards?.length === 0 ? [field("Runs on", "Processor (no graphics card found)", "0")] : []),
    ...(cards ?? []).flatMap(cardLines),
  ];

  const withLogo = LOGO_WIDTH + Math.max(...lines.map(([text]) => text.length)) + 2 <= columns;
  const rows = withLogo ? Math.max(LOGO.length, lines.length) : lines.length;
  const screen = Array.from({ length: rows }, (_, row) => {
    const logo = LOGO[row] ?? "";
    const left = withLogo ? blue(logo, row, LOGO.length) + " ".repeat(LOGO_WIDTH - logo.length) : "";
    return `  ${left}${lines[row]?.[1] ?? ""}`.trimEnd();
  });
  const table = modelRows(models);
  const widths = table[0]!.map((_, column) => Math.max(...table.map((row) => row[column]!.length)));
  const border = (left: string, middle: string, right: string) =>
    paint("2", left + widths.map((width) => "─".repeat(width + 2)).join(middle) + right);
  const [head, ...body] = table.map((row, index) => {
    const cells = row.map((text, column) => ` ${paint(index === 0 ? "2" : column === 0 ? "38;5;45" : "0", text)}${" ".repeat(widths[column]! - text.length)} `);
    return `${paint("2", "│")}${cells.join(paint("2", "│"))}${paint("2", "│")}`;
  });
  const tableWidth = widths.reduce((sum, width) => sum + width + 3, 1);
  const list =
    tableWidth + 2 <= columns
      ? [border("┌", "┬", "┐"), head!, border("├", "┼", "┤"), ...body, border("└", "┴", "┘")]
      : [paint("2", "Models"), ...[...models.keys()].map((name) => paint("38;5;45", name))];
  const below = ["", ...list, "", paint("2", "Press Ctrl+C to stop")].map((line) => line && `  ${line}`);
  return `\n${[...screen, ...below].join("\n")}\n`;
}
