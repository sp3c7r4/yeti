# Design

Measured before this design, with Bun 1.5.0:

| | File with JSON | SQLite |
| --- | --- | --- |
| Save, 10 models and 90 days | 25 to 32 ms, all of it again | 0.2 ms, only what changed |
| Sum of 30 days | 0.2 ms | 1.1 ms |
| Size of the file | 0.7 MB | 0.8 MB |
| Program | no change | 2.3 MB larger |

- **D1:** SQLite through `node:sqlite`, which Bun has too. The request log and limits can use the same file later.
- **D2:** always on, without a setting (decided by the user): nobody can look back at numbers that were not saved. The file holds no
  private content, and the README says where it is.
- **D3:** one row for each model and hour (UTC). 90 days with 10 models are at most 21,600 rows.
- **D4:** each save adds what is new in one transaction, so several Yetis can share a file. What is new is forgotten only after the save
  worked.
- **D5:** the normal journal, not WAL. In a test, 1 of 3 programs that started together failed with "database is locked", because the
  switch to WAL does not wait. One small save a minute does not need WAL.
- **D6:** the file is opened for each save and each look at a longer range, and closed again. Yeti notices when someone deleted or repaired it,
  and nothing has to be kept in order between saves. A save waits at most 250 ms for another program, because it blocks all requests meanwhile. At the end it waits 2 s.
- **D7:** the last hour stays in memory in steps of 3 minutes, now for each model. It starts empty after a restart, and the page then says
  "since 14:05" instead of "last hour". Saving it too would
  make the file 20 times larger.
- **D8:** the last 24 hours instead of "today", which would depend on the time zone of the reader.
- **D9:** a longer range is the file plus what is not saved yet, so the page is never a minute behind.
- **D14:** a request counts when it is sent, and its failure and tokens when it ends. At the edge of a range, the cards can differ from the
  chart by the requests that were running then.
- **D10:** a model that is no longer configured counts in the totals and charts, but has no row in the table.

- **D11:** a provider can report nonsense. More than 1,000,000,000 tokens for one answer count as not reported, because larger sums no
  longer fit and would stop every later save.
- **D12:** saving stays on the main thread. It takes under a millisecond once a minute, and a second thread would cost memory all day.
- **D13:** the folder comes only from the real environment, not from `.env`. Without `HOME` and `XDG_DATA_HOME`, Yeti warns and keeps the
  counts in memory.

Rejected: a line for each request (that is the request log, with its own privacy questions), a setting for the path (`XDG_DATA_HOME`
does it), and cleaning by size (the rows are limited by D3).

## File

`$XDG_DATA_HOME/yeti/usage.db`, or `~/.local/share/yeti/usage.db`. Folder 700, file 600. `user_version` is 1.

```sql
create table usage (
  hour integer, model text,
  requests integer, failed integer, interrupted integer, as_fallback integer,
  answers integer, first_ms integer, input_tokens integer, output_tokens integer, uncounted integer,
  app_answered integer, app_by_backup integer, app_failed integer,
  primary key (hour, model)
) strict, without rowid
```

The `app_` columns count each request of an app once, for the model that dealt with it last, as the chart does now.

## Warnings

`yeti: Cannot save usage in /home/me/.local/share/yeti/usage.db (file is not a database). Trying again every minute. Until then, the counts are only in memory.`
It comes once, and again only after saving has worked in between. Without a home folder:
`yeti: Cannot save usage, because HOME is not set. The counts are kept until Yeti stops.`

## HTTP

`GET /v1/usage?range=7d`, key as before. Status 200, 400, 401, 403. Without `range`, the counts are since the start, as now,
with `range` and `steps` left out.

| Range | Steps |
| --- | --- |
| `1h` | 20 of 3 minutes |
| `24h` | 24 of 1 hour |
| `7d` | 28 of 6 hours |
| `30d` | 30 of 24 hours |

```json
{
  "object": "usage",
  "range": "7d",
  "started": "2026-12-27T08:05:00.000Z",
  "since": "2026-12-20T14:00:00.000Z",
  "saved": true,
  "total": { "requests": 812, "failed": 9, "average_first_ms": 640, "input_tokens": 91000, "output_tokens": 40200, "uncounted": 3 },
  "models": [],
  "steps": { "minutes": 360, "since": "2026-12-20T14:00:00.000Z", "values": [] }
}
```

`started` is when Yeti started. `saved` is false when the last save failed, or when the file cannot be read now: then the counts of before
the start are missing. After a failed look, Yeti leaves the file alone for 10 seconds, because each look can block for 250 ms. `models` has the fields it has now, for that range. `steps` replaces `last_hour`, which was never released. `total` counts each request
of an app once, and `failed` only what reached the app. Unknown range: 400 `invalid_range`,
`'range' must be 1h, 24h, 7d or 30d`.

## Page

Four buttons in the top bar, the chosen one marked, reachable by keyboard. The choice stays in the browser. Below the charts, times
become hours or days. On a phone or tablet the buttons are on their own line.

The model list in the chat looks like the select of shadcn (asked for by the user). It stays the browser's own `<select>`, styled with
`appearance: base-select`, so keyboard and screen readers work without code of ours. A browser without that shows its own list.

## Order of work

core (counts for each model and step), core (file), core (`range`), core (page), cli (folder), README, ROADMAP.

## Acceptance checks

- **AC1:** counts after a restart, after `kill -9`, and with three programs that start together and write at the same time.
- **AC2:** broken, newer, locked, read-only and missing files, no home folder: one warning, requests keep working, the file unchanged.
- **AC3:** a failed save is made up for, and nothing is counted twice.
- **AC4:** each range at its edges, with a fixed clock, and old rows removed after 90 days.
- **AC5:** permissions 700 and 600, and no prompt, answer, key or path in the file.
- **AC6:** a report of absurd token counts does not stop later saves.
- **AC7:** the page in Chrome: each range, phone and desktop, keyboard, one range after another quickly.
- **AC8:** program size, start time, and the wait of requests during a save. Tests never touch the real file of the user.

Review: fresh context, because this writes to the disk, and adds an engine feature.
