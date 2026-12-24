import { afterEach, expect, test, vi } from "vitest";
import { liftRequestLimit } from "../src/limit.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

test.runIf(process.versions.bun)("carries on when the restart fails", () => {
  vi.stubEnv("BUN_CONFIG_MAX_HTTP_REQUESTS", "");
  const warn = vi.spyOn(console, "error").mockImplementation(() => {});
  const execve = vi.spyOn(process as unknown as { execve(): void }, "execve").mockImplementation(() => {
    throw new Error("ENOENT");
  });
  expect(liftRequestLimit).not.toThrow();
  expect(execve).toHaveBeenCalledOnce();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("256"));
});
