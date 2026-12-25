# local-models

## Purpose

Run model files on this machine, behind the same address as every other model.

## ADDED Requirements

### Requirement: Run a model file
The gateway SHALL run a model file named by `--model` or by `file` in the config file, and load it at its first request.

#### Scenario: One command
- **WHEN** the user runs `yeti --model ./qwen.gguf` and an app asks for `qwen`
- **THEN** the app gets an answer from that file

#### Scenario: Two files
- **WHEN** an app asks for a second local model
- **THEN** the first is unloaded and the second answers

#### Scenario: No model files
- **WHEN** no model is a file
- **THEN** no other program is started, and `llama-server` is not needed

### Requirement: Clear start errors
The CLI SHALL stop with one line that names the problem when `llama-server` or a model file is missing or unusable.

#### Scenario: Not installed
- **WHEN** `llama-server` cannot be found
- **THEN** Yeti exits with code 1 and says what to install

### Requirement: No program is left behind
Yeti SHALL stop every program it started when it stops for any reason, and SHALL NOT stop any other program.

#### Scenario: Yeti is killed
- **WHEN** Yeti is stopped with `kill -9`
- **THEN** no `llama-server` that it started keeps running

### Requirement: Local failures stay local
A failing local model SHALL NOT affect other models, and SHALL be tried again.

#### Scenario: Model crashes
- **WHEN** a local model crashes
- **THEN** cloud models keep answering, and the next request for the local model loads it again

#### Scenario: Cannot load
- **WHEN** a local model with a `fallback` cannot load
- **THEN** the fallback answers

#### Scenario: Crash during an answer
- **WHEN** a local model crashes halfway through a streamed answer
- **THEN** the connection breaks, so the app can tell that the answer is incomplete

### Requirement: Local models stay private
The local model server SHALL accept only requests from Yeti, and SHALL NOT receive provider keys or `YETI_KEY`.

#### Scenario: Another program asks
- **WHEN** a request without Yeti's internal key reaches the local model server
- **THEN** it is refused
