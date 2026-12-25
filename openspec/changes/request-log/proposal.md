# Proposal

## Why

The request log is a plain list of numbers. Nobody can see at a glance whether a reply was fast, and it does not say
which path was called.

## What Changes

- Each line starts with the waiting time in a colored box: green is good, yellow is fair, red is slow or failed.
- Each line shows the path. All routes are logged except `/health`, which monitoring tools call all the time.

## Capabilities

### New Capabilities

- `request-log`: one readable line for each request.

### Modified Capabilities

None. This replaces the line format in `cli-gateway`. What may be logged stays the same.

## Impact

`packages/core` reports each request as data, `packages/cli` prints it. No new package. The line format changes, so a
script that reads the log must be updated.
