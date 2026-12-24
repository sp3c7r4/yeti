# Proposal

## Why

Trying Yeti today takes Node.js, pnpm, a clone and a build. Most people will stop before the first chat.

## What Changes

- Every version tag builds the program for x64 and ARM64 Linux on GitHub and puts both in a draft release.
- One command downloads the right program, checks it and installs it.
- The README starts with that command. Building from source moves to the development section.

Not in this change: npm, Docker, Homebrew, Alpine (musl), 32-bit ARM, self-update.

## Capabilities

### New Capabilities

- `easy-install`: ready-made programs and the install command.

### Modified Capabilities

None.

## Impact

New `install.sh` and `.github/workflows/release.yml`, and the README. No new package. New external service: GitHub
Actions and Releases, free for public repositories. Actions used: `actions/checkout`, `actions/setup-node`,
`pnpm/action-setup`, `actions/upload-artifact`, `actions/download-artifact`, each pinned to a commit.
