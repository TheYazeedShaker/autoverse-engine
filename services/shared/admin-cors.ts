// CORS for the staff functions the admin calls from the browser (admin-mutate first). Pure, so it is
// unit tested in Node and runs in Deno.
//
// Unlike the public capture functions (shared/cors.ts, `*` for every origin), a staff function
// answers only the admin's own origins, named in the function's env (ADMIN_ORIGINS, a comma-separated
// list of exact origins such as `https://admin.example.com`). Another origin gets no CORS headers,
// and the function refuses it outright. The caller authenticates with a bearer token, never a
// cookie, so no response says `access-control-allow-credentials`.
//
// CORS is not the access control: the database checks the caller's JWT, role and area on every RPC
// (ADR 0032). A request with no Origin at all (a server, a script) is not a browser and goes on to
// those checks.

/** The request headers the admin may send. */
export const ADMIN_REQUEST_HEADERS = [
  "authorization",
  "content-type",
  "x-trace-id",
  "x-client-info",
  "apikey",
] as const;

/** How long a browser may reuse one preflight answer, in seconds. */
export const ADMIN_PREFLIGHT_MAX_AGE_S = 600;

/**
 * The exact origins from ADMIN_ORIGINS. Anything that isn't one (a path, a wildcard, `null`, a
 * non-http scheme) is dropped and reported, so a typo can never widen the list.
 */
export function parseAdminOrigins(raw: string | undefined): { origins: string[]; dropped: number } {
  const origins: string[] = [];
  let dropped = 0;
  for (const part of (raw ?? "").split(",")) {
    const entry = part.trim();
    if (!entry) continue;
    if (isExactOrigin(entry)) origins.push(entry.toLowerCase());
    else dropped += 1;
  }
  return { origins, dropped };
}

function isExactOrigin(value: string): boolean {
  if (!/^https?:\/\/[^/*\s]+$/i.test(value)) return false;
  try {
    return new URL(value).origin === value.toLowerCase();
  } catch {
    return false;
  }
}

export type OriginDecision =
  | { kind: "none" } // no Origin header: not a browser
  | { kind: "allowed"; origin: string }
  | { kind: "refused" };

export function decideOrigin(origin: string | null, allowed: readonly string[]): OriginDecision {
  if (origin === null || origin.trim() === "") return { kind: "none" };
  const normalised = origin.trim().toLowerCase();
  return allowed.includes(normalised)
    ? { kind: "allowed", origin: normalised }
    : { kind: "refused" };
}

/** Headers every answer to an allowed origin carries. Empty for a request with no Origin. */
export function adminCorsHeaders(decision: OriginDecision): Record<string, string> {
  if (decision.kind !== "allowed") return {};
  return {
    "access-control-allow-origin": decision.origin,
    "access-control-expose-headers": "retry-after, x-trace-id",
    vary: "Origin",
  };
}

/** The answer to a preflight OPTIONS from an allowed origin: 204, no body. */
export function adminPreflightResponse(decision: OriginDecision & { kind: "allowed" }): Response {
  return new Response(null, {
    status: 204,
    headers: {
      ...adminCorsHeaders(decision),
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": ADMIN_REQUEST_HEADERS.join(", "),
      "access-control-max-age": String(ADMIN_PREFLIGHT_MAX_AGE_S),
    },
  });
}
