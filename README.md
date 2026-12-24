# Yeti

One command that gives your apps a single, OpenAI-compatible address for any AI model.

> **Status: early design.** There is no working release yet. The commands below show the planned first version.

## Why

Every AI provider has its own URL, key and setup, and running your own models needs yet another tool. Yeti sits in
between: your apps talk to Yeti, and Yeti sends each request to the right model.

```
your app  ->  Yeti  ->  Ollama (on your machine)
                    ->  OpenAI (in the cloud)
                    ->  any OpenAI-compatible server
```

## Planned usage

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

Yeti will listen only on your own machine by default. Opening it to a network will require setting a `YETI_KEY`.

## Roadmap

1. **CLI gateway (first version):** Ollama, OpenAI and OpenAI-compatible servers, with streaming.
2. **More control:** a YAML config file and Anthropic support.
3. **Running models:** give Yeti a model file, and it starts and supervises the model through llama.cpp.
4. **Production features:** fallback between models, usage limits, metrics and a web UI.
5. **Long term:** embeddings, team access, and several Yeti machines sharing the work.

The order after the first version may change.

## Requirements

The first version targets Linux and Node.js 22 or newer. On Windows, use WSL.

## Project documents

- [First version spec](openspec/changes/cli-gateway/proposal.md)
- [Full design](docs/spec-v2.1.md)
- [How we work in this repo](AGENTS.md)

## Contributing

The design is still moving, so please open an issue before writing code. Feedback on the specs is welcome.

## License

Not chosen yet. The project is intended to be open source, and a license will be added before the first release.
