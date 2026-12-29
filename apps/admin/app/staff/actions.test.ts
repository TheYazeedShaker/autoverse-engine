// The Users page's server action, called directly (it is a POST anyone can send), against the
// contract fake with staff-admin's own handler behind it: who is refused and where, that nothing is
// called before the checks pass, what each answer becomes, the audit rows, and that no email or name
// reaches a log.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fixtureAccounts, staffEmail } from "../../e2e/fake-stack/fixtures.mjs";
import { createFakeStack, type FakeStack } from "../../e2e/fake-stack/server.mjs";
import * as session from "../../e2e/fake-stack/session";
import { failureCopy } from "./copy";

const next = vi.hoisted(() => ({ jar: new Map<string, string>(), flag: true }));
const revalidatePath = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...next.jar].map(([name, value]) => ({ name, value })),
    get: (name: string) => (next.jar.has(name) ? { name, value: next.jar.get(name) } : undefined),
    set: (name: string, value: string) => void next.jar.set(name, value),
    delete: (name: string) => void next.jar.delete(name),
  }),
  headers: async () => new Headers({ host: "admin.example.test" }),
}));
vi.mock("../../lib/flags", async (original) => ({
  ...(await original<typeof import("../../lib/flags")>()),
  isFlagEnabled: async (flag: string) => flag === "admin_users" && next.flag,
}));

const { runStaffAction } = await import("./actions");
const { readUsers } = await import("./read-users");
const { asSentence, callStaffAdmin, staffAdminReady } = await import("./staff-admin");

const OWNER = staffEmail("superadmin");
const SALES = staffEmail("sales");
const INVITED = "invited@staff.example.test";
const NEW_EMAIL = "new.person@example.test";
const idOf = (email: string) => fixtureAccounts().find((a) => a.email === email)!.id;
const on = (action: string, email: string) => ({ action, input: { user_id: idOf(email) } });
const invite = {
  action: "invite",
  input: { email: NEW_EMAIL, role: "sales", display_name: "New Person" },
};

let stack: FakeStack;
let url: string;
let cookieName: string;
const saved = { ...process.env };
const signedIn = async (email: string) => {
  next.jar = await session.signInWithTotp(url, email, cookieName);
};
const calledFunction = () =>
  stack.state.log.some((r) => r.path === "/functions/v1/staff-admin" && r.method === "POST");
const actions = () => stack.state.audit.map((r) => r.action);

