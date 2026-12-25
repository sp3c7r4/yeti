# Tasks

- [x] 1. core: wait for the start of an answer, with a time limit
- [x] 2. core: move to the fallback, 504 and the log
- [x] 3. cli: `timeout` in the config file
- [x] 4. Example, README and ROADMAP

## Validation

Run on 2026-12-25. Lint skipped: no linter is chosen.

- The new tests failed first: Yeti waited until the test gave up.
- AC8 with real llama.cpp and Qwen, `timeout: 4`: a paused model process moved to its fallback after 4.0 s, with and without
  streaming. A 15 s stream arrived whole. Without a fallback: 504 after 4.0 s. After the pause the model answered again. A cold
  first load took longer than 4 s and also moved on, as D4 says. SIGINT with a paused model: code 0, nothing left.
- Two fresh reviews found no serious bug. Fixed: an error answer now counts as soon as its headers arrive, so a wrong key is never
  hidden, a README line that was no longer true, and six weak or missing tests. The fixes were tested, not reviewed again.
- Tests: Bun 90 + 208, Node 24 90 + 206 with 2 skipped, program 208. The 32 MB test got more time, because it ran out of its 5 s
  when the machine was busy.
