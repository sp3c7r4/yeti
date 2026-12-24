# Tasks

- [x] 1. [core] Serve the page with its security policy. Verify: route tests, and a browser test of every scenario.
- [x] 2. [cli] Add `--chat` and show the address. Verify: tests for the flag and both kinds of output.
- [x] 3. [root] Document it in the README. Verify: run the command as written.

## Validation

Run on 2026-12-24: core 25 of 25 on Bun and Node. CLI 46 of 46 on Bun and on the program, and 44 on Node, where 2
Bun-only tests are skipped.

A real browser (headless Chromium) ran 25 checks against the program: every scenario in the spec, dark, light and phone
size, and a chat with `qwen2.5:0.5b` in Ollama. These checks are not in the repo, because they need a new dependency.

Review, fresh context: two reviewers, both PASS. Fixed after review: a failed connection was not shown while the page
asked for a key, a stream that reported an error stayed open, and three gaps in the tests. The fixes had no second
review. One reviewer saw one CLI test fail once in 15 runs and did not record which. It has not happened again.