beforeAll(async () => {
  stack = createFakeStack();
  url = await stack.listen(0);
  cookieName = session.defaultCookieName(url);
  process.env.SUPABASE_URL = url;
  process.env.SUPABASE_ANON_KEY = session.ANON_KEY;
});
afterAll(async () => {
  process.env = saved;
  await stack.close();
});
beforeEach(async () => {
  await session.control(url, "reset");
  next.jar = new Map();
  next.flag = true;
  revalidatePath.mockClear();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

/** Where a redirect() inside the action sends the browser (Next throws it as NEXT_REDIRECT). */
async function redirectedTo(run: Promise<unknown>): Promise<string> {
  try {
    await run;
  } catch (err) {
    const digest = (err as { digest?: unknown }).digest;
    if (typeof digest === "string" && digest.startsWith("NEXT_REDIRECT"))
      return digest.split(";")[2] ?? "";
    throw err;
  }
  throw new Error("the action did not redirect");
}

/** The three streams the logger writes to (info lines go to stdout). Spied on in beforeEach. */
// eslint-disable-next-line no-console -- reading back the structured log stream, not logging
const STREAMS = () => [console.log, console.warn, console.error];
const logLines = () => STREAMS().flatMap((fn) => vi.mocked(fn).mock.calls.map((c) => String(c[0])));

describe("refused before staff-admin is called", () => {
  it("the flag is off: refused, whoever asks", async () => {
    await signedIn(OWNER);
    next.flag = false;
    expect(await runStaffAction(on("switch_off", SALES))).toEqual({
      kind: "refused",
      message: failureCopy.pageOff,
    });
    expect(calledFunction()).toBe(false);
  });

  it("no session: to sign-in, and back to the page", async () => {
    expect(await redirectedTo(runStaffAction(invite))).toBe("/sign-in?next=%2Fstaff");
    expect(calledFunction()).toBe(false);
  });

  it("a session at aal1: to the two-step screen", async () => {
    next.jar = await session.signIn(url, OWNER, cookieName);
    expect(await redirectedTo(runStaffAction(on("switch_off", SALES)))).toBe(
      "/sign-in/verify?next=%2Fstaff",
    );
    expect(calledFunction()).toBe(false);
  });

  it("an owner who was switched off meanwhile: signed out", async () => {
    await signedIn(OWNER);
    await session.control(url, "profile", { email: OWNER, changes: { active: false } });
    expect(await redirectedTo(runStaffAction(invite))).toBe("/auth/end?reason=inactive");
    expect(calledFunction()).toBe(false);
  });

  it.each(["hr", "ops", "sales", "finance", "artist", "tech", "advisor", "marketing", "read_only"])(
    "%s: not an owner",
    async (role) => {
      await signedIn(staffEmail(role));
      expect(await runStaffAction(on("switch_off", INVITED))).toEqual({
        kind: "refused",
        message: failureCopy.notAllowed,
      });
      expect(calledFunction()).toBe(false);
    },
  );

  it("the database can't be read: refused", async () => {
    await signedIn(OWNER);
    await session.control(url, "rest-down", { enabled: true });
    expect(await runStaffAction(invite)).toEqual({
      kind: "refused",
      message: failureCopy.guardFailed,
    });
    expect(calledFunction()).toBe(false);
  });

  it.each([
    ["nothing", undefined],
    ["an unknown action", { action: "sign_out", input: { user_id: idOf(SALES) } }],
    ["an id that isn't one", { action: "switch_off", input: { user_id: "x" } }],
    ["an extra key", { action: "switch_off", input: { user_id: idOf(SALES), role: "superadmin" } }],
    ["a role that doesn't exist", { ...invite, input: { ...invite.input, role: "owner" } }],
    ["no name", { action: "invite", input: { email: NEW_EMAIL, role: "sales" } }],
  ])("%s: invalid", async (_name, input) => {
    await signedIn(OWNER);
    expect(await runStaffAction(input)).toEqual({ kind: "refused", message: failureCopy.invalid });
    expect(calledFunction()).toBe(false);
  });
});

describe("what an owner can do, each with its audit row", () => {
  beforeEach(() => signedIn(OWNER));

  it("invites a person, who then has the role and shows in the list", async () => {
    expect(await runStaffAction(invite)).toEqual({ kind: "done" });
    expect(stack.state.mailbox).toEqual([expect.objectContaining({ email: NEW_EMAIL })]);
    expect(stack.state.audit).toEqual([
      expect.objectContaining({ actor_id: idOf(OWNER), action: "staff_admin.invite" }),
    ]);
    expect(revalidatePath).toHaveBeenCalledWith("/staff");
    const users = await readUsers(
      session.sessionClient(url, next.jar, cookieName),
      idOf(OWNER),
      () => {},
    );
    expect(users?.users).toContainEqual(
      expect.objectContaining({
        name: "New Person",
        role: "sales",
        account: { email: NEW_EMAIL, lastActive: null, pending: true },
      }),
    );
  });

  it("switches someone off and on again", async () => {
    expect(await runStaffAction(on("switch_off", SALES))).toEqual({ kind: "done" });
    expect(await runStaffAction(on("switch_on", SALES))).toEqual({ kind: "done" });
    expect(actions()).toEqual(["staff_admin.switch_off", "staff_admin.switch_on"]);
  });

  it("changes someone's role, once, with the audit row", async () => {
    const change = { action: "change_role", input: { user_id: idOf(SALES), role: "finance" } };
    expect(await runStaffAction(change)).toEqual({ kind: "done" });
    expect(actions()).toEqual(["staff_admin.change_role"]);
    expect(await runStaffAction(change)).toEqual({
      kind: "refused",
      message: "This person already has this role.",
    });
    expect(await runStaffAction({ ...change, input: { user_id: idOf(SALES) } })).toEqual({
      kind: "refused",
      message: failureCopy.invalid,
    });
  });

  it("refuses your own role: the last owner by that reason, else as your own account", async () => {
    const mine = { action: "change_role", input: { user_id: idOf(OWNER), role: "ops" } };
    expect(await runStaffAction(mine)).toMatchObject({ kind: "refused" });
    expect(actions()).toEqual([]);
  });

  it("resends a pending invite", async () => {
    expect(await runStaffAction(on("resend", INVITED))).toEqual({ kind: "done" });
    expect(stack.state.mailbox).toEqual([expect.objectContaining({ email: INVITED })]);
    expect(actions()).toEqual(["staff_admin.resend"]);
  });

  it("resets two-step sign-in and signs the person out", async () => {
    expect(await runStaffAction(on("reset_totp", SALES))).toEqual({ kind: "done" });
    expect(actions()).toEqual(["staff_admin.reset_totp", "staff_admin.sign_out"]);
  });

  it("joins the admin's log to the audit trail by one id", async () => {
    await runStaffAction(on("switch_off", SALES));
    const line = logLines()
      .map((l) => JSON.parse(l))
      .find((l) => l.event === "staff_admin_call");
    expect(line).toMatchObject({ action: "switch_off", outcome: "done", status: 200 });
    expect(stack.state.functionLog.at(-1)).toMatchObject({ trace_id: line.audit_trace_id });
  });

  it("never logs an email, a name, an id or a token", async () => {
    await runStaffAction(invite);
    await runStaffAction(on("resend", SALES));
    await runStaffAction({ ...invite, input: { ...invite.input, role: "nobody" } });
    const lines = logLines();
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      for (const secret of [NEW_EMAIL, "New Person", idOf(SALES), idOf(OWNER), "eyJ"])
        expect(line).not.toContain(secret);
    }
  });
});

describe("what the function refuses", () => {
  beforeEach(() => signedIn(OWNER));

  it.each(["switch_off", "switch_on", "reset_totp", "resend"])(
    "%s on yourself: nobody locks themself out",
    async (action) => {
      expect(await runStaffAction(on(action, OWNER))).toEqual({
        kind: "refused",
        message: "You can't do this to your own account.",
      });
      expect(stack.state.audit).toEqual([]);
    },
  );

  it("a resend to someone who has signed in", async () => {
    expect(await runStaffAction(on("resend", SALES))).toEqual({
      kind: "refused",
      message: "This person has already accepted the invite and signed in.",
    });
  });

  it("an invite to an email with an account, and a brand user", async () => {
    const taken = { ...invite, input: { ...invite.input, email: SALES } };
    expect(await runStaffAction(taken)).toMatchObject({
      kind: "refused",
      message: expect.stringContaining("already has an account"),
    });
    expect(await runStaffAction(on("switch_off", "brand-user@brand.example.test"))).toEqual({
      kind: "refused",
      message: "No such staff member.",
    });
  });

  it("says the last-owner refusal in plain words", () => {
    expect(
      asSentence(
        "this is the last active owner (superadmin): switch someone else on as owner first",
      ),
    ).toBe("This is the last active owner: switch someone else on as owner first.");
  });
});

describe("when staff-admin isn't there, or its answer is lost", () => {
  beforeEach(() => signedIn(OWNER));

  it.each(["missing", "unconfigured"])("%s: not switched on yet, nothing changed", async (mode) => {
    await session.control(url, "staff-admin", { mode });
    expect(await runStaffAction(on("switch_off", SALES))).toEqual({
      kind: "refused",
      message: failureCopy.notReady,
    });
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(await staffAdminReady({ url, anonKey: session.ANON_KEY }, () => {})).toBe(false);
  });

  it("deployed: ready, and asking changes nothing", async () => {
    expect(await staffAdminReady({ url, anonKey: session.ANON_KEY }, () => {})).toBe(true);
    expect(stack.state.audit).toEqual([]);
  });

  it.each(["lost", "odd"])("%s: never said to be done, never tried twice", async (mode) => {
    await session.control(url, "staff-admin", { mode });
    expect(await runStaffAction(on("switch_off", SALES))).toEqual({
      kind: "unconfirmed",
      message: failureCopy.unconfirmed,
    });
    expect(stack.state.log.filter((r) => r.path === "/functions/v1/staff-admin")).toHaveLength(1);
    // The list is read again: with "lost", the person really is off.
    expect(revalidatePath).toHaveBeenCalledWith("/staff");
  });

  it("too slow: unconfirmed", async () => {
    const config = { url: "http://127.0.0.1:9", anonKey: session.ANON_KEY };
    const request = { action: "switch_off", input: { user_id: idOf(SALES) } } as const;
    expect(await callStaffAdmin(config, "token", request, () => {}, 50)).toMatchObject({
      kind: "unconfirmed",
    });
  });

  it.each([
    ["aal1", 403, "not allowed: two-step sign-in (aal2) is required", failureCopy.twoStepAgain],
    [
      "expired",
      401,
      "Your sign-in has expired or is not valid. Sign in again.",
      failureCopy.signInAgain,
    ],
  ])("the session is %s by the time the function reads it", async (_n, status, error, message) => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ error, trace_id: "trace-0001" }, { status }));
    const request = { action: "switch_off", input: { user_id: idOf(SALES) } } as const;
    expect(
      await callStaffAdmin({ url, anonKey: session.ANON_KEY }, "token", request, () => {}),
    ).toEqual({ kind: "refused", message });
    spy.mockRestore();
  });
});

