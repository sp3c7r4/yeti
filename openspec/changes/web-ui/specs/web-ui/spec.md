## Purpose

Shows in the browser what Yeti is doing.

## ADDED Requirements

### Requirement: Page only when asked
Yeti SHALL serve the page at `/` only when it is started with `--ui` or `server.ui: true`. The page SHALL hold no data itself, and
SHALL load nothing from other servers.

#### Scenario: Not asked
- **WHEN** Yeti starts without it
- **THEN** `/` answers 404

#### Scenario: Old name
- **WHEN** someone uses `--chat` or `server.chat`
- **THEN** Yeti exits with code 1 and names `--ui` or `server.ui`

#### Scenario: Yeti needs a key
- **WHEN** `YETI_KEY` is set
- **THEN** the page asks for it once, uses it for both views, and forgets it on reload

### Requirement: Overview of the models
The Overview SHALL show for every model its name, where it runs, its real name, its fallback, whether its server can be reached,
and its counts from `/v1/usage`. It SHALL refresh while it is visible, without moving what the person is reading.

#### Scenario: Server goes down
- **WHEN** the server of a model stops
- **THEN** within 20 seconds the model shows as down, in words and not only by color

#### Scenario: Yeti stops
- **WHEN** Yeti cannot be reached
- **THEN** the page says so, keeps the last numbers marked as old, and connects again by itself

#### Scenario: Small screen
- **WHEN** the page is 320 pixels wide
- **THEN** every value can be read without scrolling sideways

### Requirement: The last hour
The Overview SHALL show the requests and tokens of the last hour in steps of 3 minutes, with requests that were answered, answered by
a backup, or failed. The exact numbers of each step SHALL be reachable by mouse, touch and keyboard.

#### Scenario: Backup answers
- **WHEN** a model fails and its backup answers
- **THEN** the request counts once, as answered by the backup

#### Scenario: No requests yet
- **WHEN** no request came in the last hour
- **THEN** the chart says so and shows the address for apps

### Requirement: Reason for a problem
The Overview SHALL show models that are down or failing first, with the reason and since when. It SHALL NOT show the message of the
provider.

#### Scenario: Wrong key
- **WHEN** the last request to a model was answered with 401
- **THEN** the model shows as failing, with "Wrong key" and the time of the first such answer

#### Scenario: Works again
- **WHEN** the next request succeeds
- **THEN** the model shows as up

### Requirement: Formatted answers
The chat SHALL show the Markdown of an answer as formatted text, also while it streams in. It SHALL never treat an answer as HTML, and
SHALL load nothing that an answer names.

#### Scenario: Code
- **WHEN** an answer has a fenced code block
- **THEN** the chat shows it unchanged in its own box, with its language and a button to copy it

#### Scenario: Hostile answer
- **WHEN** an answer has HTML, a picture, or a link that is not http or https
- **THEN** the HTML and the link show as plain text, and the picture as a link

### Requirement: Status route
`GET /v1/status` SHALL return for each model where it runs, its real name, its fallback and whether its server accepts a
connection, with the same key and host rules as the other `/v1` routes. It SHALL hold no key, no full file path and no prompt.

#### Scenario: Many viewers
- **WHEN** several pages ask at the same time
- **THEN** each server is checked at most once in 10 seconds

#### Scenario: Nobody looks
- **WHEN** no one asks for the status
- **THEN** Yeti contacts no server for it
