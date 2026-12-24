# Design

- **D1:** build each program on its own kind of machine (`ubuntu-24.04` and `ubuntu-24.04-arm`). `bun compile --trim`
  refuses to build for another processor.
- **D2:** the workflow stops at a draft release, so a mistake is never public before a person looks at it.
- **D3:** one x64 program. It needs glibc 2.17 or newer.
- **D4:** a POSIX `sh` script with `curl`, `tar` and `sha256sum`. All work happens inside a function called on the last
  line, so a download that is cut off runs nothing.
- **D5:** the build job can only read the repository. Only the job that creates the draft can write to it.

The checksum catches a broken download. It does not protect against someone who controls the repository.

Rejected: npm (needs Node.js), Docker (heavier than the program), cross-building (D1).

## CLI

`curl -fsSL https://raw.githubusercontent.com/sp3c7r4/yeti/main/install.sh | sh`. Exit codes: 0 installed, 1 not
installed. Files: `yeti-linux-x64.tar.gz`, `yeti-linux-arm64.tar.gz`, `SHA256SUMS`.

## Acceptance checks

- **AC1:** tests with a fake `curl` and `uname` cover both processors, an unsupported system, a failed download and a
  wrong checksum.
- **AC2:** the workflow passes on both machines and the draft holds three files.
- **AC3:** after publishing, the README command installs a working `yeti` in an empty home folder.

Not covered: a real Raspberry Pi.
