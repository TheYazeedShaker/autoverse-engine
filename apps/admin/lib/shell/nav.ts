import type { SupabaseClient } from "@supabase/supabase-js";
import { allows, readAccess } from "../auth/access";
import type { StaffMember } from "../auth/decide";
import { STAFF_AREAS, type StaffArea } from "../auth/roles";
import type { Logger } from "../log";

// The sidebar's areas (A3b): the ones the signed-in person may open, from the database's own role x area
// table (A2), asked as the person: one question for all fifteen (lib/auth/access.ts). A failed or odd
// answer hides areas (never shows one): each page is still guarded by itself, so the sidebar can only ever
// show less.

export interface NavAreas {
  areas: StaffArea[];
  /** The answer failed: the areas are hidden, and the shell says so in one line. */
  incomplete: boolean;
}

export async function readableAreas(
  supabase: SupabaseClient,
  staff: StaffMember,
  log: Logger,
): Promise<NavAreas> {
  const access = await readAccess(supabase, log);
  if ("failed" in access) {
    log("error", "shell_nav_lookup_failed", { reason: access.failed });
    return { areas: [], incomplete: true };
  }
  return {
    areas: STAFF_AREAS.filter((area) => allows(access.cells, staff, area, "r")),
    incomplete: false,
  };
}
