# Tasks

- [x] 1. [core] Start, watch, restart and stop `llama-server`. Verify: AC1 to AC4 with a fake script.
- [x] 2. [core] Break a local stream that ends without `[DONE]`. Verify: AC6.
- [x] 3. [cli] `--model <path>.gguf`, `file`, `context` and `llama`, messages, startup screen. Verify: AC5, AC7.
- [x] 4. [root] Example, README, and a real run. Verify: AC8.

## Validation

Run on 2026-12-25. Lint skipped: no linter is chosen.

- Type check passed. The suites ran at the same time, twice. This found a real race for the port, which is fixed and tested.
- AC1 to AC7 met: `llama.test.ts`, `cli.test.ts`, `args.test.ts` and `config.test.ts`. The existing tests pass unchanged, apart from
  one type and one added case.
- AC8 met with the program, llama.cpp b13710 and Qwen 2.5 0.5B: Yeti starts in 0.4 s, first answer 1.7 s, next 0.4 s, swap
  1.9 s. A broken file moved to its fallback. A model killed midway broke the stream, and answered the next request. A killed
  router was back after 1 s. SIGINT while answering took 0.2 s. Nothing was left, also after `kill -9` with Node. The router's
  environment held no provider key, and no prompt was in the output.
- Ollama's `llama-server`, and one with a missing library, each stop Yeti with one clear line.
