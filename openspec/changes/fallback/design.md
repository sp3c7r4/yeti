# Design

- **D1:** `fallback` holds the `name` of another model in the file. Fallbacks can follow each other: `fast` to `cloud`,
  then `cloud` to `backup`. A circle is a config error, so a request always ends.
- **D2:** off unless written. A prompt can then leave the machine, so this must be the user's choice.
- **D3:** the routing loop in `packages/core/src/server.ts` is the only place that picks the next model.
- **D4:** a fallback happens only before any part of the answer, including its status, has reached the app. After that, a break ends the
  connection as it does now, because two half answers cannot be joined.
- **D5:** a model with a fallback gets a connection check of at most 3 seconds before the request is sent. Measured with a
  machine that is off: Node gives up after 10 seconds, and Bun had not given up after 45. It is a separate step because
  `fetch` has no connection time limit that works on both engines, and a limit on the whole request would cut off slow
  models. A busy model is not skipped: Linux accepts the connection, not the program. A frozen program still accepted
  200 of 200 connections. If the check passes and the request then fails, the next model is used as well.
- **D6:** each model gets the same request with its own model name and only its own key.
- **D7:** every request tries the first model again. When it is back, it is used at once. The cost: a model that answers
  429 is still asked every time, and all of its traffic, with its price, moves to the fallback while that lasts.
- **D8:** the request body is read once and kept until a model has answered, as it is today, so it can be sent again.
- **D9:** the log names the first failure too, because the last answer is often the less useful one.

## What counts as a failure

| First model | Yeti |
| --- | --- |
| Cannot be reached (refused, unknown host name, TLS error), or the connection check takes over 3 seconds | next model |
| Connection breaks before the status and headers arrive | next model |
| 429 (too many requests) or any 5xx | next model |
| Any other status, such as 400, 401 or 404 | answer goes to the app unchanged |
| Breaks after the status and headers | connection ends, as now |
| The app disconnects | stop, no further model |

A 401 or 404 means a wrong key or a missing model. Using the fallback would hide that mistake, and could cost money.

A fallback can refuse a setting that the first model accepts, such as a tool format. The app then gets that 400, and
`x-yeti-model` and the log show which model sent it.

When every model fails, the app gets the answer of the last one, or 502 `upstream_unreachable` if it could not be reached.

Rejected: a time limit for the answer (a long reply without streaming would be cut off, and small machines can need
minutes to load a model), a list of fallbacks per model (D1 already allows more than one), and falling back on every
error.

## Config

```yaml
models:
  - name: fast
    model: ollama/qwen2.5:0.5b
    fallback: cloud

  - name: cloud
    model: openai/gpt-4o-mini
```

`models[].fallback` is optional. The key of the fallback model must be set when Yeti starts, as for any model.

| Problem | Message |
| --- | --- |
| Unknown name | `yeti.yaml: models[0].fallback must be the name of another model in this file` |
| Circle, or itself | `yeti.yaml: models[0].fallback leads back to the same model` |

## HTTP

`POST /v1/chat/completions`, same key rule. New response header `x-yeti-model` with the name of the model that answered,
only on models with a `fallback`. Characters that a header cannot hold are percent-encoded. OpenAI has no such header, and clients ignore it. The body is unchanged, so its `model`
is the name that the answering provider uses.

Log: one line for each request, as now. With a fallback it reads `812ms /v1/chat/completions fast 503 > cloud 200`, or
`fast unreachable > cloud 200`.

Startup screen: `fast  →  ollama/qwen2.5:0.5b, then cloud`.

## Order of work

Routing in core, config field, startup screen, then the example and README.

## Acceptance checks

- **AC1:** each row of the failure table has a test with fake providers. A normal and a streamed request are both covered.
- **AC2:** the fallback receives the same request with its own model name and key, and never the key of the first model.
- **AC3:** an address that does not answer moves on after about 3 seconds, on Bun and on Node.
- **AC4:** three models in a row work, and a circle does not start.
- **AC5:** models without `fallback` behave exactly as before: all existing tests pass unchanged.
- **AC6:** a real run: Ollama model first, stopped server, answer from the fallback, and back again.

Not covered: a program that accepts the connection but never answers, such as a frozen Ollama. The app waits, as it does
now. The later change `answer-timeout` adds an optional time limit for this.

Review: fresh context, because this touches routing, streaming, keys and the config format.
