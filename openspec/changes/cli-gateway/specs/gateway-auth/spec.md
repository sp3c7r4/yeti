## Purpose

Stops other people, machines and websites from using the gateway or the provider keys behind it.

## ADDED Requirements

### Requirement: Optional gateway key
When `YETI_KEY` is set, the gateway SHALL require it as a Bearer token on every `/v1` route. An empty value counts as
not set.

#### Scenario: Wrong or missing key
- **WHEN** `YETI_KEY` is set and a `/v1` request has a missing or wrong key
- **THEN** the client receives 401 with code `invalid_api_key` and nothing reaches a provider

### Requirement: Network access needs a key
The CLI SHALL refuse to listen on a non-loopback address unless `YETI_KEY` is set.

#### Scenario: Open without a key
- **WHEN** the user passes `--host 0.0.0.0` and `YETI_KEY` is not set
- **THEN** it exits with code 1 and names `YETI_KEY`

### Requirement: Websites cannot use a local gateway
The gateway SHALL accept chat requests only with the `application/json` content type, and SHALL send no CORS headers.
Without a `YETI_KEY`, it SHALL reject `/v1` requests whose `Host` header is not a loopback name.

#### Scenario: Browser form post
- **WHEN** a chat request has the content type `text/plain`
- **THEN** the client receives 415 and nothing reaches a provider

#### Scenario: Foreign host name
- **WHEN** no key is set and a request arrives with `Host: evil.example`
- **THEN** the client receives 403

### Requirement: Secrets stay private
The gateway SHALL send each provider only its own key, SHALL never forward the client's `Authorization` header, and
SHALL never print keys, prompts or completions. With `--url`, the provider key SHALL come only from
`YETI_UPSTREAM_KEY`, so `OPENAI_API_KEY` is never sent to another server.

#### Scenario: Custom server
- **WHEN** `OPENAI_API_KEY` is set and the user passes `--url`
- **THEN** that server does not receive the OpenAI key

#### Scenario: Request log
- **WHEN** a chat request finishes
- **THEN** one log line shows the model, status and duration, and no content or key
