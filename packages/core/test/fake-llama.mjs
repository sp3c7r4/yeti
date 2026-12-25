#!/usr/bin/env node
/* A stand-in for llama-server in router mode. The names of the model files choose how it behaves. */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";

if (process.argv[2] === "--list-devices") {
  console.error("load_backend: loaded CUDA backend");
  console.log("Available devices:\n  CUDA0: NVIDIA GeForce GTX 1050 (3071 MiB, 2487 MiB free)");
  process.exit(0);
}

const flag = (name) => process.argv[process.argv.indexOf(name) + 1];
const preset = readFileSync(flag("--models-preset"), "utf8");
const has = (mode) => preset.includes(`/${mode}.gguf`);

const pidFile = preset.match(/^model = (.*\/leave-pid)\.gguf$/m)?.[1];
if (pidFile) writeFileSync(pidFile, `${process.pid}`);
/* From its second start on, it is not ready for a while, and writes down what it gets. */
const seenFile = preset.match(/^model = (.*\/late)\.gguf$/m)?.[1];
const lateUntil = seenFile && existsSync(seenFile) ? Date.now() + 700 : 0;
if (seenFile && !lateUntil) writeFileSync(seenFile, "");
let swaps = 0;
if (has("crash")) {
  console.error("0.00.133.294 E srv  server_run_r: subprocess is not enabled on this build");
  process.exit(1);
}
process.on("SIGTERM", () => has("stubborn") || process.exit(0));

const server = createServer(async (req, res) => {
  if (req.headers.authorization !== `Bearer ${process.env.LLAMA_API_KEY}`) return res.writeHead(401).end();
  if (req.url === "/v1/models" && Date.now() < lateUntil) return res.writeHead(503).end();
  if (req.url === "/v1/models") return res.end(JSON.stringify({ data: [...preset.matchAll(/^\[(.+)\]$/gm)].map(([, id]) => ({ id })) }));
  let text = "";
  for await (const chunk of req) text += chunk;
  if (Date.now() < lateUntil) appendFileSync(seenFile, text);
  const { model, stream, say } = JSON.parse(text);
  if (say === "swapped" || (say === "swapped once" && swaps++ === 0)) {
    return res.writeHead(400).end(`{"error":{"code":400,"message":"model name=${model} is not running","type":"invalid_request_error"}}`);
  }
  if (say === "bad") return res.writeHead(400, { "content-type": "application/json" }).end('{"error":"bad"}');
  if (say === "nothing") return;
  if (say === "die") process.exit(1);
  if (say === "fail") return res.writeHead(500).end();
  if (!stream) return res.end(JSON.stringify({ pid: process.pid, model, preset, folder: flag("--models-preset"), args: process.argv, env: process.env }));
  if (say === "timings") {
    const timings = { cache_n: 29, prompt_n: 1, predicted_n: 4 };
    return res.writeHead(200, { "content-type": "text/event-stream" }).end(`data: ${JSON.stringify({ choices: [{}], timings, asked: "stream_options" in JSON.parse(text) })}\n\ndata: [DONE]\n\n`);
  }
  res.writeHead(200, { "content-type": "text/event-stream" }).write('data: {"part":1}\n\n');
  res.write(say === "half" ? "\nproxy error: Failed to read connection" : "data: [DO");
  setTimeout(() => res.end(say === "half" ? "" : "NE]\n\n"), 20);
});
server.on("error", () => {
  console.error("0.00.054.337 E srv  server_run_r: exiting due to HTTP server error");
  process.exit(1);
});
setTimeout(() => server.listen(Number(flag("--port")), flag("--host")), has("slow") ? 700 : 0);
