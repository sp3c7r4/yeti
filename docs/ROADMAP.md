# Roadmap

## In Progress

None.

## Backlog

- Publish ready-made programs for x64 and ARM.
- Proxy support for remote providers.
- Check the gateway against the real OpenAI API.
- Anthropic provider.
- YAML config file.
- Yeti runs models itself through llama.cpp.
- Fallback, limits, metrics and the web UI.
- Choose a linter.

## Done

| Date | Feature | Verified by |
| --- | --- | --- |
| 2026-12-24 | `cli-gateway`: the `yeti` command | tests, review, real Ollama model through the `openai` library |
| 2026-12-24 | `bun-engine`: Bun by default, one 45 MB program | tests on Bun, Node and the program, load test, review |
| 2026-12-24 | `cli-banner`: startup screen with the Yeti logo | tests, real terminal session |
