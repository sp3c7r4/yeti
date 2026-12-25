# Proposal

## Why

A model can accept a request and then never answer. The app waits, and the fallback is not used, because nothing has failed.

## What Changes

- A model in the config file can have a `timeout`: the seconds Yeti waits for its answer to start.
- When the time is over, Yeti stops the request and uses the fallback. Without a fallback, the app gets a 504.

## Capabilities

### New Capabilities

- `answer-timeout`: an optional limit on the wait for an answer.

### Modified Capabilities

None. `fallback` gets one more reason to move on. Without `timeout`, nothing changes.

## Impact

`packages/core` (sending a request), `packages/cli` (config). One new optional config field, one new status. No new package.
