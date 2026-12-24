## Purpose

Lets a person install Yeti without building it.

## ADDED Requirements

### Requirement: Tested programs for each version
A version tag SHALL build the program on an x64 and an ARM64 machine, and SHALL run the tests against each program before
creating a draft release. Only a person SHALL publish the release.

#### Scenario: Version tag
- **WHEN** a tag that matches the version in `packages/cli/package.json` is pushed
- **THEN** a draft release appears with both programs and a checksum file

#### Scenario: Something is wrong
- **WHEN** a test fails on either machine, or the tag does not match the version
- **THEN** no release is created

### Requirement: Install command
The install script SHALL download the latest published program for the machine, compare its checksum, install it to
`~/.local/bin/yeti` and print the version. It SHALL NOT need root.

#### Scenario: Supported machine
- **WHEN** the script runs on x64 or ARM64 Linux with glibc
- **THEN** `yeti` is installed, replacing an older version

#### Scenario: Unsupported machine
- **WHEN** the script runs on another system, another processor or Alpine
- **THEN** it says what is not supported, exits with 1 and changes nothing

#### Scenario: Bad download
- **WHEN** the download fails or its checksum does not match
- **THEN** it says so, exits with 1 and leaves any installed version as it was
