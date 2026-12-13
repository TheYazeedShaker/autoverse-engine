import type { PlatformRole } from "@autoverse/types";

// The ten staff roles and fifteen areas of the role x area table (owner, 2026-12-03; ADR 0032
// amendment; A2, app_auth.role_area_access). The admin never decides access from these lists: the
// database does, through public.staff_role_for(area, access). They exist so a route can only
// declare a real area, and so the home page can name the role. roles.contract.test.ts keeps them in
// step with the A2 migration.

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
] as const satisfies readonly PlatformRole[];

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

/**
 * The plain-word role names (app_auth.staff_roles.label). A3b reads them from role_matrix() once
 * A7b's public wrapper exists; until then this copy is pinned to the migration by the contract test.
 */
export const ROLE_LABELS: Record<PlatformRole, string> = {
  superadmin: "Owner",
  ops: "Operations",
  sales: "Sales",
  finance: "Finance",
  artist: "Artist",
  tech: "Tech",
  advisor: "Advisor",
  marketing: "Marketing",
  hr: "HR",
  read_only: "Viewer",
};

/**
 * The plain-word area names (app_auth.staff_areas.label): the sidebar's names, one per area. Like
 * ROLE_LABELS, pinned to the migration by the contract test until A7b's public role_matrix() wrapper.
 */
export const AREA_LABELS: Record<StaffArea, string> = {
  overview: "Overview",
  catalogue: "Catalogue",
  brochures: "Brochures",
  distribution: "Where it's shown",
  protection: "Protection",
  leads: "Leads",
  analytics: "Analytics",
  clients: "Clients",
  plans: "Plans",
  prices: "Prices",
  finance: "Finance",
  changes: "Changes",
  system: "System",
  staff: "Staff",
  access: "Access",
};

export function isPlatformRole(value: unknown): value is PlatformRole {
  return (PLATFORM_ROLES as readonly unknown[]).includes(value);
}
