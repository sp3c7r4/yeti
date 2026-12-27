import { createHash } from "node:crypto";
import { GEIST, GEIST_MONO, ICONS, SMALL_ICONS } from "./assets.js";
import { LOGO } from "./logo.js";
import { MARKDOWN } from "./markdown.js";

const MARK = LOGO.replace('role="img" aria-label="Yeti logo"', 'aria-hidden="true"');
const icon = (name: keyof typeof ICONS | keyof typeof SMALL_ICONS) => {
  const grid = name in SMALL_ICONS ? 24 : 256;
  return `<svg class="icon" viewBox="0 0 ${grid} ${grid}" aria-hidden="true"><path fill-rule="evenodd" d="${{ ...ICONS, ...SMALL_ICONS }[name]}"/></svg>`;
};

const STYLE = `
@font-face { font-family: Geist; font-weight: 100 900; src: url(data:font/woff2;base64,${GEIST}) format("woff2"); }
@font-face { font-family: "Geist Mono"; font-weight: 100 900; src: url(data:font/woff2;base64,${GEIST_MONO}) format("woff2"); }
:root {
  color-scheme: dark;
  --side: #171717; --page: #0a0a0a; --card: #181818; --grey: #262626; --grid: #272727; --line: #2e2e2e; --text: #fafafa; --quiet: #a1a1a1;
  --yeti: #4da3ff; --in: #e5e5e5; --out: #737373; --good: #3ecf8e; --warn: #f5b83d; --bad: #f2555a; --violet: #a78bfa; --gold: #e8b339;
  --mono: "Geist Mono", ui-monospace, monospace;
}
* { box-sizing: border-box; }
[hidden] { display: none !important; }
body {
  margin: 0; min-height: 100dvh; display: flex; background: var(--side); color: var(--text);
  font: .9375rem/1.5 Geist, system-ui, sans-serif; -webkit-font-smoothing: antialiased; accent-color: var(--yeti);
}
h1, h2, p { margin: 0; }
::selection { background: var(--yeti); color: #0a0a0a; }
:focus-visible { outline: 2px solid var(--yeti); outline-offset: 2px; }
button, select, input, textarea { font: inherit; color: inherit; }
.icon { width: 1.25rem; height: 1.25rem; fill: currentColor; flex: none; }
.button {
  display: inline-flex; align-items: center; justify-content: center; gap: .5rem; height: 2.25rem; padding: 0 .875rem; border: 0; border-radius: .625rem;
  background: var(--in); color: #0a0a0a; font-size: .875rem; font-weight: 500; text-decoration: none; white-space: nowrap; cursor: pointer; transition: background .15s;
}
.button .icon { width: 1rem; height: 1rem; }
.button:hover:not(:disabled) { background: var(--yeti); }
.button:disabled { background: var(--grey); color: var(--quiet); cursor: default; }
.pill {
  display: inline-block; padding: .1875rem .5rem; border-radius: .25rem; background: var(--good); color: #0a0a0a;
  font: 600 .75rem/1.25 Geist, sans-serif; letter-spacing: 0; white-space: nowrap;
}
.pill.failing { background: var(--warn); }
.pill.down { background: var(--bad); }
.pill.soon { margin-left: auto; padding: .125rem .375rem; background: var(--grey); color: var(--quiet); font-size: .6875rem; font-weight: 500; }

#menu {
  position: sticky; top: 0; inset-inline: auto; width: 16rem; height: 100dvh; max-height: none; margin: 0; padding: .5rem; border: 0; flex: none; display: flex; flex-direction: column;
  overflow-y: auto; background: var(--side); color: var(--text);
}
.brand { display: flex; align-items: center; gap: .5rem; height: 3rem; padding: .5rem; color: inherit; font-size: .875rem; line-height: 1.25; font-weight: 500; text-decoration: none; }
.brand svg { width: 2rem; }
.brand path { fill: var(--yeti); }
.brand small { display: block; color: var(--quiet); font-size: .75rem; font-weight: 400; }
#menu h2 { padding: 0 .5rem; font-size: .75rem; line-height: 2rem; font-weight: 500; color: #d0d0d0; }
nav, .planned { margin-top: .5rem; display: flex; flex-direction: column; gap: .125rem; }
.item { display: flex; align-items: center; gap: .5rem; height: 2rem; padding: 0 .5rem; border-radius: .5rem; color: var(--text); font-size: .875rem; text-decoration: none; }
.item .icon { width: 1rem; height: 1rem; }
.item[aria-current] { background: var(--grey); font-weight: 500; }
.item[aria-current] .icon { color: var(--yeti); }
a.item:hover { background: var(--grey); color: var(--yeti); }
.planned .item { color: var(--quiet); }
.foot { margin-top: auto; padding: .5rem; display: grid; justify-items: start; gap: .375rem; }
#address { max-width: 100%; overflow-wrap: anywhere; font: .75rem var(--mono); letter-spacing: -.03em; color: var(--quiet); }

main { flex: 1; min-width: 0; margin: .5rem .5rem .5rem 0; border-radius: .75rem; background: var(--page); display: flex; flex-direction: column; }
#top { flex: none; min-height: 4rem; padding: .5rem 1rem; display: flex; align-items: center; gap: .5rem; }
#toggle { width: 1.75rem; height: 1.75rem; margin-left: -.25rem; padding: 0; display: grid; place-items: center; border: 0; border-radius: .5rem; background: none; cursor: pointer; }
#toggle:hover { background: var(--grey); color: var(--yeti); }
#toggle + span { height: 1rem; margin-right: .5rem; border-left: 1px solid var(--line); }
#top p { display: flex; align-items: center; gap: .5rem; color: var(--quiet); font-size: .875rem; }
#top p::after { content: ""; width: .375rem; height: .375rem; border: solid currentColor; border-width: 1.5px 1.5px 0 0; rotate: 45deg; }
h1 { font-size: .875rem; font-weight: 400; }
#test, #tools { margin-left: auto; }
#ranges { display: flex; gap: .125rem; margin-left: auto; padding: .1875rem; border-radius: .625rem; background: var(--card); }
#ranges + #test { margin-left: .25rem; }
#ranges button { height: 1.875rem; padding: 0 .75rem; border: 0; border-radius: .4375rem; background: none; color: var(--quiet); font-size: .8125rem; white-space: nowrap; cursor: pointer; }
#ranges button:hover { color: var(--yeti); }
#ranges [aria-pressed="true"] { background: var(--grey); color: var(--text); font-weight: 500; }
section { flex: 1; min-height: 0; padding: 0 1rem 1rem; display: flex; flex-direction: column; }
#period { margin: auto; color: var(--quiet); text-align: center; text-wrap: balance; }
#problem { margin-bottom: 1rem; color: var(--bad); font-size: .875rem; }
#board { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 1rem; }
#board.old { opacity: .75; }
.card { min-width: 0; min-height: 0; padding: 1rem; border-radius: .75rem; background: var(--card); }
.card h2 { font-size: .8125rem; font-weight: 400; color: var(--quiet); }
.stats { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 1rem; }
.stat { min-height: 8.5rem; padding: 1.125rem; display: flex; justify-content: space-between; gap: .5rem; }
.stat > div { min-width: 0; display: flex; flex-direction: column; }
.stat strong { margin-block: auto; font-size: 1.25rem; font-weight: 600; line-height: 1.4; letter-spacing: -.025em; font-variant-numeric: tabular-nums; }
.stat p { font-size: .8125rem; color: var(--quiet); white-space: nowrap; }
.chip { width: 2.25rem; height: 2.25rem; display: grid; place-items: center; flex: none; border-radius: .5rem; background: var(--grey); }
.charts { flex: 1; min-height: 12rem; display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
.c-good { color: var(--good); } .c-bad, .chip.fail { color: var(--bad); } .c-wait { color: var(--violet); } .c-gold { color: var(--gold); }
.chart { display: flex; flex-direction: column; }
.head { display: flex; justify-content: space-between; flex-wrap: wrap; gap: .25rem 1rem; margin-bottom: .75rem; }
.key { display: flex; flex-wrap: wrap; gap: 0 .875rem; font-size: .8125rem; color: var(--quiet); white-space: nowrap; }
.key span::before { content: ""; display: inline-block; width: .625rem; height: .625rem; margin-right: .375rem; border-radius: .1875rem; background: var(--in); }
.key .backup::before { background: var(--warn); }
.key .fail::before { background: var(--bad); }
.key .out::before { background: var(--out); }
.plot { position: relative; touch-action: pan-y; flex: 1; min-height: 0; border-radius: .25rem; }
.plot svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.plot text { fill: var(--quiet); font: .6875rem var(--mono); letter-spacing: -.03em; }
.plot line { stroke: var(--grid); }
.in { fill: var(--in); } .backup { fill: var(--warn); } .fail { fill: var(--bad); }
.curve { fill: none; stroke: var(--in); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.curve.out { stroke: var(--out); }
.plot .cursor { fill: #fff; opacity: .07; }
.none { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: .375rem; text-align: center; color: var(--quiet); font-size: .875rem; }
.none code { padding: .25rem .5rem; border-radius: .375rem; background: var(--grey); color: var(--text); font: .8125rem var(--mono); overflow-wrap: anywhere; user-select: all; }
.tip {
  position: absolute; z-index: 1; top: 0; padding: .5rem .625rem; border: 1px solid var(--line); border-radius: .5rem; background: var(--page);
  font-size: .75rem; white-space: pre; pointer-events: none; box-shadow: 0 .5rem 1.5rem #0009; color: var(--text); font-variant-numeric: tabular-nums;
}
.list { container-type: inline-size; flex: none; max-height: 42dvh; overflow: auto; scrollbar-width: thin; scrollbar-color: #333 transparent; }
table { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 0; }
th, td { padding: .4375rem .625rem; text-align: left; vertical-align: middle; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
th { position: sticky; top: 0; height: 2.125rem; padding-block: 0; background: var(--grey); color: var(--quiet); font-size: .75rem; font-weight: 500; }
th:first-child { border-radius: .5rem 0 0 .5rem; }
th:last-child { border-radius: 0 .5rem .5rem 0; }
tbody tr:hover td { background: #1f1f1f; }
td { font: .8125rem/1.5 var(--mono); letter-spacing: -.03em; }
td:first-child { font: 600 .9375rem/1.5 Geist, sans-serif; letter-spacing: 0; }
.number { text-align: right; }
.why { display: block; overflow: hidden; text-overflow: ellipsis; font: .75rem/1.4 Geist, sans-serif; letter-spacing: 0; color: var(--quiet); }
.why:empty { display: none; }
.try { color: var(--text); font: 600 .8125rem Geist, sans-serif; letter-spacing: 0; text-decoration: none; }
.try:hover { color: var(--yeti); }
.c1 { width: 10.5%; } .c2 { width: 15%; } .c3 { width: 13%; } .c4 { width: 13.5%; } .c5 { width: 6.5%; } .c6 { width: 7.5%; }
.c7 { width: 5.5%; } .c8 { width: 9%; } .c9 { width: 7%; } .c10 { width: 7.5%; } .c11 { width: 5%; }

#unlock { width: 100%; max-width: 26rem; margin: auto; display: grid; grid-template-columns: 1fr auto; gap: .5rem; }
#unlock p { grid-column: 1 / -1; color: var(--quiet); }
#unlock p.bad { color: var(--bad); }
input, select, textarea { min-width: 0; min-height: 2.25rem; padding: 0 .75rem; border: 1px solid var(--line); border-radius: .5rem; background: var(--card); }
textarea::placeholder, input::placeholder { color: var(--quiet); opacity: 1; }
select:hover { border-color: var(--yeti); }
#tools { display: flex; gap: .5rem; min-width: 0; }
#tools select { max-width: 20rem; text-overflow: ellipsis; font-size: .875rem; cursor: pointer; }
/* Looks like the select of shadcn. A browser that does not know base-select shows its own list. */
@supports (appearance: base-select) {
  select, ::picker(select) { appearance: base-select; }
  select { display: inline-flex; align-items: center; justify-content: space-between; gap: .5rem; padding: 0 .625rem 0 .75rem; transition: border-color .15s, background .15s; }
  select:hover, select:open { background: var(--grey); }
  select > button { display: contents; }
  selectedcontent { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  select::picker-icon { content: ""; flex: none; width: .4375rem; height: .4375rem; margin: -.25rem .1875rem 0; border: solid var(--quiet); border-width: 0 1.5px 1.5px 0; rotate: 45deg; }
  ::picker(select) {
    position-area: block-end span-inline-start; min-width: anchor-size(width); max-width: min(26rem, calc(100vw - 7rem)); max-height: min(24rem, 60dvh); margin-block: .375rem; padding: .25rem;
    border: 1px solid var(--line); border-radius: .625rem; background: var(--card); color: var(--text); box-shadow: 0 .75rem 2rem #000a;
    overflow-y: auto; scrollbar-width: thin; scrollbar-color: #444 transparent;
  }
  option { display: flex; align-items: center; gap: .75rem; min-height: 2rem; padding: .25rem .5rem; border-radius: .375rem; font-size: .875rem; overflow-wrap: anywhere; white-space: normal; cursor: pointer; }
  option:hover, option:focus-visible { background: var(--grey); outline: none; }
  option::checkmark { content: ""; order: 1; flex: none; width: .3125rem; height: .625rem; margin: -.125rem .1875rem 0 auto; border: solid var(--yeti); border-width: 0 2px 2px 0; rotate: 45deg; }
}
#talk { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: thin; scrollbar-color: #333 transparent; }
#log, #start, #send { width: 100%; max-width: 48rem; margin: 0 auto; }
#log { padding: .5rem .25rem 1.5rem; display: grid; gap: 1.5rem; }
#start { padding-top: 18dvh; color: var(--quiet); text-align: center; text-wrap: balance; }
.text { white-space: pre-wrap; overflow-wrap: anywhere; }
.text:empty { display: none; }
.answer { min-width: 0; overflow-wrap: anywhere; }
.answer:empty { display: none; }
#log article { min-width: 0; }
.answer > *, .answer blockquote > * { margin: 0 0 .875rem; }
.answer > :last-child, .answer blockquote > :last-child { margin-bottom: 0; }
.answer h3, .answer h4, .answer h5, .answer h6 { margin-top: 1.375rem; font-size: 1rem; font-weight: 600; letter-spacing: -.01em; }
.answer h3 { font-size: 1.1875rem; }
.answer h4 { font-size: 1.0625rem; }
.answer > :first-child { margin-top: 0; }
.answer ul, .answer ol { padding-left: 1.5rem; }
.answer li { margin: .375rem 0; }
.answer li::marker { color: var(--quiet); }
.answer li > * + *, .answer li > ul, .answer li > ol, .answer li > .code { margin: .5rem 0; }
.answer li > :is(strong, em, code, a, del, br) { margin: 0; }
.answer a { color: var(--yeti); text-underline-offset: .1875rem; }
.answer blockquote { padding: .75rem 1rem; border-radius: .5rem; background: var(--card); color: #d0d0d0; }
.answer hr { height: 1px; border: 0; background: var(--line); }
.answer code { padding: .125rem .3125rem; border-radius: .25rem; background: var(--grey); font: .8125em var(--mono); }
.code { overflow: hidden; border-radius: .625rem; background: var(--card); }
.code-head { display: flex; align-items: center; justify-content: space-between; min-height: 2.25rem; padding: 0 .375rem 0 .875rem; background: var(--grey); color: var(--quiet); font-size: .75rem; }
.copy { padding: .25rem .5rem; border: 0; border-radius: .375rem; background: none; color: var(--text); font-size: .75rem; cursor: pointer; }
.copy:hover { color: var(--yeti); }
.code pre { margin: 0; padding: .875rem; overflow-x: auto; scrollbar-width: thin; scrollbar-color: #444 transparent; }
.code pre code { padding: 0; background: none; font-size: .8125rem; line-height: 1.6; white-space: pre; overflow-wrap: normal; tab-size: 4; }
.wide { overflow-x: auto; }
.answer table { width: auto; min-width: 60%; table-layout: auto; }
.answer th, .answer td { position: static; height: auto; padding: .5rem .75rem; border-radius: 0; background: none; color: inherit; font: .875rem/1.5 Geist, sans-serif; letter-spacing: 0; white-space: normal; border-bottom: 1px solid var(--line); }
.answer th { color: var(--quiet); font-weight: 500; }
.answer tbody tr:hover td { background: none; }
.user { justify-self: end; max-width: 85%; padding: .625rem .875rem; border-radius: .75rem; background: var(--card); }
.note { margin-top: .375rem; font-size: .8125rem; color: var(--quiet); font-variant-numeric: tabular-nums; }
.note.bad { color: var(--bad); }
#send { display: flex; align-items: end; gap: .5rem; padding-top: .75rem; }
textarea { flex: 1; max-height: 12rem; padding: .375rem .75rem; line-height: 1.5; resize: none; field-sizing: content; }

/* The table goes by its own width. A narrow one becomes cards, so that every value stays readable. */
@container (max-width: 66rem) {
  th, td { padding-inline: .5rem; }
  .c4, td:nth-child(4) { display: none; }
  .c1 { width: 12%; } .c2 { width: 16%; } .c3 { width: 15.5%; } .c5 { width: 9%; } .c6 { width: 9%; } .c7 { width: 7%; } .c8 { width: 11%; } .c9 { width: 9%; } .c10 { width: 9.5%; } .c11 { width: 5.5%; }
}
@container (max-width: 52rem) {
  .c5, .c7, .c9, .c10, td:nth-child(5), td:nth-child(7), td:nth-child(9), td:nth-child(10) { display: none; }
  .c1 { width: 18%; } .c2 { width: 24%; } .c3 { width: 23%; } .c6 { width: 12.5%; } .c8 { width: 14.5%; } .c11 { width: 9%; }
}
@container (max-width: 40rem) {
  table, tbody { display: block; }
  thead { position: absolute; clip-path: inset(50%); }
  tr { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .625rem .75rem; padding: 1rem 0; }
  tbody tr:first-child { padding-top: 0; }
  tbody tr:last-child { padding-bottom: 0; }
  tbody tr:hover td { background: none; }
  td, td.number, td:nth-child(n) { display: block; min-width: 0; padding: 0; text-align: left; white-space: normal; overflow-wrap: anywhere; }
  td::before { content: attr(data-label); display: block; font: .75rem/1.4 Geist, sans-serif; letter-spacing: 0; color: var(--quiet); }
  td:nth-child(1)::before, td:nth-child(2)::before, td:nth-child(11)::before { content: none; }
  td:nth-child(1), td:nth-child(2) { grid-column: 1 / -1; }
  td:nth-child(4) { grid-column: span 2; }
  .why { display: inline; margin-left: .5rem; }
}
@media (min-width: 120rem) { html { font-size: 112.5%; } }
@media (min-width: 150rem) { html { font-size: 125%; } }
@media (max-width: 84rem) { .stat { padding: 1rem; } .stat p { font-size: .75rem; letter-spacing: -.01em; } }
@media (min-width: 48rem) {
  body.closed #menu { display: none; }
  body.closed main { margin-left: .5rem; }
}
/* Desktop is locked to the screen, and only a long table scrolls. */
@media (min-width: 64rem) and (min-height: 38rem) {
  main { height: calc(100dvh - 1rem); overflow: hidden; }
}
@media (min-width: 64rem) and (max-height: 45rem) {
  #top { min-height: 3.25rem; }
  .stat { min-height: 6.5rem; padding: .875rem 1rem; }
  #board, .stats, .charts { gap: .75rem; }
  .charts { min-height: 10.5rem; }
  td { padding-block: .3125rem; }
}
@media (max-width: 63.99rem) {
  .stats { grid-template-columns: repeat(6, minmax(0, 1fr)); }
  .stat { grid-column: span 2; }
  .stat:nth-child(n + 4) { grid-column: span 3; }
  .charts { flex: none; }
  .plot { flex: none; height: 13rem; }
  .list { max-height: none; }
}
@media (max-width: 63.99rem), (max-height: 37.99rem) { body:has(#chat:not([hidden])) main { height: calc(100dvh - 1rem); } }
/* Next to the menu, a tablet has no room for the title and the times on one line. */
@media (max-width: 59.99rem) {
  #top:has(#ranges:not([hidden])) { flex-wrap: wrap; padding-bottom: .75rem; }
  #ranges + #test { margin-left: auto; }
  #ranges { order: 1; width: 100%; }
  #ranges button { flex: 1; padding: 0; }
}
/* On a phone, the menu opens over the page, and the state of the models comes before the charts. */
@media (max-width: 47.99rem) {
  #menu:not(:popover-open) { display: none; }
  #menu { position: fixed; inset: 0 auto 0 0; width: min(18rem, 85vw); border-right: 1px solid var(--line); }
  #menu::backdrop { background: #0008; backdrop-filter: blur(4px); }
  main { margin: 0; border-radius: 0; }
  body:has(#chat:not([hidden])) main { height: 100dvh; }
  #top p { display: none; }
  #top { padding-inline: 1rem; }
  section { padding-bottom: max(1rem, env(safe-area-inset-bottom)); }
  .stats { grid-template-columns: 1fr 1fr; }
  .stat, .stat:nth-child(n + 4) { grid-column: auto; min-height: 7rem; padding: .875rem; }
  .stat:last-child { grid-column: 1 / -1; }
  .stat p { white-space: normal; }
  .charts { grid-template-columns: minmax(0, 1fr); order: 1; }
  #board, .stats, .charts { gap: .75rem; }
}
@media (pointer: coarse) {
  .item, .button, .copy, #toggle, #ranges button, option, select, input, textarea { min-height: 2.75rem; }
  #toggle { min-width: 2.75rem; margin-left: -.75rem; }
  .try { display: inline-flex; align-items: center; min-height: 2.75rem; min-width: 2.75rem; }
}
@media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
`;

