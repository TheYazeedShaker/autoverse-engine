// The guard, end to end over the wire: evaluateStaff() and evaluateForTotp() with the real Supabase
// SSR client, reading a cookie jar as a request does, against the contract fake (e2e/fake-stack).
// Tokens are real ES256 JWTs checked by getClaims() against the fake's signing keys; the area answer
// comes from staff_role_for, which the fake applies from A2's own role x area seed.
//
// ADR 0032's cases: every guarded route, and the guard itself, with an aal1 token, a missing aal,
// empty claims, an inactive profile, no profile, a brand user, and each of the ten roles against an
// allowed and a refused area.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ROLE_ORDER, staffEmail } from "../../e2e/fake-stack/fixtures.mjs";
import { mayAccess, readRoleMatrix } from "../../e2e/fake-stack/role-matrix.mjs";
import { createFakeStack, type FakeStack } from "../../e2e/fake-stack/server.mjs";
import * as session from "../../e2e/fake-stack/session";
import type { Logger } from "../log";
import { STAFF_ROUTES } from "../routes";
import { timedFetch } from "./config";
import { evaluateForTotp, evaluateStaff, type GuardResult } from "./staff";
import type { StaffAccess, StaffArea } from "./roles";

const COOKIE = "sb-fixture-auth-token";
const matrix = readRoleMatrix();
const byEmail = session.account;
const OPS = byEmail(staffEmail("ops"));
const SWITCHED_OFF = byEmail("switched-off@staff.example.test");
const NO_PROFILE = byEmail("no-profile@staff.example.test");
const BRAND_USER = byEmail("brand-user@brand.example.test");

let stack: FakeStack;
let url: string;

beforeAll(async () => {
  stack = createFakeStack();
  url = await stack.listen(0);
});
afterAll(() => stack.close());
beforeEach(() => control("reset"));

type Jar = session.Jar;
const control = (name: string, payload?: unknown) => session.control(url, name, payload);
const client = (jar: Jar, cookieName = COOKIE, base = url) =>
  session.sessionClient(base, jar, cookieName);
const jarWith = (token: string, cookieName = COOKIE) => session.jarWith(token, cookieName);
const signIn = (email: string) => session.signIn(url, email, COOKIE);
const signInWithTotp = (email: string) => session.signInWithTotp(url, email, COOKIE);

// ------------------------------------------------------------------ the guard, with its log
function capture(): { log: Logger; lines: string[] } {
  const lines: string[] = [];
  return {
    lines,
    log: (level, event, fields) => void lines.push(JSON.stringify({ level, event, ...fields })),
  };
}

async function guard(
  jar: Jar,
  area: StaffArea | null,
  access: StaffAccess = "r",
  cookieName = COOKIE,
  base = url,
) {
  const { log, lines } = capture();
  const result = await evaluateStaff(client(jar, cookieName, base), area, access, log);
  return { result, lines };
}

const routes = Object.entries(STAFF_ROUTES);

/** The first area this role may not open (read; or, for a role that reads everything, change). */
function refusedFor(role: string): { area: StaffArea; access: StaffAccess } {
  const read = matrix.areas.find((area) => !mayAccess(matrix, role, area, "r"));
  if (read) return { area: read as StaffArea, access: "r" };
  const write = matrix.areas.find((area) => !mayAccess(matrix, role, area, "w"));
  if (!write) throw new Error(`${role} may do everything: no refused area to test`);
  return { area: write as StaffArea, access: "w" };
}

/** An area other than the home page's that this role may open. */
function allowedFor(role: string): StaffArea {
  const area = matrix.areas.find((a) => a !== "overview" && mayAccess(matrix, role, a, "r"));
  if (!area) throw new Error(`${role} may open nothing but overview`);
  return area as StaffArea;
}

const kind = (r: GuardResult) => r.kind;

