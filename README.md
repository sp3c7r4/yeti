<p align="center">
  <img src="docs/assets/logo.svg" alt="Yeti logo" width="220">
</p>

<h1 align="center">Yeti</h1>

<p align="center">
  <b>Lightweight edge gateway for LLMs.</b><br>
  One command. One address. Local and cloud models behind the same OpenAI-compatible API.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-005fff?style=flat-square" alt="License: Apache 2.0"></a>
  <img src="https://img.shields.io/badge/API-OpenAI--compatible-0087ff?style=flat-square" alt="OpenAI-compatible API">
  <img src="https://img.shields.io/badge/runs%20on-Linux%20%7C%20WSL-00afff?style=flat-square" alt="Runs on Linux and WSL">
  <img src="https://img.shields.io/badge/status-early-lightgrey?style=flat-square" alt="Status: early">
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> |
  <a href="#connect-your-app">Connect your app</a> |
  <a href="#web-ui">Web UI</a> |
  <a href="#reference">Reference</a> |
  <a href="#roadmap">Roadmap</a>
</p>

<p align="center">
  <img src="docs/assets/terminal.png" alt="Yeti in a terminal: its address, the web UI, the graphics card, a table of four models, and one line for each request" width="720">
</p>

<p align="center">
  <img src="docs/assets/overview.png" alt="The Yeti dashboard: requests, failures, waiting time and tokens of the last 7 days, two charts, and a table of the models with their state" width="860"><br>
  <sub>The dashboard, with sample data. <a href="#web-ui">More about the web UI</a></sub>
</p>

## Why Yeti

Your laptop runs one model. The cloud runs another. Each has its own address, its own key and its own setup, and every
app you write has to know about all of them.

Yeti stands in the middle, so your apps only need to know Yeti:

```
             ┌────────┐      Ollama, on your machine
your apps ──>│  Yeti  │──>   OpenAI and Claude, in the cloud
             └────────┘      any OpenAI-compatible server
```