/* @info - runs in the browser. Names and model output are untrusted, so they only ever go into textContent. Without
 * toLocaleString and Intl: Bun looks for such names in this text too, and then keeps 6 MB of language data in the program. */
const SCRIPT = `${MARKDOWN}
const $ = (id) => document.getElementById(id);
const [model, log, start, talk, sendForm, box, action, clear, unlock, key, keyNote] =
  ["model", "log", "start", "talk", "send", "box", "action", "clear", "unlock", "key", "key-note"].map($);
const [overview, chat, board, period, problem, link, table, rows, menu] = ["overview", "chat", "board", "period", "problem", "link", "table", "rows", "menu"].map($);
let connected = false;
let apiKey = "";
let history = [];
let running = null;

const headers = () => ({ "content-type": "application/json", ...(apiKey && { authorization: "Bearer " + apiKey }) });
const seconds = (ms) => (ms / 1000).toFixed(2) + " s";
const digits = (number) => String(number).replace(/\\B(?=(\\d{3})+$)/g, ",");
const short = (number) => (number < 10000 ? digits(number) : number < 999950 ? (number / 1000).toFixed(1) + "K" : (number / 1000000).toFixed(1) + "M");
const two = (number) => String(number).padStart(2, "0");
const time = (date) => two(date.getHours()) + ":" + two(date.getMinutes());
const clock = (date) => {
  const day = date.toDateString();
  return (day === new Date().toDateString() ? "" : day.slice(0, 10) + ", ") + time(date);
};

function add(parent, tag, className, text) {
  const element = parent.appendChild(document.createElement(tag));
  element.className = className;
  element.textContent = text;
  return element;
}

/* Changes only what is different, so that a selection or a screen reader is not disturbed. */
function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

function refresh() {
  action.textContent = running ? "Stop" : "Send";
  action.disabled = !running && !box.value.trim();
  clear.disabled = Boolean(running) || !log.childElementCount;
  model.disabled = Boolean(running);
  start.hidden = log.childElementCount > 0;
  start.textContent = "Send a message to test " + model.value + ".";
}

async function reason(res) {
  const body = await res.json().catch(() => null);
  const detail = body?.error?.message ?? body?.error;
  return typeof detail === "string" ? detail : "The provider answered with status " + res.status + ".";
}

const inChat = () => location.hash === "#chat";

/* A hidden chat forgets its place, so this keeps it. */
let place = 0;
let atEnd = true;
const isAtEnd = () => talk.scrollHeight - talk.scrollTop - talk.clientHeight < 48;

function showView() {
  if (talk.clientHeight) [place, atEnd] = [talk.scrollTop, isAtEnd()];
  for (const item of document.querySelectorAll("nav a")) {
    if (item.hash === (inChat() ? "#chat" : "#overview")) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  }
  const open = unlock.hidden;
  overview.hidden = !open || inChat();
  chat.hidden = $("tools").hidden = !open || !inChat();
  $("test").hidden = $("ranges").hidden = !open || inChat();
  $("title").textContent = inChat() ? "Chat" : "Overview";
  if (menu.matches(":popover-open")) menu.hidePopover();
  if (!chat.hidden && connected && matchMedia("(pointer: fine)").matches) box.focus();
  drawCharts();
  if (talk.clientHeight) talk.scrollTop = atEnd ? talk.scrollHeight : place;
}

function setLink(text, state) {
  setText(link, text);
  link.className = "pill" + state;
}

function askForKey(message) {
  connected = false;
  setLink("Locked", " failing");
  unlock.hidden = false;
  showView();
  keyNote.textContent = message;
  keyNote.classList.toggle("bad", Boolean(apiKey));
  key.focus();
}

let retry = 0;

function cannotConnect(message) {
  setLink("Disconnected", " down");
  if (unlock.hidden) period.textContent = start.textContent = message;
  else {
    keyNote.textContent = message;
    keyNote.classList.add("bad");
  }
  retry = setTimeout(connect, 5000);
}

function setModels(ids) {
  if ([...model.options].map(({ value }) => value).join("\\n") === ids.join("\\n")) return;
  const chosen = model.value;
  for (const old of [...model.options]) old.remove();
  model.append(...ids.map((id) => new Option(id)));
  if (ids.includes(chosen)) model.value = chosen;
  refresh();
}

async function connect() {
  clearTimeout(retry);
  const rejected = "That key was not accepted. Check YETI_KEY and try again.";
  /* A header cannot hold other characters, so fetch would fail as if Yeti were gone. */
  if (/[^\\x21-\\x7e]/.test(apiKey)) return askForKey(rejected);
  let res;
  try {
    res = await fetch("/v1/models", { headers: headers(), signal: AbortSignal.timeout(10000) });
  } catch {
    return cannotConnect("Cannot reach Yeti. Check that it is still running. Trying again every 5 seconds.");
  }
  if (res.status === 401) {
    return askForKey(apiKey ? rejected : "This Yeti needs a key. It is kept only until you close or reload this page.");
  }
  if (!res.ok) return cannotConnect((await reason(res)) + " Trying again every 5 seconds.");
  setModels((await res.json()).data.map(({ id }) => id));
  key.value = "";
  unlock.hidden = true;
  connected = true;
  showView();
  void update();
}

/* What the buttons show: the name, the title of the charts, and what stands below them at equal distances. */
const RANGES = {
  "1h": ["hour", "every 3 minutes", ["60m", "45m", "30m", "15m", "now"]],
  "24h": ["24 hours", "every hour", ["24h", "18h", "12h", "6h", "now"]],
  "7d": ["7 days", "every 6 hours", ["7d", "6d", "5d", "4d", "3d", "2d", "1d", "now"]],
  "30d": ["30 days", "every 24 hours", ["30d", "20d", "10d", "now"]],
};
let range = "1h";
/* The browser can forbid to remember anything. */
try {
  const chosen = localStorage.getItem("yeti-range");
  if (Object.hasOwn(RANGES, chosen)) range = chosen;
} catch {}
const markRange = () => {
  for (const button of $("ranges").children) button.setAttribute("aria-pressed", String(button.value === range));
};
markRange();
$("ranges").addEventListener("click", ({ target }) => {
  if (!target.value || target.value === range) return;
  range = target.value;
  try {
    localStorage.setItem("yeti-range", range);
  } catch {}
  markRange();
  void update();
});

/* Charts are drawn by hand. */
const SVG = "http://www.w3.org/2000/svg";
let steps = [];
let stepsFrom = 0;
let stepMs = 0;
let drawn = "1h";
let shownTime = "";

function shape(parent, tag, className, attributes, text) {
  const element = parent.appendChild(document.createElementNS(SVG, tag));
  if (className) element.setAttribute("class", className);
  for (const name in attributes) element.setAttribute(name, attributes[name]);
  if (text !== undefined) element.textContent = text;
  return element;
}

/* The next round number that divides well into two. */
function ceiling(value) {
  const size = 10 ** Math.floor(Math.log10(Math.max(value, 1)));
  return Math.max(4, [1, 2, 4, 6, 8, 10].map((step) => step * size).find((round) => round >= value));
}

const plain = (number) => (number >= 1000000 ? number / 1000000 + "M" : number >= 10000 ? number / 1000 + "K" : digits(number));

function draw(plot, highest, paint) {
  const svg = plot.querySelector("svg");
  const [width, height] = [plot.clientWidth, plot.clientHeight];
  if (!width || !height) return;
  const top = ceiling(highest);
  const marks = [0, top / 2, top];
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const left = Math.max(...marks.map((mark) => plain(mark).length)) * rem * .42 + 6;
  const bottom = height - rem * 1.25;
  const slot = (width - left) / steps.length;
  const y = (value) => 6 + (bottom - 6) * (1 - value / top);
  svg.replaceChildren();
  for (const mark of marks) {
    shape(svg, "line", "", { x1: left, x2: width, y1: y(mark), y2: y(mark) });
    shape(svg, "text", "", { x: 0, y: y(mark) + 4 }, plain(mark));
  }
  RANGES[drawn][2].forEach((text, index, { length }) => {
    if (width < 260 && (length - 1 - index) % 2) return;
    shape(svg, "text", "", { x: left + ((width - left) * index) / (length - 1), y: height - 2, "text-anchor": index === length - 1 ? "end" : index ? "middle" : "start" }, text);
  });
  paint(svg, (index) => left + slot * index, y, slot);
  plot.at = { left, slot, bottom };
}

/* The parts of a bar touch, and only the one at the very top is round. */
function bars(svg, x, y, slot) {
  const width = Math.round(Math.min(24, slot * .62));
  /* Each part reaches 1 pixel into the one below, or a thin line shows between them. */
  steps.forEach((step, index) => {
    const left = Math.round(x(index) + (slot - width) / 2);
    const parts = [[step.answered, "in"], [step.by_backup, "backup"], [step.failed, "fail"]].filter(([count]) => count);
    let sum = 0;
    parts.forEach(([count, name], part) => {
      const from = Math.round(y(sum));
      const to = Math.min(from - 1, Math.round(y((sum += count))));
      const round = part === parts.length - 1 ? Math.min(4, width / 2, from - to) : 0;
      const d = "M" + left + " " + (from + (part ? 1 : 0)) + "V" + (to + round) + "q0 " + -round + " " + round + " " + -round + "h" + (width - 2 * round) +
        "q" + round + " 0 " + round + " " + round + "V" + (from + (part ? 1 : 0)) + "z";
      shape(svg, "path", name, { d });
    });
  });
}

/* Smooth, but never above or below the real values. */
function curves(svg, x, y, slot) {
  for (const [field, name] of [["output_tokens", "curve out"], ["input_tokens", "curve"]]) {
    const points = steps.map((step, index) => [x(index) + slot / 2, y(step[field])]);
    const d = points.map(([right, to], index) => {
      if (!index) return "M" + right + " " + to;
      const [before, from] = points[index - 1];
      const middle = (before + right) / 2;
      return "C" + middle + " " + from + " " + middle + " " + to + " " + right + " " + to;
    }).join("");
    shape(svg, "path", name, { d });
  }
}

const CHARTS = [
  {
    plot: $("requests-plot"),
    highest: () => Math.max(...steps.map((step) => step.answered + step.by_backup + step.failed)),
    paint: bars,
    lines: (step) => [digits(step.answered) + " answered", digits(step.by_backup) + " by backup", digits(step.failed) + " failed"],
    summary: () => ["answered", "by_backup", "failed"].map((name) => digits(steps.reduce((sum, step) => sum + step[name], 0)) + " " + name.replace("_", " ")).join(", "),
  },
  {
    plot: $("tokens-plot"),
    highest: () => Math.max(...steps.map((step) => Math.max(step.input_tokens, step.output_tokens))),
    paint: curves,
    lines: (step) => [digits(step.input_tokens) + " in", digits(step.output_tokens) + " out"],
    summary: () => ["input_tokens", "output_tokens"].map((name) => digits(steps.reduce((sum, step) => sum + step[name], 0)) + (name === "input_tokens" ? " in" : " out")).join(", "),
  },
];

function drawCharts() {
  if (!steps.length || overview.hidden) return;
  const empty = steps.every((step) => step.answered + step.by_backup + step.failed === 0);
  for (const chart of CHARTS) {
    chart.plot.querySelector(".none").hidden = !empty;
    chart.plot.querySelector("svg").toggleAttribute("hidden", empty);
    draw(chart.plot, chart.highest(), chart.paint);
    chart.plot.setAttribute("aria-label", chart.plot.dataset.name + " " + shownTime + ": " + chart.summary() + ". Use the arrow keys for each step.");
    point(chart, chart.index);
  }
}

/* The exact numbers of one step, by mouse, touch or arrow keys. */
function point(chart, index) {
  const { plot } = chart;
  chart.index = index;
  plot.querySelector(".cursor")?.remove();
  const tip = plot.querySelector(".tip");
  tip.hidden = index === undefined || !plot.at;
  if (tip.hidden) return;
  const { left, slot, bottom } = plot.at;
  shape(plot.querySelector("svg"), "rect", "cursor", { x: left + slot * index, y: 6, width: slot, height: bottom - 6 });
  const from = new Date(stepsFrom + index * stepMs);
  const to = new Date(+from + stepMs);
  setText(tip, [clock(from) + " to " + (from.toDateString() === to.toDateString() ? time : clock)(to), ...chart.lines(steps[index])].join("\\n"));
  const middle = left + slot * (index + .5);
  tip.style.setProperty("left", Math.max(0, Math.min(plot.clientWidth - tip.offsetWidth, middle > plot.clientWidth / 2 ? middle - tip.offsetWidth - 14 : middle + 14)) + "px");
}

for (const chart of CHARTS) {
  const { plot } = chart;
  const last = () => steps.length - 1;
  /* A finger has left the screen when the numbers should be read, so they stay until the next tap elsewhere. */
  const follow = (event) => {
    if (!plot.at) return;
    point(chart, Math.max(0, Math.min(last(), Math.floor((event.clientX - plot.getBoundingClientRect().left - plot.at.left) / plot.at.slot))));
  };
  plot.addEventListener("pointermove", follow);
  plot.addEventListener("pointerdown", follow);
  plot.addEventListener("pointerleave", ({ pointerType }) => pointerType === "mouse" && point(chart, undefined));
  document.addEventListener("pointerdown", ({ target }) => plot.contains(target) || point(chart, undefined));
  plot.addEventListener("focus", () => plot.matches(":focus-visible") && point(chart, last()));
  plot.addEventListener("blur", () => point(chart, undefined));
  plot.addEventListener("keydown", ({ key: pressed }) => {
    if (pressed === "Escape") return point(chart, undefined);
    if (pressed !== "ArrowLeft" && pressed !== "ArrowRight") return;
    point(chart, Math.max(0, Math.min(last(), (chart.index ?? last()) + (pressed === "ArrowLeft" ? -1 : 1))));
  });
}
new ResizeObserver(drawCharts).observe(board);
const narrow = matchMedia("(max-width: 47.99rem)");
narrow.addEventListener("change", () => menu.matches(":popover-open") && menu.hidePopover());
$("toggle").addEventListener("click", () => {
  if (narrow.matches) menu.togglePopover();
  else document.body.classList.toggle("closed");
});

const REASONS = { 401: "Wrong key", 403: "Not allowed", 404: "Model not found", 429: "Too many requests", timeout: "Too slow", unreachable: "No answer", broken: "Stopped midway" };

function stateOf(item, used) {
  if (!item.reachable) return ["Down", 0, "No answer since " + clock(new Date(item.down_since))];
  if (!used.problem) return ["Up", 2, ""];
  return ["Failing", 1, (REASONS[used.problem.reason] ?? "Error " + used.problem.reason) + " since " + clock(new Date(used.problem.since))];
}

function row(id) {
  const added = rows.insertRow();
  added.setAttribute("role", "row");
  for (const heading of table.tHead.rows[0].cells) {
    const cell = added.insertCell();
    cell.setAttribute("role", "cell");
    cell.dataset.label = heading.textContent;
    if (heading.classList.contains("number")) cell.className = "number";
  }
  add(added.cells[1], "span", "pill", "");
  add(added.cells[1], "span", "why", "");
  const test = add(added.cells[10], "a", "try", "Test");
  test.href = "#chat";
  test.setAttribute("aria-label", "Test " + id);
  test.addEventListener("click", () => {
    if (!running) model.value = id;
    refresh();
  });
  return added;
}

let shown = "";

function show(status, usage) {
  const list = status.models.map((item) => {
    const used = usage.models.find(({ id }) => id === item.id);
    return { ...item, used, state: stateOf(item, used) };
  }).sort((one, other) => one.state[1] - other.state[1]);
  setModels(status.models.map(({ id }) => id));

  const ids = list.map(({ id }) => id).join("\\n");
  if (ids !== shown) {
    /* Moves rows instead of making new ones, and gives back the focus that a move takes away. */
    const focused = document.activeElement;
    const known = new Map([...rows.rows].map((old) => [old.cells[0].textContent, old]));
    rows.replaceChildren();
    for (const { id } of list) known.has(id) ? rows.append(known.get(id)) : row(id);
    if (focused?.isConnected) focused.focus();
  }
  shown = ids;
  list.forEach(({ id, runs_on, real_name, fallback, used, state: [word, , why] }, index) => {
    const { cells } = rows.rows[index];
    const [pill, note] = cells[1].children;
    setText(pill, word);
    pill.className = "pill " + word.toLowerCase();
    setText(note, why);
    const values = [
      id, null, runs_on, real_name, fallback ?? "none", digits(used.requests), digits(used.failed),
      used.average_first_ms === null ? "none" : seconds(used.average_first_ms), digits(used.input_tokens), digits(used.output_tokens),
    ];
    values.forEach((text, column) => text !== null && setText(cells[column], text));
    for (const column of [0, 2, 3, 4]) cells[column].title = values[column];
    note.title = why;
    cells[5].title = used.as_fallback ? digits(used.as_fallback) + " taken over from another model" : "";
  });

  const { total } = usage;
  const up = list.filter(({ reachable }) => reachable).length;
  const down = list.filter(({ reachable }) => !reachable).map(({ id }) => id);
  drawn = usage.range;
  const [name, every] = RANGES[drawn];
  /* The steps of the last hour are never in the file, so after a start they are not a whole hour yet. */
  const young = drawn === "1h" && Date.parse(usage.started) > Date.parse(usage.since);
  shownTime = young ? "since " + clock(new Date(usage.started)) : "in the last " + name;
  const since = young ? shownTime : "last " + name + (usage.saved || drawn === "1h" ? "" : ", not saved");
  const stats = {
    requests: [short(total.requests), since],
    failed: [short(total.failed), total.requests ? (total.failed / total.requests * 100).toFixed(1) + "% of requests" : since],
    wait: [total.average_first_ms === null ? "none" : seconds(total.average_first_ms), "until the first text"],
    tokens: [short(total.input_tokens + total.output_tokens), short(total.input_tokens) + " in, " + short(total.output_tokens) + " out" + (total.uncounted ? ", " + digits(total.uncounted) + " unknown" : "")],
    models: [up + " of " + list.length, !down.length ? "all can be reached" : down.length === 1 ? down[0] + " is down" : down.length + " are down"],
  };
  for (const name in stats) {
    setText($("stat-" + name), stats[name][0]);
    setText($("more-" + name), stats[name][1]);
  }
  $("icon-models").classList.toggle("fail", !up);
  if (usage.steps.values.length !== steps.length) for (const chart of CHARTS) chart.index = undefined;
  steps = usage.steps.values;
  stepsFrom = Date.parse(usage.steps.since);
  stepMs = usage.steps.minutes * 60000;
  for (const element of document.querySelectorAll(".every")) setText(element, every);
  for (const element of document.querySelectorAll(".range")) setText(element, shownTime);
  period.hidden = true;
  $("version").textContent = status.version ? "v" + status.version : "";
  board.hidden = false;
  drawCharts();
}

let timer = 0;
let shownAt = null;
let updating = false;

/* Asks again 5 seconds after an answer, and not while nobody can see it. */
async function update() {
  clearTimeout(timer);
  if (!connected || document.hidden || updating) return;
  updating = true;
  const asked = range;
  let failure = "";
  try {
    const [status, usage] = await Promise.all(["/v1/status", "/v1/usage?range=" + asked].map(async (path) => {
      const res = await fetch(path, { headers: headers(), signal: AbortSignal.timeout(10000) });
      if (res.status === 401 && connected) askForKey("Yeti was started again with another key. Enter the new one.");
      if (!res.ok) throw new Error(await reason(res));
      return res.json();
    }));
    if (asked === range) show(status, usage);
    shownAt = new Date();
    setLink("Connected", "");
  } catch (error) {
    failure = error instanceof TypeError || error.name === "TimeoutError" ? "Cannot reach Yeti." : error.message;
    if (connected) setLink("Disconnected", " down");
  }
  updating = false;
  if (asked !== range) return update();
  board.classList.toggle("old", Boolean(failure));
  problem.hidden = !failure;
  if (failure) setText(problem, failure + (shownAt ? " These numbers are from " + clock(shownAt) + "." : "") + " Trying again every 5 seconds.");
  timer = setTimeout(update, 5000);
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
  const reply = add(answer, "div", "answer", "");
  const note = add(answer, "p", "note", "Waiting for the first text");
  running = new AbortController();
  box.value = "";
  refresh();
  mine.scrollIntoView({ block: "start" });

  const began = performance.now();
  let first = 0;
  let content = "";
  let problem = "";
  /* A long answer comes in thousands of pieces, and drawing it takes longer and longer. So the page rests 4 times as long as it drew. */
  let painting = 0;
  let rest = 16;
  const paint = () => {
    painting = 0;
    const from = performance.now();
    const follow = isAtEnd();
    /* Replaces only the blocks that changed, so that a selection further up stays. */
    const next = document.createElement("div");
    showMarkdown(next, content);
    const [old, fresh] = [[...reply.childNodes], [...next.childNodes]];
    let same = 0;
    while (same < old.length && same < fresh.length && old[same].isEqualNode(fresh[same])) same++;
    for (const node of old.slice(same)) node.remove();
    for (const node of fresh.slice(same)) reply.append(node);
    if (follow) talk.scrollTop = talk.scrollHeight;
    rest = Math.max(16, (performance.now() - from) * 4);
  };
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
        first ||= performance.now() - began;
        content += piece.content;
        if (!note.hidden) note.hidden = true;
        painting ||= setTimeout(paint, rest);
      }
      if (!content) problem = "The model finished without writing any text.";
    }
  } catch (error) {
    if (!running.signal.aborted) {
      problem = error instanceof TypeError ? "The connection broke before the reply finished. Check that Yeti is still running." : error.message;
    }
  }

  if (painting) {
    clearTimeout(painting);
    paint();
  }
  const atBottom = isAtEnd();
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
  if (atBottom) note.scrollIntoView({ block: "nearest" });
  refresh();
  if (getSelection().isCollapsed) box.focus();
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
addEventListener("hashchange", showView);
document.addEventListener("visibilitychange", update);
unlock.addEventListener("submit", (event) => {
  event.preventDefault();
  apiKey = key.value.trim();
  void connect();
});
$("address").textContent = location.host;
for (const element of document.querySelectorAll(".address")) element.textContent = location.origin + "/v1";
showView();
void connect();
`;

