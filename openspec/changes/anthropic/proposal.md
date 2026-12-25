# Proposal

## Why

Claude models are among the most used cloud models. Today Yeti has no short name for them, so people must find the
address themselves and can use only one with `--url`.

## What Changes

- `anthropic/<model>` works wherever `openai/<model>` does: `--model`, the config file, and as a `fallback`.
- The key comes from `ANTHROPIC_API_KEY`.
- Requests go to Anthropic's own OpenAI-compatible address, unchanged except for the model name.

Not in this change: translating to Anthropic's own format, prompt caching, showing Claude's thinking, a `/v1/messages`
endpoint for apps written for Anthropic, and Claude through Amazon, Google or Microsoft.

## Capabilities

### New Capabilities

- `anthropic`: use Claude models by name.

### Modified Capabilities

`gateway-cli` in `cli-gateway`, and `config-file`: their messages for an unknown model name now also list
`anthropic/<model>`.

## Impact

`packages/cli` (model names, help, messages, startup screen), `examples/yeti.yaml` and the README. `packages/core` does
not change. No new package. Using a Claude model costs money on the user's Anthropic account.
