## Purpose

Gives apps one OpenAI-compatible API in front of every configured model.

## ADDED Requirements

### Requirement: Forward chat completions
The gateway SHALL forward `POST /v1/chat/completions` to the provider of the requested model. It SHALL change only the
model name, from the gateway name to the provider name, and SHALL return the provider's status and body unchanged. The `fallback` change adds one exception, for models
that name another model to answer when they fail.

#### Scenario: Normal response
- **WHEN** a client requests `ollama/llama3.1`
- **THEN** Ollama receives the same request with model `llama3.1`, and the client receives Ollama's response

#### Scenario: Provider error
- **WHEN** the provider answers with an error such as 429
- **THEN** the client receives the same status and body

#### Scenario: Provider redirect
- **WHEN** the provider answers with a redirect
- **THEN** the client receives that status, and the request is not sent to the new address

### Requirement: Stream responses
The gateway SHALL pass on streamed output as it arrives, and SHALL cancel the provider request when the client
disconnects.

#### Scenario: Streaming
- **WHEN** a client sends `"stream": true`
- **THEN** it receives the first chunk before the provider has finished

#### Scenario: Client disconnects
- **WHEN** the client closes the connection during a stream
- **THEN** the provider request is cancelled

#### Scenario: Provider fails during a stream
- **WHEN** the provider connection breaks after streaming has started
- **THEN** the client connection ends with an error and the gateway keeps serving other requests

### Requirement: Clear request errors
The gateway SHALL report its own errors in the OpenAI shape: `{ "error": { "message", "type", "code" } }`.

#### Scenario: Bad request
- **WHEN** the body is not a JSON object or has no string `model`
- **THEN** the client receives 400

#### Scenario: Unknown model
- **WHEN** the client requests a model that is not configured
- **THEN** it receives 404 with code `model_not_found`

#### Scenario: Oversized body
- **WHEN** the body is larger than 32 MB
- **THEN** the client receives 413

#### Scenario: Provider unreachable
- **WHEN** the provider cannot be reached
- **THEN** the client receives 502 with code `upstream_unreachable`

### Requirement: List models and health
The gateway SHALL list the configured names at `GET /v1/models` in the OpenAI shape, and SHALL answer `GET /health` with
200 and `{ "status": "ok" }` while it is running.

#### Scenario: List models
- **WHEN** a client calls `GET /v1/models`
- **THEN** it receives every configured name, exactly as passed to `--model`
