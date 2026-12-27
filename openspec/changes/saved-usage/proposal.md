# Proposal

## Why

The counts and charts start at zero whenever Yeti stops. Nobody can see how much a model was used this week, and a monthly limit cannot
work without it.

## What Changes

- Yeti saves its counts for each model and hour in a small SQLite file, for 90 days.
- The dashboard gets a switch: 1 hour, 24 hours, 7 days, 30 days. Cards, charts and table always show the same time.
- `GET /v1/usage?range=24h` returns the counts of that time.
- Saving is always on. The user decided against a setting for it.

## Capabilities

### New Capabilities

- `saved-usage`: counts that survive a restart, and time ranges.

### Modified Capabilities

- `usage`: "since its start" becomes one of several ranges.
- `web-ui`: the switch, and numbers that all belong to the chosen time.

## Impact

`packages/core` (saving, `/v1/usage`, page), `packages/cli` (folder). No new package: Bun and Node include SQLite. The program
grows by about 2.3 MB (measured). Running Yeti on Node needs 22.13 instead of 22.12.
