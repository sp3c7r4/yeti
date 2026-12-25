# Design

Source: Anthropic's "OpenAI SDK compatibility" page, read on 2026-12-25.
https://platform.claude.com/docs/en/cli-sdks-libraries/libraries/openai-sdk

- **D1:** use `https://api.anthropic.com/v1/chat/completions`, Anthropic's OpenAI-compatible address. It takes the key as
  a Bearer token, as Yeti already sends it, and supports streaming, tools and images. So `core` needs no change.
- **D2:** one table in `args.ts` holds each provider's address and key name. It replaces the name pattern and the OpenAI
  special cases, and flags, config file and startup screen all read it.
- **D3:** Yeti does not remove or change settings that Claude refuses. The app gets Anthropic's own error, which names the
  setting. Dropping one silently would change answers without anyone noticing.
- **D4:** no list of Claude models in Yeti. A wrong name gets Anthropic's own error, and new models work at once.

## The choice behind D1

Anthropic says this address is mainly for testing and comparing models, and that it is "not considered a long-term or
production-ready solution for most use cases". It also says it intends to keep it working without breaking changes.

| | OpenAI-compatible address (chosen) | Translate to Anthropic's own format |
| --- | --- | --- |
| Work | one table in the CLI | a translator for requests, answers, streams, tools, images and errors |
| Memory and speed | same as OpenAI: bytes pass through | every streamed part is read and rewritten |
| Prompt caching (cheaper repeated prompts) | no | yes |
| Strict tool formats | ignored | yes |
| Claude's thinking | not shown | can be shown |

Chosen because it covers chat, streaming, tools and images with almost no code. Translation can replace it later behind
the same `anthropic/<model>` name, so no user has to change anything. Do that when someone needs prompt caching or strict
tools, or if Anthropic drops the address.

## What users will notice

- Claude 4.7 and newer refuse a `temperature` below 1, and most `top_p` values, with a 400.
- `response_format` works only as `json_schema` with `strict: true`. `json_object` is refused with a 400.
- Some models refuse a forced tool call (`tool_choice: "required"`) with a 400.
- System messages are all moved to the start of the conversation.
- `reasoning_effort`, `seed` and some others are ignored.
- Newer models think before they write, and that is not shown, so the first words can take longer.
- A key made for a whole organization also needs a workspace header, which Yeti does not send. Use a workspace key.

As a `fallback`, Claude gets the settings meant for the first model, so a low `temperature` ends in a 400. The README
says so. Overload (529) and too many requests (429) already move on to the next model.

## Config

```yaml
models:
  - name: claude
    model: anthropic/claude-opus-5-6
```

| Problem | Message |
| --- | --- |
| No key, flags | `Set ANTHROPIC_API_KEY to use 'anthropic/claude-opus-5-6', in the terminal or in a .env file` |
| No key, file | `yeti.yaml: models[0] needs ANTHROPIC_API_KEY to be set, in the terminal or in a .env file next to it` |
| Unknown name, flags | `Unknown model 'x'. Use ollama/<model>, openai/<model>, anthropic/<model>, or add --url.` |
| Unknown name, file | `yeti.yaml: models[0].name 'x' must be ollama/<model>, openai/<model>, anthropic/<model>, or have a url` |

## HTTP and CLI

No new route, status or option. `--help` lists the new name and `ANTHROPIC_API_KEY`. The key rules are the same as for
OpenAI: never shown, never logged, never sent to another provider.

## Order of work

The table and messages, then help, example and README.

## Acceptance checks

- **AC1:** `anthropic/<model>` gives the right address, model and key, from flags and from the file.
- **AC2:** both messages for a missing key and both for an unknown name are exactly as above.
- **AC3:** with several providers, each model gets only its own key.
- **AC4:** a name with `--url` or `url` still goes to that address, even when it starts with `anthropic/`.
- **AC5:** the startup screen shows `claude  →  anthropic/claude-opus-5-6`.
- **AC6:** a fake key against the real address gives Anthropic's 401 through Yeti, in the OpenAI error shape. This is free.
- **AC7:** with the user's key and approval: one normal, one streamed and one tool request to a real Claude model. Without
  it, the README says that real answers are untested.

Review: fresh context, because this touches keys and the config format.
