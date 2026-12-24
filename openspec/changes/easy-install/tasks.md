# Tasks

- [x] 1. [root] Add `install.sh`. Verify: AC1.
- [ ] 2. [root] Add the release workflow. Verify: AC2, after the user approves the push and the tag.
- [ ] 3. [root] Update the README after the first release is public. Verify: AC3.

## Validation

Run on 2026-12-24, before the first push:

- Tests on Bun and on the program: core 25 of 25, CLI 60 of 60. On Node, 2 Bun-only tests are skipped.
- AC1 met: 14 install tests. The packaged program was also installed into an empty home folder, and again while Yeti was
  running.
- AC2 and AC3 are open. The workflow has not run on GitHub, and the ARM64 program has not been built.

Review, fresh context: changes requested, 1 major and 4 minor. All fixed: installing as root, a folder in the way, a
draft from a manual run, a second draft after a failed upload, and a missing test. The fixes had no second review.
