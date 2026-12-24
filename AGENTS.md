# Working on Yeti

How to work in this repo. Decisions and open questions live in `CLAUDE.md`, the design in `docs/spec-v2.1.md`.

One repo, one pnpm workspace, with `packages/core` (`@yeti/core`, the gateway) and `packages/cli` (`@yeti/cli`, the `yeti`
command). Bun is the default engine, pinned in `package.json`. Node must keep working, so use only APIs that both have.

## Source of truth

In order of authority:

1. **The user's decisions** in `CLAUDE.md`, under "Decisions made by the user".
2. **The code and its tests**, once they exist. Read a field name, never guess it.
3. **`docs/spec-v2.1.md`**: the design, principles and roadmap.

`docs/reference/` is background: the superseded v0.1 spec, and untested handoff code to start v0.1 and v0.2 from. Read
the known problems at the top of a handoff file before using it.

- `openspec/changes/<change-name>/`: the only home for specs and plans. Read the changes near your area
  first. Finished ones are in `openspec/changes/archive/`.
- `docs/ROADMAP.md`: the only status board (Done, In Progress, Backlog).

"Suggested, not yet agreed" and "Open questions" in `CLAUDE.md` are not decisions. If a task depends on one, ask. When
I answer, move it to "Decisions made by the user" in the same task. If two sources conflict in a way this order does not
settle, STOP and ask.

## The pipeline: Spec -> Build -> Validate -> Review -> Done

One task at a time, every gate in order, evidence at each. A task's name is its OpenSpec change name in kebab-case:
`config-loader`.

### Gate 0: Grill (architectural or ambiguous work only)

For the config schema, routing, process supervision, auth, the provider interface or a new endpoint, read the code
first. Then send me the findings that change the plan, a design skeleton, the defaults you will take unless I object,
and the question you cannot answer from the code. Find the single choke point that enforces a rule and put the guard
there.

### Gate 1: Spec

Start with `openspec new change <change-name>`. Specs and plans go in OpenSpec only, so skip other spec, plan and ticket
skills. `openspec instructions <artifact> --change <change-name>` gives the shape of each artifact:

- `proposal.md`: why, what changes, capabilities touched, impact.
- `specs/<capability>/spec.md`: behaviour only, as `### Requirement:` with WHEN/THEN scenarios.
- `design.md`: decisions (D1, D2...), rejected alternatives, order of work, acceptance checks (AC1, AC2...), plus each
  of these the change touches:
  - **Config:** the YAML a user writes, defaults, validation rules, and the exact error for an invalid value.
  - **HTTP:** method, path, whether a key is required, request schema, every status, exact JSON or SSE output, and where
    it differs from the OpenAI API.
  - **Process:** how the child starts, proves it is ready, fails, restarts and stops.
  - **CLI:** command, flags, output and exit codes.
- `tasks.md`: one testable step per ticket, marked with its package.

Done when `openspec validate <change-name> --strict` passes and you have pasted the result. Then check
"Stops me" below for whether it needs my approval.

### Gate 2: Build (tests first)

- Follow `tasks.md` in order, usually core, then cli.
- Write tests from the acceptance checks. Show them red for the right reason, then green, then refactor. Fix the code to
  get green: every existing test stays at full strength.
- **Vitest.** Providers use recorded fixtures with secrets removed. HTTP tests go through the Hono app and cover the
  missing or wrong key, a bad body, an upstream failure and the happy path. Streaming tests also cover a client
  disconnect and an error mid-stream.
- **Process tests** use a small fake `llama-server` script: slow start, crash, port in use, ignored SIGTERM. A test run
  must leave no child process behind.
- Tests need no internet, GPU, model file or running Ollama. Checks against a real backend are a separate, opt-in suite.
- While iterating, run only the suites covering the files you touched.

### Gate 3: Validate

Run from the repo root, chained with `&&`, printing each step's name and duration. If a step passes 3 minutes, stop and
say which. Paste results into a "## Validation" section at the end of `tasks.md`.

1. Type check: `pnpm typecheck`. It builds first, because `cli` reads the types `core` emits.
2. Lint the touched files. No linter is chosen yet: say this step was skipped until one is.
3. Full tests, once: `pnpm test` (Bun), `pnpm test:node`, and `pnpm test:bin` for the single-file program. Report real counts, including failures that existed before.
4. Build: `pnpm build:bin`. Report the size if it changed.
5. Run the built CLI against a real config and call each changed endpoint with `curl`. Include one failure case. Record
   the command and the output.
6. If the change starts processes, stop Yeti with SIGINT and with SIGTERM and show that no child survives.
7. Confirm every new dependency is named in the spec.

If a step fails, fix it and rerun all steps. A docs-only change skips this gate.

