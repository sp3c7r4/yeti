# Proposal

## Why

The model list on the startup screen is hard to read: the arrow and "then fast" do not explain themselves, some rows are empty,
and one long file name can push the logo away.

## What Changes

- The models are in a table with borders and headings: Model, Runs on, Real name and Backup.
- The table is below the logo, so its width no longer decides whether the logo fits.

## Capabilities

### New Capabilities

- `model-table`: the models on the startup screen.

### Modified Capabilities

None. Plain output for scripts stays the same.

## Impact

`packages/cli` only. No new package, setting or flag.
