# Design

- **D1:** the box holds the time until the first part of the answer. A long reply that starts at once is not slow. For a
  streamed reply, the total time follows at the end of the line, unless it is less than 100 ms longer.
- **D2:** under 1 second is green, under 5 seconds is yellow, the rest is red. A failed request (no answer, or a status of
  400 or more) is always red, because a fast error is not good.
- **D3:** the path is the raw one, at most 200 characters, without the query, a fragment or a user name, which can hold a
  key. Characters that could control the terminal are
  replaced.
- **D4:** core stays free of colors and passes data to `log`. The CLI turns it into text.
- **D5:** color codes are written directly, as in the startup screen. Without a terminal, or with `NO_COLOR` or
  `TERM=dumb`, the same line is plain text.

Example: `[ 103ms ] /v1/chat/completions fast 200 total 1.2s`, where the box is a background color.

## Acceptance checks

- **AC1:** core reports path, model, status, first and total time, and no content, key or query.
- **AC2:** the three colors, a failure, an interrupted reply and plain text are tested.
- **AC3:** a real streamed reply from Ollama shows both times.
