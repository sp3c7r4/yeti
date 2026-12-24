## Purpose

Shows a person at a terminal that Yeti is running and how to use it.

## ADDED Requirements

### Requirement: Startup screen in a terminal
In a terminal, the CLI SHALL show the logo, the version, the gateway address, every model, who has access, and how to
stop. It SHALL leave out the logo when the terminal is too narrow, and all colors when `NO_COLOR` is set.

#### Scenario: Normal terminal
- **WHEN** Yeti starts in a wide terminal
- **THEN** the logo appears beside the address, the models and the access

#### Scenario: Narrow terminal
- **WHEN** the logo and the text do not fit side by side
- **THEN** only the text appears

### Requirement: Plain output for scripts
When the output is not a terminal, or `TERM` is `dumb`, the CLI SHALL print only the address and the models as plain
text.

#### Scenario: Piped output
- **WHEN** the output of `yeti` is piped to a file
- **THEN** it holds two plain lines with no logo and no color codes
