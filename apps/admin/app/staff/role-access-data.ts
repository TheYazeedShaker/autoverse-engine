import type { PlatformRole } from "@autoverse/types";
import { AREA_LABELS, PLATFORM_ROLES, STAFF_AREAS, type StaffArea } from "../../lib/auth/roles";

// The owner's role x area table (D7, 2026-12-03), for reading only: the database decides every access
// from its own copy (app_auth.role_area_access), never from this one. The database function that
// returns it, app_auth.role_matrix(), can't be called from the admin (PostgREST doesn't expose
// app_auth, and no public wrapper exists yet), so this copy stands in, like ROLE_LABELS.
// role-access.test.ts compares every cell with the migration that seeds it, and fails if a later
// migration changes the table. When the wrapper exists, read it there and delete this file.

export type Access = "rw" | "r" | "none";

// Columns in PLATFORM_ROLES' order: owner, operations, sales, finance, artist, tech, advisor,
// marketing, HR, viewer. "-" is no access.
const CELLS: Record<StaffArea, string> = {
  overview: "rw r r r r r r r r r",
  catalogue: "rw rw r - rw rw r r - r",
  brochures: "rw rw r - r r r rw - r",
  distribution: "rw rw r - - rw - r - r",
  protection: "rw r - - - rw - - - -",
  leads: "rw rw r - - - - r - -",
  analytics: "rw r r r - r r r - r",
  clients: "rw rw rw r - - r r - r",
  plans: "rw r r r - - r r - r",
  prices: "rw - - rw - - r - - -",
  finance: "rw - - rw - - r - - -",
  changes: "r r r r r r r r r r",
  system: "rw rw - - - rw - - - -",
  staff: "rw - - - - - - - rw -",
  access: "rw - - - - - - - - -",
};

export function accessOf(role: PlatformRole, area: StaffArea): Access {
  const cell = CELLS[area].split(" ")[PLATFORM_ROLES.indexOf(role)];
  return cell === "rw" || cell === "r" ? cell : "none";
}

/** The areas a role may change, and those it may only read, by their plain names. */
export function areasFor(role: PlatformRole): { change: string[]; view: string[] } {
  const named = (access: Access) =>
    STAFF_AREAS.filter((area) => accessOf(role, area) === access).map((area) => AREA_LABELS[area]);
  return { change: named("rw"), view: named("r") };
}
