/* Asks Yeti a few questions and prints how long the answers take. Shares the network of the device, not its limits. */
import { createServer } from "node:http";

const cloud = createServer((req, res) => {
  req.resume().on("end", () => res.writeHead(200, { "content-type": "application/json" }).end('{"choices":[]}'));
});
cloud.listen(9000, "127.0.0.1");

async function ask(label, model, repeat, max_tokens) {
  const start = performance.now();
  const messages = [{ role: "user", content: "Explain the sea. ".repeat(repeat) }];
  const res = await fetch("http://127.0.0.1:8080/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model, max_tokens, ignore_eos: true, temperature: 0, messages }),
  });
  const { timings } = await res.json();
  const speed = timings ? `, reads ${timings.prompt_per_second.toFixed(0)} and writes ${timings.predicted_per_second.toFixed(1)} tokens/s` : "";
  const seconds = ((performance.now() - start) / 1000).toFixed(1);
  console.log(`  ${label.padEnd(18)} ${res.status} from ${res.headers.get("x-yeti-model") ?? model} after ${seconds} s${speed}`);
}

await ask("first answer", "local", 1, 20);
await ask("60 tokens", "local", 40, 60);
await ask("large context", "big", 40, 20);
await ask("back to local", "local", 1, 20);
process.exit(0);
