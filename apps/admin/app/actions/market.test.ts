// The market switcher's server action, called directly: a server action is a POST anyone can send,
// so it must run the full staff guard itself and keep only a market the database returns. Against
// the contract fake, with Next's cookie store and headers stood in for by a cookie jar that also
// records the options each cookie was set with.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fixtureAccounts, staffEmail } from "../../e2e/fake-stack/fixtures.mjs";
import { createFakeStack, type FakeStack } from "../../e2e/fake-stack/server.mjs";
import * as session from "../../e2e/fake-stack/session";
import { MARKET_COOKIE, MARKET_COOKIE_MAX_AGE } from "../../lib/shell/market-choice";

const next = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  options: new Map<string, unknown>(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...next.jar].map(([name, value]) => ({ name, value })),
    get: (name: string) => (next.jar.has(name) ? { name, value: next.jar.get(name) } : undefined),
    set: (name: string, value: string, options?: unknown) => {
      next.jar.set(name, value);
      next.options.set(name, options);
    },
    delete: (name: string) => void next.jar.delete(name),
  }),
  headers: async () => new Headers({ host: "admin.example.test" }),
}));

const { chooseMarket } = await import("./market");

const OPS = staffEmail("ops");
const opsId = fixtureAccounts().find((a) => a.email === OPS)!.id;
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
  next.options = new Map();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

function form(market: string | Blob | null): FormData {
  const data = new FormData();
  if (market !== null) data.set("market", market);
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

/** The three streams the logger writes to (info lines go to stdout). Spied on in beforeEach. */
// eslint-disable-next-line no-console -- reading back the structured log stream, not logging
const STREAMS = () => [console.log, console.warn, console.error];

/** The structured log lines the action wrote, by event name. */
function logged(event: string): unknown[] {
  return STREAMS()
    .flatMap((fn) => vi.mocked(fn).mock.calls.map((c) => JSON.parse(String(c[0])) as object))
    .filter((line) => (line as { event?: string }).event === event);
}

describe("chooseMarket refuses before keeping anything", () => {
  it("sends someone with no session to sign-in", async () => {
    expect(await redirectedTo(chooseMarket(form("QX")))).toBe("/sign-in");
    expect(next.jar.has(MARKET_COOKIE)).toBe(false);
  });

  it("sends a session at aal1 (password only) to the TOTP step", async () => {
    next.jar = await session.signIn(url, OPS, cookieName);
    expect(await redirectedTo(chooseMarket(form("QX")))).toBe("/sign-in/verify");
    expect(next.jar.has(MARKET_COOKIE)).toBe(false);
  });

  it("signs out someone whose access was switched off, even at aal2", async () => {
    next.jar = await session.signInWithTotp(url, OPS, cookieName);
    await session.control(url, "profile", { email: OPS, changes: { active: false } });
    expect(await redirectedTo(chooseMarket(form("QX")))).toBe("/auth/end?reason=inactive");
    expect(next.jar.has(MARKET_COOKIE)).toBe(false);
  });

  it("signs out a brand user, who isn't staff", async () => {
    next.jar = await session.signInWithTotp(url, "brand-user@brand.example.test", cookieName);
    expect(await redirectedTo(chooseMarket(form("QX")))).toBe("/auth/end?reason=not_staff");
    expect(next.jar.has(MARKET_COOKIE)).toBe(false);
  });

  it("keeps nothing when the database can't be read", async () => {
    next.jar = await session.signInWithTotp(url, OPS, cookieName);
    await session.control(url, "rest-down", { enabled: true });
    expect(await chooseMarket(form("QX"))).toBe(false);
    expect(next.jar.has(MARKET_COOKIE)).toBe(false);
  });
});

describe("chooseMarket, for active staff at aal2", () => {
  beforeEach(async () => {
    next.jar = await session.signInWithTotp(url, OPS, cookieName);
  });

  it.each([
    ["a lower-case code", form("qx"), "not_a_market"],
    ["a file instead of text", form(new Blob(["QX"])), "not_a_market"],
    ["no market at all", form(null), "not_a_market"],
    ["a code no brand sells in", form("QW"), "unknown_market"],
  ])("refuses %s, keeps nothing and logs why", async (_name, data, reason) => {
    expect(await chooseMarket(data)).toBe(false);
    expect(next.jar.has(MARKET_COOKIE)).toBe(false);
    expect(logged("market_choice_refused")).toEqual([expect.objectContaining({ reason })]);
  });

  it("refuses a market when the markets can't be read to check it", async () => {
    await session.control(url, "markets-down", { enabled: true });
    expect(await chooseMarket(form("QX"))).toBe(false);
    expect(next.jar.has(MARKET_COOKIE)).toBe(false);
    expect(logged("market_choice_refused")).toEqual([
      expect.objectContaining({ reason: "unchecked" }),
    ]);
  });

  it("keeps a market the database returns, for this person, in a locked-down cookie", async () => {
    expect(await chooseMarket(form("QX"))).toBe(true);
    expect(next.jar.get(MARKET_COOKIE)).toBe(`${opsId}.QX`);
    expect(next.options.get(MARKET_COOKIE)).toEqual({
      secure: true,
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: MARKET_COOKIE_MAX_AGE,
    });
    expect(logged("market_chosen")).toEqual([expect.objectContaining({ market: "QX" })]);
  });

  it("keeps All markets without reading the markets", async () => {
    await session.control(url, "markets-down", { enabled: true });
    expect(await chooseMarket(form("all"))).toBe(true);
    expect(next.jar.get(MARKET_COOKIE)).toBe(`${opsId}.all`);
  });

  it("never names the person in its logs", async () => {
    await chooseMarket(form("QX"));
    await chooseMarket(form("QW"));
    const lines = STREAMS().flatMap((fn) => vi.mocked(fn).mock.calls.map((c) => String(c[0])));
    for (const line of lines) {
      expect(line).not.toContain(opsId);
      expect(line).not.toContain(OPS);
    }
  });
});
