# Proposal

## Why

Load tests showed Bun serving 1,000 streams with a third of Node's memory and far less delay. Bun can also pack Yeti
into one file, so users need no other tools.

## What Changes

- Bun is the default engine. Node 22.12 or newer keeps working and stays tested.
- `pnpm build:bin` builds Yeti as one Linux program, as small as Bun allows.
- Yeti lifts Bun's default limit of 256 provider requests at once.
- A repeatable load test in `loadtest/`.

Not in this change: publishing downloads, ARM builds, and Bun-only APIs.

## Capabilities

### New Capabilities

- `yeti-runtime`: the engines Yeti runs on, and the single-file program.

### Modified Capabilities

None.

## Impact

- `packages/cli`, the root scripts, README and the agent docs.
- New development dependency: `bun`, pinned to 1.5.0, to build and test. No new runtime dependency.
- Replaces Node as the default in `docs/spec-v2.1.md`.