- **Nothing to configure.** Name a model and it runs. No database to set up, no account, and a config file only if you want one.
- **Switch models, keep your code.** Going from local to cloud means changing one model name.
- **See what happens.** A built-in dashboard shows which models are up, how fast they answer and how much each one is used.
- **Keeps going.** When one model is down, [another one answers](#keep-going-when-a-model-is-down).
- **Small.** One 49 MB program with nothing else to install.
- **Out of the way.** With 1,000 replies streaming at once, the first text took 102 ms through Yeti and 101 ms without
  it, using about 80 MB of memory. [See the test](openspec/changes/bun-engine/tasks.md).
- **Private by default.** Yeti listens only on your own machine, and refuses to open to a network without a key. It
  never logs your prompts, replies or keys.

## Quick start

You need Linux or WSL, and [Ollama](https://ollama.com) for a local model.

**1. Install Yeti** (about 22 MB to download)

```bash
curl -fsSL https://raw.githubusercontent.com/sp3c7r4/yeti/main/install.sh | sh
```

**2. Get a small model** (about 400 MB)

```bash
ollama pull qwen2.5:0.5b
```

**3. Start it**

```bash
yeti --model ollama/qwen2.5:0.5b --ui
```

Open http://127.0.0.1:8080/ for the dashboard, and choose **Chat** to say hello. (With v0.3.0, use `--chat` and open http://127.0.0.1:8080/chat.)

<details>
<summary><b>Updates, install problems and supported machines</b></summary>

- **What it does:** the [script](install.sh) downloads the latest [release](https://github.com/sp3c7r4/yeti/releases),
  checks it, and puts one program at `~/.local/bin/yeti`. It does not need root.
- **A weak connection:** the script continues a broken download by itself.
- **Update:** run the same command again.
- **Remove:** delete `~/.local/bin/yeti`.
- **The terminal cannot find `yeti`:** open a new terminal. If that does not help, add `~/.local/bin` to your `PATH`.
- **Supported machines:** 64-bit x64 or ARM, on a glibc-based Linux such as Debian, Ubuntu or Fedora, but not Alpine.
  The ARM version is tested on an ARM server, but not yet on a real Raspberry Pi.

</details>

## Connect your app

If your app can use OpenAI, it can use Yeti. Change the address and the model name:

```js
import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "http://127.0.0.1:8080/v1",
  apiKey: "unused", // or your YETI_KEY, if you set one
});

const reply = await client.chat.completions.create({
  model: "ollama/qwen2.5:0.5b",
  messages: [{ role: "user", content: "Hello" }],
});

console.log(reply.choices[0].message.content);
```

Or use `curl`:

```bash
curl http://127.0.0.1:8080/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model": "ollama/qwen2.5:0.5b", "messages": [{"role": "user", "content": "Hello"}]}'
```

Add `"stream": true` to get the reply as it is written.

## Pick your models

| Where the model runs | Start Yeti with |
| --- | --- |
| Ollama | `yeti --model ollama/llama3.1` |
| OpenAI | `yeti --model openai/gpt-4o-mini` (set `OPENAI_API_KEY` first) |
| Anthropic | `yeti --model anthropic/claude-opus-5-6` (set `ANTHROPIC_API_KEY` first) |
| A model file on your disk | `yeti --model ./qwen.gguf` ([needs llama.cpp](#run-a-model-file)) |
| vLLM, `llama-server` or any OpenAI-compatible server | `yeti --model my-model --url http://127.0.0.1:8081` |
| Local and cloud together | `yeti --model ollama/llama3.1 --model openai/gpt-4o-mini` |

<details>
<summary><b>Good to know about Claude models</b></summary>

Yeti uses Anthropic's own OpenAI-compatible address. Chat, streaming, tools and images work there, with some limits:

- Newer Claude models refuse a `temperature` below 1 and most `top_p` values. Leave both out.
- For JSON, only `response_format` with `json_schema` and `strict: true` is accepted.
- Some models refuse a forced tool call, such as `tool_choice: "required"`.
- System messages are all moved to the start of the conversation.
- `reasoning_effort`, `seed` and strict tool formats are ignored, and there is no prompt caching.
- Claude may think before it writes. You do not see that, so the first words can take longer.
- Use a key made for one workspace. A key for a whole organization needs an extra header that Yeti does not send.

When Claude refuses a setting, your app gets Anthropic's own error message. This also counts when Claude is a `fallback`.
Anthropic describes this address as mainly for testing and comparing models. See
[its full list of limits](https://platform.claude.com/docs/en/cli-sdks-libraries/libraries/openai-sdk).

</details>

## Keep your setup in a file

Once you have a few models, put them in `yeti.yaml` instead of typing them each time:

```yaml
server:
  port: 8080
  ui: true

models:
  - name: ollama/llama3.1

  - name: fast # your own name for it
    model: openai/gpt-4o-mini # uses OPENAI_API_KEY

  - name: claude
    model: anthropic/claude-opus-5-6 # uses ANTHROPIC_API_KEY

  - name: lab # any OpenAI-compatible server
    model: my-model
    url: http://192.168.1.20:8081
    key: ${LAB_KEY}
```

```bash
yeti --config yeti.yaml
```

Your apps ask for `fast`, and you can change the model behind it without touching them. Restart Yeti after a change.

Keys never go in the file. `${LAB_KEY}`, in capitals, tells Yeti to read the environment variable `LAB_KEY`, and it refuses to start if
you paste a real key there. Start from [the example](examples/yeti.yaml), or see [every field](#reference).

## Run a model file

Yeti can run a model file itself, without Ollama:

```bash
yeti --model ./qwen.gguf
```

Or in the config file:

```yaml
models:
  - name: qwen
    file: models/qwen.gguf # from the folder of this YAML file
    context: 8192 # tokens of conversation, 4096 when left out
    fallback: cloud

  - name: cloud
    model: openai/gpt-4o-mini
```

- **What you need:** a model in the GGUF format, and `llama-server` from [llama.cpp](https://github.com/ggml-org/llama.cpp/releases),
  build b13710 or newer. Put it on your PATH, or name it with `llama: /path/to/llama-server` in the file. The copy that comes
  with Ollama does not work, because a part that Yeti needs is turned off in it.
- **How it behaves:** the model loads at the first request, so that one takes longer. One model is in memory at a time, and
  asking for another one swaps them.
- **When something fails:** a crashed model loads again at the next request. Cloud models keep working.
- **When Yeti stops:** the model stops too, even after `kill -9`. Only a `kill -9` in the first few milliseconds of a start
  can leave it running.
- **If you start `llama-server` through your own script:** let the script end with `exec llama-server "$@"`, so that it also
  stops after `kill -9`.
- **What stays private:** the model program accepts requests only from Yeti, and never gets your other keys.

It is tested on x64, with and without an NVIDIA graphics card (GTX 1050). llama.cpp decides how much of the model goes to
the card. When Yeti starts in a terminal, it shows the card that `llama-server` found. With an older card, the very first answer can take minutes, because NVIDIA prepares its code for the card once.

## Web UI

> This is newer than v0.3.0. Until v0.4.0 is out, use `--chat` instead of `--ui`, and open `/chat`. It has only the chat.

Add `--ui` and open Yeti's address in the browser:

<p align="center">
  <img src="docs/assets/chat.png" alt="The Yeti chat: a model on this machine answers with formatted code and a list" width="860">
</p>

- **Overview:** which models are up, why one is failing, and how much each one is used in the last hour, 24 hours, 7 days or
  30 days. Requests a backup had to answer are yellow. It refreshes every 5 seconds.
- **Chat:** pick a model, send a message, and see how quickly it answers. Lists, tables and code are formatted, and code has a Copy button.

"Up" means that the server of a model answers. It does not check the model or your key, because that would take a real request,
which can cost money.

The page is off unless you ask for it. If you set `YETI_KEY`, the page asks for it. Chats and the key are gone when you close or
reload the page. The numbers stay: see [what each model uses](#see-what-each-model-uses).

## Keep going when a model is down

Give a model a `fallback`, and Yeti asks that one when the first cannot answer. Local first, cloud only when needed:

```yaml
models:
  - name: fast
    model: ollama/llama3.1
    fallback: cloud

  - name: cloud
    model: openai/gpt-4o-mini
```

- **When it is used:** the first model is not running, its machine is off, it is too busy (429), or it has a server error
  (5xx). A wrong key or a missing model is shown to you instead, so a mistake never hides behind the fallback.
- **For a model that hangs:** add `timeout: 60`, and Yeti moves on when the answer has not started within 60 seconds. Without
  a fallback, your app gets a 504. A streamed answer can then take as long as it needs. Without streaming, the whole answer
  has to be ready in that time, so choose a higher number. Loading a model counts too.
- **It is your choice:** a fallback can send prompts from your machine to the cloud, and that can cost money. Without
  `fallback`, a prompt only ever goes to the model you asked for.
- **You can see it:** the log shows `fast unreachable > cloud`, and the `x-yeti-model` header names the model that answered.

## See how fast it is

Yeti prints one line for each request, starting with how long your app waited for the first part of the answer:

```
 103ms /v1/chat/completions fast 200 total 1.2s
```

In a terminal the time is in a colored box: green under 1 second, yellow under 5, and red when it is slower or the
request failed.

## See what each model uses

> This is newer than v0.3.0. Until v0.4.0 is out, [build Yeti from source](#contributing) to use it.

Yeti counts requests, failures, waiting time and tokens for each model. The log shows the tokens of a request:

```
318ms /v1/chat/completions fast 200 30 in, 4 out
```

And this shows the totals of the last 7 days. `1h`, `24h` and `30d` work too, and without a range you see everything since Yeti started:

```bash
curl "http://127.0.0.1:8080/v1/usage?range=7d"
```

- **Only real numbers.** Yeti counts what the provider reports and never guesses. An answer without a report is `uncounted`, such
  as one your app stopped halfway. The provider can still charge for it.
- **Streams count too.** Yeti asks Ollama, OpenAI and Anthropic for the tokens of a stream, and hides that extra part from apps that
  did not ask for it. Model files and servers with a `url` get your request unchanged.
- **Still there after a restart.** Yeti saves the counts of each hour for 90 days in `~/.local/share/yeti/usage.db`, once a minute and when it
  stops. Several Yetis with the same home folder add to the same counts. The last hour has finer steps, which are not saved. Delete the file to start from zero.
  If you set `XDG_DATA_HOME`, the file is in `yeti/usage.db` there.
- **Nothing private.** The file holds model names, hours and numbers, and only you can read it. No prompts, answers or keys are kept.

## Share it on your network

Choose a key, then let other machines in:

```bash
export YETI_KEY=change-me-please
yeti --model ollama/llama3.1 --host 0.0.0.0
```

Apps send the key as a Bearer token, which OpenAI libraries do when you set `apiKey`. Yeti does not use HTTPS itself, so
put a reverse proxy in front of it on a network you do not trust.

## Reference

<details>
<summary><b>Options</b></summary>

| Option | What it does |
| --- | --- |
| `--model <name>` | `ollama/<model>`, `openai/<model>`, `anthropic/<model>`, a `.gguf` model file, or any name with `--url`. Repeat for more models. |
| `--url <url>` | Use another OpenAI-compatible server (one model only) |
| `--config <file>`, `-c` | Read models and settings from a YAML file. `--host`, `--port` and `--ui` override it. |
| `--host <host>` | Address to listen on (default `127.0.0.1`) |
| `--port <port>` | Port to listen on (default `8080`) |
| `--ui` | Also serve the web UI at `/`: your models, their usage and a chat |
| `--help`, `--version` | Show help or the version |

</details>

<details>
<summary><b>Config file</b></summary>

| Field | Default | What it does |
| --- | --- | --- |
| `version` | `1` | The version of the file format |
| `server.host` | `127.0.0.1` | Address to listen on. Other machines need `YETI_KEY` to be set. |
| `server.port` | `8080` | Port to listen on |
| `server.ui` | `false` | Also serve the web UI |
| `llama` | found on your PATH | The `llama-server` program, for model files |
| `models[].name` | required | The name your apps use, without spaces |
| `models[].model` | same as `name` | `ollama/<model>`, `openai/<model>`, `anthropic/<model>`, or any name with `url` |
| `models[].url` | none | Another OpenAI-compatible server |
| `models[].file` | none | A model file that Yeti runs. Not together with `model`, `url` or `key`. |
| `models[].context` | `4096` | Tokens of conversation, for a `file` |
| `models[].timeout` | no limit | Seconds to wait for the answer to start, from 1 to 3600 |
| `models[].fallback` | none | The `name` of the model that answers when this one cannot |
| `models[].key` | none | The key for that server, as `${NAME}` in capitals |

</details>

<details>
<summary><b>Keys</b></summary>

Keys are read from environment variables, so they do not show up in the process list. Or put them in a file named `.env`, next to
your config file, or in the folder you start Yeti in when you have none:

```bash
OPENAI_API_KEY=change-me-please
```

A key in your terminal wins over the file. Yeti takes only the keys it needs, and names them when it starts. Keep `.env` out of Git.
Started in someone else's folder, Yeti could use their key, so look at that line.

| Variable | What it is for |
| --- | --- |
| `OPENAI_API_KEY` | Your OpenAI key, for `openai/` models |
| `ANTHROPIC_API_KEY` | Your Anthropic key, for `anthropic/` models |
| `YETI_KEY` | A key you choose. When set, apps must send it as a Bearer token. |
| `YETI_UPSTREAM_KEY` | The key for the `--url` server, if it needs one. Not used with a config file. |

</details>

<details>
<summary><b>Endpoints</b></summary>

| Endpoint | What it does |
| --- | --- |
| `POST /v1/chat/completions` | Chat, with or without streaming |
| `GET /v1/models` | List your models |
| `GET /v1/usage` | Requests, failures and tokens for each model, with `?range=1h`, `24h`, `7d` or `30d` |
| `GET /health` | Check that Yeti is running |
| `GET /v1/status` | Where each model runs, and whether its server can be reached |
| `GET /` | The web UI, with `--ui` |
| `GET /favicon.ico` | The Yeti logo |

Yeti does not use `HTTP_PROXY` or `HTTPS_PROXY`.

</details>

## Roadmap

- [x] **CLI gateway:** Ollama, OpenAI and OpenAI-compatible servers, with streaming
- [x] **Web UI:** see your models and their usage, and chat with them in the browser
- [x] **Easy install:** ready-made programs for x64 and ARM
- [x] **Config file:** keep your models and settings in one YAML file
- [x] **More providers:** Claude models from Anthropic
- [x] **Running models:** give Yeti a model file, and it runs the model itself through llama.cpp
- [x] **Fallback:** another model answers when one is down
- [x] **Usage:** requests, waiting time and tokens for each model, kept for 90 days
- [ ] **Production features:** usage limits, a log of requests and metrics for Prometheus
- [ ] **Long term:** embeddings, team access, and several Yeti machines sharing the work

Yeti is young, and the order may change. It is tested with real answers from Ollama, OpenAI and
llama.cpp, but not yet from Anthropic.

## Contributing

Ideas and bug reports are welcome. The design is still moving, so please
[open an issue](https://github.com/sp3c7r4/yeti/issues) before writing code.

<details>
<summary><b>Build and test it yourself</b></summary>

You need Node.js 22.13 or newer (version 22 prints a note that its SQLite is experimental) and [pnpm](https://pnpm.io/installation) 12. The build downloads its own copy of
[Bun](https://bun.com), the engine Yeti runs on.

```bash
git clone https://github.com/sp3c7r4/yeti.git
cd yeti
pnpm install
pnpm install:yeti   # builds Yeti and installs it to ~/.local/bin/yeti
```

On WSL, `command -v pnpm` must not print a path under `/mnt/c`. If it does, that is the Windows version. Run
`npm install -g pnpm` inside WSL, then open a new terminal.

To check a change:

```bash
pnpm build
pnpm typecheck
pnpm test        # on Bun, the default engine
pnpm test:node   # on Node
pnpm test:bin    # builds the program and tests it
```

The tests need no internet, API key or model. The gateway is in `packages/core` and the command is in `packages/cli`.

`loadtest/` compares engines under load. It needs [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) and 8 CPU
cores: run `pnpm build:bin && node loadtest/run.mjs`.

`edgetest/` runs Yeti with a model on small devices, made with Docker from memory and core limits. It prints memory and speed:

```bash
pnpm build:bin
edgetest/run.sh ./qwen.gguf                # 512 MB, 1 GB and 4 GB
edgetest/run.sh ./qwen.gguf 2g:2           # your own sizes, as memory:cores
```

It shows whether everything fits. A real small device is slower, because its processor is.

Read more: [full design](docs/spec-v2.1.md), [first version spec](openspec/changes/cli-gateway/proposal.md) and
[how we work in this repo](AGENTS.md).

</details>

## License

[Apache License 2.0](LICENSE)

The web UI uses the Geist fonts, Phosphor icons, and two [icons from SVG Repo](https://www.svgrepo.com) by iconhub and Solar Icons
([licenses](ASSET-LICENSES)).

The NVIDIA and AMD logos belong to their owners. Yeti shows them only to name your graphics card, and is not connected to
either company.