export const UI_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="description" content="The models of this Yeti, how much they are used, and a chat to test them">
<title>Yeti</title>
<link rel="icon" type="image/svg+xml" href="/favicon.ico">
<style>${STYLE}</style>
</head>
<body>
<div id="menu" popover>
<a class="brand" href="#overview">${MARK}<span>Yeti<small id="version"></small></span></a>
<nav aria-label="Views">
<h2>Gateway</h2>
<a class="item" href="#overview">${icon("overview")}<span>Overview</span></a>
<a class="item" href="#chat">${icon("chat")}<span>Chat</span></a>
</nav>
<div class="planned">
<h2>Planned</h2>
<span class="item">${icon("log")}<span>Request log</span><span class="pill soon">Soon</span></span>
<span class="item">${icon("limits")}<span>Limits</span><span class="pill soon">Soon</span></span>
<span class="item">${icon("settings")}<span>Settings</span><span class="pill soon">Soon</span></span>
</div>
<div class="foot"><b id="link" class="pill failing" role="status">Connecting</b><span id="address"></span></div>
</div>
<main>
<div id="top">
<button id="toggle" type="button" aria-label="Show or hide the menu">${icon("menu")}</button><span></span>
<p>Gateway</p><h1 id="title">Overview</h1>
<div id="ranges" role="group" aria-label="Time shown">${["1h:1 hour", "24h:24 hours", "7d:7 days", "30d:30 days"].map((one) => one.split(":")).map(([value, text]) => `<button type="button" value="${value}">${text}</button>`).join("")}</div>
<a id="test" class="button" href="#chat">${icon("chat")}Test a model</a>
<div id="tools"><select id="model" aria-label="Model"><button><selectedcontent></selectedcontent></button></select><button id="clear" class="button" type="button" disabled>Clear</button></div>
</div>
<form id="unlock" hidden>
<p id="key-note" role="status"></p>
<input id="key" type="password" aria-label="YETI_KEY" placeholder="YETI_KEY" autocomplete="off" required>
<button class="button">Connect</button>
</form>
<section id="overview" aria-label="Overview">
<p id="period">Connecting to Yeti</p>
<p id="problem" role="status" hidden></p>
<div id="board" hidden>
<div class="stats">
<div class="card stat"><div><h2>Requests</h2><strong id="stat-requests">none</strong><p id="more-requests"></p></div><span class="chip c-good" id="icon-requests">${icon("requests")}</span></div>
<div class="card stat"><div><h2>Failed</h2><strong id="stat-failed">none</strong><p id="more-failed"></p></div><span class="chip c-bad" id="icon-failed">${icon("failed")}</span></div>
<div class="card stat"><div><h2>Average wait</h2><strong id="stat-wait">none</strong><p id="more-wait"></p></div><span class="chip c-wait" id="icon-wait">${icon("wait")}</span></div>
<div class="card stat"><div><h2>Tokens</h2><strong id="stat-tokens">none</strong><p id="more-tokens"></p></div><span class="chip c-gold" id="icon-tokens">${icon("tokens")}</span></div>
<div class="card stat"><div><h2>Models up</h2><strong id="stat-models">none</strong><p id="more-models"></p></div><span class="chip c-good" id="icon-models">${icon("models")}</span></div>
</div>
<div class="charts">
<div class="card chart" id="requests">
<div class="head"><h2>Requests, <span class="every"></span></h2><p class="key"><span>Answered</span><span class="backup">By backup</span><span class="fail">Failed</span></p></div>
<div class="plot" id="requests-plot" role="img" tabindex="0" data-name="Requests"><svg aria-hidden="true"></svg><div class="none" hidden><span>No requests <span class="range"></span>. Point your app at</span><code class='address'></code></div><div class="tip" hidden></div></div>
</div>
<div class="card chart" id="tokens">
<div class="head"><h2>Tokens, <span class="every"></span></h2><p class="key"><span>In</span><span class="out">Out</span></p></div>
<div class="plot" id="tokens-plot" role="img" tabindex="0" data-name="Tokens"><svg aria-hidden="true"></svg><div class="none" hidden><span>No tokens <span class="range"></span></span></div><div class="tip" hidden></div></div>
</div>
</div>
<div class="card list" tabindex="0" role="group" aria-label="Models">
<table id="table" role="table" aria-label="Models">
<thead role="rowgroup"><tr role="row">
<th scope="col" role="columnheader" class="c1">Model</th>
<th scope="col" role="columnheader" class="c2">Status</th>
<th scope="col" role="columnheader" class="c3">Runs on</th>
<th scope="col" role="columnheader" class="c4">Real name</th>
<th scope="col" role="columnheader" class="c5">Backup</th>
<th scope="col" role="columnheader" class="c6 number">Requests</th>
<th scope="col" role="columnheader" class="c7 number">Failed</th>
<th scope="col" role="columnheader" class="c8 number">Average wait</th>
<th scope="col" role="columnheader" class="c9 number">Tokens in</th>
<th scope="col" role="columnheader" class="c10 number">Tokens out</th>
<th scope="col" role="columnheader" class="c11">Test</th>
</tr></thead>
<tbody id="rows" role="rowgroup"></tbody>
</table>
</div>
</div>
</section>
<section id="chat" aria-label="Chat" hidden>
<div id="talk" tabindex="-1">
<p id="start">Connecting to Yeti</p>
<div id="log" role="log"></div>
</div>
<form id="send">
<textarea id="box" rows="1" aria-label="Message" placeholder="Message"></textarea>
<button id="action" class="button" disabled>Send</button>
</form>
</section>
</main>
<script>${SCRIPT}</script>
</body>
</html>
`;

const hash = (text: string) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;

export const UI_HEADERS = {
  "content-security-policy": [
    "default-src 'none'",
    `script-src ${hash(SCRIPT)}`,
    `style-src ${hash(STYLE)}`,
    "connect-src 'self'",
    "img-src 'self'",
    "font-src data:",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; "),
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};
