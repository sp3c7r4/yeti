#!/usr/bin/env -S bun --no-env-file --config=/dev/null
import { readFileSync } from "node:fs";
import { graphicsCards, isLoopback, startGateway, type RequestLog } from "@yeti/core";
import { behind, parseCli, usageFile, USAGE } from "./args.js";
import { banner } from "./banner.js";
import { liftRequestLimit } from "./limit.js";
import { logLine, wantsColor } from "./log.js";

function readVersion(): string {
  return JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
}

async function main() {
  const options = parseCli(process.argv.slice(2), process.env);
  if (options === "help") return console.log(USAGE);
  if (options === "version") return console.log(readVersion());

  liftRequestLimit();

  const host = options.host.includes(":") ? `[${options.host}]` : options.host;
  const color = wantsColor(process.env);
  /* @info - in a terminal, console.error on Bun would paint the whole line red */
  const log = (request: RequestLog) => void process.stderr.write(`${logLine(request, color && process.stderr.isTTY)}\n`);
  const warn = (message: string) => void process.stderr.write(`yeti: ${message}\n`);

  if (options.envProblem) warn(options.envProblem);
  /* @info - not from the .env file: a file there must not choose where Yeti writes */
  const file = usageFile(process.env);
  if (!file) warn("Cannot save usage, because HOME is not set. The counts are kept until Yeti stops.");

  const stopping = new AbortController();
  const stop = async () => {
    if (stopping.signal.aborted) return;
    stopping.abort();
    const gateway = await starting.catch(() => undefined);
    await gateway?.stop();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  const plain = !process.stdout.isTTY || process.env.TERM === "dumb";
  const findingCards = options.llama && !plain ? graphicsCards(options.llama, stopping.signal) : undefined;
  const starting = startGateway({ ...options, describe: behind, version: readVersion(), usageFile: file, log, warn, signal: stopping.signal });
  const gateway = await starting.catch((error: NodeJS.ErrnoException) => {
    /* @info - stop() ends the program */
    if (stopping.signal.aborted) return new Promise<never>(() => {});
    stopping.abort();
    if (!error.code) throw error;
    if (error.code === "EADDRINUSE") throw new Error(`Port ${options.port} is already in use. Choose another with --port.`);
    throw new Error(`Cannot listen on ${host}:${options.port} (${error.code}). Change --host or --port.`);
  });

  const cards = await findingCards;
  if (stopping.signal.aborted) return;

  const origin = `http://${host}:${gateway.port}`;
  const url = `${origin}/v1`;
  const ui = options.ui ? `${origin}/` : undefined;
  const { models, envKeys } = options;
  if (plain) {
    const lines = [`Yeti is running at ${url}`, `Models: ${[...models.keys()].join(", ")}`];
    if (ui) lines.push(`Web UI: ${ui}`);
    if (envKeys.length > 0) lines.push(`Keys from .env: ${envKeys.join(", ")}`);
    return console.log(lines.join("\n"));
  }
  const reach = isLoopback(options.host) ? "This machine" : "Your network";
  const access = `${reach}${options.key ? ", with YETI_KEY" : " only"}`;
  console.log(banner({ version: readVersion(), url, models, access, ui, envKeys, cards }, process.stdout.columns, color));
}

main().catch((error: Error) => {
  console.error(`yeti: ${error.message}`);
  process.exitCode = 1;
});
