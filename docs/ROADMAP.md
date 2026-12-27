# Roadmap

## In Progress

None. v0.4.0 holds everything from `usage` on in the list below, and an installer that continues a broken download.

## Backlog

- Proxy support for remote providers.
- Check the gateway with real answers from Anthropic. OpenAI is done: normal, streamed, as a fallback, and an error. Yeti added about 1 ms per
  request against a stand-in server.
- Translate to Anthropic's own format, for prompt caching and strict tools, when someone needs it.
- Local models: unload after idle time, several in memory, extra llama.cpp options, downloads.
- Local models: `kill -9` or a closed terminal in the first milliseconds of a start can leave `llama-server` running. Closing
  this gap needs a small fixed shell script, which `AGENTS.md` does not allow now.
- Local models: a crash can give a plain text error that is labelled as JSON.
- Limits and Prometheus metrics.
- Web UI: a log of requests, config editing.
- Run the tests on Node 22 in the release steps too. They use only Node 24.
- Choose a linter.
- Refuse odd model names at start, such as `openai//x`, and keep an error on one line when a name has a line break.
- Test Bun's `--smol` for lower memory use under load.
- Mark a provider that breaks midway in the log, apart from a client that leaves.
- Installer: show progress. A slow download is silent for minutes.
- Test the ARM64 program on a real Raspberry Pi, and local models on ARM64.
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
| 2026-12-25 | `request-log`: colored waiting time and path for each request | tests, real Ollama model in a terminal |
| 2026-12-25 | `fallback`: another model answers when one fails | tests on Bun, Node and the program, review, real Ollama model |
| 2026-12-25 | `anthropic`: Claude models as `anthropic/<model>` | tests on Bun, Node and the program, review, real Anthropic address with a fake key |
| 2026-12-25 | `local-models`: Yeti runs model files through llama.cpp | tests on Bun, Node and the program, real llama.cpp b13710 with Qwen |
| 2026-12-25 | `gpu-display`: the graphics card on the startup screen | tests on Bun, Node and the program, real GTX 1050 in a terminal |
| 2026-12-25 | `model-table`: the models in a table on the startup screen | tests on Bun, Node and the program, real terminal |
| 2026-12-25 | `answer-timeout`: a model that hangs moves to its fallback | tests on Bun, Node and the program, review, a paused real model |
| 2026-12-25 | `edgetest/`: Yeti with a model on small devices made with Docker | Qwen 2.5 0.5B: 12 tokens/s with 1 GB and 1 core, 30 with 4 GB and 4 cores, 2 to 4 with 512 MB, where a large context ran out of memory and the fallback answered |
| 2026-12-25 | `usage`: requests, failures and tokens for each model | tests on Bun, Node and the program, review, real Ollama, OpenAI and llama.cpp |
| 2026-12-25 | `env-file`: keys from a `.env` file | tests on Bun, Node and the program, review, real OpenAI answer |
| 2026-12-25 | `web-ui`: models, usage and chat in the browser with `--ui`, instead of `--chat` | tests on Bun, Node and the program, review, real Chrome at 14 sizes |
| 2026-12-27 | `saved-usage`: counts survive a restart, and the last hour, 24 hours, 7 days and 30 days in the web UI | tests on Bun, Node and the program, review, real Chrome at 11 sizes, 25 times `kill -9` |
