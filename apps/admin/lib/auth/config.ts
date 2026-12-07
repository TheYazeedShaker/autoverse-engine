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
  if (!url || !anonKey) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && !isLocalHost(parsed.hostname)) return null;
  } catch {
    return null;
  }
  return { url, anonKey };
}

function isLocalHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname.endsWith(".localhost");
}

/** How long any one call to Auth or the database may take before the guard refuses. */
export const AUTH_TIMEOUT_MS = 5_000;
