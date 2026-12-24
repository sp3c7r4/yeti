# Proposal

## Why

Testing a model today needs `curl` or another app. A small built-in page lets a user try it in the browser.

## What Changes

- `yeti --model <name> --chat` also serves a chat page at `/chat`, and shows its address on start.
- Without `--chat` nothing changes, and `/chat` does not exist.

Not in this change: saved chats, Markdown, files, settings, logs, metrics and config editing.

## Capabilities

### New Capabilities

- `chat-page`: the built-in page for testing models.

### Modified Capabilities

None.

## Impact

`packages/core` and `packages/cli`. No new dependency. This is the first step of the web UI, started at the user's request.
