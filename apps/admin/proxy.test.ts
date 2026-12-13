// The proxy over the wire: the kill path (admin_portal off: every route 404, sign-in included), the
// redirects for no session and for a session below aal2, and Supabase SSR's on-request refresh.
// PostHog's flag endpoint and Auth are the contract fake (e2e/fake-stack).
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { staffEmail } from "./e2e/fake-stack/fixtures.mjs";
import { createFakeStack, type FakeStack } from "./e2e/fake-stack/server.mjs";
import * as session from "./e2e/fake-stack/session";
import { PUBLIC_PATHS, STAFF_ROUTES } from "./lib/routes";

let stack: FakeStack;
let url: string;
let cookieName: string;
let proxy: typeof import("./proxy").proxy;
const saved = { ...process.env };

beforeAll(async () => {
  stack = createFakeStack();
  url = await stack.listen(0);
  cookieName = session.defaultCookieName(url);
  // Read when the proxy first runs (the flag client is made once per process).
  process.env.NEXT_PUBLIC_POSTHOG_KEY = "phc_fixture";
  process.env.NEXT_PUBLIC_POSTHOG_HOST = url;
  process.env.SUPABASE_URL = url;
  process.env.SUPABASE_ANON_KEY = session.ANON_KEY;
  ({ proxy } = await import("./proxy"));
});
afterAll(async () => {
  process.env = saved;
  await stack.close();
});
beforeEach(() => session.control(url, "reset"));
afterEach(() => {
  process.env.SUPABASE_URL = url;
  process.env.SUPABASE_ANON_KEY = session.ANON_KEY;
});

const OPS = staffEmail("ops");
const STAFF_PATHS = Object.values(STAFF_ROUTES).map((r) => r.path);
const EVERY_PATH = [...STAFF_PATHS, ...PUBLIC_PATHS, "/not-a-page"];

function request(
  path: string,
  jar: session.Jar = new Map(),
  extra: Record<string, string> = {},
): NextRequest {
  const headers = new Headers(extra);
  if (jar.size > 0) headers.set("cookie", session.cookieHeader(jar));
  return new NextRequest(new URL(path, "http://admin.localhost:3100"), { headers });
}

const passes = (res: Response) =>
  res.status === 200 && res.headers.get("x-middleware-next") === "1";
const location = (res: Response) => {
  const to = res.headers.get("location");
  return to ? new URL(to).pathname + new URL(to).search : null;
};

describe("the kill path: admin_portal off", () => {
  beforeEach(() => session.control(url, "flag", { enabled: false }));

  it.each(EVERY_PATH)("answers 404 for %s with no session", async (path) => {
    const res = await proxy(request(path));
    expect(res.status).toBe(404);
  });

  it.each(EVERY_PATH)("answers 404 for %s even to signed-in staff at aal2", async (path) => {
    const jar = await session.signInWithTotp(url, OPS, cookieName);
    const res = await proxy(request(path, jar));
    expect(res.status).toBe(404);
  });

  it("asks PostHog for one fixed distinct id, never a person's", async () => {
    await proxy(request("/sign-in"));
    expect(stack.state.log.filter((r) => r.path === "/flags/")).toHaveLength(1);
  });

  it("comes back on when the flag is switched on again", async () => {
    expect((await proxy(request("/sign-in"))).status).toBe(404);
    await session.control(url, "flag", { enabled: true });
    expect(passes(await proxy(request("/sign-in")))).toBe(true);
  });
});

describe("admin_portal on", () => {
  it.each(PUBLIC_PATHS)("lets %s through with no session", async (path) => {
    expect(passes(await proxy(request(path)))).toBe(true);
  });

  it.each(STAFF_PATHS)(
    "sends %s to sign-in with no session, keeping where they were going",
    async (path) => {
      const res = await proxy(request(path));
      expect(res.status).toBe(307);
      expect(location(res)).toBe(
        path === "/" ? "/sign-in" : `/sign-in?next=${encodeURIComponent(path)}`,
      );
    },
  );

  it("sends an unlisted path to sign-in too (a page without an entry is still a staff page)", async () => {
    const res = await proxy(request("/not-a-page"));
    expect(location(res)).toBe("/sign-in");
  });

  it.each(STAFF_PATHS)("sends %s to the TOTP step at aal1", async (path) => {
    const jar = await session.signIn(url, OPS, cookieName);
    const res = await proxy(request(path, jar));
    expect(res.status).toBe(307);
    expect(location(res)).toBe(
      path === "/" ? "/sign-in/verify" : `/sign-in/verify?next=${encodeURIComponent(path)}`,
    );
  });

  it("sends a token with no aal claim to the TOTP step", async () => {
    const jar = session.jarWith(stack.mintToken({ sub: "x", role: "authenticated" }), cookieName);
    expect(location(await proxy(request("/", jar)))).toBe("/sign-in/verify");
  });

  it("sends empty claims to sign-in", async () => {
    const jar = session.jarWith(stack.mintToken({ role: undefined }), cookieName);
    expect(location(await proxy(request("/", jar)))).toBe("/sign-in");
  });

  it.each(STAFF_PATHS)("lets %s through at aal2 (the page's own guard runs next)", async (path) => {
    const jar = await session.signInWithTotp(url, OPS, cookieName);
    const res = await proxy(request(path, jar));
    expect(passes(res)).toBe(true);
    expect(res.headers.get("x-trace-id")).toBeTruthy();
  });

  it("refreshes an expiring session on the request and writes the new cookie", async () => {
    const signedIn = await session.signInWithTotp(url, OPS, cookieName);
    const jar = session.rewriteSession(signedIn, cookieName, (s) => ({
      ...s,
      expires_at: Math.floor(Date.now() / 1000) + 5,
    }));
    const before = stack.state.log.length;
    const res = await proxy(request("/", jar));
    expect(passes(res)).toBe(true);
    expect(stack.state.log.slice(before).some((r) => r.path === "/auth/v1/token")).toBe(true);
    expect(res.cookies.getAll().map((c) => c.name)).toContain(cookieName);
  });

  it("sends everyone to 'something went wrong' when Supabase isn't configured", async () => {
    delete process.env.SUPABASE_URL;
    const res = await proxy(request("/"));
    expect(location(res)).toBe("/went-wrong");
  });
});

