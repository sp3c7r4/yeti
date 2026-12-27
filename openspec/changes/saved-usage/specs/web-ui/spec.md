## RENAMED Requirements

- FROM: `### Requirement: The last hour`
- TO: `### Requirement: Charts of the chosen time`

## MODIFIED Requirements

### Requirement: Charts of the chosen time
The Overview SHALL show the requests and tokens of the last hour, 24 hours, 7 days or 30 days, as the person chooses, with requests that
were answered, answered by a backup, or failed. The exact numbers of each step SHALL be reachable by mouse, touch and keyboard.

#### Scenario: Backup answers
- **WHEN** a model fails and its backup answers
- **THEN** the request counts once, as answered by the backup

#### Scenario: No requests yet
- **WHEN** no request came in the chosen time
- **THEN** the chart says so and shows the address for apps

#### Scenario: Started a moment ago
- **WHEN** Yeti started less than an hour ago and the last hour is chosen
- **THEN** the page says since when it counts, instead of "last hour"

#### Scenario: Not saved
- **WHEN** saving fails and a longer time is chosen
- **THEN** the page says that the numbers are not saved
