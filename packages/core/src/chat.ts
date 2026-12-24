import { createHash } from "node:crypto";

const STYLE = `
:root {
  color-scheme: light dark;
  --page: light-dark(#f7f9fc, #10141b);
  --raised: light-dark(#ffffff, #19202b);
  --text: light-dark(#131a26, #e6ebf3);
  --quiet: light-dark(#536078, #9aa8bf);
  --line: light-dark(#d3dbe8, #2f3a4b);
  --blue: light-dark(#005fff, #4da3ff);
  --on-blue: light-dark(#ffffff, #07101d);
  --mine: light-dark(#e2ecff, #1b2f4d);
  --bad: light-dark(#b3261e, #ff9a90);
}
* { box-sizing: border-box; }
[hidden] { display: none !important; }
html { height: 100%; }
body {
  margin: 0; height: 100dvh; display: grid; grid-template-rows: auto 1fr auto;
  background: var(--page); color: var(--text); font: 1rem/1.55 system-ui, sans-serif; accent-color: var(--blue);
}
::selection { background: var(--blue); color: var(--on-blue); }
:focus-visible { outline: 2px solid var(--blue); outline-offset: 2px; }
button, select, input, textarea { font: inherit; color: inherit; }
button, select, input {
  min-height: 2.5rem; padding: 0 .875rem; border: 1px solid var(--line); border-radius: .5rem; background: var(--raised);
}
button { cursor: pointer; font-weight: 600; }
button:hover:enabled, select:hover { border-color: var(--blue); }
button:disabled { cursor: default; color: var(--quiet); }
.main { background: var(--blue); border-color: var(--blue); color: var(--on-blue); }
.main:disabled { background: var(--raised); border-color: var(--line); }
header { display: flex; align-items: center; gap: .75rem; padding: .75rem 1rem; border-bottom: 1px solid var(--line); }
header svg { width: 2.25rem; flex: none; fill: var(--blue); }
h1 { margin: 0; font-size: 1.125rem; }
header select { margin-left: auto; min-width: 0; max-width: 22rem; text-overflow: ellipsis; }
select:empty { visibility: hidden; }
main { overflow-y: auto; scrollbar-color: var(--line) transparent; }
#log, #start, footer > * { width: 100%; max-width: 46rem; margin: 0 auto; }
#log { max-width: 48rem; padding: 1.5rem 1rem; display: grid; gap: 1.5rem; }
#start { padding: 20vh 1rem 0; color: var(--quiet); text-align: center; text-wrap: balance; }
.text { white-space: pre-wrap; overflow-wrap: anywhere; }
.text:empty { display: none; }
.user { justify-self: end; max-width: 85%; padding: .625rem .875rem; border-radius: .75rem; background: var(--mine); }
.note { margin: .375rem 0 0; font-size: .875rem; color: var(--quiet); font-variant-numeric: tabular-nums; }
.note.bad { color: var(--bad); }
footer { padding: .75rem 1rem max(1rem, env(safe-area-inset-bottom)); }
#send { display: flex; align-items: end; gap: .5rem; }
textarea {
  flex: 1; min-width: 0; min-height: 2.5rem; max-height: 12rem; padding: .4375rem .75rem; line-height: 1.5; resize: none; field-sizing: content;
  border: 1px solid var(--line); border-radius: .5rem; background: var(--raised);
}
textarea::placeholder { color: var(--quiet); opacity: 1; }
#unlock { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
#unlock input { flex: 1; min-width: 12rem; }
#unlock .note { flex-basis: 100%; margin: 0; }
@media (max-width: 30rem) { h1 { position: absolute; clip-path: inset(50%); } header select { margin-left: 0; flex: 1; } }
`;

