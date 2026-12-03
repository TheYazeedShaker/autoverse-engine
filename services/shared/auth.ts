// Who may run the worker (owner decision, ADR 0011):
//   * the pg_cron call, with the shared secret: `Authorization: Bearer <JOB_WORKER_CRON_SECRET>`
//   * a person pressing "run now": an active staff member at aal2 who can change the system area
//     (requireStaff(jwt, "system", "w"): superadmin, ops or tech; DB-2, ADR 0032).
// Anyone else is refused, and the worker runs nothing.

export type Caller = "cron" | "staff";

export interface AuthDeps {
  /** JOB_WORKER_CRON_SECRET. Unset means no cron call can authenticate (fail closed). */
  cronSecret: string | undefined;
  /** True when requireStaff accepts the JWT for the work this caller asks for. */
  isStaff: (jwt: string) => Promise<boolean>;
}

/**
 * The ten staff roles (owner, 2026-12-03; ADR 0032 amendment). The same values, in the same order,
 * as the database enum public.platform_role.
 */
export const PLATFORM_ROLES = [
  "superadmin",
  "ops",
  "sales",
  "finance",
  "artist",
  "tech",
  "advisor",
  "marketing",
  "hr",
  "read_only",
] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];

/** The fifteen areas of the role x area table (app_auth.staff_areas). */
export const STAFF_AREAS = [
  "overview",
  "catalogue",
  "brochures",
  "distribution",
  "protection",
  "leads",
  "analytics",
  "clients",
  "plans",
  "prices",
  "finance",
  "changes",
  "system",
  "staff",
  "access",
] as const;
export type StaffArea = (typeof STAFF_AREAS)[number];

/** Read, or change (which includes read). */
export type StaffAccess = "r" | "w";

export interface Staff {
  userId: string;
  role: PlatformRole;
}

export function isStaffArea(value: unknown): value is StaffArea {
  return (STAFF_AREAS as readonly unknown[]).includes(value);
}

export function isStaffAccess(value: unknown): value is StaffAccess {
  return value === "r" || value === "w";
}

/**
 * The last step of requireStaff (services/shared/staff.ts), on claims that are already verified:
 * aal2, a user id, and one of the ten roles. The role comes from public.staff_role_for(area,
 * access), which returns it only for an active staff member at aal2 whose role has that access to
 * that area, so the area check itself is the database's. Anything else, a missing aal included, is
 * null. Kept here, free of Deno and supabase-js, so it is unit-tested.
 */
export function staffFrom(
  claims: { sub?: unknown; aal?: unknown } | null | undefined,
  platformRole: unknown,
): Staff | null {
  if (!claims || claims.aal !== "aal2") return null;
  if (typeof claims.sub !== "string" || claims.sub.length === 0) return null;
  const role = (PLATFORM_ROLES as readonly unknown[]).includes(platformRole)
    ? (platformRole as PlatformRole)
    : null;
  return role ? { userId: claims.sub, role } : null;
}

export async function authorize(
  authorization: string | null,
  deps: AuthDeps,
): Promise<Caller | null> {
  const token = bearerToken(authorization);
  if (!token) return null;
  if (deps.cronSecret && (await constantTimeEqual(token, deps.cronSecret))) return "cron";
  // Only something shaped like a JWT goes to the auth server, so a wrong secret costs no round trip.
  if (token.split(".").length === 3 && (await deps.isStaff(token))) return "staff";
  return null;
}

/** The token from `Authorization: Bearer <token>`, or null. */
export function bearerToken(authorization: string | null): string | null {
  return /^Bearer (\S+)$/.exec(authorization ?? "")?.[1] ?? null;
}

/**
 * Compare two strings without leaking where they differ. Both sides are hashed first, so the
 * comparison is always over 32 bytes whatever the input lengths.
 */
export async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [x, y] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);
  const left = new Uint8Array(x);
  const right = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0;
}
