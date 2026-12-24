const LIMIT = "BUN_CONFIG_MAX_HTTP_REQUESTS";

type Execve = (file: string, args: string[], env: NodeJS.ProcessEnv) => never;

/**
 * Bun sends at most 256 requests at once by default, so more streams than that would wait in line. It reads the limit
 * only at startup, so this restarts Yeti in place, in the same process, with the limit raised.
 */
export function liftRequestLimit(): void {
  if (!process.versions.bun || process.env[LIMIT]) return;
  const { execve } = process as { execve?: Execve };
  /* @info - in the single-file program the script lives in Bun's virtual folder and is not an argument */
  const script = import.meta.url.startsWith("file:///$bunfs/") ? [] : [...process.execArgv, process.argv[1]!];
  try {
    execve?.(process.execPath, [process.execPath, ...script, ...process.argv.slice(2)], { ...process.env, [LIMIT]: "65535" });
  } catch {
    console.error("yeti: could not raise Bun's limit, so at most 256 requests run at once");
  }
}