/* @info - runs in the browser. Model output is untrusted, so it only ever goes into textContent. */
const SCRIPT = `
const $ = (id) => document.getElementById(id);
const [model, log, start, sendForm, box, action, clear, unlock, key, keyNote] =
  ["model", "log", "start", "send", "box", "action", "clear", "unlock", "key", "key-note"].map($);
let apiKey = "";
let history = [];
let running = null;

const headers = () => ({ "content-type": "application/json", ...(apiKey && { authorization: "Bearer " + apiKey }) });
const seconds = (ms) => (ms / 1000).toFixed(2) + " s";

function add(parent, tag, className, text) {
  const element = parent.appendChild(document.createElement(tag));
  element.className = className;
  element.textContent = text;
  return element;
}

function refresh() {
  action.textContent = running ? "Stop" : "Send";
  action.disabled = !running && !box.value.trim();
  clear.disabled = Boolean(running) || !log.childElementCount;
  model.disabled = Boolean(running);
  start.hidden = log.childElementCount > 0 || !unlock.hidden;
  start.textContent = "Send a message to test " + model.value + ".";
}

async function reason(res) {
  const body = await res.json().catch(() => null);
  const detail = body?.error?.message ?? body?.error;
  return typeof detail === "string" ? detail : "The provider answered with status " + res.status + ".";
}

function askForKey(message) {
  unlock.hidden = false;
  sendForm.hidden = true;
  keyNote.textContent = message;
  keyNote.classList.toggle("bad", Boolean(apiKey));
  refresh();
  key.focus();
}

function cannotConnect(message) {
  if (unlock.hidden) start.textContent = message;
  else askForKey(message);
}

async function connect() {
  const rejected = "That key was not accepted. Check YETI_KEY and try again.";
  /* A header cannot hold other characters, so fetch would fail as if Yeti were gone. */
  if (/[^\\x21-\\x7e]/.test(apiKey)) return askForKey(rejected);
  let res;
  try {
    res = await fetch("/v1/models", { headers: headers() });
  } catch {
    return cannotConnect("Cannot reach Yeti. Check that it is still running, then try again or reload this page.");
  }
  if (res.status === 401) {
    return askForKey(apiKey ? rejected : "This Yeti needs a key. It is kept only until you close or reload this page.");
  }
  if (!res.ok) return cannotConnect(await reason(res));
  model.replaceChildren(...(await res.json()).data.map((item) => new Option(item.id)));
  key.value = "";
  unlock.hidden = true;
  sendForm.hidden = false;
  refresh();
  box.focus();
}

async function* pieces(res) {
  if (!res.headers.get("content-type")?.includes("event-stream")) {
    return yield (await res.json()).choices?.[0]?.message ?? {};
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    const lines = (rest + (done ? "\\n" : value)).split("\\n");
    rest = lines.pop();
    for (const line of lines) {
      const data = line.startsWith("data:") ? line.slice(5).trim() : "";
      if (!data || data === "[DONE]") continue;
      const event = JSON.parse(data);
      if (event?.error) throw new Error(event.error.message ?? "The provider reported an error.");
      yield event?.choices?.[0]?.delta ?? {};
    }
    if (done) return;
  }
}

async function send(text) {
  const mine = add(log, "div", "text user", text);
  const answer = add(log, "article", "", "");
  const reply = add(answer, "div", "text", "");
  const note = add(answer, "p", "note", "Waiting for the first text");
  running = new AbortController();
  box.value = "";
  refresh();
  mine.scrollIntoView({ block: "start" });

  const page = log.parentElement;
  const began = performance.now();
  let first = 0;
  let content = "";
  let problem = "";
  try {
    const res = await fetch("/v1/chat/completions", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ model: model.value, stream: true, messages: [...history, { role: "user", content: text }] }),
      signal: running.signal,
    });
    if (!res.ok) problem = await reason(res);
    else {
      for await (const piece of pieces(res)) {
        if (!piece.content) {
          if (!content && (piece.reasoning || piece.reasoning_content)) note.textContent = "Thinking";
          continue;
        }
        const follow = page.scrollHeight - page.scrollTop - page.clientHeight < 48;
        first ||= performance.now() - began;
        content += piece.content;
        reply.textContent = content;
        if (!note.hidden) note.hidden = true;
        if (follow) page.scrollTop = page.scrollHeight;
      }
      if (!content) problem = "The model finished without writing any text.";
    }
  } catch (error) {
    if (!running.signal.aborted) {
      problem = error instanceof TypeError ? "The connection broke before the reply finished. Check that Yeti is still running." : error.message;
    }
  }

  const stopped = running.signal.aborted;
  /* After an error the provider may still be writing. */
  running.abort();
  running = null;
  note.hidden = false;
  note.classList.toggle("bad", Boolean(problem));
  const total = seconds(performance.now() - began);
  note.textContent = problem || (stopped ? "Stopped after " + total : "First text after " + seconds(first) + ", finished in " + total);
  if (problem) {
    if (!box.value) box.value = text;
  } else if (content) {
    history.push({ role: "user", content: text }, { role: "assistant", content });
  }
  note.scrollIntoView({ block: "nearest" });
  refresh();
  box.focus();
}

sendForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (running) running.abort();
  else if (box.value.trim()) void send(box.value.trim());
});
box.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  if (!running) sendForm.requestSubmit();
});
box.addEventListener("input", refresh);
model.addEventListener("change", refresh);
clear.addEventListener("click", () => {
  history = [];
  log.replaceChildren();
  refresh();
  box.focus();
});
unlock.addEventListener("submit", (event) => {
  event.preventDefault();
  apiKey = key.value.trim();
  void connect();
});
void connect();
`;

