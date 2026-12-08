// Where the admin finds Supabase. Read at request time (never baked into the build), from the
// server's environment. The anon key is the project's public key: the sign-in screens hand it to
// the browser, which calls Auth directly so Auth's per-IP limits see each person's own address.
// No service-role key exists in the admin (ADR 0032, the admin spec).

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export function supabaseConfig(env: NodeJS.ProcessEnv = process.env): SupabaseConfig | null {
  const url = env.SUPABASE_URL;
  const anonKey = env.SUPABASE_ANON_KEY;
  if (!url || !anonKey || !isPublicKey(anonKey)) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && !isLocalHost(parsed.hostname)) return null;
  } catch {
    return null;
  }
  return { url, anonKey };
}

function isLocalHost(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]" ||
    hostname.endsWith(".localhost")
  );
}

/**
 * True only for a key that is safe to publish: a publishable key, or a legacy JWT whose role is
 * anon. The sign-in screens send this key to every browser, so a secret or service-role key set
 * here by mistake must leave the admin unconfigured rather than published.
 */
export function isPublicKey(key: string): boolean {
  if (key.startsWith("sb_publishable_")) return true;
  const parts = key.split(".");
  if (parts.length !== 3) return false;
  try {
    const base64 = (parts[1] ?? "").replace(/-/g, "+").replace(/_/g, "/");
    const payload: unknown = JSON.parse(atob(base64));
    return typeof payload === "object" && payload !== null && "role" in payload
      ? payload.role === "anon"
      : false;
  } catch {
    return false;
  }
}

/**
 * The options for the session cookies the server writes. They hold the refresh token, so they are
 * Secure everywhere except a local address (a browser on plain http://localhost). An unreadable
 * host counts as remote: Secure.
 */
export function sessionCookieOptions(host: string | null): { secure: boolean } {
  let hostname = "";
  try {
    hostname = host ? new URL(`http://${host}`).hostname : "";
  } catch {
    hostname = "";
  }
  return { secure: !isLocalHost(hostname) };
}

/** How long any one call to Auth or the database may take before the guard refuses. */
export const AUTH_TIMEOUT_MS = 5_000;

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/**
 * fetch with a deadline, for every Supabase client the admin makes (server, proxy and browser):
 * each call to Auth or the database gives up after `ms`. supabase-js reads an aborted call as Auth
 * being unreachable, which the guard and the forms treat as "something went wrong", never as a
 * way in.
 */
export function timedFetch(ms: number = AUTH_TIMEOUT_MS): Fetch {
  return (input, init) => {
    const deadline = AbortSignal.timeout(ms);
    const signal = init?.signal ? AbortSignal.any([init.signal, deadline]) : deadline;
    return fetch(input, { ...init, signal });
  };
}
