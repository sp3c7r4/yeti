# Proposal

## Why

Nobody can see how much each model is used, how often it fails, or how many paid tokens went to the cloud. The web UI and later
limits need the same numbers.

## What Changes

- Yeti counts requests, failures, waiting time and tokens for each model, from its start on.
- `GET /v1/usage` returns the numbers.
- The log line of a request shows its tokens.
- For streamed answers, Yeti asks the provider for the token count. Apps that did not ask for it do not see it.

## Capabilities

### New Capabilities

- `usage`: counts for each model.

### Modified Capabilities

None. `request-log` gets one more part in its line.

## Impact

`packages/core` (counting, one route), `packages/cli` (log line). One new route behind the key. No new package or setting.
