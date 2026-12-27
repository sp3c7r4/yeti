# Yeti: project context

How to work in this repo (pipeline, hard rules, conventions): @AGENTS.md

Yeti is a config-first server for AI models: one YAML file, one command, an OpenAI-compatible API. It runs local models
(like Ollama) and routes to remote ones (like LiteLLM). The CLI gateway is built, and it runs model files through llama.cpp.

**Read `docs/spec-v2.1.md` before any design or code work.** It holds the architecture principles, stack, config, API and
roadmap.

## Decisions made by the user

These override the spec.

- The first version supports **Linux only**.
- The **MVP is a CLI gateway like LiteLLM's**: `yeti --model ollama/llama3.1` starts it, with no config file. YAML config
  comes later. Its spec is `openspec/changes/cli-gateway/`.
- **Yeti running models itself is a later update**, after the CLI gateway.
- **Bun is the default engine**, and Node stays supported as a way back. Yeti ships as one small program built with Bun.
- Yeti is **open source under Apache-2.0**.
- Yeti will have a **built-in web UI**, but **not** in v0.1. The spec lists UI as a v1 non-goal; this replaces that.
- The web UI is **one page, served only with `yeti --ui`**: an overview of the models and their usage, and a chat for testing them.
  There is no separate `--chat`.
- Usage counts are **always saved** on the machine, without a setting to turn it off.
- Yeti's short description is about being an **edge LLM gateway**: "Lightweight edge gateway for LLMs".

## Suggested, not yet agreed

- Web UI: a log of requests and config editing.

## Open questions

- Should Yeti refuse to start without API keys? The handoff code silently turns auth off.
- Hot reload: file watch or explicit `yeti reload`?
- Plugin model: middleware hooks or separate packages?
- Model downloads (Hugging Face): built in or out of scope?
- Mesh discovery: static, mDNS or gossip?
