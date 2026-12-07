// How an Auth error reads to a person. Kept to four outcomes, and none of them says whether an email
// belongs to an account (the same answer for known and unknown emails).

export type AuthFailure = "rate_limited" | "unavailable" | "rejected";

interface AuthErrorLike {
  name?: string;
  status?: number;
  code?: string;
}

export function classifyAuthError(error: unknown): AuthFailure {
  const e = (error ?? {}) as AuthErrorLike;
  if (e.status === 429 || (typeof e.code === "string" && e.code.startsWith("over_"))) {
    return "rate_limited";
  }
  if (
    e.name === "AuthRetryableFetchError" ||
    (typeof e.status === "number" && e.status >= 500) ||
    e.status === 0
  ) {
    return "unavailable";
  }
  return "rejected";
}

/** A short code for the logs: the error's code or class, never its message (which can echo input). */
export function errorCode(error: unknown): string {
  const e = (error ?? {}) as AuthErrorLike;
  return typeof e.code === "string" && /^[a-z_]{1,64}$/.test(e.code)
    ? e.code
    : typeof e.name === "string" && /^[A-Za-z]{1,64}$/.test(e.name)
      ? e.name
      : "unknown";
}
