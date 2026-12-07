import { afterEach, describe, expect, it, vi } from "vitest";
import { isPublicKey, sessionCookieOptions, supabaseConfig, timedFetch } from "./config";

/** A JWT-shaped key with this payload (unsigned: only its shape and role matter here). */
function jwtKey(payload: unknown): string {
  const part = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
  return `${part({ alg: "HS256", typ: "JWT" })}.${part(payload)}.signature`;
}

describe("isPublicKey: only a key that is safe to send to every browser", () => {
  it.each([
    ["a publishable key", "sb_publishable_example"],
    ["a legacy anon JWT", jwtKey({ iss: "supabase", role: "anon" })],
  ])("accepts %s", (_name, key) => {
    expect(isPublicKey(key)).toBe(true);
  });

  it.each([
    ["a secret key", "sb_secret_example"],
    ["a legacy service-role JWT", jwtKey({ iss: "supabase", role: "service_role" })],
    ["a JWT with no role", jwtKey({ iss: "supabase" })],
    ["a JWT whose payload isn't JSON", "eyJhbGciOiJIUzI1NiJ9.bm90IGpzb24.sig"],
    ["a JWT whose payload is null", jwtKey(null)],
    ["anything else", "some-key"],
    ["an empty string", ""],
  ])("refuses %s", (_name, key) => {
    expect(isPublicKey(key)).toBe(false);
  });
});

describe("supabaseConfig", () => {
  const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv;

  it("reads the URL and a public key", () => {
    expect(
      supabaseConfig(
        env({
          SUPABASE_URL: "https://project.example.test",
          SUPABASE_ANON_KEY: "sb_publishable_x",
        }),
      ),
    ).toEqual({ url: "https://project.example.test", anonKey: "sb_publishable_x" });
  });

  it("leaves the admin unconfigured rather than publish a secret key", () => {
    expect(
      supabaseConfig(
        env({ SUPABASE_URL: "https://project.example.test", SUPABASE_ANON_KEY: "sb_secret_x" }),
      ),
    ).toBeNull();
    expect(
      supabaseConfig(
        env({
          SUPABASE_URL: "https://project.example.test",
          SUPABASE_ANON_KEY: jwtKey({ role: "service_role" }),
        }),
      ),
    ).toBeNull();
  });

  it("refuses plain http except on a local address", () => {
    const key = { SUPABASE_ANON_KEY: "sb_publishable_x" };
    expect(supabaseConfig(env({ ...key, SUPABASE_URL: "http://project.example.test" }))).toBeNull();
    expect(supabaseConfig(env({ ...key, SUPABASE_URL: "http://127.0.0.1:54321" }))).not.toBeNull();
  });

  it("is null when either value is missing or the URL isn't one", () => {
    expect(supabaseConfig(env({ SUPABASE_URL: "https://project.example.test" }))).toBeNull();
    expect(supabaseConfig(env({ SUPABASE_ANON_KEY: "sb_publishable_x" }))).toBeNull();
    expect(
      supabaseConfig(env({ SUPABASE_URL: "not a url", SUPABASE_ANON_KEY: "sb_publishable_x" })),
    ).toBeNull();
  });
});

describe("sessionCookieOptions: the session cookies hold the refresh token", () => {
  it.each(["admin.example.test", "admin.example.test:443", null, "", "%%%"])(
    "are Secure for %s",
    (host) => {
      expect(sessionCookieOptions(host)).toEqual({ secure: true });
    },
  );

  it.each(["localhost:3100", "localhost", "127.0.0.1:3100", "[::1]:3100", "admin.localhost:3000"])(
    "are not Secure only on the local address %s (a browser on plain http)",
    (host) => {
      expect(sessionCookieOptions(host)).toEqual({ secure: false });
    },
  );
});

describe("timedFetch: every call to Auth or the database has a deadline", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A fetch that never answers: it settles only when its signal aborts. */
  function stubHangingFetch() {
    const fake = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );
    vi.stubGlobal("fetch", fake);
    return fake;
  }

  it("gives up after its deadline", async () => {
    stubHangingFetch();
    const started = Date.now();
    await expect(timedFetch(50)("https://project.example.test/auth/v1/user")).rejects.toMatchObject(
      { name: "TimeoutError" },
    );
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it("still honours the caller's own abort", async () => {
    stubHangingFetch();
    const caller = new AbortController();
    const call = timedFetch(10_000)("https://project.example.test/auth/v1/user", {
      signal: caller.signal,
    });
    caller.abort(new Error("caller gave up"));
    await expect(call).rejects.toThrow("caller gave up");
  });

  it("passes the request through unchanged otherwise", async () => {
    const fake = vi.fn(async () => new Response("ok"));
    vi.stubGlobal("fetch", fake);
    const res = await timedFetch()("https://project.example.test/rest/v1/profiles", {
      method: "GET",
      headers: { apikey: "sb_publishable_x" },
    });
    expect(await res.text()).toBe("ok");
    expect(fake).toHaveBeenCalledWith(
      "https://project.example.test/rest/v1/profiles",
      expect.objectContaining({ method: "GET", headers: { apikey: "sb_publishable_x" } }),
    );
  });
});
