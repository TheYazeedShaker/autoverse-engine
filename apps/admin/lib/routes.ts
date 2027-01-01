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

// One route per area (A3b): the shell with a line saying which step builds it. Each area's own PR
// replaces its page. The paths are lib/areas.ts's (routes.test.ts checks they agree).
export const STAFF_ROUTES = {
  /** The home is the Overview area (A6 builds it). */
  home: { path: "/", area: "overview", access: "r" },
  catalogue: { path: "/catalogue", area: "catalogue", access: "r" },
  /** One car's small picture, and making it: the second needs the right to change the Catalogue. */
  cataloguePicture: { path: "/catalogue/picture", area: "catalogue", access: "r" },
  cataloguePictureMake: { path: "/catalogue/picture/make", area: "catalogue", access: "w" },
  /** The links we hand out: for everybody who may open the admin. */
  links: { path: "/links", area: null, access: "r" },
  brochures: { path: "/brochures", area: "brochures", access: "r" },
  /** Makes a private link to a brochure's draft and opens it. */
  brochuresDraft: { path: "/brochures/draft", area: "brochures", access: "r" },
  distribution: { path: "/distribution", area: "distribution", access: "r" },
  protection: { path: "/protection", area: "protection", access: "r" },
  leads: { path: "/leads", area: "leads", access: "r" },
  analytics: { path: "/analytics", area: "analytics", access: "r" },
  clients: { path: "/clients", area: "clients", access: "r" },
  plans: { path: "/plans", area: "plans", access: "r" },
  prices: { path: "/prices", area: "prices", access: "r" },
  finance: { path: "/finance", area: "finance", access: "r" },
  changes: { path: "/changes", area: "changes", access: "r" },
  /** Viewers, sales, finance, artists, advisors, marketing and HR are refused: the E2E's refused area. */
  system: { path: "/system", area: "system", access: "r" },
  staff: { path: "/staff", area: "staff", access: "r" },
  access: { path: "/access", area: "access", access: "r" },
  setPassword: { path: "/set-password", area: null, access: "r" },
  /** About the person themself. */
  profile: { path: "/profile", area: null, access: "r" },
} as const satisfies Record<string, StaffRoute>;

/** The staff page at a path; for one that isn't listed, only what every page asks: active staff at aal2. */
export const routeAt = (path: string | null): StaffRoute =>
  Object.values(STAFF_ROUTES).find((r) => r.path === path) ?? {
    path: STAFF_ROUTES.home.path,
    area: null,
    access: "r",
  };

/** Sign-in screens, the status pages and a client's report by its private link: reachable without a session. */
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
  "/welcome",
  "/too-many-attempts",
  "/went-wrong",
  "/report",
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
