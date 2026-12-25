# Tasks

- [x] 1. [cli] Share the host, port and `YETI_KEY` check between flags and file. Verify: AC1, AC4.
- [x] 2. [cli] Add `--config` and the config file. Verify: AC2, AC3, AC5.
- [x] 3. [root] Add `examples/yeti.yaml` and the README section. Verify: AC6.
- [x] 4. [cli] Show what is behind each name on the startup screen. Verify: `banner.test.ts`.

## Validation

Run on 2026-12-24:

- Type check passed. Lint skipped: no linter is chosen.
- Tests: core 25 of 25 and CLI 130 of 130 on Bun and on the program. On Node 20 and 24, 2 Bun-only tests are skipped.
- AC1 met: the existing CLI tests pass. One also checks the new usage line.
- AC2 to AC5 met: `config.test.ts`, and two process tests in `cli.test.ts` with two fake servers.
- AC6 met: the example started on Bun, on Node and as the program.
- Real run: a config with three models, one of them Ollama reached through `url`, answered a chat message and stopped with
  exit code 0 on SIGINT and SIGTERM. A missing `OPENAI_API_KEY` and a misspelled field each gave one line and exit code 1.
- Program: 46.1 MB, was 44.8 MB.

Review, fresh context, three lanes, round 1: changes requested, 4 major and 14 minor. A key next to a small YAML mistake
could be shown in 3 ways, and a missing test. All majors are fixed. Not changed: a file with 10,000 or more fields is
slow, and special files such as a named pipe can wait forever, because the person who starts Yeti chooses the file.

Round 2, on keys: pass, 4 minor. All fixed or written down as accepted limits. Those last fixes had no third review.
