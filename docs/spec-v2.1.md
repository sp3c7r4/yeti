# Yeti: Spec v2.1

> Point a config at any model, anywhere, and get an OpenAI-compatible API, with routing, fallback and scaling built in.

## 1. Vision

Yeti combines two things that are usually separate:

- **A model runtime manager** (like Ollama): point at a model file and it serves it.
- **A gateway and router** (like LiteLLM): one API in front of many backends, with fallback, limits and observability.

It starts with **edge and small models** (Raspberry Pi, mini PCs, laptops, cheap VMs) and is designed to grow into **production, on-prem enterprise serving** (RAG, embeddings, multi-tenant), and into a **mesh of nodes** that share load.

## 2. Goals

- One command and one config file to serve a local model.
- OpenAI-compatible API for every model, local or remote.
- Low footprint, works on constrained hardware.
- Edge-to-cloud fallback, with policy controls.
- A path to production: security, high availability, observability.
- Small, readable codebase that is easy to maintain.

## 3. Non-goals (v1)

- Writing a new inference engine (we wrap existing ones).
- Training or fine-tuning.
- UI, prompt management, guardrails, semantic caching.
- Required external database.

## 4. Architecture principles (must-follow)

These keep enterprise scale reachable without a rewrite.

1. **Runtimes behind an adapter interface.** llama.cpp today; vLLM, SGLang, ONNX later. The core never assumes a specific engine.
2. **Control plane separate from data plane.** Routing, auth and config are independent of the request-serving path, so workers can run on other machines later.
3. **Stateless gateway nodes.** Rate-limit counters, peer info and similar state sit behind an interface with an in-memory default. Redis or a database can replace it for multi-replica setups.
4. **Versioned, declarative config.** Anything settable in YAML is later settable through an API, with the same schema.
5. **Auth as middleware.** API keys first; OIDC and RBAC slot in without rewrites.
6. **OpenTelemetry-ready from day one.** Structured logs, request IDs, metrics hooks.
7. **12-factor friendly.** Config via env and files, logs to stdout, health and readiness endpoints, graceful shutdown.
8. **OpenAI-compatible API is the contract.** Clients and RAG frameworks work unchanged as we scale.
9. **Core is a library; CLI is a thin wrapper.** The gateway can be embedded or run as separate processes.
10. **Decisions are recorded.** Short notes in `docs/decisions/` explain why, so the project stays maintainable.

## 5. Architecture

```
Client (OpenAI SDK)
        |
   [ Yeti node ]
   |- API layer (Hono): auth, validation, streaming
   |- Router: fallback, weighted, least-loaded
   |- Limits: requests and tokens per key
   |- Runtime supervisor: spawn, health, restart, unload
   |- Model manager: paths, formats, resource budget
   |- Providers: local runtimes + remote APIs
   |- Telemetry: logs, metrics, traces
        |
 Runtimes: llama.cpp | ONNX | vLLM | SGLang | remote APIs
        |
 Peers: other Yeti nodes (mesh)
```

## 6. Stack

| Concern | Choice |
| --- | --- |
| Runtime | Node 22+, TypeScript |
| Server | Hono + @hono/node-server |
| Upstream HTTP | built-in fetch (undici) |
| Validation | Zod |
| Config format | YAML (`yaml` package) |
| Logging | pino (from v0.5) |
| Tests | Vitest |
| Build | **tsdown** (tsup is no longer maintained) |
| Monorepo | pnpm workspaces |
| Primary engine | llama.cpp `llama-server` as supervised child process |
| Later engines | ONNX Runtime, vLLM, SGLang, transformers.js |

**Language note:** Start in TypeScript to learn and iterate fast. Keep config, API and tests language-agnostic so the core can be rewritten in Rust if footprint on edge devices demands it.

## 7. Repo layout

```
yeti/
  packages/
    core/         # gateway, router, config, limits
    cli/          # `yeti` command
    runtime/      # supervisor, model manager, hardware detection (v0.2+)
    providers/    # llamacpp, onnx, vllm, openai, anthropic (v0.4+)
    mesh/         # node discovery and load sharing (later)
  examples/
  docker/
  docs/
    decisions/
  CHANGELOG.md
```

## 8. CLI

```
yeti start -c yeti.yaml
yeti check -c yeti.yaml        # validate config
yeti reload                    # hot reload (later)
yeti models                    # list models and status (later)
yeti serve ./model.gguf        # quick start, no config file (later)
yeti version
```

## 9. Config (schema version 1)

```yaml
version: 1

server:
  host: 127.0.0.1
  port: 8080

keys:
  - id: dev
    key: ${YETI_DEV_KEY}

models:
  - name: tiny-chat
    target:
      type: openai-compatible
      url: http://127.0.0.1:8081
      model: optional-upstream-name
```

Planned additions: `resources` (memory and GPU budget), `runtime` blocks (`path`, `context`, `gpuLayers`, `idleUnloadAfter`), `strategy` and multiple `targets` for routing, per-key `limits`.

Rules: env vars interpolated, missing vars fail fast, invalid config fails with readable errors, schema is versioned.

## 10. API surface

