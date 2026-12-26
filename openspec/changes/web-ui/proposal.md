# Proposal

## Why

The start screen shows the models once, and `/v1/usage` is JSON. Nobody can see at a glance, while Yeti runs, which models are up
and how much each one is used.

## What Changes

- `yeti --ui` serves one page at `/` with two views: **Overview** (new) and **Chat** (the page that exists).
- Overview shows each model: where it runs, its real name, its backup, whether its server can be reached, and its usage.
- `GET /v1/status` returns where the models run and whether they can be reached.
- **Breaking, decided by the user:** `--chat`, `server.chat` and `/chat` are gone. The old names answer with the new one.

## Capabilities

### New Capabilities

- `web-ui`: the Overview, and the status route behind it.

### Modified Capabilities

- `chat-page`: becomes a view of the same page, at `/#chat`. How the chat works stays.
- `request-log`: successful `/v1/status` and `/v1/usage` requests are not logged, because the page asks every 5 seconds.

## Impact

`packages/core` (page, one route), `packages/cli` (flag, `server.ui`). No new package. One new route behind the key.
