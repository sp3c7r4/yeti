# Roadmap

## In Progress

- `easy-install`: ready-made programs for x64 and ARM64, and an install command.

## Backlog

- Proxy support for remote providers.
- Check the gateway against the real OpenAI API.
- Anthropic provider.
- YAML config file.
- Yeti runs models itself through llama.cpp.
- Fallback, limits, metrics and the rest of the web UI (the chat page exists).
- Choose a linter.
- Keep the browser checks for the chat page in the repo (needs a new dependency).

## Done

| Date | Feature | Verified by |
| --- | --- | --- |
| 2026-12-24 | `cli-gateway`: the `yeti` command | tests, review, real Ollama model through the `openai` library |
| 2026-12-24 | `bun-engine`: Bun by default, one 45 MB program | tests on Bun, Node and the program, load test, review |
| 2026-12-24 | `cli-banner`: startup screen with the Yeti logo | tests, real terminal session |
| 2026-12-24 | `chat-page`: test models in the browser with `--chat` | tests, 25 browser checks, real Ollama model, review |
