## Purpose

Keeps the counts when Yeti stops.

## ADDED Requirements

### Requirement: Counts survive a restart
Yeti SHALL save the counts of each model for each hour at least once a minute while they change, and when it stops. It SHALL keep them
for 90 days. The file SHALL hold only model names, hours and counts, and SHALL be readable only by its owner.

#### Scenario: Restart
- **WHEN** Yeti stops with SIGINT or SIGTERM and starts again
- **THEN** the ranges of 24 hours and longer include everything from before

#### Scenario: Killed
- **WHEN** Yeti is stopped with `kill -9`
- **THEN** at most the last minute is missing, and the file is intact

#### Scenario: Two at once
- **WHEN** two Yetis of the same user run
- **THEN** both add to the same counts, and none is lost

### Requirement: Saving never gets in the way
A file that cannot be opened, read or written SHALL cause one warning until saving works again, and Yeti SHALL keep working with counts in memory. It SHALL NOT
delete or replace a file it cannot read.

#### Scenario: Broken file
- **WHEN** the file is not a database, or was made by a newer Yeti
- **THEN** Yeti starts, warns with the path, and leaves the file as it is

#### Scenario: Disk full for a while
- **WHEN** a save fails and a later one works
- **THEN** the later one saves everything since the last good one

### Requirement: Time ranges
`GET /v1/usage` SHALL accept `range` with `1h`, `24h`, `7d` or `30d`, and return the counts of that time with equal steps for a chart.
The totals SHALL include models that are no longer configured.

#### Scenario: Unknown range
- **WHEN** `range` has another value
- **THEN** the client receives 400 with the allowed values

#### Scenario: Dashboard
- **WHEN** the person chooses 7 days
- **THEN** the cards, both charts and the table show the last 7 days