// ------------------------------------------------------------------ every guarded route
describe.each(routes)("the guarded route %s", (_name, route) => {
  it("refuses with no session: signed out", async () => {
    expect(kind((await guard(new Map(), route.area, route.access)).result)).toBe("signed_out");
  });

  it("refuses empty claims: signed out", async () => {
    const { result } = await guard(
      jarWith(stack.mintToken({ role: undefined })),
      route.area,
      route.access,
    );
    expect(kind(result)).toBe("signed_out");
  });

  it("refuses a token with an empty sub: signed out", async () => {
    const { result } = await guard(
      jarWith(stack.mintToken({ sub: "", aal: "aal2" })),
      route.area,
      route.access,
    );
    expect(kind(result)).toBe("signed_out");
  });

  it("refuses an aal1 token: the TOTP step, without reading the database", async () => {
    const before = stack.state.log.length;
    const { result } = await guard(
      jarWith(stack.mintToken({ sub: OPS.id, aal: "aal1" })),
      route.area,
      route.access,
    );
    expect(kind(result)).toBe("needs_totp");
    expect(stack.state.log.slice(before).some((r) => r.path.startsWith("/rest/v1/"))).toBe(false);
  });

  it("refuses a token with no aal claim: the TOTP step", async () => {
    const { result } = await guard(
      jarWith(stack.mintToken({ sub: OPS.id, role: "authenticated" })),
      route.area,
      route.access,
    );
    expect(kind(result)).toBe("needs_totp");
  });

  it("refuses a real password-only session: the TOTP step", async () => {
    const { result } = await guard(await signIn(OPS.email), route.area, route.access);
    expect(kind(result)).toBe("needs_totp");
  });

  it("refuses an expired token: signed out", async () => {
    const { result } = await guard(
      jarWith(stack.mintToken({ sub: OPS.id, aal: "aal2" }, -60)),
      route.area,
      route.access,
    );
    expect(kind(result)).toBe("signed_out");
  });

  it("refuses a token signed by another key: signed out", async () => {
    const other = createFakeStack();
    const { result } = await guard(
      jarWith(other.mintToken({ sub: OPS.id, aal: "aal2" })),
      route.area,
      route.access,
    );
    expect(kind(result)).toBe("signed_out");
  });

  it("refuses an inactive profile at aal2: inactive", async () => {
    const { result } = await guard(
      jarWith(stack.mintToken({ sub: SWITCHED_OFF.id, aal: "aal2" })),
      route.area,
      route.access,
    );
    expect(kind(result)).toBe("inactive");
  });

  it("refuses someone with no profile at aal2: not staff", async () => {
    const { result } = await guard(
      jarWith(stack.mintToken({ sub: NO_PROFILE.id, aal: "aal2" })),
      route.area,
      route.access,
    );
    expect(kind(result)).toBe("not_staff");
  });

  it("refuses a brand user at aal2: not staff", async () => {
    const { result } = await guard(
      jarWith(stack.mintToken({ sub: BRAND_USER.id, aal: "aal2" })),
      route.area,
      route.access,
    );
    expect(kind(result)).toBe("not_staff");
  });

  it("lets in active staff whose role may open it", async () => {
    // The first role the table lets open the route (not every area is ops's: Finance, Staff, …).
    const role = ROLE_ORDER.find(
      (r) => route.area === null || mayAccess(matrix, r, route.area, route.access),
    );
    if (!role) throw new Error(`no role may open ${route.path}`);
    const member = byEmail(staffEmail(role));
    const { result } = await guard(await signInWithTotp(member.email), route.area, route.access);
    expect(result).toEqual({
      kind: "allow",
      staff: { userId: member.id, role, name: `Fixture ${role.replace("_", " ")}` },
    });
  });

  it("is 'error', never allow, when the database reads fail", async () => {
    const jar = await signInWithTotp(OPS.email);
    await control("rest-down", { enabled: true });
    const { result, lines } = await guard(jar, route.area, route.access);
    expect(result).toEqual({ kind: "error", reason: "profile_lookup_failed" });
    expect(lines.some((l) => l.includes('"level":"error"'))).toBe(true);
  });
});

// ------------------------------------------------------------------ each role
describe.each(ROLE_ORDER)("the role %s", (role) => {
  let jar: Jar;
  beforeEach(async () => {
    jar = await signInWithTotp(staffEmail(role));
  });

  it("opens the home page, named and with its role", async () => {
    const { result } = await guard(jar, STAFF_ROUTES.home.area, STAFF_ROUTES.home.access);
    expect(result).toEqual({
      kind: "allow",
      staff: {
        userId: byEmail(staffEmail(role)).id,
        role,
        name: `Fixture ${role.replace("_", " ")}`,
      },
    });
  });

  it("opens an area its row in the table allows", async () => {
    const area = allowedFor(role);
    expect(kind((await guard(jar, area, "r")).result)).toBe("allow");
  });

  it("is refused an area its row in the table doesn't allow", async () => {
    const { area, access } = refusedFor(role);
    const { result, lines } = await guard(jar, area, access);
    expect(kind(result)).toBe("no_access");
    expect(lines).toEqual([expect.stringContaining('"event":"staff_guard_refused"')]);
  });

  it("gets /system exactly as the table says", async () => {
    const expected = mayAccess(matrix, role, "system", "r") ? "allow" : "no_access";
    expect(
      kind((await guard(jar, STAFF_ROUTES.system.area, STAFF_ROUTES.system.access)).result),
    ).toBe(expected);
  });

  it("opens its own pages (no area)", async () => {
    expect(kind((await guard(jar, null)).result)).toBe("allow");
  });
});

