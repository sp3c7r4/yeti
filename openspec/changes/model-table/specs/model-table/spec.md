## Purpose

Shows at a glance which models an app can use and what is behind each name.

## ADDED Requirements

### Requirement: Models in a table
In a terminal, the startup screen SHALL show every model in a table with its name, where it runs, its real name, and its
fallback when any model has one. The name an app must use SHALL never be shortened.

#### Scenario: Mixed models
- **WHEN** Yeti starts with a model file, a provider model and a custom server
- **THEN** each row says `This machine`, the provider's name, or the address of the server

#### Scenario: Long real name
- **WHEN** a real name or an address is longer than 30 characters
- **THEN** its middle is replaced by `…`

#### Scenario: Narrow terminal
- **WHEN** the table is wider than the terminal
- **THEN** only the model names appear, one per line