### Gate 4: Review

**Fresh-context review** is required for auth and keys, limits, the config schema, process spawning, file paths from
config, streaming, routing and retries, and any new dependency. Everything else gets a self-review in the same session.
If unsure, use fresh context and say why.

Fresh context:
- The session that built the task cannot review it. Dispatch fresh subagents (this file is my standing request for
  them), or tell me to open a new session. If neither is possible, say so and stop.
- Two lanes: spec conformance, and test honesty. Add a third lane that runs commands when the task touches auth, process
  spawning or the config schema.
- Brief each reviewer with the 5 things that matter, the files to read, a read-only boundary, and the output: PASS or
  CHANGES REQUESTED, then findings with severity, file and line, why it matters and a suggested fix.
- Leave the tree untouched while reviewers read it.
- Two rounds at most. A third only if round 2 found a real code defect.
- Thinking level `high`. Use `max` only when I ask.

Self-review (thinking level `low`), in one paragraph: each acceptance check met or not with evidence, any doc or comment
that now claims something false, and any test that would still pass if the behaviour broke.

Every report starts with its provenance: fresh context or same session. Blockers go back to Gate 2. Minor findings go to
the Backlog.

### Gate 5: Done

Every gate has evidence, no blocker is open, and `docs/ROADMAP.md` has the row (date, feature, "Verified by"). Commit
only when I ask. Then STOP until I give the next task.

## Hard rules

- **Secrets.** Never read or print `.env*`, API keys or tokens. Check configuration with a command that prints a name or
  yes/no. If one is printed by mistake, say so in your next message, name the file, tell me to rotate it, and do not
  repeat the value. Examples and tests use obvious fakes such as `change-me-please`.
- **Logs and errors.** Yeti logs metadata (key id, model, status, timing, token counts), never prompts, completions, key
  values or `Authorization` headers. Config errors name the field or env var, never its value. A client's Yeti key is
  never forwarded upstream.
- **Network.** Default to binding `127.0.0.1`. Every new route states in the spec whether it needs a key. Compare keys
  in constant time.
- **Child processes.** Spawn with an argument array and no shell. Track the pid and stop only processes Yeti started.
- **Untrusted input.** Request bodies, upstream responses and model output are validated or bounded before use.
- **This machine.** Ask before downloading a model file, installing system packages or calling a paid API.
- **Linux only.** Add no Windows or macOS branches. Work from the WSL filesystem.
- **Scope.** Unrelated problems go to the Backlog.
- The same step fails twice: STOP and report.
- Claim something works only with the command and its result.

## Conventions

- TypeScript strict. `any` needs a written reason, and a check beats `!`.
- Comments use `/* @info - ... */` and explain why.
- The Zod config schema is the single source for config types: infer them with `z.infer`.
- `core` depends on no provider package. v0.1 passes the raw upstream `Response` through. The shared internal
  format arrives with the second provider type.
- Public responses and errors follow the OpenAI shape so existing SDKs work unchanged.
- Yeti targets small machines: stream instead of buffering, and state the memory and startup cost of a new dependency.
- A config option ships with its default, its validation error, a test and an entry in `examples/`.
- Named exports. Follow the nearest existing module for structure and naming.

## Stops me (always needs my approval)

- A breaking change to the config schema, CLI, or public API.
- Auth, keys, limits, or anything that exposes Yeti beyond localhost.
- A new dependency, external service or paid API. Say why in the spec. The stack in `docs/spec-v2.1.md` is the default,
  but still name each package when it is first added.
- Settling anything `CLAUDE.md` lists as open or not yet agreed.
- Publishing to npm or a container registry, pushing, tagging a release, or editing CI release steps.
- A second session or branch touching the same file.

## Autopilot mode (when I say "autopilot")

- Do not stop between tasks. Take the recommended default on a new question and list it in the final report.
- Commit after each task on its feature branch. Local merges between my local branches are allowed.
- Run touched tests while building and the full suite once at the end of a plan.
- Stop only for: secrets, a new dependency not already approved, a paid API, a push, publish or release, a breaking
  config or API change, or a step that fails twice.
- Send one report per plan: what works with evidence, choices made, risks, branches ready to merge.
- This section overrides every other STOP or approval rule here except the stops it lists.

## No em dashes in user-facing text

This covers CLI output, `--help`, error messages, the README, docs, examples and the later web UI. Reword with a period,
comma, colon or brackets. An en dash or " - " is not a substitute. For an empty value, print "none" or "not set".

Before reporting done, search the files you touched and paste the result:
`rg -n "[\u2014\u2013]" <touched files>`. Fix any hit in user-facing text that you added. Leave model output and user
data as they are.
