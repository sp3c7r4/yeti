# Tasks

- [x] 1. [core] Try the next model when one fails. Verify: AC1, AC2, AC3, AC5.
- [x] 2. [cli] Add `fallback` to the config file and the startup screen. Verify: AC4.
- [x] 3. [root] Update the example and README. Verify: AC6.

## Validation

Run on 2026-12-25. Lint skipped: no linter is chosen.

- Type check passed. Tests: core 54 of 54 and CLI 148 of 148 on Bun and on the program. On Node, 2 Bun-only tests are
  skipped. Program: 46.1 MB, unchanged.
- AC1 to AC5 met: `gateway.test.ts` and `config.test.ts`, on Bun and on Node.
- AC6 met: a model behind a second Yeti, with Ollama as fallback. Running: the first model answered. Stopped: the fallback
  answered, also for a stream. Started again: the first model answered at once.

Review, fresh context, three lanes: spec PASS (5 minor), running it PASS (5 minor, about 24,000 requests), tests CHANGES
REQUESTED (4 major test gaps, no product defect). Fixed: all 4 test gaps, a password in a hand-made address and very long
paths in the log, an example that did not start with only `lab` turned on, a crash on a broken character in a model name,
and unclear wording. Not changed: a provider that breaks midway shows `interrupted` with the color of its waiting time.
The fixes had no second review.
