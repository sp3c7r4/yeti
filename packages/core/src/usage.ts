import { addToFile, FIELDS, KEEP_HOURS, readFile, type Tally } from "./usage-file.js";

const MAX_EVENT_BYTES = 64 * 1024;
const STEP_MS = 3 * 60_000;
const HOUR_MS = 60 * 60_000;
/* @info - no real answer has more, and sums of larger numbers would no longer be exact */
const MAX_TOKENS = 1_000_000_000;
const MAX_ANSWER_BYTES = 1024 * 1024;
/* @info - OpenAI adds "usage":null to every other part */
const REPORT = /"(usage|timings)"\s*:\s*\{/;

export interface Tokens {
  input: number;
  output: number;
}

/** The numbers of steps in each range, and their minutes. */
const RANGES = new Map([["1h", [20, 3]], ["24h", [24, 60]], ["7d", [28, 360]], ["30d", [30, 1440]]] as const);
export type Range = typeof RANGES extends Map<infer Name, unknown> ? Name : never;
export const isRange = (value: string): value is Range => RANGES.has(value as Range);

/** How the last requests to a model went. */
interface State {
  /** Why the last request failed: a status, `timeout`, `unreachable` or `broken`. Since the first failure in a row. */
  problem?: { reason: string; since: string };
  /** When the last request that failed was sent. */
  failedAt: number;
}

/** Counts for each model in each piece of time. Holds no content. */
type Tallies = Map<number, Map<string, Tally>>;

const newTally = () => Object.fromEntries(FIELDS.map((field) => [field, 0])) as Tally;

function addTo(models: Map<string, Tally>, name: string, more: Partial<Tally>) {
  const tally = models.get(name) ?? newTally();
  models.set(name, tally);
  for (const field of FIELDS) tally[field] += more[field] ?? 0;
}

const average = ({ answers, first_ms }: Tally) => (answers ? Math.round(first_ms / answers) : null);

/** What each model did: since the start, in the last hour, and with a file also before the start. */
export class Usage {
  private readonly since = new Date().toISOString();
  private readonly states: Map<string, State>;
  private readonly sinceStart = new Map<string, Tally>();
  /** By the number of 3 minute steps since 1970, for the last hour. */
  private readonly steps: Tallies = new Map();
  /** By the number of hours since 1970. What the file does not have yet. */
  private unsaved: Tallies = new Map();
  private warned = false;
  /** Whether the last save worked. */
  private saved = false;
  private readAgainAt = 0;

  constructor(names: Iterable<string>, private readonly file?: string, private readonly warn: (message: string) => void = () => {}) {
    this.states = new Map([...names].map((name) => [name, { failedAt: 0 }]));
  }

  add(name: string, more: Partial<Tally>) {
    addTo(this.sinceStart, name, more);
    for (const [tallies, length, keep] of [[this.steps, STEP_MS, 20], [this.unsaved, HOUR_MS, KEEP_HOURS]] as const) {
      const index = Math.floor(Date.now() / length);
      if (!tallies.has(index)) {
        for (const old of tallies.keys()) if (old <= index - keep) tallies.delete(old);
        tallies.set(index, new Map());
      }
      addTo(tallies.get(index)!, name, more);
    }
  }

  fail(name: string, reason: string, sentAt: number) {
    this.add(name, { failed: 1 });
    const state = this.states.get(name)!;
    state.failedAt = sentAt;
    /* @info - with any other 4xx, the request of the app is wrong and not the model */
    if (/^(401|403|404|408|429|5\d\d|timeout|unreachable|broken)$/.test(reason)) {
      state.problem = { reason, since: state.problem?.since ?? new Date().toISOString() };
    }
  }

  /** An answer clears the problem, but not one that was sent before the failure and only ended later. */
  succeed(name: string, sentAt: number) {
    const state = this.states.get(name)!;
    if (sentAt > state.failedAt) state.problem = undefined;
  }

  /** Blocks everything while it waits for another program, at most `patience` milliseconds. */
  save(patience = 250, afterFailure = "Trying again every minute. Until then, the counts are only in memory.") {
    if (!this.file) return;
    try {
      addToFile(this.file, patience, this.unsaved);
      this.unsaved = new Map();
      this.saved = true;
      this.warned = false;
      this.readAgainAt = 0;
    } catch (error) {
      this.saved = false;
      if (this.warned) return;
      this.warned = true;
      const { code = "", message } = error as NodeJS.ErrnoException;
      this.warn(`Cannot save usage in ${this.file} (${/^E[A-Z]+$/.test(code) ? code : message}). ${afterFailure}`);
    }
  }

  /** The counts of a range, or since the start. */
  report(range?: Range) {
    const models = range ? new Map<string, Tally>() : this.sinceStart;
    let since = this.since;
    let complete = true;
    let steps;
    if (range) {
      const [count, minutes] = RANGES.get(range)!;
      const inHours = minutes >= 60;
      const [length, size] = inHours ? [HOUR_MS, minutes / 60] : [STEP_MS, 1];
      const first = Math.floor(Date.now() / length) + 1 - count * size;
      const values = Array.from({ length: count }, newTally);
      const put = (step: number, name: string, tally: Tally) => {
        if (!values[step]) return;
        addTo(models, name, tally);
        for (const field of FIELDS) values[step][field] += tally[field];
      };
      for (const [index, tallies] of inHours ? this.unsaved : this.steps) {
        for (const [name, tally] of tallies) put(Math.floor((index - first) / size), name, tally);
      }
      if (inHours && this.file) {
        /* @info - each look at a locked file blocks everything, and the next save warns when the problem stays */
        complete = performance.now() >= this.readAgainAt;
        try {
          if (complete) for (const row of readFile(this.file, 250, first, count, size)) put(row.step, row.model, row);
        } catch {
          complete = false;
          this.readAgainAt = performance.now() + 10_000;
        }
      }
      since = new Date(first * length).toISOString();
      steps = {
        minutes,
        since,
        values: values.map((tally) => ({
          answered: tally.app_answered,
          by_backup: tally.app_by_backup,
          failed: tally.app_failed,
          input_tokens: tally.input_tokens,
          output_tokens: tally.output_tokens,
        })),
      };
    }
    const all = new Map<string, Tally>();
    for (const tally of models.values()) addTo(all, "", tally);
    const total = all.get("") ?? newTally();
    /* @info - a request that moves to a backup counts for both models, but the app sent it once */
    const requests = total.requests - total.as_fallback;
    return {
      object: "usage",
      range,
      started: this.since,
      since,
      saved: this.saved && complete,
      total: {
        requests,
        /* @info - requests count when they are sent, failures and tokens when they end, so a range can hold only the end */
        failed: Math.min(requests, total.app_failed),
        average_first_ms: average(total),
        input_tokens: total.input_tokens,
        output_tokens: total.output_tokens,
        uncounted: total.uncounted,
      },
      models: [...this.states].map(([id, { problem }]) => {
        const tally = models.get(id) ?? newTally();
        return {
          id,
          requests: tally.requests,
          failed: tally.failed,
          interrupted: tally.interrupted,
          as_fallback: tally.as_fallback,
          average_first_ms: average(tally),
          input_tokens: tally.input_tokens,
          output_tokens: tally.output_tokens,
          uncounted: tally.uncounted,
          problem: problem ?? null,
        };
      }),
      steps,
    };
  }
}

/** The request with a wish for the token count of its stream. Undefined when the app decided that itself. */
export function askForTokens(body: object): object | undefined {
  const { stream, stream_options: options = {} } = body as { stream?: unknown; stream_options?: unknown };
  if (stream !== true || typeof options !== "object" || Array.isArray(options)) return;
  /* @info - the provider should see, and refuse, a value that is not true or false */
  if (options && "include_usage" in options && options.include_usage !== false) return;
  return { ...body, stream_options: { ...options, include_usage: true } };
}

/** The tokens in an answer or a part of one, and whether it holds nothing else. */
function readTokens(json: string): { tokens: Tokens; onlyReport: boolean } | undefined {
  try {
    const { usage, timings, choices } = JSON.parse(json);
    /* @info - llama.cpp puts timings in the last part of a stream, so a model file needs no extra report */
    const [input, output] = usage
      ? [usage.prompt_tokens, usage.completion_tokens]
      : [(timings.cache_n ?? 0) + timings.prompt_n, timings.predicted_n];
    if (![input, output].every((count) => Number.isInteger(count) && count >= 0 && count <= MAX_TOKENS)) return;
    return { tokens: { input, output }, onlyReport: Array.isArray(choices) && choices.length === 0 };
  } catch {
    return;
  }
}

/** Looks at an answer while it passes. */
export interface Watcher {
  /** What to pass on now. Undefined when that is nothing yet. */
  push(chunk: Uint8Array): Uint8Array | undefined;
  /** What was held back when the answer ends. */
  end(): Uint8Array | undefined;
}

/** For an answer that comes as a whole. Calls `onTokens` when the provider reports them. */
export function watchAnswer(onTokens: (tokens: Tokens) => void): Watcher {
  let copy: Uint8Array[] = [];
  let size = 0;
  return {
    push(chunk) {
      size += chunk.length;
      if (size <= MAX_ANSWER_BYTES) copy.push(chunk);
      else copy = [];
      return chunk;
    },
    end() {
      const found = readTokens(Buffer.concat(copy).toString());
      if (found) onTokens(found.tokens);
      copy = [];
      return undefined;
    },
  };
}

/** For a stream. With `hide`, the part that holds only the report is left out. Otherwise every chunk passes at once. */
export function watchStream(onTokens: (tokens: Tokens) => void, hide: boolean): Watcher {
  let held: Buffer | undefined;
  let tooLarge = false;
  return {
    push(chunk) {
      const bytes = held ? Buffer.concat([held, chunk]) : Buffer.from(chunk.buffer, chunk.byteOffset, chunk.length);
      held = undefined;
      /* @info - latin1 gives one character for each byte, so positions in the text are positions in the bytes */
      const text = bytes.toString("latin1");
      if (!REPORT.test(text) && /\n\r?\n$/.test(text)) {
        tooLarge = false;
        return hide ? bytes : chunk;
      }
      const kept: Buffer[] = [];
      let start = 0;
      for (const { index, 0: end } of text.matchAll(/\r\n\r\n|\n\n/g)) {
        const event = bytes.subarray(start, index + end.length);
        start += event.length;
        /* @info - a part can also hold comments, such as signs of life */
        const data = !tooLarge && REPORT.test(event.toString("latin1")) ? event.toString().match(/^data:.*/gm) : undefined;
        const found = data ? readTokens(data.map((line) => line.slice(5)).join("\n")) : undefined;
        tooLarge = false;
        if (found) onTokens(found.tokens);
        if (!(hide && found?.onlyReport)) kept.push(event);
      }
      const rest = bytes.subarray(start);
      if (tooLarge || rest.length > MAX_EVENT_BYTES) {
        /* @info - the last 3 bytes can be the start of the line breaks that end this part */
        kept.push(rest.subarray(0, -3));
        held = rest.subarray(-3);
        tooLarge = true;
      } else if (rest.length > 0) held = rest;
      if (!hide) return chunk;
      const passed = Buffer.concat(kept);
      return passed.length > 0 ? passed : undefined;
    },
    end() {
      const rest = hide ? held : undefined;
      held = undefined;
      return rest;
    },
  };
}
