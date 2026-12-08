import type { StaffAccess, StaffArea } from "./auth/roles";

// Every page of the admin, and who may open it. A staff page declares its area and access here, and
// the page calls requireStaff() with its own entry (routes.test.ts checks every page file does). The
// proxy treats anything not listed as public only if it is one of PUBLIC_PATHS: an unlisted path is
// a staff path, so a page added without an entry still needs aal2 (and 404s on its own).

export interface StaffRoute {
  path: string;
  /** null: any active staff member at aal2 (pages about the person themself). */
  area: StaffArea | null;
  access: StaffAccess;
}

export const STAFF_ROUTES = {
  /** The placeholder home (A3a). The shell and Overview replace it in A3b and A6. */
  home: { path: "/", area: "overview", access: "r" },
  /** A placeholder for the System area, so a refused area can be exercised end to end. A7b/A19
   *  replace it. Viewers, sales, finance, artists, advisors, marketing and HR are refused. */
  system: { path: "/system", area: "system", access: "r" },
  setPassword: { path: "/set-password", area: null, access: "r" },
} as const satisfies Record<string, StaffRoute>;

/** Sign-in screens and the status pages: reachable without a session. */
export const PUBLIC_PATHS = [
  "/sign-in",
  "/sign-in/link",
  "/sign-in/forgot",
  "/sign-in/verify",
  "/auth/callback",
  "/auth/end",
  "/sign-out",
  "/signed-out",
  "/no-access",
  "/link-expired",
  "/too-many-attempts",
  "/went-wrong",
] as const;

export function isPublicPath(pathname: string): boolean {
  return (PUBLIC_PATHS as readonly string[]).includes(pathname);
}

const STAFF_PATHS: readonly string[] = Object.values(STAFF_ROUTES).map((r) => r.path);

/**
 * Where to go after sign-in: a staff page's own path, else home. Only exact, known paths pass, so a
 * `next` parameter can never send someone off-site (`//host`, `/\host`, a full URL) or to a page
 * that doesn't exist.
 */
export function safeNext(value: unknown): string {
  return typeof value === "string" && STAFF_PATHS.includes(value) ? value : "/";
}

/** `/sign-in/verify?next=…` and friends: a path with a validated `next`. */
export function withNext(path: string, next: unknown): string {
  const target = safeNext(next);
  return target === "/" ? path : `${path}?next=${encodeURIComponent(target)}`;
}
