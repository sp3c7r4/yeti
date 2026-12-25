# Tasks

- [x] 1. cli: read the file, and its tests
- [x] 2. cli: show the origin, and clearer errors
- [x] 3. README, help and ROADMAP

## Validation

Run on 2026-12-25. Lint skipped: no linter is chosen.

- The new tests failed first. One older test said that `.env` is ignored. The user changed that rule, so the test now covers only
  `bunfig.toml`, and a new one checks that nothing from `.env` enters the environment of Yeti or a model program.
- Tests: Bun 115 + 222, Node 24 115 + 220 with 2 skipped, program 222. Program: 46.3 MB.
- Real run: `yeti --config` with the OpenAI key only in `.env` got an answer from OpenAI, and no key was in the output.

### After the review

One fresh review found no key leak and no blocker. Fixed: the older `yeti-runtime` spec that said the opposite, a line named
`constructor` that stopped Yeti, and an unreadable `.env` that stopped Yeti even when it was not needed (now a warning). Tests
added for these, for an empty value, for the folder above and for the real start screen. Tested, not reviewed again. Left as it is:
a `.env` that is a pipe without a writer makes Yeti wait.
