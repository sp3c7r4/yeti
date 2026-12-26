# Tasks

- [x] 1. core: `GET /v1/status`
- [x] 2. core: the page with two views
- [x] 3. cli: `--ui`, `server.ui` and the start screen
- [x] 4. Example, README and ROADMAP

## Validation

Run on 2026-12-26. Lint skipped: no linter is chosen.

- A first version was reviewed: it kept old models after a restart, and did not try again on the key form. Both are fixed. The user then
  asked for a new design, which replaced the page. An independent design review of the draft gave 17 findings, which are worked in.
- AC4 and AC5 in Chrome through the DevTools MCP: 14 sizes from 320 to 2560 pixels, with 4 and 34 models: nothing cut off or sideways.
  Wrong and right key, Test link, a chat, the request in the chart, exact numbers by mouse and arrow keys, Yeti gone, no requests.
- AC6: program 46.4 MB, before 46.3 MB.
- Start time with one Ollama model, median of 9: 136 ms.

### After the review of the final page

One fresh review, no blockers. Fixed: names cut off on small phones, chart numbers that touch could not reach, answers that broke off
but counted as answered, a long answer that hid a newer failure, steps named by age instead of by clock, the menu that stayed open on a
wider window, and the focus that was lost when rows moved. Tests added for the counting, for each status, and for two headers. The page
fixes were checked in Chrome with touch, not reviewed again. There are no automatic tests of the page in a browser.

### The new look

The user then chose the demo's layout. Checked again in Chrome: 15 sizes from 320 to 2560 pixels, with 4 and 34 models, nothing cut off,
and the same walk through key, chat, chart, Test link and a stopped Yeti. Self-review only: the layout changed, plus `version` in
`/v1/status`, which is tested.

### Formatted answers

- The new tests failed first, because the module did not exist. In Chrome: the user's example streamed in small pieces, on a desktop and
  a phone, no picture was made from `<img>`, and an answer of 81,000 letters blocked the page for 146 ms at most (1,720 ms before the
  pause between drawings).
- Tests: Bun 159 + 225, Node 24 159 + 223 with 2 skipped, program 225. With all three suites at once on a busy machine, 22 tests ran
  into their time limits. Run one after the other, all pass.
- One fresh review of this part: nothing could run or load, but four hostile texts blocked the page for up to 35 s, and an item that
  starts with code showed the rest of the answer as code. Fixed with a test for each, plus the smaller findings: blocks inside items,
  addresses with brackets or invisible letters, the place in the chat after switching views, and a selection that was lost. Tested and
  checked in Chrome, not reviewed again.
- Tests after that: Bun 185 + 225, Node 24 185 + 223 with 2 skipped, program 225.
