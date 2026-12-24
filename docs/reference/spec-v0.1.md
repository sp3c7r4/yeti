# Yeti: Spec v0.1

> A fast, config-first gateway for serving AI models.

## 1. Goals

- One OpenAI-compatible endpoint in front of many model backends.
- Zero-code setup: one YAML file, one command.
- Great with self-hosted models (Ollama, vLLM), and also works with hosted APIs.
- Small, readable codebase that's easy to maintain and contribute to.

**Non-goals (v1):** UI, prompt management, guardrails, semantic caching, database requirement.

## 2. Stack

| Concern | Choice |
| --- | --- |
| Runtime | Node 22+, TypeScript |
| Server | Hono |
| Upstream HTTP | undici |
| Validation | Zod |
| Logging | pino |
| Tests | Vitest |
| Build | tsup |
| Monorepo | pnpm workspaces |

## 3. Repo layout

```
yeti/
  packages/
    core/        # gateway, router, config, limits
    cli/         # `yeti` command
    providers/   # ollama, openai, anthropic, vllm
  examples/
  docker/
  docs/
```

## 4. CLI

```
yeti start -c yeti.yaml
yeti check -c yeti.yaml
yeti reload
yeti version
```

## 5. Config (draft)

```yaml
server:
  port: 8080

keys:
  - id: dev
    key: ${YETI_DEV_KEY}
    limits: { tokensPerMinute: 50000 }

models:
  - name: chat-default
    strategy: fallback        # fallback | weighted | least-loaded
    targets:
      - provider: ollama
        url: http://localhost:11434
        model: llama3.1
      - provider: openai
        apiKey: ${OPENAI_API_KEY}
        model: gpt-4o-mini
```

- Env vars are interpolated.
- Invalid config fails fast with clear errors.

## 6. API surface

- `POST /v1/chat/completions` (streaming and non-streaming)
- `GET /v1/models`
- `GET /health`
- `GET /metrics` (Prometheus)

## 7. Provider interface

```ts
interface Provider {
  name: string;
  chat(req: ChatRequest, ctx: Ctx): Promise<ChatResponse>;
  stream(req: ChatRequest, ctx: Ctx): AsyncIterable<ChatChunk>;
  health?(): Promise<boolean>;
}
```

Each adapter translates to and from a single internal format. A new provider should be one small file plus tests.

## 8. Core features

1. **Routing:** fallback, weighted, then least-loaded (in-flight requests per target).
2. **Resilience:** timeouts, retries with backoff, circuit breaker per target.
3. **Streaming:** SSE passthrough with backpressure and mid-stream error handling.
4. **Auth:** API keys from config.
5. **Limits:** requests and tokens per minute, per key.
6. **Observability:** structured logs, OpenTelemetry traces, Prometheus metrics (TTFT, tokens/sec, latency, errors, cost estimate).

## 9. Roadmap

| Version | Scope |
| --- | --- |
| v0.1 | Ollama proxy, non-streaming, config loading |
| v0.2 | Streaming, OpenAI and Anthropic adapters |
| v0.3 | Routing, fallback, retries, circuit breaker |
| v0.4 | Auth, token-aware limits, metrics |
| v0.5 | vLLM adapter, queue-aware routing, Docker image |
| v1.0 | Stable config schema, docs, plugin/middleware API |
| Later | Rust core via napi-rs for measured hot paths, or a standalone Rust rewrite |

## 10. Testing and quality

- Unit tests per provider using recorded fixtures.
- Integration tests against Ollama in CI.
- Load tests with autocannon, with benchmarks tracked per release.
- Config schema versioned so upgrades don't break users.

## 11. Open questions

- Hot reload: file watch or explicit `yeti reload`?
- Plugin model: middleware hooks or separate packages?
- Embeddings and other endpoints: when to add them?
- License: MIT or Apache-2.0 (leaning Apache-2.0 for the patent grant).
