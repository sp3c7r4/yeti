# Proposal

## Why

When Yeti runs a model file, nobody can see whether a graphics card is used. The difference in speed is large.

## What Changes

- The startup screen shows the card that `llama-server` found: a tiny NVIDIA or AMD logo beside its name and memory.
- Without a card it says that the processor is used.

## Capabilities

### New Capabilities

- `gpu-display`: the graphics card on the startup screen.

### Modified Capabilities

None. `startup-screen` keeps its behavior, and plain output for scripts stays the same.

## Impact

`packages/core` asks `llama-server` for its cards, `packages/cli` shows them. No new package, no new setting, no new route.
