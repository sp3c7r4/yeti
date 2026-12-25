# Tasks

- [x] 1. core: count requests, failures, waiting time and the tokens of whole answers
- [x] 2. core: ask for tokens in streams, and leave the extra part out
- [x] 3. core: `GET /v1/usage`
- [x] 4. cli: tokens in the log line
- [x] 5. README and ROADMAP

## Validation

Run on 2026-12-25. Lint skipped: no linter is chosen.

- The new tests failed first, then passed. A stream was cut at every byte, with both kinds of line breaks.
- AC7: 150 streams at once, 7 rounds each, old and new in turns on fixed cores: first part 83 and 53 ms, processor time 0.93 and
  0.98 s, memory 60 and 64 MB. The differences are within the noise. A first version with an extra stream layer used 30% more
  processor time and was replaced.
- AC8: Ollama, a model file and `gpt-4o-mini`, each whole, streamed, and streamed with `include_usage`. The counts are the same in
  all three ways, and only the app that asked saw the report.

### After the review

Two fresh reviews. Fixed, each with a test: a model file lost its `timings` (now read instead of asking), a report that slipped
through after a very large part, keep-alive lines that were held back, invalid `stream_options` that were corrected, and weak or
missing tests. One of the new tests found a report that was missed after a keep-alive line. Tested, not reviewed again.

- Tests: Bun 115 + 212, Node 24 115 + 210 with 2 skipped, program 212.
- Speed again, 7 rounds each: first part 56 and 61 ms. Processor time 0.62 to 1.24 s before and 0.72 to 1.18 s now, so any extra
  work is smaller than the spread between runs. Memory 61 and 67 MB with 150 streams.
- Real models again: the counts are right, and a model file keeps its `timings`.
