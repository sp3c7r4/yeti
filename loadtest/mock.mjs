/* @info - a fake model server: streams 30 chunks over about 3 seconds, or answers at once without "stream" */
import cluster from "node:cluster";
import { createServer } from "node:http";

if (cluster.isPrimary) {
  for (let i = 0; i < 3; i++) cluster.fork();
} else {
  const chunk = `data: {"choices":[{"delta":{"content":"hello "}}]}\n\n`;
  createServer(async (req, res) => {
    let text = "";
    for await (const part of req) text += part;
    if (!JSON.parse(text).stream) {
      return res.writeHead(200, { "content-type": "application/json" }).end('{"choices":[{"message":{"content":"hello"}}]}');
    }
    let sent = 0;
    const timer = setInterval(() => {
      if (sent === 0) res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(chunk);
      if (++sent === 30) {
        clearInterval(timer);
        res.end("data: [DONE]\n\n");
      }
    }, 100);
    res.on("close", () => clearInterval(timer));
  }).listen(18081, "127.0.0.1");
}
