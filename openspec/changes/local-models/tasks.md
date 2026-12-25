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

### After review round 1

Three fresh reviews of `2b7b9d7` asked for changes. Fixed: prompts sent to an unchecked port during a restart,
a hang when a script starts `llama-server`, a wrong 400 after a swap, a start that could not be cancelled fully, a restart test that
proved nothing, tests that needed port 8080, and unclear messages. Open: the gap at `kill -9` during a start (D5).

- Tests: Bun 70 + 196, Node 24 70 + 194 with 2 skipped, program 196. No process left. Program: 46.2 MB.
- Real swaps while clients leave: without the fix 7 of 15 rounds had the wrong 400, now 0 of 6.
- GTX 1050 against the processor, Qwen 2.5 0.5B, 200 tokens: about 60 against 32 tokens per second, 3.4 s against 6.3 s. Reading
  431 tokens: about 2200 against 109 per second. The very first answer on the card took 193 s, once, on a busy machine.
- Card memory: 420 MB before, 901 MB with the model, 395 MB after a normal stop and after `kill -9`.

### After review round 2

One fresh review of the fixes found two more problems, both with a script as `llama`: a server that ignores SIGTERM kept running,
and a helper that holds the output open hid a crash. Both fixed and tested, along with the weak tests it named. Not reviewed again.

- Tests: Bun 72 + 196, Node 24 72 + 194 with 2 skipped, program 196.
- Six deliberate breaks in a copy: five fail a test. The sixth, no guard against a restart while stopping, is caught by a second
  check in the code.
- Real model on the GTX 1050 again: answers, a swap, a killed router that came back, and a clean stop.
