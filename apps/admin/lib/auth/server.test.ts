// The server's Supabase client writes the session cookies Secure (they hold the refresh token):
// /auth/callback writes a person's first session through it. Against the contract fake, with Next's
// cookie store and headers stood in for.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FIXTURE_PASSWORD, staffEmail } from "../../e2e/fake-stack/fixtures.mjs";
import { createFakeStack, type FakeStack } from "../../e2e/fake-stack/server.mjs";
import * as session from "../../e2e/fake-stack/session";

const next = vi.hoisted(() => ({
  host: "admin.example.test",
  written: [] as { name: string; value: string; options?: { secure?: boolean } }[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [],
    set: (name: string, value: string, options?: { secure?: boolean }) =>
      void next.written.push({ name, value, options }),
    delete: () => undefined,
  }),
  headers: async () => new Headers({ host: next.host }),
}));

const { serverClient } = await import("./server");

let stack: FakeStack;
const saved = { ...process.env };

beforeAll(async () => {
  stack = createFakeStack();
  process.env.SUPABASE_URL = await stack.listen(0);
  process.env.SUPABASE_ANON_KEY = session.ANON_KEY;
});
afterAll(async () => {
  process.env = saved;
  await stack.close();
});
beforeEach(() => {
  next.written.length = 0;
});

async function signInThroughServerClient(): Promise<void> {
  const { error } = await (
    await serverClient()
  ).auth.signInWithPassword({
    email: staffEmail("ops"),
    password: FIXTURE_PASSWORD,
  });
  expect(error).toBeNull();
}

describe("serverClient's session cookies", () => {
  it("are Secure on the admin's own host", async () => {
    next.host = "admin.example.test";
    await signInThroughServerClient();
    const sessionCookies = next.written.filter((c) => c.name.startsWith("sb-") && c.value);
    expect(sessionCookies.length).toBeGreaterThan(0);
    for (const cookie of sessionCookies) expect(cookie.options?.secure).toBe(true);
  });

  it("are not Secure on a local address over plain http", async () => {
    next.host = "localhost:3100";
    await signInThroughServerClient();
    const sessionCookies = next.written.filter((c) => c.name.startsWith("sb-") && c.value);
    expect(sessionCookies.length).toBeGreaterThan(0);
    for (const cookie of sessionCookies) expect(cookie.options?.secure).toBe(false);
  });
});
