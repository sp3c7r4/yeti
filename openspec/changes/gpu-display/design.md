# Design

- **D1:** ask `llama-server --list-devices`, which prints `CUDA0: NVIDIA GeForce GTX 1050 (3071 MiB, 2487 MiB free)`. It names
  what the models can really use. Rejected: `nvidia-smi` and `/sys`, which also show a card that llama.cpp cannot use.
- **D2:** it runs at the same time as the start of the router, with the same few environment variables and the same `setpriv`,
  and its whole process group is stopped when it ends, after 3 seconds, or when Yeti stops. Measured alone: 0.5 s on a GTX 1050.
- **D3:** the logos are drawn by hand from Braille dots, 2 lines tall. NVIDIA is green (256-color 112), AMD red (196). With
  `NO_COLOR` they have no color.
- **D4:** the name comes from another program, so control characters are removed and it is cut at 80 characters.

**Process:** one short child per start, only in a terminal and only with a model file. **CLI:** no new flag.
**Config, HTTP:** no change.

Not shown: how much of a model is on the card, and cards that Ollama uses. Yeti cannot tell either.

## Acceptance checks

- **AC1:** the exact lines for NVIDIA, AMD, another card, two cards, no card and an unknown answer.
- **AC2:** `llama-server` that hangs, fails or prints nonsense: no card, no error, no process left.
- **AC3:** plain output is unchanged and the question is not asked.
- **AC4:** a real terminal run with the GTX 1050, and one with the card hidden.

Review: self-review. The new child has a fixed command and lives 3 seconds at most, but process spawning asks for fresh
context, so one reviewer looks at that part.