- `POST /v1/chat/completions` (streaming and non-streaming)
- `POST /v1/embeddings` (first-class, needed for RAG)
- `POST /v1/rerank` (planned)
- `GET /v1/models`
- `GET /health`, `GET /ready`
- `GET /metrics` (Prometheus)
- `GET /admin/status` (loaded models, memory, queue depth)

## 11. Provider interface

```ts
interface Provider {
  name: string;
  chat(req: ChatRequest, signal?: AbortSignal): Promise<Response>;
  embed?(req: EmbedRequest, signal?: AbortSignal): Promise<Response>;
  health?(): Promise<boolean>;
  load?(): Promise<void>;     // local runtimes only
  unload?(): Promise<void>;
  stats?(): ProviderStats;    // load, memory, queue
}
```

v0.1 returns the raw upstream `Response` for transparent streaming passthrough. A normalized internal format arrives with the second provider type.

## 12. Core features

1. **Runtime supervision:** spawn, health-check, restart with backoff, graceful stop.
2. **Resource management:** memory and VRAM budget, lazy load, idle unload, request queueing.
3. **Hardware detection:** choose CPU, Metal or CUDA settings automatically.
4. **Routing:** fallback, weighted, least-loaded.
5. **Resilience:** timeouts, retries with backoff, circuit breaker per target.
6. **Streaming:** SSE passthrough with backpressure and mid-stream error handling.
7. **Auth and limits:** API keys, requests and tokens per minute per key.
8. **Observability:** structured logs, OpenTelemetry traces, Prometheus metrics (TTFT, tokens/sec, latency, memory, errors).

## 13. Production profile (enterprise, on-prem)

Target: teams serving models locally for RAG and internal apps.

- **Throughput:** vLLM, SGLang or TGI as backends with continuous batching on GPUs; Yeti orchestrates, it does not replace them.
- **RAG primitives:** embeddings and reranker endpoints are first-class.
- **Security:** TLS and mTLS, OIDC/SSO, per-team keys, RBAC, audit logs, secrets from env or a secret manager.
- **High availability:** multiple replicas, health-based routing, zero-downtime model updates, graceful draining.
- **Kubernetes:** Helm chart, readiness and liveness probes, autoscaling on queue depth.
- **Governance:** per-team usage attribution, request logging with PII controls, data-residency policies ("never send this tenant off-prem").
- **Stability:** versioned config, upgrade notes, long-term support policy.

## 14. Mesh (scale-out)

- Each node serves local models and reports health, load and loaded models.
- Peer discovery: static list first, mDNS or gossip later.
- A node can route to a peer or to the cloud when overloaded or missing a model.
- Same config format and API on every node; no required central controller.
- Open questions: model placement consistency, inter-node auth, partial failures.

## 15. Roadmap

| Version | Scope |
| --- | --- |
| v0.1 | Monorepo, config loader, proxy to `llama-server` with streaming passthrough, API-key auth, health, models list |
| v0.2 | Yeti spawns and supervises llama.cpp from a model path |
| v0.3 | Lazy load, idle unload, memory budget, `yeti serve <path>` |
| v0.4 | Remote providers (OpenAI, Anthropic), fallback, retries, circuit breaker |
| v0.5 | Token-aware limits, pino logging, Prometheus metrics, OpenTelemetry, Docker image |
| v0.6 | Embeddings endpoint, multiple local models, queueing, hardware detection |
| v0.7 | ONNX and vLLM runtimes |
| v0.8 | Mesh: static peers, load-aware routing across nodes |
| v0.9 | Production profile: OIDC, RBAC, audit logs, Helm chart, HA |
| v1.0 | Stable config schema, docs, plugin/middleware API |
| Later | Rust core (hot paths or standalone), mesh discovery |

## 16. Testing and quality

- Unit tests per provider using recorded fixtures.
- Integration tests with a tiny GGUF model in CI.
- Load tests with autocannon; benchmarks tracked per release.
- Test on real edge hardware before each minor release.
- Config schema versioned so upgrades do not break users.

## 17. Risks

- **Footprint:** Node overhead on small devices. Mitigation: measure early, keep Rust option open.
- **Engine churn:** llama.cpp flags and APIs change often. Mitigation: pin versions, isolate behind the runtime adapter.
- **Memory pressure:** loading models can crash small devices. Mitigation: strict budgeting, conservative defaults.
- **Enterprise trust:** a new project must earn it. Mitigation: docs, security reviews, stable releases.
- **Scope creep:** mesh and multi-engine support can swallow the project. Mitigation: single-node first.

## 18. Open questions

- Hot reload: file watch or explicit `yeti reload`?
- Plugin model: middleware hooks or separate packages?
- Model downloads (Hugging Face) built in, or out of scope?
- Mesh discovery: static, mDNS or gossip?
- License: MIT or Apache-2.0 (leaning Apache-2.0 for the patent grant).

## 19. Changelog

- **v2.1:** Added architecture principles, production profile, tsdown replacing tsup, config schema v1, v0.1 scope defined.
- **v2.0:** Added runtime layer, edge focus, mesh.
- **v0.1:** Initial gateway spec.
