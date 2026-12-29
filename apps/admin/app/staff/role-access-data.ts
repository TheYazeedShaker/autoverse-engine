import type { PlatformRole } from "@autoverse/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../../lib/auth/config";
import { AREA_LABELS, PLATFORM_ROLES, STAFF_AREAS, type StaffArea } from "../../lib/auth/roles";
import type { Logger } from "../../lib/log";
import { rowsOf } from "../../lib/overview/read";
import type { RoleAreas } from "./contract";

// The owner's role x area table (D7), for reading only: the database decides every access from its own
// copy (app_auth.role_area_access). It is read from there (public.admin_role_matrix), as the signed-in
// person. A database that doesn't have that function yet gets SEEDED instead: the same table as the
// migration seeds it, compared with it cell for cell by role-access.test.tsx.

export type Access = "rw" | "r" | "none";
export type RoleMatrix = Record<PlatformRole, Record<StaffArea, Access>>;

const Cells = z.array(
  z.object({
    role: z.enum(PLATFORM_ROLES),
    area: z.enum(STAFF_AREAS),
    access: z.enum(["rw", "r", "none"]),
  }),
);

/** The table; null when it can't be read, or a cell is missing (never shown as "no access"). */
export async function readRoleMatrix(
  supabase: SupabaseClient,
  log: Logger,
): Promise<RoleMatrix | null> {
  const cells = await rowsOf(
    "role_matrix",
    Cells,
    log,
    async () =>
      await supabase
        .rpc("admin_role_matrix")
        .retry(false)
        .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
    "missing" as const,
  );
  if (cells === "missing") return SEEDED;
  if (!cells) return null;
  const found = new Map(cells.map((c) => [`${c.role} ${c.area}`, c.access]));
  if (found.size !== PLATFORM_ROLES.length * STAFF_AREAS.length) {
    log("error", "overview_read_failed", { source: "role_matrix", reason: "incomplete" });
    return null;
  }
  return matrixOf((role, area) => found.get(`${role} ${area}`) ?? "none");
}

function matrixOf(cell: (role: PlatformRole, area: StaffArea) => Access): RoleMatrix {
  return Object.fromEntries(
    PLATFORM_ROLES.map((role) => [
      role,
      Object.fromEntries(STAFF_AREAS.map((area) => [area, cell(role, area)])),
    ]),
  ) as RoleMatrix;
}

/** The areas each role may change, and those it may only read, by their plain names. */
export function roleAreas(matrix: RoleMatrix): RoleAreas {
  return Object.fromEntries(
    PLATFORM_ROLES.map((role) => {
      const named = (access: Access) =>
        STAFF_AREAS.filter((area) => matrix[role][area] === access).map((a) => AREA_LABELS[a]);
      return [role, { change: named("rw"), view: named("r") }];
    }),
  ) as RoleAreas;
}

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

export const SEEDED: RoleMatrix = matrixOf((role, area) => {
  const cell = CELLS[area].split(" ")[PLATFORM_ROLES.indexOf(role)];
  return cell === "rw" || cell === "r" ? cell : "none";
});
