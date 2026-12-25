## Purpose

Shows how much each model is used.

## ADDED Requirements

### Requirement: Counts for each model
The gateway SHALL count for each model since its start: requests, failures, interrupted answers, requests it got as a
fallback, the average wait for the first part of an answer, and input and output tokens. The counts SHALL hold no prompts,
answers or keys.

#### Scenario: Normal request
- **WHEN** a model answers and its provider reports 30 input and 4 output tokens
- **THEN** the model has one more request, 30 more input tokens and 4 more output tokens

#### Scenario: Fallback
- **WHEN** `fast` fails and `cloud` answers instead
- **THEN** `fast` has one more request and one more failure, and `cloud` has one more request, counted as a fallback

#### Scenario: Request that reaches no model
- **WHEN** the key is wrong or the model is unknown
- **THEN** no count changes

### Requirement: Honest token counts
The gateway SHALL count only tokens that a provider reports. An answer without a report SHALL be counted as uncounted, and never
estimated.

#### Scenario: Client leaves early
- **WHEN** a client leaves in the middle of a stream, before the provider reports its tokens
- **THEN** the request is interrupted and uncounted

### Requirement: Streams stay as the app expects
For a streamed request to Ollama, OpenAI or Anthropic, the gateway SHALL ask the provider for the token count. When
the app did not ask for it, the gateway SHALL leave the extra report out of the stream and pass everything else on unchanged.

#### Scenario: App did not ask
- **WHEN** an app streams without `stream_options`
- **THEN** it receives the same parts as before, without the report

#### Scenario: App asked
- **WHEN** an app sends `stream_options` with `include_usage`
- **THEN** it receives the report

#### Scenario: Other server or model file
- **WHEN** the model has a `url` or a `file`
- **THEN** neither the request nor the stream is changed

### Requirement: Usage endpoint
`GET /v1/usage` SHALL return the counts of every model, with the same key and host rules as the other `/v1` routes.

#### Scenario: Wrong key
- **WHEN** `YETI_KEY` is set and the request has no key or a wrong one
- **THEN** the client receives 401
