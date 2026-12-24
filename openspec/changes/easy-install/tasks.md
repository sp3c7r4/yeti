# Tasks

- [x] 1. [root] Add `install.sh`. Verify: AC1.
- [x] 2. [root] Add the release workflow. Verify: AC2, after the user approves the push and the tag.
- [x] 3. [root] Update the README after the first release is public. Verify: AC3.

## Validation

Run on 2026-12-24:

- Tests on Bun and on the program: core 25 of 25, CLI 60 of 60. On Node, 2 Bun-only tests are skipped.
- AC1 met: 14 install tests. The packaged program was also installed into an empty home folder, and again while Yeti was
  running.
- AC2 met: the `v0.1.0` run on GitHub passed on x64 and ARM64, and the draft held both programs and `SHA256SUMS`. Both
  checksums matched. Run: https://github.com/sp3c7r4/yeti/actions/runs/51666430797
- AC3 met: the README command installed Yeti 0.1.0 into 2 empty home folders. The files are identical to the checked
  draft, and the installed program answered through a real Ollama model.
- 2 other real attempts failed cleanly, with exit code 1 and nothing installed. One ran seconds after publishing and got
  a 404 for `SHA256SUMS`, which was available soon after. The other was a slow download that ended in a TLS error.
- Not tested: a real Raspberry Pi.

Review, fresh context: changes requested, 1 major and 4 minor. All fixed: installing as root, a folder in the way, a
draft from a manual run, a second draft after a failed upload, and a missing test. The fixes had no second review.
