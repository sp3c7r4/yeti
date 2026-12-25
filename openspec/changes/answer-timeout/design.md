# Design

Measured with a prompt that takes long to read, streamed:

| Server | Status and headers | First bytes |
| --- | --- | --- |
| llama.cpp b13710, first request | 3.8 s | 33.8 s, only an SSE comment (`:`), sent every 30 s as a sign of life |
| Ollama | 4.2 s | 4.2 s, with content |

Without streaming, both send everything at once, when the model has finished.

- **D1:** headers do not prove that a model answers, so Yeti waits for the first bytes that are more than SSE comments.
- **D2:** what arrives before that is held back and then sent on unchanged. At most 8 KB; more than that counts as an answer.
- Only for good answers (2xx). The headers of an error say enough, and a wrong key must not hide behind the fallback.
- A stream that breaks before its first data counts as unreachable, so the fallback answers.
- **D3:** when the time is over, the request to the provider is cancelled, so the model stops working on it.
- **D4:** connecting and loading a local model count too. That is the time the app really waits.
- **D5:** no default. A small machine can need minutes, and the first answer on an old graphics card took 193 s.

`fallback` rejected a time limit, because it would cut off long answers without streaming. That is still true, so the limit is
optional and the README says so.

Rejected: a limit for the whole answer, a limit on pauses in the middle of a stream (the answer has started, so no fallback is
possible), and a flag.

## Config

```yaml
models:
  - name: local
    file: models/qwen.gguf
    timeout: 60 # seconds to wait for the answer to start
    fallback: cloud
```

| Problem | Message |
| --- | --- |
| Not a whole number from 1 to 3600 | `yeti.yaml: models[0].timeout must be a whole number of seconds from 1 to 3600` |

## HTTP

`POST /v1/chat/completions`, key as before. New: 504 when the last model runs out of time.

```json
{"error":{"message":"The model did not start to answer within 60 s","type":"api_error","code":"upstream_timeout"}}
```

Log: `60.0s /v1/chat/completions local timeout > cloud 200`.

## Order of work

core (request and tests), cli (config and tests), example, README, ROADMAP.

## Acceptance checks

- **AC1:** a provider that accepts and stays silent: the fallback answers, the log says `timeout`, and the provider sees the
  request end.
- **AC2:** the same after headers, and with only comments. Without a fallback: the exact 504.
- **AC3:** a stream that starts in time runs longer than the limit and arrives whole, comments included.
- **AC4:** without streaming, a slow answer counts as failed and a fast one arrives whole.
- **AC5:** a client that leaves while Yeti waits: no fallback, no timer left.
- **AC6:** without `timeout`, all existing tests pass unchanged.
- **AC7:** each config message, exactly.
- **AC8:** a real run: a paused model process moves to its fallback.

Review: fresh context, because this touches streaming, fallback and the config format.
