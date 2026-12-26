const MAX_EVENT_BYTES = 64 * 1024;
const STEP_MS = 3 * 60_000;
const STEPS = 20;
const MAX_ANSWER_BYTES = 1024 * 1024;
/* @info - OpenAI adds "usage":null to every other part */
const REPORT = /"(usage|timings)"\s*:\s*\{/;

export interface Tokens {
  input: number;
  output: number;
}

/** Counts for one model. Holds no content. */
interface Counts {
  requests: number;
  failed: number;
  interrupted: number;
  asFallback: number;
  answers: number;
  firstMs: number;
  input: number;
  output: number;
  uncounted: number;
  /** Why the last request failed: a status, `timeout`, `unreachable` or `broken`. Since the first failure in a row. */
  problem?: { reason: string; since: string };
  /** When the last request that failed was sent. */
  failedAt: number;
}

/** What happened to the requests of apps in 3 minutes. */
interface Step {
  answered: number;
  by_backup: number;
  failed: number;
  input_tokens: number;
  output_tokens: number;
}

const newStep = (): Step => ({ answered: 0, by_backup: 0, failed: 0, input_tokens: 0, output_tokens: 0 });

/** What each configured model did since the start. Kept in memory only. */
export class Usage {
  private readonly since = new Date().toISOString();
  private readonly models: Map<string, Counts>;
  /** By the number of 3 minute steps since 1970. */
  private readonly steps = new Map<number, Step>();

  constructor(names: Iterable<string>) {
    this.models = new Map(
      [...names].map((name) => [
        name,
        { requests: 0, failed: 0, interrupted: 0, asFallback: 0, answers: 0, firstMs: 0, input: 0, output: 0, uncounted: 0, failedAt: 0 },
      ]),
    );
  }

  of(name: string): Counts {
    return this.models.get(name)!;
  }

  fail(name: string, reason: string, sentAt: number) {
    const counts = this.of(name);
    counts.failed++;
    counts.failedAt = sentAt;
    /* @info - with any other 4xx, the request of the app is wrong and not the model */
    if (/^(401|403|404|408|429|5\d\d|timeout|unreachable|broken)$/.test(reason)) {
      counts.problem = { reason, since: counts.problem?.since ?? new Date().toISOString() };
    }
  }

  /** An answer clears the problem, but not one that was sent before the failure and only ended later. */
  succeed(name: string, sentAt: number) {
    const counts = this.of(name);
    if (sentAt > counts.failedAt) counts.problem = undefined;
  }

  /** The current 3 minutes. */
  now(): Step {
    const index = Math.floor(Date.now() / STEP_MS);
    for (const old of this.steps.keys()) if (old <= index - STEPS) this.steps.delete(old);
    const step = this.steps.get(index) ?? newStep();
    this.steps.set(index, step);
    return step;
  }

  report() {
    const current = Math.floor(Date.now() / STEP_MS);
    return {
      object: "usage",
      since: this.since,
      last_hour: {
        since: new Date((current - STEPS + 1) * STEP_MS).toISOString(),
        minutes: STEP_MS / 60_000,
        steps: Array.from({ length: STEPS }, (_, index) => this.steps.get(current - STEPS + 1 + index) ?? newStep()),
      },
      models: [...this.models].map(([id, counts]) => ({
        id,
        requests: counts.requests,
        failed: counts.failed,
        interrupted: counts.interrupted,
        as_fallback: counts.asFallback,
        average_first_ms: counts.answers ? Math.round(counts.firstMs / counts.answers) : null,
        input_tokens: counts.input,
        output_tokens: counts.output,
        uncounted: counts.uncounted,
        problem: counts.problem ?? null,
      })),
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
    if (![input, output].every((count) => Number.isSafeInteger(count) && count >= 0)) return;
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
