import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { logger, TRACE_HEADER, traceIdFrom, type Logger } from "../log";
import { sessionCookieOptions, supabaseConfig, timedFetch, type SupabaseConfig } from "./config";
import { errorCode } from "./errors";

// The Supabase client for server components, route handlers and server actions: the person's
// session from the SSR cookies, nothing else. The proxy has already refreshed an expired session on
// this request (Supabase SSR's own refresh, on requests only: no timers), so a server component
// that can't write cookies loses nothing.
//
// One client for each request while a page renders (React's cache, which never outlives the request or is
// shared with another), so what it has verified and read is known to every part of the page. In a server
// action or a route handler each call still makes its own.

export class AdminNotConfiguredError extends Error {
  constructor() {
    super("SUPABASE_URL and SUPABASE_ANON_KEY must be set for the admin");
    this.name = "AdminNotConfiguredError";
  }
}

/** The project's URL and public key, for a sign-in screen to hand to the browser. */
export function requireConfig(): SupabaseConfig {
  const config = supabaseConfig();
  if (!config) throw new AdminNotConfiguredError();
  return config;
}

export const serverClient = cache(async (): Promise<SupabaseClient> => {
  const config = requireConfig();
  const store = await cookies();
  const h = await headers();
  return createServerClient(config.url, config.anonKey, {
    cookieOptions: sessionCookieOptions(h.get("host")),
    cookies: {
      getAll: () => store.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) store.set(name, value, options);
        } catch {
          // A server component can't set cookies. The proxy refreshed the session for this
          // request already, so the write it would make here is the one the proxy made.
          return;
        }
      },
    },
    auth: { autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: timedFetch() },
  });
});

/**
 * Ends this browser's session at Auth (its refresh token stops working) and clears the cookies.
 * Route handlers and server actions only (a page can't write cookies). supabase-js keeps the
 * session when Auth can't be reached, so the cookies are cleared here regardless.
 */
export async function signOutHere(supabase: SupabaseClient, log: Logger): Promise<void> {
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (!error) return;
  log("warn", "sign_out_failed", { code: errorCode(error) });
  const store = await cookies();
  for (const cookie of store.getAll()) {
    if (cookie.name.startsWith("sb-")) store.delete(cookie.name);
  }
}

/** A logger under the request's trace id (set by the proxy). */
export const requestLogger = cache(async (): Promise<Logger> => {
  const h = await headers();
  return logger("admin", h.get(TRACE_HEADER) ?? traceIdFrom(h));
});
