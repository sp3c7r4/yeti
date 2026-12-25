# Design

Measured with a short question:

| Server | Streamed | Streamed with `include_usage` | Whole answer |
| --- | --- | --- | --- |
| Ollama | no tokens | one extra part, `choices: []` and `usage` | `usage` |
| llama.cpp b13710 | `timings` with token counts in the last part | the same as Ollama, and `timings` moves there | `usage` |
| OpenAI | not measured | the same, and `usage: null` in every other part | `usage` |

Anthropic documents `stream_options` as fully supported on its OpenAI-compatible address. Not tested: no key.

- **D1:** counts live in memory and start at zero with Yeti. The spec wants state behind a simple in-memory default, and most
  needs are "since I started it". Keeping them on disk can come with limits, which need it.
- **D2:** without `include_usage`, streams have no tokens, and most apps stream. So Yeti adds it for Ollama,
  OpenAI and Anthropic. Not for a `url`, which can refuse it, and not for a model file: there `timings` already has the counts, and
  asking would take `timings` away from the app.
- **D3:** the extra part has an empty `choices` list, which breaks apps that read `choices[0]`. So it is left out unless the app
  asked. All other bytes pass on unchanged and at once: only an event that is not complete yet is held, up to 64 KB. A larger one
  passes on unread. The `usage: null` that OpenAI adds to the other parts stays.
- **D4:** for a whole answer, Yeti keeps a copy of up to 1 MB to read `usage`. A larger one is uncounted.
- **D5:** one entry for each configured model, so a client cannot make the list grow.
- **D6:** a try counts for the model it went to. An error that goes to the app, such as 400 or 401, counts as failed too.
- **D7:** when a client leaves early, the tokens stay uncounted. The provider may still charge for it, and the README says so.

Rejected: estimating tokens (wrong for every model in a different way), prices (they change, and differ for each account),
Prometheus `/metrics` now (easy to add from the same counts when someone needs it), and a flag.

## HTTP

`GET /v1/usage`, key as for `/v1/models`. Status 200, 401, 403.

```json
{
  "object": "usage",
  "since": "2026-12-25T16:10:48.000Z",
  "models": [
    {
      "id": "fast",
      "requests": 12,
      "failed": 1,
      "interrupted": 0,
      "as_fallback": 0,
      "average_first_ms": 420,
      "input_tokens": 3100,
      "output_tokens": 840,
      "uncounted": 1
    }
  ]
}
```

`average_first_ms` is over answers that worked, and `null` before the first one. `uncounted` is the number of answers without a
token report.

## Log

`318ms /v1/chat/completions fast 200 30 in, 4 out`. Without a report, the last part is left out.

## Order of work

core (counting and route), core (streams), cli (log line), README, ROADMAP.

## Acceptance checks

- **AC1:** exact counts for a normal request, a failure, a fallback, an interruption, a wrong key and an unknown model.
- **AC2:** a stream without `include_usage`: byte for byte the provider's stream without the extra part, also when events are cut at
  any byte. With it: everything.
- **AC3:** `url` models and model files get the request unchanged, also as a fallback.
- **AC4:** a text that looks like a token report inside an answer changes nothing.
- **AC5:** events over 64 KB arrive whole, also when cut inside their last line breaks. Answers over 1 MB too, uncounted.
- **AC6:** `/v1/usage` with a missing, wrong and right key, and with a foreign host name.
- **AC7:** the first part of a stream is not later than before, by the load test.
- **AC8:** a real run: Ollama, a model file and OpenAI, streamed and whole, with the counts compared to what they report.

Review: fresh context, because this touches streaming and adds a route.
