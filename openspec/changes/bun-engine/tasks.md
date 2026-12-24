# Tasks

- [x] 1. [root] Pin `bun`, and add `build:bin`, `test` (Bun), `test:node` and `test:bin`. Verify: each script passes.
- [x] 2. [cli] Lift the request limit and skip `.env` files. Verify: tests for 300 requests at once and for `.env`.
- [x] 3. [root] Commit `loadtest/` with the program as a target. Verify: AC3.
- [x] 4. [root] Update README, `AGENTS.md`, `CLAUDE.md` and the roadmap. Verify: install steps run as written.

## Validation

Run on 2026-12-24, WSL x64, Bun 1.5.0, Node 24.20.0.

- `pnpm typecheck`: pass. Lint: skipped, no linter is chosen.
- `pnpm test` (Bun): core 24 of 24, CLI 40 of 40. `pnpm test:node`: core 24, CLI 38 of 38
  (2 Bun-only tests skipped).
  `pnpm test:bin`: 40 of 40.
- The 300-request test fails with "256" when the restart is removed.
- README install steps run from a clean copy. The program printed `0.1.0` with an empty environment.
- Program size: 44.8 MB.

| Check | Result |
| --- | --- |
| AC1 tests on both engines and the program | Met |
| AC2 under 50 MB, empty `PATH` | Met |
| AC3 1,000 streams, none dropped | Met on a quiet machine, 2 of 2 runs each |

At 1,000 streams the first text took 102 ms (median), against 101 ms straight from the fake provider. Peak memory was
109 to 111 MB on Bun and 80 to 83 MB for the program. While another process was using about 3 CPU cores, 2 of 4 Bun runs
dropped 65 and 97 requests.

## Review

Fresh context, one round, one reviewer covering spec, tests and live behavior.

- **Blocker, fixed:** Bun sent local prompts and keys through `HTTP_PROXY`.
- **Minor, fixed:** `bunfig.toml` in the current folder could run code, a failed restart stopped Yeti, a path check was
  too loose, two tests proved too little, and the README left out the glibc requirement.

Three new tests failed before the fixes. The path check fix has no test. The fixes have not had a second fresh review.
