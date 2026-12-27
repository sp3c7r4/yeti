/* @info - usage: pnpm build:bin && node loadtest/run.mjs. Set K6 to its path if k6 is not on PATH.
 * Pick runs with RUNTIMES=direct,node,bun,program, LOADS=300,1000,0 (0 is short requests) and ROUNDS=2.
 * Linux only. CPUs are split so the gateway, the mock and k6 do not compete: it needs 8 of them. */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const file = (path) => fileURLToPath(new URL(path, import.meta.url));
const pinned = (cpus, args, options) => spawn("taskset", ["-c", cpus, ...args], options);
const MOCK = "http://127.0.0.1:18081";
const script = file("../packages/cli/dist/index.js");
const available = {
  direct: undefined,
  node: [process.execPath, script],
  bun: [file("../node_modules/.bin/bun"), "--no-env-file", script],
  program: [file("../dist/yeti")],
};
const runtimes = Object.fromEntries((process.env.RUNTIMES ?? "direct,node,bun,program").split(",").map((name) => [name, available[name]]));
const rounds = Number(process.env.ROUNDS ?? 2);
const loads = (process.env.LOADS ?? "300,1000,0").split(",").map(Number);

async function measure(runtime, streams) {
  let gateway;
  let url = MOCK;
  if (runtime) {
    const args = [...runtime, "--model", "m", "--url", MOCK, "--port", "0"];
    /* @info - without HOME and XDG_DATA_HOME, so that these requests are not added to your own usage */
    gateway = pinned("0,1", args, { stdio: ["ignore", "pipe", "ignore"], env: { ...process.env, HOME: undefined, XDG_DATA_HOME: undefined } });
    const [line] = await once(gateway.stdout, "data");
    url = String(line).match(/http:\S+(?=\/v1)/)[0];
  }
  const k6 = pinned("5-7", [process.env.K6 ?? "k6", "run", "--quiet", "--log-output=none", file("chat.js")], {
    stdio: ["ignore", "pipe", "inherit"],
    env: { ...process.env, URL: url, STREAMS: String(streams), K6_NO_USAGE_REPORT: "true" },
  });
  let out = "";
  k6.stdout.on("data", (chunk) => (out += chunk));
  await once(k6, "close");
  const { ok, dropped, requestsPerSecond, firstByte, total } = JSON.parse(out);
  const row = {
    ok: `${(ok * 100).toFixed(1)}%`,
    dropped,
    "req/s": Math.round(requestsPerSecond),
    "first p50": firstByte.med.toFixed(1),
    "first p99": firstByte["p(99)"].toFixed(1),
    "total p50": total.med.toFixed(1),
    "total p99": total["p(99)"].toFixed(1),
  };
  if (gateway) {
    const peak = readFileSync(`/proc/${gateway.pid}/status`, "utf8").match(/VmHWM:\s+(\d+)/)[1];
    const [user, system] = readFileSync(`/proc/${gateway.pid}/stat`, "utf8").split(") ")[1].split(" ").slice(11, 13);
    row["peak MB"] = Math.round(peak / 1024);
    row["CPU s"] = (Number(user) + Number(system)) / 100;
    gateway.kill("SIGTERM");
    await once(gateway, "close");
  }
  return row;
}

const mock = pinned("2-4", [process.execPath, file("mock.mjs")], { stdio: "inherit" });
await sleep(1000);
try {
  for (const streams of loads) {
    const table = {};
    for (let round = 1; round <= rounds; round++) {
      /* @info - reverse the order every round, so no runtime always goes first */
      const names = round % 2 ? Object.keys(runtimes) : Object.keys(runtimes).reverse();
      for (const name of names) table[`${name} #${round}`] = await measure(runtimes[name], streams);
    }
    console.log(streams ? `\n${streams} streams at once (ms)` : "\nShort requests, 100 clients (ms)");
    console.table(table);
  }
} finally {
  mock.kill();
}
