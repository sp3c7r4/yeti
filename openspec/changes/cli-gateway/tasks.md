# Tasks

## 1. Workspace

- [x] 1.1 [root] Create the pnpm workspace, both packages, TypeScript config, with `"license": "Apache-2.0"` in each
  `package.json`. Verify: `pnpm build` and
  `pnpm test` pass with one trivial test, which 2.1 replaces.

## 2. Core

- [x] 2.1 [core] Forward chat completions with the model name mapped and OpenAI-shaped errors. Verify: `chat-proxy`
  tests for normal, provider error, bad request, unknown model, oversized body and unreachable provider.
- [x] 2.2 [core] Stream responses and cancel on disconnect. Verify: tests for the first chunk arriving early, client
  disconnect and a provider failure during a stream.
- [x] 2.3 [core] Add `GET /v1/models` and `GET /health`. Verify: route tests.
- [x] 2.4 [core] Add the key check, content type check, `Host` check and request log. Verify: every request-level
  `gateway-auth` scenario has a test.

## 3. CLI

- [x] 3.1 [cli] Parse flags and environment into gateway settings. Verify: tests for each valid form and each
  `gateway-cli` input error, including network access without a key.
- [x] 3.2 [cli] Start, print the URL, and stop on SIGINT and SIGTERM. Verify: tests run the built command for start, port
  in use, help, version and a stop during a stream.

## 4. Finish

- [x] 4.1 [root] Update the README for the working CLI, write `docs/ROADMAP.md`, and remove the *(planned)* marks that no longer apply. Verify:
  every README command has been run as written, except the OpenAI example.
- [x] 4.2 [root] Run Gate 3 and check AC1 to AC5. Verify: results are in a "## Validation

Run on 2026-12-24, Node 24.20.0, WSL, after the review fixes.

- `pnpm typecheck`, `pnpm test`, `pnpm build`: pass. Core 24 of 24, CLI 35 of 35.
- Lint: skipped, no linter is chosen.
- `pnpm add -g ./packages/cli` in a throwaway pnpm home: `yeti --version` printed `0.1.0`. Run before the review fixes.
- Built CLI with `curl` against a local fake provider: models 200, chat 200, stream 200 in two parts, unknown model 404,
  provider stopped 502, SIGINT exit 0. Run before the review fixes.
- Stalled client: the provider had sent 6 MB of a 400 MB stream, and memory stayed at 91 MB.

| Check | Result |
| --- | --- |
| AC1 real model | Met: Ollama with `qwen2.5:0.5b`, through the built program, with `curl` and the official `openai` library |
| AC2 every scenario tested | Met: mapped scenario by scenario in the review. Later scenarios came with their tests. |
| AC3 stop during a stream | Met: SIGINT and SIGTERM, each sent twice, exit 0 in under 2 seconds |
| AC4 no keys or content in output | Met for success, 401, 502, broken stream, unusable key and shutdown |
| AC5 runtime dependencies | Met: `hono` and `@hono/node-server` only |

With the real model: a normal answer ("Paris."), a stream in 37 pieces with the first after 142 ms, an early cancel, a
model that is not installed (404 from Ollama), and Ctrl+C during a stream (exit 0).

The README example with an OpenAI model has not been run, because no OpenAI key was available.

## Review

Fresh context, one round, three lanes: spec conformance, test honesty, live security. All three asked for changes.

- **Blockers, fixed:** provider redirects were followed; a broken provider stream could print completion text; two tests
  hid or missed failures.
- **Minor, fixed:** unlogged rejections, wrong status in the log, repeated Ctrl+C, unclear listen and key errors, and
  gaps in the Host, log, body limit and error tests.
- **Accepted:** precision of very large whole numbers, recorded in `design.md`.

Each behaviour fix has a test that failed before it. The fixes have not had a second fresh review.
