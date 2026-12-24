#!/usr/bin/env -S bun --no-env-file --config=/dev/null
import { readFileSync } from "node:fs";
import { startGateway } from "@yeti/core";
import { parseCli, USAGE } from "./args.js";
import { liftRequestLimit } from "./limit.js";

async function main() {
  const options = parseCli(process.argv.slice(2), process.env);
  if (options === "help") return console.log(USAGE);
  if (options === "version") {
    return console.log(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version);
  }

  liftRequestLimit();

  const host = options.host.includes(":") ? `[${options.host}]` : options.host;
  const gateway = await startGateway({ ...options, log: console.error }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "EADDRINUSE") throw new Error(`Port ${options.port} is already in use. Choose another with --port.`);
    throw new Error(`Cannot listen on ${host}:${options.port} (${error.code}). Change --host or --port.`);
  });

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await gateway.stop();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  console.log(`Yeti is running at http://${host}:${gateway.port}/v1\nModels: ${[...options.models.keys()].join(", ")}`);
}

main().catch((error: Error) => {
  console.error(`yeti: ${error.message}`);
  process.exitCode = 1;
});
