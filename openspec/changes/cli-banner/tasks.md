# Tasks

- [x] 1. [cli] Add the startup screen and keep plain output for scripts. Verify: tests, and a real terminal session.

## Validation

Run on 2026-12-24: core 24 of 24 and CLI 43 of 43 on Bun and on the program. On Node, 2 Bun-only tests are skipped.
The program ran in real terminal sessions of 100 and 50 columns, with one and three models, and was checked by eye.
`NO_COLOR` gave no color codes, and piped output stayed at two plain lines.

Self-review, same session: both requirements are met. The tests were written with the code and were not run before it
existed, so no failing run was recorded.
