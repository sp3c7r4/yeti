import { expect, test } from "vitest";
import { MARKDOWN } from "../src/markdown.js";

/** Just enough of a page to see which elements the script makes. */
class Element {
  children: (Element | string)[] = [];
  attributes: Record<string, unknown> = {};
  className = "";
  constructor(readonly tag: string) {}
  set textContent(text: string) {
    this.children = text ? [text] : [];
  }
  append(...items: (Element | string)[]) {
    this.children.push(...items);
  }
  appendChild(item: Element) {
    this.children.push(item);
    return item;
  }
  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }
  clicks: (() => void)[] = [];
  addEventListener(_: string, click: () => void) {
    this.clicks.push(click);
  }
  toString(): string {
    const attributes = Object.entries(this.attributes).map(([name, value]) => ` ${name}="${value}"`).join("");
    const inside = this.children.map((child) => (typeof child === "string" ? child.replaceAll("<", "&lt;") : child.toString())).join("");
    return `<${this.tag}${this.className && `.${this.className}`}${attributes}>${inside}</${this.tag}>`;
  }
}

const show = new Function("document", "navigator", `${MARKDOWN}; return showMarkdown;`)({ createElement: (tag: string) => new Element(tag) }, {});

function render(text: string): string {
  const root = new Element("root");
  show(root, text);
  return root.children.join("");
}

test.each([
  ["plain", "<p>plain</p>"],
  ["one\ntwo\n\nthree", "<p>one<br></br>two</p><p>three</p>"],
  ["**bold** *it* _it_ ***both*** ~~old~~", "<p><strong>bold</strong> <em>it</em> <em>it</em> <strong><em>both</em></strong> <del>old</del></p>"],
  ["**Class `Dog`**: a", "<p><strong>Class <code>Dog</code></strong>: a</p>"],
  ["`a ** b` and ``x ` y``", "<p><code>a ** b</code> and <code>x ` y</code></p>"],
  ["snake_case_name, 2 * 3 * 4, 5*6 and __init__", "<p>snake_case_name, 2 * 3 * 4, 5*6 and __init__</p>"],
  ["# One\n### Three #\n####### seven", "<h3>One</h3><h5>Three</h5><p>####### seven</p>"],
  ["> a\n> **b**", "<blockquote><p>a<br></br><strong>b</strong></p></blockquote>"],
  ["a\n\n---\n\nb", "<p>a</p><hr></hr><p>b</p>"],
  ["\\*not\\* it", "<p>*not* it</p>"],
])("shows %j", (text, html) => {
  expect(render(text)).toBe(html);
});

test("shows lists, also numbered from another number, inside each other, and with gaps", () => {
  expect(render("- a\n- b\n  continued\n  - c\n    1. d\n- e")).toBe("<ul><li>a</li><li>b<br></br>continued<ul><li>c<ol><li>d</li></ol></li></ul></li><li>e</li></ul>");
  expect(render("Points:\n1. **One**: x\n\n2. Two\n\nend")).toBe("<p>Points:</p><ol><li><strong>One</strong>: x</li><li>Two</li></ol><p>end</p>");
  expect(render("3. three\n4. four")).toBe('<ol start="3"><li>three</li><li>four</li></ol>');
  expect(render("- a\n1. b")).toBe("<ul><li>a</li></ul><ol><li>b</li></ol>");
});

test("shows code as it is, also while it is still being written", () => {
  const code = 'class Dog:\n    """**not bold**"""\n\n    # <b>';
  const block = (language: string, text: string) => `<div.code><div.code-head><span>${language}</span></div><pre><code>${text.replaceAll("<", "&lt;")}</code></pre></div>`;
  expect(render(`Here:\n\`\`\`python\n${code}\n\`\`\`\nafter`)).toBe(`<p>Here:</p>${block("python", code)}<p>after</p>`);
  expect(render("```\na")).toBe(block("code", "a"));
  expect(render("~~~js\n```\n~~~")).toBe(block("js", "```"));
  expect(render("- a\n  ```sh\n  ls\n    -l\n  ```\n- b")).toBe(`<ul><li>a${block("sh", "ls\n  -l")}</li><li>b</li></ul>`);
});

test("shows tables", () => {
  expect(render("| A | B |\n| :-- | --: |\n| **1** | a \\| b |\n| 2 |\n\nend")).toBe(
    "<div.wide><table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td><strong>1</strong></td><td>a | b</td></tr><tr><td>2</td></tr></tbody></table></div><p>end</p>",
  );
  expect(render("a | b\nc")).toBe("<p>a | b<br></br>c</p>");
});

test("links only to web pages, and never loads or runs anything", () => {
  const attributes = 'target="_blank" rel="noreferrer noopener"';
  expect(render("[site](https://a.example/x_y_z) and https://b.example/q.")).toBe(
    `<p><a href="https://a.example/x_y_z" ${attributes}>site</a> and <a href="https://b.example/q" ${attributes}>https://b.example/q</a>.</p>`,
  );
  expect(render("[x](javascript:alert(1)) [y](data:text/html,z)")).toBe("<p>[x](javascript:alert(1)) [y](data:text/html,z)</p>");
  expect(render("![cat](https://a.example/cat.png)")).toBe(`<p><a href="https://a.example/cat.png" ${attributes}>cat</a></p>`);
  expect(render("<img src=x onerror=alert(1)> <b>")).toBe("<p>&lt;img src=x onerror=alert(1)> &lt;b></p>");
});

