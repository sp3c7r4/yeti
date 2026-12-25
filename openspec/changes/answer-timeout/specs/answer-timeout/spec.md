## Purpose

Keeps apps from waiting forever for a model that does not answer.

## ADDED Requirements

### Requirement: Limit on the wait for an answer
When a model has a `timeout` and its answer has not started within that many seconds, the gateway SHALL stop the request to
that model and treat it as failed. Without a `timeout`, the gateway SHALL wait as before.

#### Scenario: Frozen model with a fallback
- **WHEN** a model with `timeout: 5` and a fallback accepts a request and sends nothing for 5 seconds
- **THEN** the fallback answers, and the log line shows `timeout` for the first model

#### Scenario: Frozen model without a fallback
- **WHEN** no fallback is set
- **THEN** the client receives 504 with code `upstream_timeout`

#### Scenario: Each model has its own time
- **WHEN** a request moves to a fallback that has a `timeout`
- **THEN** the full time of the fallback starts at that moment

### Requirement: A started stream is not limited
For a streamed answer, the gateway SHALL stop counting at the first part of the answer. Signs of life without content, such as
SSE comments, SHALL NOT count as an answer.

#### Scenario: Long stream
- **WHEN** a stream starts in time and then runs for longer than the `timeout`
- **THEN** the client receives all of it

#### Scenario: Only signs of life
- **WHEN** the provider sends the status and SSE comments, but no data
- **THEN** the time keeps counting

### Requirement: Whole answers are limited as a whole
For an answer without streaming, the time SHALL cover the wait until the provider starts to send it, which is after the model
has finished writing.

#### Scenario: Long answer without streaming
- **WHEN** the model needs longer than the `timeout` to write the answer
- **THEN** it counts as failed

### Requirement: Invalid times fail fast
The CLI SHALL refuse a `timeout` that is not a whole number from 1 to 3600.

#### Scenario: Zero
- **WHEN** the file has `timeout: 0`
- **THEN** it exits with code 1 and names the field
