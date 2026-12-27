## MODIFIED Requirements

### Requirement: Usage endpoint
`GET /v1/usage` SHALL return the counts of every model and their total, with the same key and host rules as the other `/v1` routes. Without
`range` they are since the start, and with it they are of that time.

#### Scenario: Wrong key
- **WHEN** `YETI_KEY` is set and the request has no key or a wrong one
- **THEN** the client receives 401

#### Scenario: Total
- **WHEN** a request moves to a fallback
- **THEN** it counts once in the total, and as failed only when the app received a failure
