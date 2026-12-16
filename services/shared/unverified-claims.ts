// The claims of a bearer token, read WITHOUT verifying it. Shared by the staff functions
// (admin-mutate, staff-admin), which use it only to refuse a token that isn't a signed-in user's
// before sending it anywhere. The database (PostgREST) verifies the signature and expiry on every
// call, and decides everything that matters from the verified token.

/**
 * The token's claims, NOT verified: used only to refuse a token that isn't a user's before it goes
 * anywhere. PostgREST verifies the signature and expiry on every call.
 */
export function unverifiedClaims(jwt: string): { role?: unknown; sub?: unknown } | null {
  const parts = jwt.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const claims: unknown = JSON.parse(
      new TextDecoder().decode(Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))),
    );
    return claims !== null && typeof claims === "object"
      ? (claims as { role?: unknown; sub?: unknown })
      : null;
  } catch {
    return null;
  }
}
