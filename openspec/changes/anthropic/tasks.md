# Tasks

- [x] 1. [cli] Provider table, `anthropic/<model>` in flags and config file, messages, startup screen. Verify: AC1 to AC5.
- [x] 2. [cli] Help text. [root] Example and README, with the limits. Verify: AC6.
- [ ] 3. [root] Real Claude check, only with approval. Verify: AC7.

## Validation

Run on 2026-12-25. Lint skipped: no linter is chosen.

- Tests first: 8 failed because `anthropic/` was unknown, then all passed.
- Type check passed. Tests: core 55 of 55 and CLI 157 of 157 on Bun, CLI 157 of 157 on the program. On Node, core 55 of
  55 and CLI 155 with 2 Bun-only tests skipped. Program: 46.1 MB, unchanged.
- AC1 to AC5 met: `args.test.ts`, `config.test.ts` and `banner.test.ts`.
- AC6 met: the program with a fake key returned Anthropic's own 401 in the OpenAI error shape, for a normal request, a
  streamed one, and through a fallback. The fake key was in neither the output nor the log. Without a key, Yeti stopped
  with exit code 1 and named `ANTHROPIC_API_KEY`.
- AC7 not run: it needs a real key and approval. The README says that real answers are untested.

Review, fresh context, three lanes: spec PASS (2 minor), tests PASS (4 minor, 21 of 27 planted mistakes caught), running
it PASS (2 minor). Fixed: a missing limit in the README and all 4 test gaps, then every suite was run again. In the
Backlog: odd model names such as `openai//x`, which were possible before. Not changed: the older specs of `cli-gateway`
and `config-file` keep their text from before this change. The fixes had no second review.
