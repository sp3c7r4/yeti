# Proposal

## Why

Yeti starts with two plain lines. A startup screen makes it recognizable and shows what a user needs next.

## What Changes

- In a terminal, `yeti` starts with the Yeti logo, its name and version, the address, the models and who has access.
- Output that is piped or logged stays as the two plain lines, so scripts keep working.

## Capabilities

### New Capabilities

- `startup-screen`: what Yeti shows when it starts.

### Modified Capabilities

None.

## Impact

`packages/cli` only. No new dependency.
