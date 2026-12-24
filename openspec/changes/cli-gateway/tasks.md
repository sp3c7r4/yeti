# Tasks

## 1. Workspace

- [ ] 1.1 [root] Create the pnpm workspace, both packages, TypeScript config, with `"license": "Apache-2.0"` in each
  `package.json`. Verify: `pnpm build` and
  `pnpm test` pass with one trivial test, which 2.1 replaces.

## 2. Core

- [ ] 2.1 [core] Forward chat completions with the model name mapped and OpenAI-shaped errors. Verify: `chat-proxy`
  tests for normal, provider error, bad request, unknown model, oversized body and unreachable provider.
- [ ] 2.2 [core] Stream responses and cancel on disconnect. Verify: tests for the first chunk arriving early, client
  disconnect and a provider failure during a stream.
- [ ] 2.3 [core] Add `GET /v1/models` and `GET /health`. Verify: route tests.
- [ ] 2.4 [core] Add the key check, content type check, `Host` check and request log. Verify: every request-level
  `gateway-auth` scenario has a test.

## 3. CLI

- [ ] 3.1 [cli] Parse flags and environment into gateway settings. Verify: tests for each valid form and each
  `gateway-cli` input error, including network access without a key.
- [ ] 3.2 [cli] Start, print the URL, and stop on SIGINT and SIGTERM. Verify: tests run the built command for start, port
  in use, help, version and a stop during a stream.

## 4. Finish

- [ ] 4.1 [root] Update the README for the working CLI, write `docs/ROADMAP.md`, and remove the *(planned)* marks that no longer apply. Verify:
  every README command has been run as written.
- [ ] 4.2 [root] Run Gate 3 and check AC1 to AC5. Verify: results are in a "## Validation" section below.
