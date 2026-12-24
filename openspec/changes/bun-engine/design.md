# Design

## Decisions

| # | Decision | Why |
| --- | --- | --- |
| D1 | Use only APIs that Bun and Node share, including the `node:http` server. | Node stays a way back. A Bun-only server would save only 5 MB. |
| D2 | On Bun, restart in place once with `BUN_CONFIG_MAX_HTTP_REQUESTS=65535`. | Bun reads the limit only at startup, so setting it in code has no effect. `process.execve` keeps the same process, so signals and supervisors still work. |
| D3 | Build with `bun compile --trim`, without function source text or `eval`. | 45 MB instead of 154 MB. Removing `eval` also leaves less to attack. |
| D4 | The installed command runs `bun --no-env-file --config=/dev/null`. | Bun reads `.env` and `bunfig.toml` from the current folder by default, and Node does not. |
| D6 | Ignore proxy variables. | Bun sends even local requests through `HTTP_PROXY`, exposing prompts and keys. Node ignores it. |
| D5 | Pin `bun` as a development dependency. | Everyone builds with the same version, and nothing is installed system-wide. |

Sizes measured on x64 with Bun 1.5.0:

| Build | Size | Compressed |
| --- | --- | --- |
| `bun build --compile` | 154 MB | not measured |
| `bun compile` | 77 MB | 38 MB |
| `bun compile --trim` | 49 MB | 21 MB |
| the same, without function source and `eval` | 45 MB | 19 MB |

## Rejected

- **`--no-compile-runtime`:** tiny, but the user must have the same Bun version installed.
- **Packers such as UPX:** they unpack into memory on every start, which costs the memory Bun saves.

## Risks

- `bun compile` and `--trim` are marked experimental. The full command test suite runs against the built program, and
  `bun build --compile` is the fallback.
- Bun 1.5.0 is new. The tests also run on Node.

## Acceptance checks

- **AC1:** core and CLI tests pass on Bun and on Node, and CLI tests pass against the program.
- **AC2:** the program is under 50 MB and runs with an empty `PATH`.
- **AC3:** 1,000 streams at once complete with none dropped, on Bun and as the program.
