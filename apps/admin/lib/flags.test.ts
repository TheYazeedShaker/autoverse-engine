import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ADMIN_DISTINCT_ID,
  EVAL_OPTIONS,
  FLAGS,
  isFlagEnabled,
  readFlags,
  type FlagClient,
} from "./flags";

const answering = (value: unknown): FlagClient => ({
  getAllFlags: vi.fn(async () => ({ [FLAGS.adminPortal]: value })),
});
/** The flag as the app reads it, from this client. */
const isOn = (client: FlagClient | null, timeoutMs?: number) =>
  isFlagEnabled(FLAGS.adminPortal, ADMIN_DISTINCT_ID, "trace-0001", (id) =>
    readFlags(client, id, timeoutMs),
  );

afterEach(() => vi.restoreAllMocks());

describe("isFlagEnabled: on only when PostHog says true", () => {
  it("is on for true, asked for the fixed distinct id", async () => {
    const client = answering(true);
    expect(await isOn(client)).toBe(true);
    expect(client.getAllFlags).toHaveBeenCalledWith("admin-portal", EVAL_OPTIONS);
  });

  it.each([false, undefined, null, "true", 1, {}])("is off for %j", async (value) => {
    expect(await isOn(answering(value))).toBe(false);
  });

  it("is off for a flag that isn't in the answer", async () => {
    expect(await isOn({ getAllFlags: async () => ({}) })).toBe(false);
  });

  it("is off with no PostHog key, and says so in the log", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await isOn(null)).toBe(false);
    expect(warn.mock.calls[0]?.[0]).toContain('"reason":"no_posthog_key"');
  });

  it("is off when PostHog fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const client: FlagClient = {
      getAllFlags: async () => {
        throw new TypeError("fetch failed");
      },
    };
    expect(await isOn(client)).toBe(false);
    expect(warn.mock.calls[0]?.[0]).toContain('"reason":"TypeError"');
  });

  it("is off when PostHog is slower than the timeout", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await isOn({ getAllFlags: () => new Promise(() => {}) }, 10)).toBe(false);
    expect(warn.mock.calls[0]?.[0]).toContain('"reason":"timeout"');
  });
});
