# anthropic

## Purpose

Use Claude models through Yeti by name.

## ADDED Requirements

### Requirement: Claude models by name

`anthropic/<model>` SHALL send requests to Anthropic with the key from `ANTHROPIC_API_KEY`.

#### Scenario: Flag

- **WHEN** the user runs `yeti --model anthropic/claude-opus-5-6` with the key set
- **THEN** apps can use that name, and Anthropic gets the request with the model `claude-opus-5-6`

#### Scenario: Config file

- **WHEN** a model in the file has `name: claude` and `model: anthropic/claude-opus-5-6`
- **THEN** apps can use `claude`, and the startup screen shows what is behind it

#### Scenario: Own address wins

- **WHEN** a model named `anthropic/x` has its own url
- **THEN** requests go to that url, without the key from `ANTHROPIC_API_KEY`

### Requirement: Missing key fails at start

Yeti SHALL NOT start with an `anthropic/` model when `ANTHROPIC_API_KEY` is not set.

#### Scenario: No key

- **WHEN** the key is not set
- **THEN** Yeti stops with a message that names `ANTHROPIC_API_KEY`

### Requirement: Keys stay with their provider

The Anthropic key SHALL go only to Anthropic, and SHALL NOT appear in output or logs.

#### Scenario: Several providers

- **WHEN** Yeti runs an `openai/` and an `anthropic/` model, also as each other's fallback
- **THEN** each provider gets only its own key

### Requirement: Refused settings are visible

Yeti SHALL return Anthropic's own error when Claude refuses a setting.

#### Scenario: Low temperature

- **WHEN** an app sends a setting that the Claude model refuses
- **THEN** the app gets Anthropic's status and message unchanged
