# Roadmap

## In Progress

None. The next release, v0.2.0, collects about three features. `config-file` is the first.

## Backlog

- Proxy support for remote providers.
- Check the gateway against the real OpenAI API.
- Anthropic provider.
- Yeti runs models itself through llama.cpp.
- Fallback, limits, metrics and the rest of the web UI (the chat page exists).
- Choose a linter.
- Installer: show progress, and retry after a broken connection. A slow download is silent for minutes.
- Test the ARM64 program on a real Raspberry Pi.
- Keep the browser checks for the chat page in the repo (needs a new dependency).

## Done

| Date | Feature | Verified by |
| --- | --- | --- |
| 2026-12-24 | `cli-gateway`: the `yeti` command | tests, review, real Ollama model through the `openai` library |
| 2026-12-24 | `bun-engine`: Bun by default, one 45 MB program | tests on Bun, Node and the program, load test, review |
| 2026-12-24 | `cli-banner`: startup screen with the Yeti logo | tests, real terminal session |
| 2026-12-24 | `chat-page`: test models in the browser with `--chat` | tests, 25 browser checks, real Ollama model, review |
| 2026-12-24 | `easy-install`: release v0.1.0 for x64 and ARM64, and an install command | tests on both processors, review, real installs from the release |
| 2026-12-25 | `config-file`: start Yeti from a YAML file with `--config` | tests on Bun, Node and the program, 2 review rounds, real Ollama model |