describe("the staff list", () => {
  const list = async (email: string) => {
    await signedIn(email);
    return await readUsers(session.sessionClient(url, next.jar, cookieName), idOf(email), () => {});
  };

  it("an owner and HR read every staff profile, and no brand user", async () => {
    for (const role of ["superadmin", "hr"]) {
      const users = (await list(staffEmail(role)))?.users;
      const staff = fixtureAccounts().filter((a) => a.profile?.platform_role);
      expect(users?.map((u) => u.id).sort()).toEqual(staff.map((a) => a.id).sort());
      expect(users?.[0]).toMatchObject({ you: true });
    }
  });

  it("tells a person with no name apart by their id", async () => {
    const users = (await list(OWNER))?.users;
    expect(users?.find((u) => u.id === idOf(INVITED))).toMatchObject({
      name: null,
      shortId: idOf(INVITED).slice(-8),
    });
  });

  it("has each person's email, last activity and invite", async () => {
    const got = await list(OWNER);
    expect(got?.accounts).toBe("ok");
    const of = (email: string) => got?.users.find((u) => u.id === idOf(email))?.account;
    expect(of(INVITED)).toEqual({ email: INVITED, lastActive: null, pending: true });
    expect(of(SALES)).toMatchObject({ email: SALES, pending: false });
    expect(of(SALES)?.lastActive).toMatch(/ago$/);
  });

  it.each([
    ["missing", "missing"],
    ["down", "failed"],
  ])("still stands when the accounts are %s", async (mode, accounts) => {
    await session.control(url, "staff-reads", { mode });
    const got = await list(OWNER);
    expect(got?.accounts).toBe(accounts);
    expect(got?.users.length).toBeGreaterThan(5);
    expect(got?.users.every((u) => u.account === null)).toBe(true);
  });

  it("is null when it can't be read", async () => {
    await signedIn(OWNER);
    await session.control(url, "rest-down", { enabled: true });
    const client = session.sessionClient(url, next.jar, cookieName);
    expect(await readUsers(client, idOf(OWNER), () => {})).toBeNull();
  });
});
