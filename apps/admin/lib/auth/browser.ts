"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { timedFetch, type SupabaseConfig } from "./config";

// The browser's Supabase client, for the sign-in steps only: password, emailed link, Google, a new
// password link, and the TOTP step. They run in the browser so Supabase Auth's per-IP limits count
// each person's own address, not the server's. The session lands in the same SSR cookies the server
// reads. No timers: no background token refresh (the proxy refreshes on requests), and no session
// read from the URL (the server's /auth/callback exchanges codes).

export function browserClient(config: SupabaseConfig): SupabaseClient {
  return createBrowserClient(config.url, config.anonKey, {
    isSingleton: false,
    cookieOptions: { secure: window.isSecureContext },
    auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: true },
    global: { fetch: timedFetch() },
  });
}

/** The admin's own callback, on the address the person is using. */
export function callbackUrl(next: string): string {
  const url = new URL("/auth/callback", window.location.origin);
  if (next !== "/") url.searchParams.set("next", next);
  return url.toString();
}
