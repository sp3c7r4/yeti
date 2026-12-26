# Design

Look, decided with the user in a demo made with shadcn's `sidebar-08` and rebuilt here without React or a chart package: dark, a menu
on the left that can be hidden, five cards, two charts side by side, and the models table. Green, yellow and red are only for states.
Picture: `docs/assets/overview.png`.

- **D1:** one page with two views. The key lives only in the page, so a second page would ask for it again.
- **D2:** only `--ui`. The user decided to remove `--chat`: one flag, one page. The old names give an error that names the new one.
- **D3:** "Up" means that the server accepts a connection, within 3 seconds, by the check that fallback already uses. It does not mean
  that the model exists or the key is right: that would need a real request, which can cost money.
- **D4:** a model file is up while `llama-server` runs. Its model may still have to load.
- **D5:** checks run only when someone asks, in parallel, and their result is kept for 10 seconds. The page asks every 5 seconds, and
  not while its tab is hidden.
- **D6:** counts come from `/v1/usage`. The page shows "since", because they start at zero with Yeti.
- **D7:** names, reasons and answers go only into `textContent`. The page runs only its own script and loads nothing from others.
- **D8:** desktop is locked to the screen, and only a long table scrolls. Below 1024 pixels the page scrolls. Below 768 the menu opens over
  the page. The table goes by its own width: it drops columns, and when it is narrow each model becomes a card with every value.
- **D9:** numbers and times are formatted by hand. Bun looks for names such as `toLocaleString` in the text of the page too, and then
  keeps 6 MB of language data in the program.
- **D10:** charts show the last hour in 20 steps of 3 minutes, kept in memory. One request of an app counts once: answered, by backup,
  or failed. One that the app left before any answer is in none of them. They are drawn by hand as SVG, with exact numbers by mouse, touch
  or arrow keys.
- **D11:** "Failing" means that the server answers but the last request failed: 401, 403, 404, 408, 429, 5xx, timeout, no answer or an answer that breaks off, with
  the time of the first failure in a row. Another 4xx is a mistake of the app and changes nothing. The provider's message is not kept.
- **D12:** Geist, 8 Phosphor icons and 2 from SVG Repo are part of the program (60 KB, licenses in `ASSET-LICENSES`).
- **D13:** Request log, Limits and Settings are in the menu as "Soon", because they are planned.
- **D14:** the chat shows Markdown: paragraphs, headings, lists, quotes, tables, code with a Copy button, bold, italic, crossed out and
  links. Our own 190 lines, because the output of a model is not trusted: it becomes elements and text, never HTML. Only http and https
  addresses become links, they open in a new tab without a referrer, and pictures become links, so that an answer cannot make the
  browser load anything. The patterns cannot start over again and again, and depth and table width are limited, so that no
  answer can block the page. An address with a user name or invisible letters stays text. Only blocks that changed are drawn again.
  No colors in code.

Rejected: a framework or chart package (size), prompts or a log of requests (private), changing the configuration in the browser
(needs its own security design), and prices.

## HTTP

`GET /`: 200 with HTML when started with `--ui`, otherwise 404. No key.
`GET /v1/status`: key as for `/v1/models`. Status 200, 401, 403.

```json
{
  "object": "status",
  "version": "0.4.0",
  "models": [
    { "id": "local", "runs_on": "This machine", "real_name": "qwen2.5-0.5b.gguf", "fallback": "fast", "reachable": true, "down_since": null }
  ]
}
```

`fallback` is `null` without one. `down_since` is when someone first saw it down.

`GET /v1/usage` gets two more fields. In each model, `"problem": { "reason": "401", "since": "..." }` or `null`. At the top:

```json
"last_hour": {
  "since": "...",
  "minutes": 3,
  "steps": [{ "answered": 9, "by_backup": 1, "failed": 0, "input_tokens": 900, "output_tokens": 400 }]
}
```

## CLI and config

`--ui`, or `server.ui: true`, default false. Anything else: `yeti.yaml: server.ui must be true or false`.
`--chat`: `--chat is now --ui. The chat is part of the web UI.` `server.chat`: `yeti.yaml: server.chat is now server.ui`. The start screen shows
`Web UI    http://127.0.0.1:8080/`.

## Order of work

core (status route), core (page), cli (flag, setting, start screen), example, README, ROADMAP.

## Acceptance checks

- **AC1:** `/` with and without `--ui`, its security headers, and the errors for the old names.
- **AC2:** `/v1/status`: exact answer for a file, a known provider, a custom server, a fallback, a server that is down; key and host
  rules; no path and no key in it.
- **AC3:** 20 requests at once open one connection for each server, and none is opened without a request.
- **AC4:** in a real browser: both views, 320 to 2560 pixels, 4 and 34 models, no requests, keyboard only, a wrong key, Yeti stopped and started.
- **AC5:** the chat works as before.
- **AC6:** program size and start time before and after.

Review: fresh context, because this adds a route and a page.
