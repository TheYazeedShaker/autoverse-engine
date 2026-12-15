// A light per-caller limit on attempts, in memory, per function instance. No storage, no timer.
//
// The real write limit is the database's (app_auth.take_staff_write: per user, per minute). That
// one counts only writes that succeed, so a caller sending call after failing call is never slowed
// there. This caps attempts before they reach the database. It is keyed by a hash of the bearer
// token (never the token, and never an unverified user id a caller could vary at will), lives as
// long as the instance does, and clears closed windows on every call.

export const ATTEMPTS_PER_MINUTE = 120;
const WINDOW_MS = 60_000;
/** A bound on memory. Past it every closed window is gone, so only a flood clears the open ones. */
const MAX_KEYS = 10_000;

export interface AttemptLimiter {
  /** Count `n` attempts for this key. False when that goes over the limit (nothing is counted). */
  take(key: string, n: number): boolean;
}

export function attemptLimiter(
  now: () => number = Date.now,
  limit: number = ATTEMPTS_PER_MINUTE,
): AttemptLimiter {
  const windows = new Map<string, { start: number; count: number }>();
  return {
    take(key, n) {
      const current = now();
      const start = current - (current % WINDOW_MS);
      for (const [k, w] of windows) if (w.start < start) windows.delete(k);
      if (windows.size >= MAX_KEYS && !windows.has(key)) windows.clear();
      const entry = windows.get(key) ?? { start, count: 0 };
      if (entry.count + n > limit) return false;
      entry.count += n;
      windows.set(key, entry);
      return true;
    },
  };
}

/** The limiter's key for a bearer token: a SHA-256 prefix, so the token is never held. */
export async function tokenKey(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest).slice(0, 16), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
