# Tasks

- [x] 1. [core] Report each request as data. Verify: AC1.
- [x] 2. [cli] Print it with a colored time. Verify: AC2, AC3.

## Validation

Run on 2026-12-25. Lint skipped: no linter is chosen.

- Type check passed. Tests: core 27 of 27 and CLI 140 of 140 on Bun and on the program. On Node, 2 Bun-only tests are
  skipped. Program: 46.1 MB, unchanged.
- AC1 and AC2 met: `gateway.test.ts` and `log.test.ts`. 6 existing log checks now compare data instead of text, because
  the format changed.
- AC3 met: a streamed reply from Ollama in a real terminal showed both times. `/health` and the query did not appear.

Self-review, same session: the relay code gained one callback for the first part, and its break and disconnect tests pass
unchanged. The README describes the new line.