test("shows every beginning of an answer, as it streams in", () => {
  const answer = "Hi **you**\n\n1. **A**: b\n   - `c`\n\n```py\nx = 1\n```\n| a | b |\n|---|---|\n| 1 | 2 |\n\n[l](https://a.example)";
  for (let length = 0; length <= answer.length; length++) expect(() => render(answer.slice(0, length))).not.toThrow();
});

test("shows whatever a list item holds", () => {
  const code = '<div.code><div.code-head><span>bash</span></div><pre><code>npm i</code></pre></div>';
  expect(render("1. ```bash\n   npm i\n   ```\n2. Run it\n\nDone")).toBe(`<ol><li>${code}</li><li>Run it</li></ol><p>Done</p>`);
  expect(render("1. Do\n\n   ```bash\n   npm i\n   ```\n\n   then\n2. b")).toBe(`<ol><li>Do${code}<p>then</p></li><li>b</li></ol>`);
  expect(render("- a\n\n  > q\n\n  | A |\n  |---|\n  | 1 |")).toBe(
    "<ul><li>a<blockquote><p>q</p></blockquote><div.wide><table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table></div></li></ul>",
  );
  expect(render("- a\n\n---\n- b\n* * *")).toBe("<ul><li>a</li></ul><hr></hr><ul><li>b</li></ul><hr></hr>");
});

test("reads line ends, tabs and long fences like editors do", () => {
  expect(render("a\r\nb\r\n\r\n- c\r\n\t- d")).toBe("<p>a<br></br>b</p><ul><li>c<ul><li>d</li></ul></li></ul>");
  expect(render("````md\n```\nx\n```\n````\nend")).toBe("<div.code><div.code-head><span>md</span></div><pre><code>```\nx\n```</code></pre></div><p>end</p>");
  expect(render("`` `a` ``")).toBe("<p><code>`a`</code></p>");
  expect(render("**a**_b_")).toBe("<p><strong>a</strong><em>b</em></p>");
  expect(render("| A | B |\n|---|---|\n| `x \\| y` | 1 |")).toContain("<td><code>x | y</code></td><td>1</td>");
});

test("draws again without what was there, and copies exactly the code", () => {
  const copied: string[] = [];
  const draw = new Function("document", "navigator", `${MARKDOWN}; return showMarkdown;`)(
    { createElement: (tag: string) => new Element(tag) },
    { clipboard: { writeText: (text: string) => Promise.resolve(copied.push(text)) } },
  );
  const root = new Element("root");
  draw(root, "old");
  draw(root, "```\n  a <b>\n\n  c\n```");
  expect(root.children).toHaveLength(1);
  const button = ((root.children[0] as Element).children[0] as Element).children[1] as Element;
  expect(String(button)).toBe('<button.copy type="button">Copy</button>');
  button.clicks[0]!();
  expect(copied).toEqual(["  a <b>\n\n  c"]);
});

test("a link is never blank, and never hides where it leads", () => {
  const link = (address: string, text = address) => `<a href="${address}" target="_blank" rel="noreferrer noopener">${text}</a>`;
  const wiki = "https://en.wikipedia.org/wiki/Rust_(programming_language)";
  expect(render(`[Rust](${wiki}) (${wiki}).`)).toBe(`<p>${link(wiki, "Rust")} (${link(wiki)}).</p>`);
  expect(render("[ ](https://a.example/x)")).toBe(`<p>${link("https://a.example/x")}</p>`);
  for (const bad of ["https://bank.example@evil.example", "https://a.example/\u202Egpj.exe", "https://a.example/\u0000", "https://"]) {
    expect(render(`[x](${bad})`)).not.toContain("<a");
    expect(render(`see ${bad}`)).not.toMatch(/<a[^>]*(@|\u202E|\u0000)/);
  }
});

const many = (piece: string, count = 60_000) => piece.repeat(count);
test.each<[string, string]>([
  ...["[", "*", "**a", " **a", "_a", " _a", "- ", "> ", "|", "\n", "~~", "~~a ", "![", "\\", "https://", "(", "a`", "`a``b```c", "- a\n", "  - a\n", "> a\n", "|a|b|\n", "# a\n", "```\n", "1. ```\n"].map(
    (piece): [string, string] => [piece, many(piece, 200_000 / piece.length)],
  ),
  ["letters and many `", `a${many("`")}`],
  ["a heading with a gap", `# a${many(" ")}x`],
  ["a heading with many #", `# a${many(" #")}x`],
  ["a fence with a gap", `\`\`\`${many(" ")}\``],
  ["a long wavy fence", `${many("~")}\``],
  ["an item with a gap", `- ${many(" ")}\u2028x`],
  ["a divider with a gap", `a|b\n${many(" ", 1900)}|x\n`.repeat(100)],
  ["a wide table with short rows", `${many("|a", 50)}|\n${many("|-", 50)}|\n${many("|\n")}`],
  ["lists in lists", Array.from({ length: 600 }, (_, depth) => `${" ".repeat(depth * 2)}- a`).join("\n")],
])("stays fast with many %j", (_, text) => {
  const root = new Element("root");
  const began = performance.now();
  show(root, text);
  expect(performance.now() - began).toBeLessThan(2000);
});

test("a wide table with short rows stays small", () => {
  expect(render(`${many("|a", 60)}|\n${many("|-", 60)}|\n${many("|\n", 100)}`).match(/<t[dh]>/g)).toHaveLength(150);
});
