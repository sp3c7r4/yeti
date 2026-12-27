import { closeSync, constants, mkdirSync, openSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

export const KEEP_HOURS = 90 * 24;

/** What is counted for each model. The app_ fields count a request once, for the model that dealt with it last. */
export const FIELDS = [
  "requests", "failed", "interrupted", "as_fallback", "answers", "first_ms",
  "input_tokens", "output_tokens", "uncounted", "app_answered", "app_by_backup", "app_failed",
] as const;
export type Tally = Record<(typeof FIELDS)[number], number>;

const SAVE = `insert into usage (hour, model, ${FIELDS.join(", ")}) values (?, ?, ${FIELDS.map(() => "?").join(", ")})
  on conflict (hour, model) do update set ${FIELDS.map((field) => `${field} = ${field} + excluded.${field}`).join(", ")}`;

/**
 * Opens the file only for as long as `work` takes, so that a file someone deleted or repaired is noticed. Waits up to
 * `patience` milliseconds for another program that is writing.
 */
function using<T>(file: string, patience: number, work: (db: DatabaseSync) => T): T {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  /* @info - SQLite would make a file that everyone can read. O_NONBLOCK, because a pipe would wait for a reader forever. */
  closeSync(openSync(file, constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | constants.O_NONBLOCK, 0o600));
  const db = new DatabaseSync(file);
  try {
    db.exec(`pragma busy_timeout = ${patience}`);
    const version = () => db.prepare("pragma user_version").get()!.user_version as number;
    if (version() === 0) {
      /* @info - another Yeti can be making the table right now, so this looks again when it is alone */
      db.exec("begin immediate");
      if (version() === 0) {
        if (db.prepare("select 1 from sqlite_schema").get()) throw new Error("made by another program");
        db.exec(`create table usage (hour integer, model text, ${FIELDS.map((field) => `${field} integer`).join(", ")},
          primary key (hour, model)) strict, without rowid; pragma user_version = 1`);
      }
      db.exec("commit");
    }
    if (version() !== 1) throw new Error("made by a newer Yeti");
    return work(db);
  } finally {
    /* @info - also undoes a transaction that is not complete */
    db.close();
  }
}

/** Adds the counts to the ones in the file: all of them, or none when it throws. */
export function addToFile(file: string, patience: number, hours: ReadonlyMap<number, ReadonlyMap<string, Tally>>) {
  using(file, patience, (db) => {
    if (hours.size === 0) return;
    db.exec("begin immediate");
    const save = db.prepare(SAVE);
    for (const [hour, models] of hours) for (const [model, tally] of models) save.run(hour, model, ...FIELDS.map((field) => tally[field]));
    db.prepare("delete from usage where hour <= ?").run(Math.floor(Date.now() / 3_600_000) - KEEP_HOURS);
    db.exec("commit");
  });
}

/** The counts from hour `first` on, added up for each model and each step of `size` hours. */
export function readFile(file: string, patience: number, first: number, steps: number, size: number) {
  const sums = FIELDS.map((field) => `sum(${field}) as ${field}`).join(", ");
  return using(file, patience, (db) =>
    db.prepare(`select model, (hour - ${first}) / ${size} as step, ${sums} from usage where hour >= ${first} and hour < ${first + steps * size} group by 1, 2`).all(),
  ) as unknown as ({ model: string; step: number } & Tally)[];
}
