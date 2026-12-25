import type { RequestLog } from "@yeti/core";

const time = (ms: number) => (ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`);

export const wantsColor = (env: Record<string, string | undefined>) => !env.NO_COLOR && env.TERM !== "dumb";

/** One line for a finished request, starting with how long the app waited for the first part of the answer. */
export function logLine({ path, model, status, interrupted, firstMs, totalMs, tokens }: RequestLog, color: boolean): string {
  const failed = !status || status >= 400;
  const paint = (code: string, text: string) => (color ? `\x1b[${code}m${text}\x1b[0m` : text);
  const speed = failed || firstMs >= 5000 ? "97;41" : firstMs >= 1000 ? "30;43" : "30;42";
  const wait = time(firstMs).padStart(6);
  return [
    paint(speed, color ? ` ${wait} ` : wait),
    path,
    ...(model ? [paint("38;5;45", model)] : []),
    paint(failed ? "31" : "2", status ? `${status}${interrupted ? " interrupted" : ""}` : "no answer"),
    ...(totalMs - firstMs < 100 ? [] : [paint("2", `total ${time(totalMs)}`)]),
    ...(tokens ? [paint("2", `${tokens.input} in, ${tokens.output} out`)] : []),
  ].join(" ");
}
