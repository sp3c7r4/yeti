# Yeti

One command that gives your apps a single, OpenAI-compatible address for any AI model.

> **Status: early.** The CLI gateway works from source. It is not published to npm yet.

## Why

Every AI provider has its own URL, key and setup, and running your own models needs yet another tool. Yeti sits in
between: your apps talk to Yeti, and Yeti sends each request to the right model.

```
your app  ->  Yeti  ->  Ollama (on your machine)
                    ->  OpenAI (in the cloud)
                    ->  any OpenAI-compatible server
```

## Install

You need Linux (or WSL), Node.js 22.12 or newer, and [pnpm](https://pnpm.io/installation).

```bash
git clone https://github.com/sp3c7r4/yeti.git
cd yeti
pnpm install
pnpm build
pnpm add -g ./packages/cli
```

If the last command says the global folder is not set up, run `pnpm setup`, open a new terminal and try again. Keep the
cloned folder, because the installed command uses it.

## Usage

Start a gateway for a local model, with no config file:

```bash
yeti --model ollama/llama3.1
```

Serve several models from one address:

```bash
export OPENAI_API_KEY=your-key
yeti --model ollama/llama3.1 --model openai/gpt-4o-mini
```

Use any other OpenAI-compatible server, such as vLLM or `llama-server`:

```bash
yeti --model my-model --url http://127.0.0.1:8081
```

Then call it like the OpenAI API:

```bash
curl http://127.0.0.1:8080/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model": "ollama/llama3.1", "messages": [{"role": "user", "content": "Hello"}]}'
```

Add `"stream": true` to stream the reply. Press Ctrl+C to stop Yeti.

### Options

| Option | What it does |
| --- | --- |
| `--model <name>` | `ollama/<model>`, `openai/<model>`, or any name with `--url`. Repeat for more models. |
| `--url <url>` | Use another OpenAI-compatible server (one model only) |
| `--host <host>` | Address to listen on (default `127.0.0.1`) |
| `--port <port>` | Port to listen on (default `8080`) |
| `--help`, `--version` | Show help or the version |

### Keys

Keys are read from environment variables, so they do not show up in the process list.

| Variable | What it is for |
| --- | --- |
| `OPENAI_API_KEY` | Your OpenAI key, for `openai/` models |
| `YETI_KEY` | A key you choose. When set, apps must send it as a Bearer token. |
| `YETI_UPSTREAM_KEY` | The key for the `--url` server, if it needs one |

Yeti listens only on your own machine by default, and refuses to open to a network unless `YETI_KEY` is set. It does not
use HTTPS itself, so put a reverse proxy in front of it on a network you do not trust.

### Endpoints

`POST /v1/chat/completions`, `GET /v1/models` and `GET /health`.

## Roadmap

1. **CLI gateway (working now):** Ollama, OpenAI and OpenAI-compatible servers, with streaming.
2. **More control:** a YAML config file and Anthropic support.
3. **Running models:** give Yeti a model file, and it starts and supervises the model through llama.cpp.
4. **Production features:** fallback between models, usage limits, metrics and a web UI.
5. **Long term:** embeddings, team access, and several Yeti machines sharing the work.

The order of the later steps may change.

## Development

```bash
pnpm build
pnpm typecheck
pnpm test
```

The tests need no internet, API key or model. The gateway is in `packages/core` and the command is in `packages/cli`.

## Project documents

- [First version spec](openspec/changes/cli-gateway/proposal.md)
- [Full design](docs/spec-v2.1.md)
- [How we work in this repo](AGENTS.md)

## Contributing

The design is still moving, so please open an issue before writing code. Feedback on the specs is welcome.

## License

[Apache License 2.0](LICENSE)
