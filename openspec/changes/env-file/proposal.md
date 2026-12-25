# Proposal

## Why

Keys must be loaded in every new terminal before Yeti starts. People already keep them in a `.env` file.

## What Changes

- Yeti reads keys from a `.env` file next to the config file, or in the current folder when there is no config file.
- The startup output names the keys that came from the file, never their values.
- The errors for a missing key say where to put it.

## Capabilities

### New Capabilities

- `env-file`: keys from a `.env` file.

### Modified Capabilities

- `yeti-runtime` (from `bun-engine`): Yeti itself now reads keys from `.env`. Bun still loads nothing by itself. A key in the
  terminal keeps working and wins.

## Impact

`packages/cli` only. No new package (Node and Bun both have `util.parseEnv`), no new flag.
