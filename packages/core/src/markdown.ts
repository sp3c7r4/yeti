/* @info - runs in the browser, so it is text. String.raw keeps its backslashes, and \x60 stands for a backtick. Model output is
 * not trusted: it becomes elements and text, never HTML, and only web addresses become links. The lengths in the patterns are
 * limited, so that no answer can keep the page busy. */
export const MARKDOWN = String.raw`
const INLINE = new RegExp([
  "\\\\([!-/:-@\\[-\x60{-~])",
  "(?<!\x60)(\x60{1,8})(?!\x60)([^\\n]{1,2000}?)(?<!\x60)\\2(?!\x60)",
  "!?\\[([^\\[\\]\\n]{0,500})\\]\\((https?://(?:[^\\s()]|\\([^\\s()]{0,200}\\)){1,2000})\\)",
  "\\*\\*(?!\\s)([^\\n]{0,2000}?[^\\s*]\\*?)\\*\\*",
  "\\*(?![\\s*])([^*\\n]{0,1000}[^\\s*])\\*",
  "(?<![\\w_])_(?![\\s_])([^_\\n]{0,1000}[^\\s_])_(?![\\w_])",
  "~~(?!\\s)([^~\\n]{1,1000})~~",
  "(https?://(?:[^\\s<>()\\[\\]\"'\x60]|\\([^\\s<>()\\[\\]\"'\x60]{0,200}\\)){1,2000}(?<![.,;:!?*_~]))",
].join("|"), "g");

function make(parent, tag, className) {
  const element = parent.appendChild(document.createElement(tag));
  if (className) element.className = className;
  return element;
}

/* An address with a name before an @, or with invisible or turned around letters, stays text: it hides where it leads. */
function isHonest(address) {
  const url = URL.canParse(address) && new URL(address);
  return url && !url.username && !url.password && !/\p{C}/u.test(address);
}

function addLink(parent, address, text) {
  const element = make(parent, "a");
  element.setAttribute("href", address);
  element.setAttribute("target", "_blank");
  element.setAttribute("rel", "noreferrer noopener");
  element.textContent = text.trim() || address;
}

function showInline(parent, text) {
  let end = 0;
  for (const found of text.matchAll(INLINE)) {
    if (found.index > end) parent.append(text.slice(end, found.index));
    const [all, escaped, , code, label, address, strong, em, under, gone, bare] = found;
    end = found.index + all.length;
    if (escaped) parent.append(escaped);
    else if (code) make(parent, "code").textContent = code.startsWith(" ") && code.endsWith(" ") && code.trim() ? code.slice(1, -1) : code;
    else if (strong) showInline(make(parent, "strong"), strong);
    else if (em || under) showInline(make(parent, "em"), em || under);
    else if (gone) showInline(make(parent, "del"), gone);
    else if (isHonest(address || bare)) addLink(parent, address || bare, label || "");
    else parent.append(all);
  }
  if (end < text.length) parent.append(text.slice(end));
}

/* Each pattern ends with "anything", so that it cannot fail late and start over. */
const FENCE = /^( {0,12})(\x60{3,64}|~{3,64}) *([\w+#.-]{0,30})([^]*)$/;
const ITEM = /^( {0,40})([-*+]|\d{1,9}[.)]) +([^]*)$/;
const RULE = /^ {0,3}(?:(?:- *){3,}|(?:\* *){3,}|(?:_ *){3,})$/;
const HEADING = /^(#{1,6}) +([^]*)$/;
const MAX_DEPTH = 8;

function fenceOf(line) {
  const found = FENCE.exec(line);
  return found && !(found[2][0] === "\x60" && found[4].includes("\x60")) ? found : null;
}

function closes(line, fence) {
  const text = line.trim();
  return text.length >= fence.length && text === fence[0].repeat(text.length);
}

function titleOf(text) {
  const title = text.trimEnd();
  let end = title.length;
  while (title[end - 1] === "#") end--;
  return end === 0 || title[end - 1] === " " ? title.slice(0, end).trimEnd() : title;
}

/* Returns the number of the line after the block. */
function showCode(parent, lines, index) {
  const [, indent, fence, language] = fenceOf(lines[index]);
  const code = [];
  for (index++; index < lines.length; index++) {
    if (closes(lines[index], fence)) break;
    code.push(lines[index].startsWith(indent) ? lines[index].slice(indent.length) : lines[index].trimStart());
  }
  const block = make(parent, "div", "code");
  const head = make(block, "div", "code-head");
  make(head, "span").textContent = language || "code";
  const text = code.join("\n");
  /* Browsers offer the clipboard only on localhost and https. */
  if (navigator.clipboard) {
    const copy = make(head, "button", "copy");
    copy.setAttribute("type", "button");
    copy.textContent = "Copy";
    copy.addEventListener("click", () => navigator.clipboard.writeText(text).then(() => (copy.textContent = "Copied"), () => (copy.textContent = "Not copied")));
  }
  make(make(block, "pre"), "code").textContent = text;
  return index + 1;
}

const indentOf = (line) => Math.max(0, line.search(/[^ ]/));

/* An item holds everything below it that is further to the right, and all of a code block. */
function showList(parent, lines, index, depth) {
  const [, { length: base }, mark] = ITEM.exec(lines[index]);
  const ordered = /\d/.test(mark);
  const list = make(parent, ordered ? "ol" : "ul");
  if (ordered && parseInt(mark) !== 1) list.setAttribute("start", parseInt(mark));
  while (index < lines.length) {
    const item = RULE.test(lines[index]) ? null : ITEM.exec(lines[index]);
    if (!item || indentOf(lines[index]) > base + 1 || /\d/.test(item[2]) !== ordered) break;
    const width = item[0].length - item[3].length;
    const inside = [item[3]];
    let fence = fenceOf(item[3])?.[2];
    for (index++; index < lines.length; index++) {
      const line = lines[index];
      if (!fence && line.trim() && indentOf(line) <= base + 1) break;
      const text = line.slice(Math.min(indentOf(line), width));
      inside.push(text);
      if (!fence) fence = fenceOf(text)?.[2];
      else if (closes(text, fence)) fence = undefined;
    }
    showBlocks(make(list, "li"), inside, depth + 1, true);
  }
  return index;
}

const cells = (line) => line.trim().replace(/^\|/, "").replace(/(^|[^\\])\|$/, "$1").split(/(?<!\\)\|/).slice(0, 50).map((cell) => cell.trim().replaceAll("\\|", "|"));

function isTable(lines, index) {
  const next = lines[index + 1];
  if (!lines[index].includes("|") || !next?.includes("|") || !next.includes("-")) return false;
  const divider = cells(next);
  return divider.every((cell) => /^:?-+:?$/.test(cell)) && divider.length === cells(lines[index]).length;
}

function showTable(parent, lines, index) {
  const table = make(make(parent, "div", "wide"), "table");
  const titles = cells(lines[index]);
  const head = make(make(table, "thead"), "tr");
  for (const title of titles) showInline(make(head, "th"), title);
  const body = make(table, "tbody");
  for (index += 2; index < lines.length && lines[index].includes("|"); index++) {
    const row = make(body, "tr");
    for (const value of cells(lines[index]).slice(0, titles.length)) showInline(make(row, "td"), value);
  }
  return index;
}

/* With bare, the first text goes right into the parent, as in a list item. */
function showBlocks(parent, lines, depth, bare) {
  const deeper = depth < MAX_DEPTH;
  const starts = (index) =>
    fenceOf(lines[index]) || RULE.test(lines[index]) || HEADING.test(lines[index]) || (deeper && (ITEM.test(lines[index]) || lines[index].startsWith(">"))) || isTable(lines, index);
  for (let index = 0; index < lines.length; ) {
    const line = lines[index];
    const heading = HEADING.exec(line);
    if (!line.trim()) {
      index++;
      continue;
    }
    if (fenceOf(line)) index = showCode(parent, lines, index);
    else if (heading) {
      showInline(make(parent, "h" + Math.min(6, heading[1].length + 2)), titleOf(heading[2]));
      index++;
    } else if (RULE.test(line)) {
      make(parent, "hr");
      index++;
    } else if (deeper && line.startsWith(">")) {
      const quoted = [];
      for (; index < lines.length && lines[index].startsWith(">"); index++) quoted.push(lines[index].replace(/^> ?/, ""));
      showBlocks(make(parent, "blockquote"), quoted, depth + 1);
    } else if (deeper && ITEM.test(line)) index = showList(parent, lines, index, depth);
    else if (isTable(lines, index)) index = showTable(parent, lines, index);
    else {
      const paragraph = bare ? parent : make(parent, "p");
      for (let first = true; index < lines.length && lines[index].trim() && (first || !starts(index)); index++) {
        if (!first) make(paragraph, "br");
        showInline(paragraph, lines[index].trim());
        first = false;
      }
    }
    bare = false;
  }
}

function showMarkdown(parent, text) {
  parent.textContent = "";
  showBlocks(parent, text.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n"), 0);
}
`;
