## Purpose

Lets a person see at a glance how fast each request was answered.

## ADDED Requirements

### Requirement: One line for each request
The CLI SHALL log every finished request except `/health` with the time until the answer started, the path, the model
when it is known, and the status. It SHALL add the total time when that is at least 100 ms longer. It SHALL never log a query, a key, a
prompt or a reply.

#### Scenario: Streamed reply
- **WHEN** a reply starts after 100 ms and ends after 2 seconds
- **THEN** the line shows `100ms`, the path, the model, `200` and `total 2.0s`

#### Scenario: Key in the address
- **WHEN** a client calls `/v1/models?key=change-me-please`
- **THEN** the line shows only `/v1/models`

### Requirement: Color shows the waiting time
In a terminal, the time SHALL have a green background under 1 second, yellow under 5 seconds, and red otherwise. It SHALL
be red for every failed request. Without a terminal, or with `NO_COLOR`, the line SHALL be plain text.

#### Scenario: Fast failure
- **WHEN** a request fails with 502 after 3 ms
- **THEN** its time has a red background
