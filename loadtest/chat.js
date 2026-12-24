// Target: k6 v2.4.0. Run it through run.mjs, which starts the servers.
import http from "k6/http";
import { check } from "k6";

const streams = Number(__ENV.STREAMS || 0);

export const options = {
  scenarios: {
    // Streams last about 3 s, so a third of them must start every second to keep STREAMS open.
    chat: streams
      ? {
          executor: "constant-arrival-rate",
          rate: Math.round(streams / 3),
          duration: "9s",
          preAllocatedVUs: Math.round(streams * 1.5),
          maxVUs: streams * 3,
        }
      : { executor: "constant-vus", vus: 100, duration: "6s" },
  },
  thresholds: { checks: ["rate>0.99"], dropped_iterations: ["count==0"] },
  summaryTrendStats: ["med", "p(99)", "max"],
};

const body = JSON.stringify({ model: "m", stream: streams > 0, messages: [{ role: "user", content: "hi" }] });

export default function () {
  const res = http.post(`${__ENV.URL}/v1/chat/completions`, body, { headers: { "Content-Type": "application/json" } });
  check(res, { complete: (r) => r.status === 200 && r.body.includes(streams ? "[DONE]" : "hello") });
}

export function handleSummary({ metrics }) {
  const value = (name, stat) => metrics[name]?.values[stat] ?? 0;
  return {
    stdout: JSON.stringify({
      ok: value("checks", "rate"),
      dropped: value("dropped_iterations", "count"),
      requestsPerSecond: value("http_reqs", "rate"),
      firstByte: metrics.http_req_waiting.values,
      total: metrics.http_req_duration.values,
    }),
  };
}
