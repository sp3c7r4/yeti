## Purpose

Lets a person test the configured models from a browser.

## ADDED Requirements

### Requirement: Optional chat page
The gateway SHALL serve the chat page at `/chat` only when started with `--chat`, and the CLI SHALL show its address.

#### Scenario: With the flag
- **WHEN** Yeti starts with `--chat`
- **THEN** its output includes the `/chat` address, and opening it shows the page

#### Scenario: Without the flag
- **WHEN** Yeti starts without `--chat`
- **THEN** `/chat` returns 404

### Requirement: Test a model
The page SHALL let a person pick any configured model, send messages, see the reply as it is written, stop it, start
over, and see how long the first text and the whole reply took.

#### Scenario: Chat
- **WHEN** the person sends a message
- **THEN** the reply appears piece by piece, followed by both times

#### Scenario: Failed request
- **WHEN** the request fails
- **THEN** the page shows the reason and puts the message back in the box

### Requirement: Same access rules
The page SHALL use the public API with the same key rules. When a key is required, it SHALL ask for it and keep it only
in the open page's memory.

#### Scenario: Key required
- **WHEN** `YETI_KEY` is set and the page opens
- **THEN** it asks for the key, and no model can be used without it

### Requirement: Untrusted replies
The page SHALL show model output as plain text, SHALL run only its own script, and SHALL load nothing from other
servers.

#### Scenario: Reply with HTML
- **WHEN** a model replies with an HTML tag that runs a script
- **THEN** the page shows the tag as text and nothing runs

### Requirement: Yeti logo
The gateway SHALL serve the logo of the README at `GET /favicon.ico` without a key, and the page SHALL show the same logo.

#### Scenario: Browser tab
- **WHEN** a browser opens the page
- **THEN** its tab and its header show the Yeti logo