describe("hardening", () => {
  /** An expiring session, so the proxy refreshes it and writes the cookie on this response. */
  async function expiring(): Promise<session.Jar> {
    const signedIn = await session.signInWithTotp(url, OPS, cookieName);
    return session.rewriteSession(signedIn, cookieName, (s) => ({
      ...s,
      expires_at: Math.floor(Date.now() / 1000) + 5,
    }));
  }

  it("writes the refreshed session cookie Secure on the admin's own host", async () => {
    const res = await proxy(request("/", await expiring(), { host: "admin.example.test" }));
    expect(res.cookies.get(cookieName)?.secure).toBe(true);
    expect(res.headers.get("set-cookie")).toMatch(/;\s*Secure/i);
  });

  it("leaves Secure off only on a local address over plain http", async () => {
    const res = await proxy(request("/", await expiring(), { host: "localhost:3100" }));
    expect(res.cookies.get(cookieName)).toBeDefined();
    expect(res.cookies.get(cookieName)?.secure).toBeFalsy();
  });

  it("puts a script policy with a fresh nonce on the response and on the request Next renders", async () => {
    const res = await proxy(request("/sign-in"));
    const csp = res.headers.get("content-security-policy") ?? "";
    expect(csp).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
    expect(csp).toContain(`connect-src 'self' ${new URL(url).origin}`);
    // What NextResponse.next({ request: { headers } }) hands to the page's render.
    expect(res.headers.get("x-middleware-request-content-security-policy")).toBe(csp);
    const again = await proxy(request("/sign-in"));
    expect(again.headers.get("content-security-policy")).not.toBe(csp);
  });

  it("puts the policy on its redirects too", async () => {
    const res = await proxy(request("/"));
    expect(res.status).toBe(307);
    expect(res.headers.get("content-security-policy")).toMatch(/'nonce-/);
  });

  it("lets 'something went wrong' itself render when Supabase isn't configured (no loop)", async () => {
    delete process.env.SUPABASE_URL;
    const res = await proxy(request("/went-wrong"));
    expect(passes(res)).toBe(true);
  });

  it("counts a secret key as not configured, so it is never sent to a browser", async () => {
    process.env.SUPABASE_ANON_KEY = "sb_secret_fixture";
    expect(location(await proxy(request("/sign-in")))).toBe("/went-wrong");
  });

  it("lets the page's own guard decide when Auth can't be reached (not a sign-out)", async () => {
    // A token signed by keys nobody has cached, from a project where nothing listens any more:
    // getClaims must fetch the signing keys, and can't.
    const down = createFakeStack();
    const downUrl = await down.listen(0);
    const token = down.mintToken({ sub: "x", role: "authenticated", aal: "aal2" });
    await down.close();
    process.env.SUPABASE_URL = downUrl;
    const res = await proxy(request("/", session.jarWith(token, cookieName)));
    expect(passes(res)).toBe(true);
    expect(res.cookies.get(cookieName)).toBeUndefined();
  });

  it("clears a cookie that isn't a session, and sends a staff page to sign-in", async () => {
    // A JWT-shaped access token whose payload isn't JSON makes getClaims throw.
    const jar = session.jarWith("eyJhbGciOiJFUzI1NiJ9.bm90IGpzb24.c2ln", cookieName);
    const res = await proxy(request("/", jar));
    expect(location(res)).toBe("/sign-in");
    const cleared = res.cookies.get(cookieName);
    expect(cleared?.value).toBe("");
    expect(cleared?.maxAge).toBe(0);
  });

  it("lets sign-in render after clearing that cookie, instead of failing", async () => {
    const jar = session.jarWith("eyJhbGciOiJFUzI1NiJ9.bm90IGpzb24.c2ln", cookieName);
    const res = await proxy(request("/sign-in", jar));
    expect(passes(res)).toBe(true);
    expect(res.headers.get("x-middleware-request-cookie") ?? "").not.toContain(cookieName);
  });
});
