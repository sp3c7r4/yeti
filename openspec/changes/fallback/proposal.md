# Proposal

## Why

When a model is down, every app that uses it stops. On an edge machine the usual wish is: local first, and the cloud
only when local fails.

## What Changes

- A model in the config file can name another model as its `fallback`.
- When the first model cannot answer, Yeti sends the same request to the fallback. The app notices nothing.
- The log, a response header and the startup screen show when and where a fallback is used.

Not in this change: a flag for it, several tries of the same model, skipping a model that failed recently, a time limit
for slow models, spreading requests over models, and showing the answering model in the chat page.

## Capabilities

### New Capabilities

- `fallback`: answer from another model when the first one fails.

### Modified Capabilities

`chat-proxy` in `cli-gateway`: a 429, a 5xx or no answer is returned unchanged only when the model has no `fallback`.
Models without `fallback` behave as before.

## Impact

`packages/core` (routing), `packages/cli` (config file, startup screen), `examples/yeti.yaml` and the README. No new
package.
