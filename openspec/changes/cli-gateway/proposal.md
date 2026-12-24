# Proposal

## Why

Using several AI providers means a separate URL, key and setup in every app. The MVP gives one local,
OpenAI-compatible address from a single command, with no config file.

## What Changes

- New `yeti` command: `yeti --model ollama/llama3.1` starts a gateway on `http://127.0.0.1:8080/v1`.
- Supports Ollama, OpenAI, and any OpenAI-compatible server through `--url`.
- Forwards chat completions, streaming and non-streaming, and lists the configured models.
- Safe by default: local only, and a key is required before it can be opened to a network.

Not in this change: YAML config, Anthropic, fallback, limits, metrics, embeddings, the web UI, running models, and
publishing to npm.

## Capabilities

### New Capabilities

- `gateway-cli`: starting, configuring and stopping the gateway from the command line.
- `chat-proxy`: the OpenAI-compatible endpoints and how requests reach a provider.
- `gateway-auth`: who may use the gateway, and how provider keys are protected.

### Modified Capabilities

None.

## Impact

- New packages `packages/core` and `packages/cli`, plus the workspace files, a README and `docs/ROADMAP.md`.
- Runtime dependencies: `hono`, `@hono/node-server`. Development: `typescript`, `vitest`, `@types/node`.
- Changes the order in `docs/spec-v2.1.md`: CLI flags come before YAML, and OpenAI moves up from v0.4.
