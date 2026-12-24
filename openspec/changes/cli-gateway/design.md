# Design

## Context

There is no code yet. The untested handoff code in `docs/reference/v0.1-source.md` is a starting point for the proxy.

## Decisions

| # | Decision | Why |
| --- | --- | --- |
| D1 | Flags only, parsed with Node's `parseArgs`. No YAML or Zod yet. | One command is the MVP, and it needs no dependency. |
| D2 | One provider function: base URL plus optional key. | Ollama, OpenAI and `--url` servers all speak the same format. |
| D3 | Return the provider's response stream untouched. | Streaming works without parsing it. |
| D4 | Two packages: `core` (gateway) and `cli` (flags and signals). | Spec v2.1, principle 9. |
| D5 | Build with `tsc`, not `tsdown`. | It emits plain files and keeps the CLI's first line, with one less dependency. |
| D6 | Keys come from environment variables, never flags. | Flags are visible in the process list and shell history. |
| D7 | Local use needs no key. Network use does. | No setup friction, and no open relay for paid keys. |
| D8 | On shutdown, close open connections immediately. | A long stream must not block Ctrl+C. |

## Rejected

- **LiteLLM-style Anthropic support now:** its native API needs translation. It is the next provider.
- **Checking that a provider is up at startup:** Ollama may start later. The 502 message explains the problem instead.
- **`OLLAMA_HOST`:** it can hold a listen address such as `0.0.0.0`. Use `--url` for Ollama on another machine.

## HTTP

| Route | Key | Statuses from Yeti |
| --- | --- | --- |
| `POST /v1/chat/completions` | if `YETI_KEY` is set | 400, 401, 403, 404, 413, 415, 502, otherwise the provider's |
| `GET /v1/models` | if `YETI_KEY` is set | 200, 401, 403 |
| `GET /health` | never | 200 |

Differences from OpenAI: the `model` field in a response is the provider's name (`llama3.1`), because the body is passed
through. Whole numbers above 2^53 lose precision, because the request is parsed to change the model name. An unexpected
fault inside Yeti returns 500.

## CLI

```
yeti --model <name> [--model <name>...] [--url <url>] [--host <host>] [--port <port>]
yeti --help | --version
```

Environment: `OPENAI_API_KEY`, `YETI_KEY`, `YETI_UPSTREAM_KEY`. Exit codes: 0 for success or a clean stop, 1 for any
error.

## Order of work

Workspace, then `core`, then `cli`, then README and full validation.

## Risks

- Node's `fetch` gives up after 5 minutes without data. A slow non-streaming reply on a small device could hit this.
  Streaming avoids it. Raise the limit if it happens in practice.

## Acceptance checks

- **AC1:** a real `curl` chat through the built CLI returns a reply, streamed and not streamed.
- **AC2:** every scenario in the three specs has a passing test that uses a fake provider.
- **AC3:** Ctrl+C during a stream exits with code 0 within 2 seconds.
- **AC4:** no key or prompt text appears in the output of any test run.
- **AC5:** the only runtime dependencies are `hono` and `@hono/node-server`.
