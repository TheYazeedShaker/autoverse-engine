// The set-password server action, called directly: a server action is a POST anyone can send, so
// it must run the full guard itself, whatever the page did. Against the contract fake, with Next's
// cookie store and headers stood in for by a cookie jar.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { staffEmail } from "../../e2e/fake-stack/fixtures.mjs";
import { createFakeStack, type FakeStack } from "../../e2e/fake-stack/server.mjs";
import * as session from "../../e2e/fake-stack/session";
import { setPasswordCopy as copy } from "../../lib/copy";

const next = vi.hoisted(() => ({ jar: new Map<string, string>() }));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...next.jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => void next.jar.set(name, value),
    delete: (name: string) => void next.jar.delete(name),
  }),
  headers: async () => new Headers({ host: "admin.example.test" }),
}));

const { setPassword } = await import("./actions");

const OPS = staffEmail("ops");
const START = { error: null, saved: false };
let stack: FakeStack;
let url: string;
let cookieName: string;
const saved = { ...process.env };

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
});

function form(fields: Record<string, string | Blob>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

/** Where a redirect() inside the action sends the browser (Next throws it as NEXT_REDIRECT). */
async function redirectedTo(run: Promise<unknown>): Promise<string> {
  try {
    await run;
  } catch (err) {
    const digest = (err as { digest?: unknown }).digest;
    if (typeof digest === "string" && digest.startsWith("NEXT_REDIRECT")) {
      return digest.split(";")[2] ?? "";
    }
    throw err;
  }
  throw new Error("the action did not redirect");
}

const GOOD = "a-long-enough-new-password";

describe("setPassword refuses before touching the password", () => {
  it("sends someone with no session to sign-in", async () => {
    expect(await redirectedTo(setPassword(START, form({ password: GOOD, confirm: GOOD })))).toBe(
      "/sign-in?next=%2Fset-password",
    );
  });

  it("sends a session at aal1 (password only) to the TOTP step", async () => {
    next.jar = await session.signIn(url, OPS, cookieName);
    expect(await redirectedTo(setPassword(START, form({ password: GOOD, confirm: GOOD })))).toBe(
      "/sign-in/verify?next=%2Fset-password",
    );
  });

  it("signs out someone whose access was switched off, even at aal2", async () => {
    next.jar = await session.signInWithTotp(url, OPS, cookieName);
    await session.control(url, "profile", { email: OPS, changes: { active: false } });
    expect(await redirectedTo(setPassword(START, form({ password: GOOD, confirm: GOOD })))).toBe(
      "/auth/end?reason=inactive",
    );
  });

  it("fails closed when the database can't be read", async () => {
    next.jar = await session.signInWithTotp(url, OPS, cookieName);
    await session.control(url, "rest-down", { enabled: true });
    expect(await setPassword(START, form({ password: GOOD, confirm: GOOD }))).toEqual({
      error: copy.failed,
      saved: false,
    });
  });

  it("never calls Auth's password change for any of these", async () => {
    await redirectedTo(setPassword(START, form({ password: GOOD, confirm: GOOD })));
    next.jar = await session.signIn(url, OPS, cookieName);
    await redirectedTo(setPassword(START, form({ password: GOOD, confirm: GOOD })));
    expect(stack.state.log.filter((r) => r.method === "PUT" && r.path === "/auth/v1/user")).toEqual(
      [],
    );
  });
});

describe("setPassword, for active staff at aal2", () => {
  beforeEach(async () => {
    next.jar = await session.signInWithTotp(url, OPS, cookieName);
  });

  it.each([
    [
      "a file instead of text",
      form({ password: new Blob(["x".repeat(20)]), confirm: GOOD }),
      copy.failed,
    ],
    ["a missing field", form({ password: GOOD }), copy.failed],
    [
      "a password under twelve characters",
      form({ password: "short", confirm: "short" }),
      copy.tooShort,
    ],
    [
      "a password over 72 characters",
      form({ password: "x".repeat(73), confirm: "x".repeat(73) }),
      copy.tooLong,
    ],
    ["two passwords that differ", form({ password: GOOD, confirm: `${GOOD}!` }), copy.mismatch],
  ])("refuses %s with its sentence", async (_name, data, sentence) => {
    expect(await setPassword(START, data)).toEqual({ error: sentence, saved: false });
  });

  it("saves the password on the person's own account", async () => {
    expect(await setPassword(START, form({ password: GOOD, confirm: GOOD }))).toEqual({
      error: null,
      saved: true,
    });
  });
});
