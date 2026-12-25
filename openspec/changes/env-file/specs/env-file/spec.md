## Purpose

Lets people keep their keys in one file.

## ADDED Requirements

### Requirement: Keys from a .env file
The CLI SHALL look for each key it needs in the environment first, and then in a `.env` file in the folder of the config file, or
in the current folder when no config file is given. It SHALL look in no other folder.

#### Scenario: Key only in the file
- **WHEN** `.env` holds `OPENAI_API_KEY` and the environment does not
- **THEN** Yeti uses the key from the file

#### Scenario: Key in both
- **WHEN** the environment also holds the key
- **THEN** Yeti uses the one from the environment

#### Scenario: No file
- **WHEN** there is no `.env` file, or `.env` is a folder
- **THEN** Yeti behaves as if the feature did not exist

### Requirement: Only what is needed
The CLI SHALL take only the keys it needs from the file. It SHALL NOT pass anything from the file to a program it starts, and
SHALL NOT let the file choose a program.

#### Scenario: Other content
- **WHEN** `.env` also holds `PATH`, `DATABASE_URL` or a key that no model needs
- **THEN** Yeti ignores them

### Requirement: Origin is visible
The startup output SHALL name each key that came from the file, without its value.

#### Scenario: Key used from the file
- **WHEN** Yeti starts with a key from `.env`
- **THEN** the output names the variable and `.env`