const LOGO = "M27 0h1v1h-1zM25 1h5v1h-5zM23 2h9v1h-9zM22 3h11v1h-11zM22 4h11v1h-11zM20 5h9v1h-9zM30 5h4v1h-4zM19 6h9v1h-9zM32 6h2v1h-2zM20 7h7v1h-7zM29 7h2v1h-2zM18 8h7v1h-7zM29 8h6v1h-6zM15 9h11v1h-11zM30 9h1v1h-1zM32 9h3v1h-3zM14 10h12v1h-12zM30 10h1v1h-1zM34 10h1v1h-1zM14 11h12v1h-12zM32 11h4v1h-4zM13 12h14v1h-14zM35 12h1v1h-1zM13 13h15v1h-15zM35 13h1v1h-1zM13 14h15v1h-15zM34 14h2v1h-2zM11 15h12v1h-12zM24 15h7v1h-7zM33 15h2v1h-2zM9 16h14v1h-14zM25 16h10v1h-10zM8 17h16v1h-16zM27 17h7v1h-7zM6 18h8v1h-8zM16 18h8v1h-8zM28 18h5v1h-5zM5 19h9v1h-9zM16 19h9v1h-9zM29 19h5v1h-5zM4 20h10v1h-10zM17 20h8v1h-8zM29 20h6v1h-6zM4 21h11v1h-11zM17 21h9v1h-9zM30 21h5v1h-5zM4 22h12v1h-12zM18 22h8v1h-8zM30 22h6v1h-6zM3 23h14v1h-14zM18 23h7v1h-7zM31 23h6v1h-6zM3 24h15v1h-15zM19 24h7v1h-7zM31 24h7v1h-7zM3 25h14v1h-14zM19 25h7v1h-7zM32 25h7v1h-7zM2 26h10v1h-10zM20 26h7v1h-7zM32 26h7v1h-7zM3 27h8v1h-8zM21 27h6v1h-6zM33 27h7v1h-7zM3 28h8v1h-8zM14 28h5v1h-5zM22 28h5v1h-5zM33 28h7v1h-7zM2 29h8v1h-8zM13 29h7v1h-7zM23 29h5v1h-5zM34 29h6v1h-6zM1 30h8v1h-8zM13 30h8v1h-8zM23 30h5v1h-5zM33 30h7v1h-7zM0 31h9v1h-9zM13 31h8v1h-8zM24 31h6v1h-6zM33 31h6v1h-6zM0 32h10v1h-10zM14 32h8v1h-8zM24 32h7v1h-7zM33 32h6v1h-6z";

export const CHAT_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Yeti chat</title>
<style>${STYLE}</style>
</head>
<body>
<header>
<svg viewBox="0 0 40 33" shape-rendering="crispEdges" aria-hidden="true"><path d="${LOGO}"/></svg>
<h1>Yeti</h1>
<select id="model" aria-label="Model"></select>
<button id="clear" type="button" disabled>Clear</button>
</header>
<main tabindex="-1">
<p id="start">Connecting to Yeti</p>
<div id="log" role="log"></div>
</main>
<footer>
<form id="unlock" hidden>
<p id="key-note" class="note" role="status"></p>
<input id="key" type="password" aria-label="YETI_KEY" placeholder="YETI_KEY" autocomplete="off" required>
<button class="main">Connect</button>
</form>
<form id="send" hidden>
<textarea id="box" rows="1" aria-label="Message" placeholder="Message"></textarea>
<button id="action" class="main">Send</button>
</form>
</footer>
<script>${SCRIPT}</script>
</body>
</html>
`;

const hash = (text: string) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;

export const CHAT_HEADERS = {
  "content-security-policy": [
    "default-src 'none'",
    `script-src ${hash(SCRIPT)}`,
    `style-src ${hash(STYLE)}`,
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; "),
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};
