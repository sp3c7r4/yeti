# Design

> Changed later by `web-ui`: the chat is a view of the page at `/`, which `--ui` or `server.ui` turns on. `--chat`, `server.chat` and
> `/chat` are gone.

- **D1:** the config code lives in `packages/cli/src/config.ts` and produces the same `GatewayOptions` as the flags.
- **D2:** flags and file share one last step that checks the host, port and `YETI_KEY`. A file cannot open Yeti to a
  network without a key.
- **D3:** the file never holds a key. `key` accepts only `${NAME}`, and `YETI_KEY` and `OPENAI_API_KEY` are read from the
  environment as before.
- **D4:** a model is flat (`name`, `model`, `url`, `key`), not nested under `target` as in the design document. A later
  fallback can refer to other models by name.
- **D5:** unknown fields are errors, so a typing mistake never passes silently.
- **D6:** `YETI_UPSTREAM_KEY` is not used with a file. With several servers, it could reach the wrong one.
- **D7:** the config code is always loaded. Loading it only with `--config` made the program 61.6 MB instead of 46.1 MB,
  because Bun then keeps parts that Yeti never uses.

Rejected: finding `yeti.yaml` in the current folder (a downloaded folder could decide where prompts go), Bun's own YAML
reader (Node must work), and JSON or TOML (the design document chose YAML).

## Config

```yaml
version: 1

server:
  host: 127.0.0.1
  port: 8080
  chat: true

models:
  - name: ollama/llama3.1

  - name: fast
    model: openai/gpt-4o-mini

  - name: lab
    model: my-model
    url: http://192.168.1.20:8081
    key: ${LAB_KEY}
```

| Field | Default | Rule |
| --- | --- | --- |
| `version` | `1` | only `1` |
| `server.host` | `127.0.0.1` | other machines need `YETI_KEY` to be set |
| `server.port` | `8080` | whole number from 0 to 65535 |
| `server.chat` | `false` | `true` or `false` |
| `models` | required | at least one |
| `models[].name` | required | the name apps use, without spaces, used once |
| `models[].model` | same as `name` | `ollama/<model>`, `openai/<model>`, or any name with `url` |
| `models[].url` | none | same rules as `--url`, and no spaces |
| `models[].key` | none | `${NAME}` in capitals only, not `YETI_KEY`, and only with `url` |

Errors are one line, starting with the file name as given. Only one problem is reported, and unknown fields come first:

| Problem | Message |
| --- | --- |
| No file | `Cannot read yeti.yaml (ENOENT). Check the path.` |
| Broken YAML | `yeti.yaml: line 4 is not valid YAML. Check the spaces and quotes.` |
| Unknown field | `yeti.yaml: models[0] has an unknown field 'modle'` |
| Not a group of fields | `yeti.yaml: models[0] must hold settings, such as name: ollama/llama3.1` |
| Unknown field that is not a plain word | `yeti.yaml: models[0] has an unknown field. Check the spelling, and the space after each colon.` |
| Wrong value | `yeti.yaml: server.port must be a whole number from 0 to 65535` |
| No models | `yeti.yaml: models must list at least one model` |
| Same name twice | `yeti.yaml: models[1].name 'fast' is already used` |
| No known provider | `yeti.yaml: models[0].name 'llama3.1' must be ollama/<model>, openai/<model>, or have a url` |
| Key in the file | `yeti.yaml: models[2].key must be an environment variable in capitals, such as ${LAB_KEY}` |
| Yeti's own key | `yeti.yaml: models[2].key cannot be YETI_KEY, which is for your own apps` |
| Key without a server | `yeti.yaml: models[1].key needs a url` |
| No OpenAI key | `yeti.yaml: models[1] needs OPENAI_API_KEY to be set, in the terminal or in a .env file next to it` |
| Variable not set | `yeti.yaml: models[2].key needs LAB_KEY to be set, in the terminal or in a .env file next to it` |

The provider message names `model` instead of `name` when both are given. The `YETI_KEY` message for a network address
is the same as for the flags, without the file name.

A message never contains the value of `key`. A small mistake can move a key into a neighbour: `key:abc` without a space
becomes a field name, and a wrongly indented line joins the value above it. So only plain words are shown as field names,
and `name`, `model`, `url` and `host` cannot contain spaces. A `key:` line is also refused as their value.

Accepted limits: a key typed directly as a `name`, `model` or `host` can be shown. So can one that looks like a plain word
in the place of a field name, or like a variable name inside `${}`.

Not limited: file size and file type. A file with 10,000 or more fields is slow. The person who starts Yeti chooses the file.

## CLI

`--config <file>`, or `-c <file>`. `--host`, `--port` and `--chat` override the file. `--model` and `--url` cannot be
combined with it. Without any model, the message now also mentions `--config`. Exit codes stay the same: 1 for a config error, without starting the gateway.

## Order of work

Shared last step, config file, then the example and README.

## Acceptance checks

- **AC1:** every existing CLI test passes unchanged.
- **AC2:** the file above gives the right address, model name and key for each model, and each server receives only its
  own key.
- **AC3:** each error above is tested. A key typed as `key` never appears in the output.
- **AC4:** `host: 0.0.0.0` in a file without `YETI_KEY` does not start.
- **AC5:** flags override the file, and `--config` with `--model` or `--url` is refused.
- **AC6:** `examples/yeti.yaml` starts Yeti on Bun, on Node and as the single program.

Review: fresh context, three lanes, because this touches the config format and keys.
