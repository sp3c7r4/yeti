## Purpose

Lets a person start, configure and stop a model gateway with one standard command and no config file.

## ADDED Requirements

### Requirement: Start from one command
The CLI SHALL start the gateway from `--model` alone, listening on `127.0.0.1:8080` unless `--host` or `--port` is
given, and SHALL print the gateway URL and the model names once it accepts requests.

#### Scenario: One model
- **WHEN** the user runs `yeti --model ollama/llama3.1`
- **THEN** it prints `http://127.0.0.1:8080/v1` and `ollama/llama3.1`, and accepts requests

#### Scenario: Several models
- **WHEN** the user repeats `--model` with different names
- **THEN** every named model is available from the same gateway

### Requirement: Model names select a provider
The CLI SHALL send `ollama/<model>` to Ollama at `http://127.0.0.1:11434` and `openai/<model>` to the OpenAI API. With
`--url`, it SHALL accept exactly one `--model` and send that name unchanged to the given server. The URL SHALL work with
or without a trailing `/v1`.

#### Scenario: Custom server
- **WHEN** the user runs `yeti --model my-model --url http://127.0.0.1:8081`
- **THEN** requests for `my-model` go to `http://127.0.0.1:8081/v1/chat/completions` with the model name `my-model`

### Requirement: Invalid input fails fast
The CLI SHALL exit with code 1 and a one-line message saying how to fix the problem, without starting the gateway and
without a stack trace.

#### Scenario: Unusable arguments
- **WHEN** the model is missing, repeated, or has no known prefix and no `--url`, or a flag, port or URL is invalid, or
  `--url` is used with several models
- **THEN** it exits with code 1 and names the invalid argument

#### Scenario: Missing OpenAI key
- **WHEN** the user passes `openai/gpt-4o-mini` and `OPENAI_API_KEY` is not set
- **THEN** it exits with code 1 and names `OPENAI_API_KEY`

#### Scenario: Unusable key
- **WHEN** a key variable contains spaces or non-ASCII characters
- **THEN** it exits with code 1 and names the variable, not its value

#### Scenario: Port in use
- **WHEN** another program is using the port
- **THEN** it exits with code 1, names the port and suggests `--port`

### Requirement: Standard help and version
The CLI SHALL support `--help` and `--version`, and SHALL show the help when run with no arguments.

#### Scenario: Help
- **WHEN** the user runs `yeti --help` or `yeti`
- **THEN** it prints usage with examples and exits with code 0

### Requirement: Clean stop
The CLI SHALL stop within 2 seconds of SIGINT or SIGTERM and exit with code 0, even during a streamed response or when the
signal is repeated.

#### Scenario: Ctrl+C during a stream
- **WHEN** the user presses Ctrl+C while a response is streaming
- **THEN** open connections close and the process exits with code 0 within 2 seconds