it("has a read-only role that /system refuses, for the end-to-end refused-area test", () => {
  expect(mayAccess(matrix, "read_only", "system", "r")).toBe(false);
  expect(mayAccess(matrix, "read_only", "overview", "r")).toBe(true);
});

// ------------------------------------------------------------------ mid-session changes
describe("a change while signed in", () => {
  it("signs out someone whose access is switched off, on their next request", async () => {
    const jar = await signInWithTotp(OPS.email);
    expect(kind((await guard(jar, "overview")).result)).toBe("allow");
    await control("profile", { email: OPS.email, changes: { active: false } });
    expect(kind((await guard(jar, "overview")).result)).toBe("inactive");
  });

  it("follows a role change on the next request", async () => {
    const jar = await signInWithTotp(OPS.email);
    expect(kind((await guard(jar, "system")).result)).toBe("allow");
    await control("profile", { email: OPS.email, changes: { platform_role: "read_only" } });
    expect(kind((await guard(jar, "system")).result)).toBe("no_access");
  });
});

// ------------------------------------------------------------------ the TOTP step's own check
describe("evaluateForTotp", () => {
  const atTotp = async (jar: Jar) => kind(await evaluateForTotp(client(jar), capture().log));

  it("sends active staff at aal1 to the TOTP step", async () => {
    expect(await atTotp(await signIn(OPS.email))).toBe("needs_totp");
  });
  it("lets staff already at aal2 through", async () => {
    expect(await atTotp(await signInWithTotp(OPS.email))).toBe("allow");
  });
  it("signs out an inactive person before any code is asked for", async () => {
    expect(await atTotp(await signIn(SWITCHED_OFF.email))).toBe("inactive");
  });
  it("signs out someone with no profile before any code is asked for", async () => {
    expect(await atTotp(await signIn(NO_PROFILE.email))).toBe("not_staff");
  });
  it("signs out a brand user before any code is asked for", async () => {
    expect(await atTotp(await signIn(BRAND_USER.email))).toBe("not_staff");
  });
  it("is signed out with no session or empty claims", async () => {
    expect(await atTotp(new Map())).toBe("signed_out");
    expect(await atTotp(jarWith(stack.mintToken({ role: undefined })))).toBe("signed_out");
  });
});

// ------------------------------------------------------------------ failures and logs
describe("the guard's failures", () => {
  it("is 'error' (not signed out) when the signing keys can't be fetched", async () => {
    // A token the cached keys don't cover, from an address where nothing listens.
    const down = createFakeStack();
    const downUrl = await down.listen(0);
    const token = down.mintToken({ sub: OPS.id, aal: "aal2" });
    await down.close();
    const { result } = await guard(
      jarWith(token, "sb-down-auth-token"),
      "overview",
      "r",
      "sb-down-auth-token",
      downUrl,
    );
    expect(result).toEqual({ kind: "error", reason: "claims_unreachable" });
  });

  it("never logs a token, an email or a user id", async () => {
    const jar = await signInWithTotp(staffEmail("read_only"));
    const { lines } = await guard(jar, "system");
    const all = lines.join("\n");
    expect(lines.length).toBeGreaterThan(0);
    const readOnly = byEmail(staffEmail("read_only"));
    expect(all).not.toContain(readOnly.id);
    expect(all).not.toContain(readOnly.email);
    expect(all).not.toMatch(/eyJ[\w-]+\./);
  });
});

// ------------------------------------------------------------------ a stack that never answers
describe("the guard against a stack that never answers", () => {
  // The admin's own deadline (timedFetch), shortened so the test is quick.
  const slow = (jar: Jar) => session.sessionClient(url, jar, COOKIE, timedFetch(300));

  it("gives up at the deadline with 'error', never allowing", async () => {
    const jar = await signInWithTotp(OPS.email);
    await control("hang", { enabled: true });
    const started = Date.now();
    const { log } = capture();
    const result = await evaluateStaff(slow(jar), "overview", "r", log);
    expect(result.kind).toBe("error");
    expect(Date.now() - started).toBeLessThan(3_000);
  });

  it("does the same at the TOTP step", async () => {
    const jar = await signIn(OPS.email);
    await control("hang", { enabled: true });
    const { log } = capture();
    expect((await evaluateForTotp(slow(jar), log)).kind).toBe("error");
  });
});
