# Tasks

- [x] 1. core: counts for each model and step
- [x] 2. core: save, read and clean the file
- [x] 3. core: `GET /v1/usage?range=`
- [x] 4. core: the switch on the page
- [x] 5. cli: the folder and the warning
- [x] 6. Node 22.13, README and ROADMAP

## Validation

2026-12-27, Bun 1.5.0, Node 24.20 and 22.24. No linter is chosen, so that step was skipped. No new package.

| Check | Result |
| --- | --- |
| `pnpm typecheck`, `pnpm build:bin` | pass, 48,719,952 bytes (46,381,136 before) |
| CLI tests on Bun, and with the program | 236 and 236 pass |
| CLI tests on Node 24 | 234 pass, 2 skipped |
| Core tests on Bun and Node 24 | 215 and 215 pass |
| The new tests on Node 22 | pass |

An earlier run on a nearly empty battery went over the limits of three speed tests. On mains power all of them pass. A burst of 100 requests
took the same time with this change and without it.

By hand:
- AC1: 25 times `kill -9` while saving without a pause: 11,102 saves reported, 11,103 in the file, integrity ok. SIGINT and SIGTERM: exit 0.
- AC7: Chrome at 11 sizes from 320 to 2560 pixels, each range, six quick changes, reload, keyboard, a fresh start. Accessibility 100. The list of
  models by keyboard on desktop and phone.
- AC8: 9,427 requests each, taking turns, over 66 s with one save: half under 3.13 ms with saving and 3.14 without, 99% under 6.35 and
  6.96. `yeti --version` takes 29 ms instead of 27. A look at 30 days takes 7 ms.
- A chat behind 20 looks at a locked file waits 0.35 s (5.3 s before the review).
- `range=year`: 400 `invalid_range`.

Not tested: Firefox, Safari, an SD card, a clock that jumps forward.

## Review

Fresh context, three lanes, one round: spec, tests, running it. CHANGES REQUESTED by all three, no lost or doubled counts. Fixed, with tests:
"saved" was true after a read although saving failed, looks at a locked file blocked one after another, a pipe at that path hung the start,
"last hour" after a fresh start, a warning that was used up too early, unsaved counts kept 30 instead of 90 days, load tests that wrote into the
real file, and missing tests for saving every minute, all or nothing, every field and the content of the file. The fixes were checked by the author only.
Accepted: at the edge of a range, cards and chart can differ by running requests (D14). Backlog: Node 22 in the release steps.
