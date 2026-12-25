# Design

Tried on 2026-12-25 with the official llama.cpp build b13710 (CPU) and Qwen 2.5 0.5B, 379 MB. "Measured" means that run.

## Decisions

- **D1:** one `llama-server` in router mode, not one supervisor per model in Yeti. The router already loads on demand,
  swaps, and gives each model its own process. Measured: the router starts in 0.1 s, a first answer takes 1.2 to 1.3 s, the next
  0.25 s, and a swap 1.2 to 1.5 s. A killed model came back at the next request.
- **D2:** to the gateway, the router is a normal `Target` with an address and key. Routing, log and fallback need no
  special case. A model that cannot load gives a 500, which already moves to the fallback.
- **D3:** the router listens on 127.0.0.1 with a random key for each start, passed in the environment. Without the key it
  answers 401, so no website or other program can use it. Measured: the key is not in the process list.
- **D4:** the child gets only `PATH`, `HOME`, `LD_LIBRARY_PATH` and graphics card variables (`CUDA_*`, `GGML_*`, `VK_*`,
  `HSA_*`), never provider keys or `YETI_KEY`.
- **D5:** it starts through `setpriv --pdeathsig TERM`, a standard Linux tool, so Linux stops it when Yeti dies in any way.
  Measured with `kill -9`: nothing was left, on Bun and on Node. Without it, the child stayed. No PID files, so Yeti can
  never stop a program it did not start.
  Known gap: killed in the few milliseconds before `setpriv` has done its work, Yeti leaves the router running. Measured
  after `kill -9`: 5 of 108. A check of the parent closes it, but needs a shell, which the rules do not allow.
- **D6:** the model list goes to the router as a file in a private temporary folder, removed on stop. After `kill -9` that
  small folder stays. It holds paths, no keys.
- **D7:** models get internal names such as `0-qwen`, because the router changes some names (`b:x` became `b:X`). Apps use
  their own names. The internal name shows only in the `model` field of an answer.
- **D8:** one model in memory, 4096 tokens of context unless set. Without a graphics card the router does not check
  whether a model fits, so the safe values are the default.
- **D9:** llama.cpp's output is kept only until it is ready, to show the last line if it cannot start. After that it is
  discarded. Yeti never reads it for results.
- **D10:** when a model crashes halfway through a streamed answer, the router ends the stream as if it were complete.
  Measured. So for local models, a stream without the final `[DONE]` breaks the connection, and the log says `interrupted`.
  An app then never takes half an answer for a whole one.

Rejected: our own process manager for each model (hundreds of lines that llama.cpp already has), Ollama's copy of
`llama-server` (its router mode is turned off), and shipping `llama-server` inside Yeti (more than doubles the size, and each
graphics card needs its own build).

## Config

```yaml
llama: /opt/llama.cpp/llama-server # only if it is not on your PATH

models:
  - name: qwen
    file: models/qwen2.5-0.5b.gguf # from the folder of this YAML file
    context: 8192
    fallback: claude
```

| Field | Default | Rules |
| --- | --- | --- |
| `llama` | `llama-server` on the PATH | a program that exists |
| `models[].file` | none | an existing file, not together with `model`, `url` or `key` |
| `models[].context` | `4096` | whole number from 256, only with `file` |

| Problem | Message |
| --- | --- |
| Not installed | `Running a model file needs llama-server from llama.cpp. Install it, or set 'llama' in the config file.` |
| Missing file | `yeti.yaml: models[0].file cannot be read (ENOENT). Check the path.` |
| `;`, `#` or a line break in the path | `yeti.yaml: models[0].file cannot contain ; or # or line breaks, or end in a space. Rename the file.` |
| A folder as `file` | `yeti.yaml: models[0].file must be a file` |
| Two flags with one file name | `More than one model file would be named 'qwen'. Name them yourself in a config file.` |
| No temporary folder | `Cannot make a folder in /nope (ENOENT). Check TMPDIR.` |
| Two kinds at once | `yeti.yaml: models[0].file cannot be combined with model, url or key` |
| `context` without `file` | `yeti.yaml: models[0].context is only for a model with a file. Remove it, or add a file.` |
| Bad `context` | `yeti.yaml: models[0].context must be a whole number of at least 256` |
| `llama` is not a program | `yeti.yaml: llama must be the path of the llama-server program` |
| Same problems with a flag | `The model file './qwen.gguf' cannot be read (ENOENT). Check the path.` |
| Cannot start | `llama-server did not start: <its last line>` |

llama.cpp cuts a path at `;` and `#`. Measured: spaces, quotes, brackets, `=` and accents work.

## CLI

`--model <path>.gguf` runs that file. Its name is the file name without `.gguf`, so `--model ./qwen.gguf` is `qwen`. With
`--url`, the name keeps its present meaning. `~` is expanded by the shell, not by Yeti. The startup screen shows
`qwen  →  qwen2.5-0.5b.gguf, on this machine`.

## Process

- **Start:** check the files and program, pick a free port, start the router, wait up to 10 seconds until it lists our models, and only
  then open Yeti's own address. Without a model file, nothing is started. If another program took
  the port first, try another one, up to 3 times.
- **Stop:** signal handlers are set before the router starts. On SIGINT or SIGTERM, Yeti sends SIGTERM and stops its
  own address, and uses SIGKILL after 5 seconds. Both go
  to the whole process group, for a script that starts `llama-server`. This also works during a start. Measured: 0.1 s while answering.
- **A model crashes:** the router stays. The next request loads the model again.
- **The router crashes:** one line in the log, then a new start after 1, 2, 4 and at most 30 seconds. Local models give 502 or
  use their fallback meanwhile. Cloud models keep working.
- **A client leaves:** the model stops writing. Measured.

## HTTP

No new route. A first request waits while the model loads.

## Order of work

Start and stop in core, then `[DONE]` check, flag, config file, startup screen, example and README.

## Acceptance checks

- **AC1:** with a fake `llama-server` script: normal start, slow start, crash at start, port in use, ignored SIGTERM.
- **AC2:** no child is left after SIGINT, SIGTERM and `kill -9`, also during start. On Bun, Node and the single program.
- **AC3:** the child has no provider key and no `YETI_KEY` in its environment, and no key in its arguments.
- **AC4:** when the router dies, cloud models still answer, and local ones return after the restart.
- **AC5:** each message in the table above is exact, and appears before anything starts.
- **AC6:** a stream that ends without `[DONE]` breaks the connection for local models only.
- **AC7:** without a model file, all existing tests pass unchanged and no child starts.
- **AC8:** a real run with llama.cpp b13710 and Qwen: answer, stream, swap, killed model, fallback, clean stop.

Review: fresh context, three lanes, because this starts processes and changes the config format.

Not covered: a model too large for the graphics card, a Raspberry Pi, and builds older than b13710.

## After the review

- While the router is down, its address is empty, so no prompt goes to a program that is not checked. Known gap: the few
  milliseconds between a crash and the moment Yeti hears of it.
- When clients leave during a swap, llama.cpp answers the next request with 400 `model name=... is not running`. Yeti asks once
  more, and then counts it as 503, so the fallback answers.
