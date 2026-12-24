## Purpose

Defines which engines run Yeti and how it is delivered as one program.

## ADDED Requirements

### Requirement: Runs on Bun and Node
Yeti SHALL behave the same on Bun, on Node, and as a single-file program.

#### Scenario: Same behavior everywhere
- **WHEN** the command tests run on Bun, on Node, and against the single-file program
- **THEN** all of them pass

### Requirement: Single-file program
The build SHALL produce one Linux program that runs without Bun, Node or pnpm installed.

#### Scenario: Clean machine
- **WHEN** the program runs with no other tools on the `PATH`
- **THEN** `--version` prints the version and exits with code 0

### Requirement: No hidden request limit
Yeti SHALL allow more than 256 provider requests at once on every engine. When the user has set
`BUN_CONFIG_MAX_HTTP_REQUESTS`, Yeti SHALL keep that value.

#### Scenario: Many streams
- **WHEN** 300 clients wait for answers at the same time
- **THEN** the provider receives all 300 requests before it answers any

### Requirement: Settings come only from the environment
Yeti SHALL not read `.env` or `bunfig.toml` files from the folder it is started in, and SHALL not send requests through a
proxy named in the environment.

#### Scenario: Folder with a .env file
- **WHEN** the installed command starts in a folder whose `.env` file sets `YETI_KEY`
- **THEN** that value is ignored

#### Scenario: Folder with a bunfig.toml file
- **WHEN** the installed command starts in a folder whose `bunfig.toml` preloads a script
- **THEN** the script does not run

#### Scenario: Proxy in the environment
- **WHEN** `HTTP_PROXY` is set and a request is made to a provider
- **THEN** the provider receives it directly and the proxy receives nothing
