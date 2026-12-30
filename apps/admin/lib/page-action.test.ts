import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

// The order of the checks, and that nothing is sent before all of them pass. What the guard decides for
// each role is tested against the contract fake by the pages that use this (staff, leads).
const state = vi.hoisted(() => ({
  on: true,
  guard: { kind: "allow" } as { kind: string },
  token: "token" as string | null,
}));
const asked = vi.hoisted(() => ({ evaluate: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`to ${to}`);
  },
}));
vi.mock("./flags", () => ({
  ADMIN_DISTINCT_ID: "admin-portal",
  isFlagEnabled: async () => state.on,
}));
vi.mock("./auth/server", () => ({
  requestLogger: async () => () => {},
  requireConfig: () => ({ url: "https://db.example.test", anonKey: "public" }),
  serverClient: async () => ({
    auth: {
      getSession: async () => ({
        data: { session: state.token ? { access_token: state.token } : null },
      }),
    },
  }),
}));
vi.mock("./auth/staff", () => ({
  evaluateStaff: async (...args: unknown[]) => {
    asked.evaluate(...args.slice(1, 3));
    return state.guard;
  },
}));

const { runPageAction } = await import("./page-action");

const words = {
  pageOff: "off",
  notAllowed: "not allowed",
  guardFailed: "guard failed",
  invalid: "invalid",
  signInAgain: "sign in again",
};
const onRefused = vi.fn();
const send = vi.fn(async () => ({ kind: "done" }) as const);
const page = { flag: "a_flag", area: "leads", path: "/leads", words, onRefused } as const;
const run = (input: unknown = { id: 1 }) =>
  runPageAction(page, z.strictObject({ id: z.number() }), input, send);

beforeEach(() => {
  Object.assign(state, { on: true, guard: { kind: "allow" }, token: "token" });
  vi.clearAllMocks();
});

describe("a page's action", () => {
  it("sends the checked request with the person's own token, and gives back the answer", async () => {
    expect(await run()).toEqual({ kind: "done" });
    expect(asked.evaluate).toHaveBeenCalledWith("leads", "w");
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ token: "token", request: { id: 1 } }),
    );
    expect(onRefused).not.toHaveBeenCalled();
  });

  it("switched off: refused before anyone is asked who they are", async () => {
    state.on = false;
    expect(await run("nonsense")).toEqual({ kind: "refused", message: "off" });
    expect(asked.evaluate).not.toHaveBeenCalled();
    expect(onRefused).toHaveBeenCalledWith(expect.anything(), "flag_off");
  });

  it.each([
    ["no_access", "not allowed"],
    ["error", "guard failed"],
  ])("%s: refused before the request is read", async (kind, message) => {
    state.guard = { kind };
    expect(await run("nonsense")).toEqual({ kind: "refused", message });
    expect(onRefused).not.toHaveBeenCalled();
  });

  it.each([
    ["signed_out", "/sign-in?next=%2Fleads"],
    ["needs_totp", "/sign-in/verify?next=%2Fleads"],
    ["inactive", "/auth/end?reason=inactive"],
    ["not_staff", "/auth/end?reason=not_staff"],
  ])("%s: sent to %s", async (kind, to) => {
    state.guard = { kind };
    await expect(run()).rejects.toThrow(`to ${to}`);
  });

  it("a request of another shape, or a session that has just gone: refused", async () => {
    expect(await run({ id: 1, more: true })).toEqual({ kind: "refused", message: "invalid" });
    state.token = null;
    expect(await run()).toEqual({ kind: "refused", message: "sign in again" });
    expect(onRefused.mock.calls.map(([, reason]) => reason)).toEqual(["invalid", "no_token"]);
  });

  it("nothing is sent by any refusal", async () => {
    state.guard = { kind: "no_access" };
    await run();
    state.guard = { kind: "allow" };
    await run({});
    expect(send).not.toHaveBeenCalled();
  });
});
