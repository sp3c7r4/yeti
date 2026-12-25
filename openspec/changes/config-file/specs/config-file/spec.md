## Purpose

Lets a person keep their models and server settings in one file.

## ADDED Requirements

### Requirement: Start from a config file
The CLI SHALL start the gateway from a YAML file given with `--config` or `-c`, and SHALL use the documented default for
every optional field that is missing.

#### Scenario: Several models
- **WHEN** the user runs `yeti --config yeti.yaml` with several models in the file
- **THEN** every model is available from the same gateway under its `name`

#### Scenario: Own name
- **WHEN** a model has `name: fast` and `model: openai/gpt-4o-mini`
- **THEN** requests for `fast` go to OpenAI with the model name `gpt-4o-mini`

#### Scenario: Several servers
- **WHEN** two models have different `url` values
- **THEN** each request goes to the server of the requested model

### Requirement: Show what is behind a name
In a terminal, the startup screen SHALL show the provider and model, or the server, behind every model whose name does not
already say it. It SHALL never show a key.

#### Scenario: Own name in the startup screen
- **WHEN** `fast` stands for `openai/gpt-4o-mini`
- **THEN** its line reads `fast  →  openai/gpt-4o-mini`

### Requirement: Flags override the file
The CLI SHALL use `--host`, `--port` and `--chat` instead of the values in the file. It SHALL refuse `--model` and `--url`
together with `--config`.

#### Scenario: Other port
- **WHEN** the file sets port 8080 and the user adds `--port 9000`
- **THEN** the gateway listens on port 9000

#### Scenario: Two sources of models
- **WHEN** the user passes `--config` and `--model`
- **THEN** it exits with code 1 and says that they cannot be combined

### Requirement: Invalid files fail fast
The CLI SHALL exit with code 1 and a one-line message that names the file and the field or line, without starting the
gateway. It SHALL refuse unknown fields, and spaces in `name`, `model`, `url` and `server.host`.

#### Scenario: Typing mistake
- **WHEN** a model has a field `modle`
- **THEN** it exits with code 1 and names `models[0]` and `modle`

#### Scenario: Broken YAML
- **WHEN** the file is not valid YAML
- **THEN** it exits with code 1 and names the line, without showing its content

### Requirement: Keys stay out of the file
The CLI SHALL accept `key` only as `${NAME}` in capitals, SHALL refuse `${YETI_KEY}`, SHALL read its value from that environment variable, and SHALL send it only
to the server of that model. It SHALL never print the value of `key`.

#### Scenario: Key typed into the file
- **WHEN** `key` holds anything other than `${NAME}`
- **THEN** it exits with code 1 and explains the right form, without showing the value

#### Scenario: Key next to a small mistake
- **WHEN** a key is typed without a space after `key:`, or its line is indented wrongly
- **THEN** it exits with code 1 without showing the key

#### Scenario: Yeti's own key
- **WHEN** `key` is `${YETI_KEY}`
- **THEN** it exits with code 1 and says that this key is for the user's own apps

#### Scenario: Variable not set
- **WHEN** `key` is `${LAB_KEY}` and `LAB_KEY` is not set
- **THEN** it exits with code 1 and names `LAB_KEY`

#### Scenario: Other keys in the environment
- **WHEN** a model has a `url` and no `key`, and `OPENAI_API_KEY` or `YETI_UPSTREAM_KEY` is set
- **THEN** that server receives no key

### Requirement: Same network rule as the flags
The CLI SHALL refuse a non-loopback `server.host` unless `YETI_KEY` is set.

#### Scenario: Open without a key
- **WHEN** the file has `host: 0.0.0.0` and `YETI_KEY` is not set
- **THEN** it exits with code 1 and names `YETI_KEY`
