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
});

const OPS = staffEmail("ops");
const STAFF_PATHS = Object.values(STAFF_ROUTES).map((r) => r.path);
const EVERY_PATH = [...STAFF_PATHS, ...PUBLIC_PATHS, "/not-a-page"];

function request(path: string, jar: session.Jar = new Map()): NextRequest {
  const headers = new Headers();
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
    const jar = session.jarWith(stack.mintToken({}), cookieName);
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
