# Proposal

## Why

Every start of Yeti repeats the whole setup on the command line, and only one `--url` server can be used at a time.
Fallback, limits and Anthropic also need a place for their settings.

## What Changes

- `yeti --config yeti.yaml` starts the gateway from one YAML file.
- The file can hold several OpenAI-compatible servers, each with its own key.
- A model can have a short name of its own, so an app can keep asking for `fast` while the model behind it changes.
- `yeti --model ...` works as before. This is not a breaking change.

Not in this change: finding a config file automatically, reloading without a restart, a `yeti check` command, several
gateway keys, environment variables in fields other than `key`, fallback and limits.

## Capabilities

### New Capabilities

- `config-file`: start the gateway from a YAML file.

### Modified Capabilities

None.

## Impact

`packages/cli` only, plus `examples/yeti.yaml` and the README. The gateway in `packages/core` does not change.

New packages, both named in `docs/spec-v2.1.md`: `yaml` (ISC) reads the file, `zod` (MIT) checks it. Neither has
dependencies. Measured with Yeti on x64, together: program 44.8 to 46.1 MB, about 4 ms more startup, and 3.1 to 3.9 MB of
private memory. This applies to every start (D7).
