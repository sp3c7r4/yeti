## Purpose

Keeps apps working when a model is down.

## ADDED Requirements

### Requirement: Answer from the fallback
When a model with a `fallback` cannot be reached, or answers with 429 or a 5xx status, the gateway SHALL send the same
request to the fallback model and return that answer. Fallbacks can follow each other. When all fail, the client SHALL
receive the last answer, or 502 when the last model cannot be reached.

#### Scenario: Provider is down
- **WHEN** a client requests `fast`, its provider is not running, and its fallback is `cloud`
- **THEN** the client receives the answer of `cloud`

#### Scenario: Provider machine is off
- **WHEN** the provider's machine does not accept the connection within 3 seconds
- **THEN** the request goes to the fallback

#### Scenario: All models fail
- **WHEN** neither the model nor its fallback can be reached
- **THEN** the client receives 502 with code `upstream_unreachable`

### Requirement: No fallback when it would hide a mistake or mix answers
The gateway SHALL return any other provider status unchanged. It SHALL NOT use a fallback after the answer has started, or
after the client has disconnected.

#### Scenario: Wrong key
- **WHEN** the provider answers 401
- **THEN** the client receives that 401 and the fallback receives nothing

#### Scenario: Break during a stream
- **WHEN** the provider breaks after the first part of the answer was sent
- **THEN** the connection ends and the fallback receives nothing

### Requirement: Fallback is chosen and visible
The gateway SHALL use a fallback only when the config file names one. It SHALL show the use of a fallback in the log, and
SHALL name the answering model in the `x-yeti-model` header.

#### Scenario: Fallback used
- **WHEN** `cloud` answers a request for `fast`
- **THEN** the log line shows why `fast` failed and that `cloud` answered, and the header `x-yeti-model` is `cloud`

#### Scenario: No fallback set
- **WHEN** a model without `fallback` fails
- **THEN** the client receives the error and no other model receives the request

### Requirement: Keys stay with their model
The gateway SHALL send each model only its own key.

#### Scenario: Different providers
- **WHEN** a request moves from one provider to another
- **THEN** the second provider receives its own key and not the first one's

### Requirement: Invalid fallbacks fail fast
The CLI SHALL refuse a `fallback` that is not the name of another model in the file, or that leads back to the same model.

#### Scenario: Circle
- **WHEN** `a` falls back to `b` and `b` falls back to `a`
- **THEN** it exits with code 1 and names the field
