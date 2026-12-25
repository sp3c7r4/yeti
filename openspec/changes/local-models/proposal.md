# Proposal

## Why

Yeti can only point at models that something else runs. On an edge machine that means installing and running a second
service. Yeti should take a model file and run it.

## What Changes

- `yeti --model ./qwen.gguf`, or `file:` in the config file, runs that model.
- Yeti starts llama.cpp's `llama-server` once, in its router mode. The router loads a model at its first request, keeps
  one in memory, and swaps when another is asked for.
- Local models work like any other: same address, log, chat page, and `fallback` to a cloud model.

The user installs `llama-server`. Yeti says so when it is missing.

Not in this change: downloading models or `llama-server`, unloading after idle time, more than one model in memory,
graphics card settings (llama.cpp chooses), extra llama.cpp options, embeddings, and other engines.

## Capabilities

### New Capabilities

- `local-models`: run model files.

### Modified Capabilities

`config-file` and `gateway-cli` in `cli-gateway`: a model can also be a file.

## Impact

`packages/core` (starting and stopping `llama-server`), `packages/cli` (flag, config file, startup screen), the example
and README. No new package. New external program, only for people who use model files: `llama-server` from llama.cpp (MIT).
It takes 61 MB unpacked, and memory for the model: about 535 MB for a 379 MB file.
