// Sessions for the unit and integration tests, made the way the admin makes them: the Supabase SSR
// client over a cookie jar, signing in against the fake stack. Test-only.
import { createChunks, createServerClient, stringToBase64URL } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FIXTURE_PASSWORD, fixtureAccounts, type FixtureAccount } from "./fixtures.mjs";
import { totp } from "./totp.mjs";

export const ANON_KEY = "sb_publishable_fixture";

/** A request's cookies, name to value. */
export type Jar = Map<string, string>;

/** The cookie name @supabase/ssr uses by default for a project at `url`. */
export function defaultCookieName(url: string): string {
  return `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
}

export function account(email: string): FixtureAccount {
  const found = fixtureAccounts().find((a) => a.email === email);
  if (!found) throw new Error(`no fixture ${email}`);
  return found;
}

export function sessionClient(
  url: string,
  jar: Jar,
  cookieName = defaultCookieName(url),
  fetchImpl?: typeof fetch,
): SupabaseClient {
  return createServerClient(url, ANON_KEY, {
    ...(fetchImpl ? { global: { fetch: fetchImpl } } : {}),
    cookieOptions: { name: cookieName },
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (cookies) => {
        for (const { name, value } of cookies) {
          if (value) jar.set(name, value);
          else jar.delete(name);
        }
      },
    },
    auth: { autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** A jar holding a session whose access token is `token`, written as @supabase/ssr writes it. */
export function jarWith(token: string, cookieName: string): Jar {
  const now = Math.floor(Date.now() / 1000);
  const session = {
    access_token: token,
    refresh_token: "minted-has-no-refresh",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: now + 3600,
    user: {
      id: "minted",
      aud: "authenticated",
      app_metadata: {},
      user_metadata: {},
      created_at: "",
    },
  };
  const value = `base64-${stringToBase64URL(JSON.stringify(session))}`;
  return new Map(createChunks(cookieName, value).map((c) => [c.name, c.value] as const));
}

/** Rewrites the session stored in the jar (e.g. to make it look expired), as @supabase/ssr stores it. */
export function rewriteSession(
  jar: Jar,
  cookieName: string,
  change: (session: Record<string, unknown>) => Record<string, unknown>,
): Jar {
  const names = [...jar.keys()]
    .filter((n) => n === cookieName || n.startsWith(`${cookieName}.`))
    .sort((a, b) => Number(a.split(".").pop()) - Number(b.split(".").pop()));
  const raw = names.map((n) => jar.get(n)).join("");
  if (!raw.startsWith("base64-")) throw new Error("no session in the jar");
  const session = JSON.parse(
    Buffer.from(raw.slice("base64-".length), "base64url").toString("utf8"),
  );
  const value = `base64-${stringToBase64URL(JSON.stringify(change(session)))}`;
  return new Map(createChunks(cookieName, value).map((c) => [c.name, c.value] as const));
}

/** The jar as a request's Cookie header. */
export function cookieHeader(jar: Jar): string {
  return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
}

/** Password sign-in, as the sign-in screen does it: an aal1 session in the jar. */
export async function signIn(url: string, email: string, cookieName?: string): Promise<Jar> {
  const jar: Jar = new Map();
  const { error } = await sessionClient(url, jar, cookieName).auth.signInWithPassword({
    email,
    password: FIXTURE_PASSWORD,
  });
  if (error) throw new Error(`sign-in ${email}: ${error.message}`);
  return jar;
}

/** Password then TOTP, as the TOTP step does it: an aal2 session in the jar. */
export async function signInWithTotp(
  url: string,
  email: string,
  cookieName?: string,
): Promise<Jar> {
  const jar = await signIn(url, email, cookieName);
  const supabase = sessionClient(url, jar, cookieName);
  const { data, error } = await supabase.auth.mfa.listFactors();
  const factor = data?.totp[0];
  const secret = account(email).totp;
  if (error || !factor || !secret) throw new Error(`no factor for ${email}`);
  const verified = await supabase.auth.mfa.challengeAndVerify({
    factorId: factor.id,
    code: totp(secret),
  });
  if (verified.error) throw new Error(`totp ${email}: ${verified.error.message}`);
  return jar;
}

/** The fake's test-only switches: reset, flag, profile, rest-down, hang, expire-links, log. */
export async function control(url: string, name: string, payload: unknown = {}): Promise<void> {
  const res = await fetch(`${url}/__control/${name}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`control ${name}: ${res.status}`);
}
