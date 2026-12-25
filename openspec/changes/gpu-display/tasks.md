# Tasks

- [x] 1. core: `graphicsCards()` and its tests
- [x] 2. cli: the lines on the startup screen, and asking only when needed
- [x] 3. README and ROADMAP

## Validation

Run on 2026-12-25. Lint skipped: no linter is chosen.

- The new tests failed before the code existed, then passed. AC1 to AC3 met.
- Tests: Bun 77 + 200, Node 24 77 + 198 with 2 skipped, program 200. No process left. Program: 46.2 MB.
- Two older load tests failed in earlier runs, while another project used most of the processor. Both passed after that.
- AC4 met in a real terminal: the GTX 1050 with its logo after 0.6 to 0.8 s, and `Processor (no graphics card found)` after 0.3 s
  with the card hidden. Ctrl+C ended both with code 0.
- A fresh review found one major problem: Ctrl+C during the question could leave a script running. It and the smaller findings are
  fixed. The fixes were tested, not reviewed again.
- Not tested: a real AMD card.
