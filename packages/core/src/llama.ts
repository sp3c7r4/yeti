import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { Target } from "./provider.js";

const START_MS = 10_000;
const STOP_MS = 5000;
const CARDS_MS = 3000;

/** A model file that Yeti runs. */
export interface LocalModel {
  /** A full path without `;`, `#` or control characters, which llama.cpp's list of models cannot hold. */
  file: string;
  /** Tokens of conversation it can hold. Default 4096. */
  context?: number;
  timeout?: number;
  fallback?: string;
}

/** The given port, or any free one. Rejects when it is taken. */
async function freePort(wanted = 0): Promise<number> {
  const server = createServer().listen(wanted, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, "close");
  return port;
}

/** Starts the program with only the environment it needs, so that it never sees provider keys. */
function run(program: string, args: string[], env: Record<string, string> = {}) {
  const inherited = Object.entries(process.env).filter(([name]) => /^(PATH|HOME|LD_LIBRARY_PATH|(CUDA|GGML|VK|HSA)_.*)$/.test(name));
  /* @info - setpriv makes Linux stop the child when Yeti dies in any way. detached keeps Ctrl+C for Yeti alone. */
  const child = spawn("setpriv", ["--pdeathsig", "TERM", program, ...args], {
    env: { ...Object.fromEntries(inherited), ...env },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  /* @info - the whole group, because the program can be a script that starts llama-server */
  const kill = (signal: NodeJS.Signals) => {
    try {
      if (child.pid) process.kill(-child.pid, signal);
    } catch {
      /* @info - already gone */
    }
  };
  return { child, kill };
}

export interface GraphicsCard {
  name: string;
  megabytes: number;
}

/** The cards that `llama-server` can use. Undefined when it does not say within 3 seconds, or `signal` stops it. */
export async function graphicsCards(program: string, signal?: AbortSignal): Promise<GraphicsCard[] | undefined> {
  const { child, kill } = run(program, ["--list-devices"]);
  let output = "";
  const read = (chunk: Buffer) => void (output = (output + chunk).slice(-10_000));
  child.stdout.on("data", read);
  child.stderr.on("data", read);
  const finished = await new Promise<boolean>((resolve) => {
    const end = (finished: boolean) => {
      clearTimeout(timer);
      /* @info - always, because a script can leave other programs behind */
      kill("SIGKILL");
      child.stdout.destroy();
      child.stderr.destroy();
      resolve(finished);
    };
    const timer = setTimeout(end, CARDS_MS, false);
    signal?.addEventListener("abort", () => end(false), { once: true });
    child.once("error", () => end(false));
    child.once("close", () => end(true));
  });
  const list = finished ? (output.split("Available devices:")[1] ?? "") : "";
  const cards = [...list.matchAll(/^ +\w+: (.+) \((\d+) MiB, /gm)].map(([, name, megabytes]) => ({
    name: name!.replace(/\p{Cc}/gu, "").slice(0, 80),
    megabytes: Number(megabytes),
  }));
  return cards.length > 0 || list.includes("(none)") ? cards : undefined;
}

/**
 * Runs llama.cpp's `llama-server` in router mode. It loads each model at its first request, in a process of its own, and
 * keeps one in memory. Resolves when it accepts requests. Started again when it stops by itself.
 */
export async function startLlama(
  program: string,
  models: ReadonlyMap<string, LocalModel>,
  warn: (message: string) => void,
  signal?: AbortSignal,
) {
  const apiKey = randomBytes(32).toString("base64url");
  const targets = new Map<string, Target>();
  let preset = "version = 1\n";
  for (const [name, { file, context = 4096, timeout, fallback }] of models) {
    /* @info - the router changes some names, such as b:x to b:X, so it gets simple ones */
    const model = `${targets.size}-${name.replace(/[^\w.-]/g, "-")}`;
    preset += `[${model}]\nmodel = ${file}\nc = ${context}\n`;
    targets.set(name, { baseUrl: "", model, apiKey, timeout, fallback, local: true });
  }

  const first = [...targets.values()][0]!.model;

  let folder: string;
  try {
    folder = mkdtempSync(join(tmpdir(), "yeti-llama-"));
  } catch (error) {
    throw new Error(`Cannot make a folder in ${tmpdir()} (${(error as NodeJS.ErrnoException).code}). Check TMPDIR.`);
  }
  const cleanUp = () => rmSync(folder, { recursive: true, force: true });
  process.once("exit", cleanUp);
  writeFileSync(join(folder, "models.ini"), preset);

  const args = ["--host", "127.0.0.1", "--models-preset", join(folder, "models.ini"), "--models-max", "1", "--no-ui", "--offline"];

  let stopping = false;
  let failures = 0;
  let restart: NodeJS.Timeout | undefined;
  let stopChild = async () => {};
  let port = 0;

  async function launch() {
    port = await freePort();
    if (stopping) throw new Error("stopped");
    const baseUrl = `http://127.0.0.1:${port}/v1`;
    const { child, kill } = run(program, [...args, "--port", `${port}`], { LLAMA_API_KEY: apiKey, LLAMA_CACHE: folder });
    const startedAt = Date.now();
    let running = true;
    let ready = false;
    let output = "";
    const exited = new Promise<void>((resolve) => {
      child.once("error", (error) => {
        output = error.message;
        running = false;
        resolve();
      });
      child.once("exit", () => {
        running = false;
        /* @info - another program could take the port now, and must not get prompts */
        for (const target of targets.values()) target.baseUrl = "";
        kill("SIGKILL");
        /* @info - close comes after the last output, but never when a program outside the group holds it open */
        setTimeout(resolve, 1000).unref();
      });
      child.once("close", () => resolve());
    });
    /* @info - kept only until it is ready, because later output could hold parts of a conversation */
    const read = (chunk: Buffer) => void (output = ready ? "" : (output + chunk).slice(-2000));
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    stopChild = async () => {
      if (running) kill("SIGTERM");
      const timer = setTimeout(kill, STOP_MS, "SIGKILL");
      await exited;
      clearTimeout(timer);
    };

    while (running && !ready && !stopping && Date.now() - startedAt < START_MS) {
      /* @info - it must know the key and the models, so that another program that took the port first does not count */
      ready = await fetch(`${baseUrl}/models`, {
        headers: { authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(1000),
        proxy: false,
      } as RequestInit).then(async (res) => res.ok && (await res.text()).includes(`"${first}"`), () => false);
      if (!ready) await sleep(25);
    }
    if (!running || !ready || stopping) {
      const reason = running ? "no answer within 10 seconds" : "it stopped at once";
      await stopChild();
      const line = output.trim().split("\n").at(-1)!.replace(/^[\d.]+ [A-Z] /, "").replace(/\p{Cc}/gu, " ").slice(0, 300);
      throw new Error(`llama-server did not start: ${line || reason}`);
    }
    for (const target of targets.values()) target.baseUrl = baseUrl;
    void exited.then(() => {
      if (Date.now() - startedAt > 60_000) failures = 0;
      again("llama-server stopped");
    });
  }

  function again(reason: string) {
    if (stopping) return;
    const seconds = Math.min(2 ** failures++, 30);
    warn(`${reason}. Starting it again in ${seconds} s.`);
    restart = setTimeout(() => launch().catch((error: Error) => again(error.message)), seconds * 1000);
  }

  async function stop() {
    stopping = true;
    clearTimeout(restart);
    await stopChild();
    cleanUp();
    process.off("exit", cleanUp);
  }

  signal?.addEventListener("abort", stop);
  for (let attempt = 1; ; attempt++) {
    try {
      await launch();
      break;
    } catch (error) {
      const taken = await freePort(port).then(() => false, () => true);
      if (taken && attempt < 3 && !stopping) continue;
      await stop();
      throw error;
    }
  }
  return { targets, stop };
}
