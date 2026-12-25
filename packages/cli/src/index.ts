#!/usr/bin/env -S bun --no-env-file --config=/dev/null
import { readFileSync } from "node:fs";
import { isLoopback, startGateway, type Gateway, type RequestLog } from "@yeti/core";
import { parseCli, USAGE } from "./args.js";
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

  let gateway: Gateway | undefined;
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await gateway?.stop();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  gateway = await startGateway({ ...options, log, warn }).catch((error: NodeJS.ErrnoException) => {
    if (!error.code) throw error;
    if (error.code === "EADDRINUSE") throw new Error(`Port ${options.port} is already in use. Choose another with --port.`);
    throw new Error(`Cannot listen on ${host}:${options.port} (${error.code}). Change --host or --port.`);
  });

  const origin = `http://${host}:${gateway.port}`;
  const url = `${origin}/v1`;
  const chat = options.chat ? `${origin}/chat` : undefined;
  const { models } = options;
  if (!process.stdout.isTTY || process.env.TERM === "dumb") {
    return console.log(`Yeti is running at ${url}\nModels: ${[...models.keys()].join(", ")}${chat ? `\nChat: ${chat}` : ""}`);
  }
  const reach = isLoopback(options.host) ? "This machine" : "Your network";
  const access = `${reach}${options.key ? ", with YETI_KEY" : " only"}`;
  console.log(banner({ version: readVersion(), url, models, access, chat }, process.stdout.columns, color));
}

main().catch((error: Error) => {
  console.error(`yeti: ${error.message}`);
  process.exitCode = 1;
});
