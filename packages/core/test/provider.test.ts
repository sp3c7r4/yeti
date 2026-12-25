import { connect, Socket } from "node:net";
import { afterEach, expect, test, vi } from "vitest";
import { reachable } from "../src/provider.js";

/* A machine that is off: the socket never connects. This needs no network, so the test means the same everywhere. */
vi.mock("node:net", async (original) => {
  const net = await original<typeof import("node:net")>();
  return { ...net, connect: vi.fn(() => new net.Socket()) };
});
afterEach(() => vi.mocked(connect).mockClear());

const target = (baseUrl: string) => ({ baseUrl, model: "m" });

test("gives up on a machine that is off after 3 seconds, and closes the socket", async () => {
  const start = performance.now();
  expect(await reachable(target("http://pi/v1"), new AbortController().signal)).toBe(false);
  expect(performance.now() - start).toBeGreaterThan(2900);
  expect(performance.now() - start).toBeLessThan(3500);
  expect((vi.mocked(connect).mock.results[0]!.value as Socket).destroyed).toBe(true);
}, 10_000);

test("stops at once when the client leaves", async () => {
  const client = new AbortController();
  const start = performance.now();
  const result = reachable(target("http://pi/v1"), client.signal);
  client.abort();
  expect(await result).toBe(false);
  expect(await reachable(target("http://pi/v1"), client.signal)).toBe(false);
  expect(performance.now() - start).toBeLessThan(1000);
});

test.each([
  ["https://api.example/v1", "api.example", 443],
  ["http://pi/v1", "pi", 80],
  ["http://pi:8081/v1", "pi", 8081],
  ["http://[::1]:8081/v1", "::1", 8081],
])("connects to %s", async (baseUrl, host, port) => {
  await reachable(target(baseUrl), AbortSignal.abort());
  expect(connect).toHaveBeenCalledWith({ host, port });
});
