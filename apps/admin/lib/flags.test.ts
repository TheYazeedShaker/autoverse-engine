import { afterEach, describe, expect, it, vi } from "vitest";
import { ADMIN_DISTINCT_ID, EVAL_OPTIONS, FLAGS, isFlagEnabled, type FlagClient } from "./flags";

const answering = (value: unknown): FlagClient => ({
  isFeatureEnabled: vi.fn(async () => value as boolean | undefined),
});

afterEach(() => vi.restoreAllMocks());

describe("isFlagEnabled: on only when PostHog says true", () => {
  it("is on for true, asked for the fixed distinct id without capture", async () => {
    const client = answering(true);
    expect(await isFlagEnabled(FLAGS.adminPortal, ADMIN_DISTINCT_ID, client)).toBe(true);
    expect(client.isFeatureEnabled).toHaveBeenCalledWith(
      "admin_portal",
      "admin-portal",
      EVAL_OPTIONS,
    );
  });

  it.each([false, undefined, null, "true", 1, {}])("is off for %j", async (value) => {
    expect(await isFlagEnabled(FLAGS.adminPortal, ADMIN_DISTINCT_ID, answering(value))).toBe(false);
  });

  it("is off with no PostHog key, and says so in the log", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await isFlagEnabled(FLAGS.adminPortal, ADMIN_DISTINCT_ID, null)).toBe(false);
    expect(warn.mock.calls[0]?.[0]).toContain('"reason":"no_posthog_key"');
  });

  it("is off when PostHog fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const client: FlagClient = {
      isFeatureEnabled: async () => {
        throw new TypeError("fetch failed");
      },
    };
    expect(await isFlagEnabled(FLAGS.adminPortal, ADMIN_DISTINCT_ID, client)).toBe(false);
  });

  it("is off when PostHog is slower than the timeout", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const client: FlagClient = { isFeatureEnabled: () => new Promise(() => {}) };
    expect(await isFlagEnabled(FLAGS.adminPortal, ADMIN_DISTINCT_ID, client, 10)).toBe(false);
    expect(warn.mock.calls[0]?.[0]).toContain('"reason":"timeout"');
  });
});
