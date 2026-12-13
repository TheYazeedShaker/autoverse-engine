import type { SupabaseClient } from "@supabase/supabase-js";
import { AUTH_TIMEOUT_MS } from "../auth/config";
import type { StaffMember } from "../auth/decide";
import { STAFF_AREAS, type StaffArea } from "../auth/roles";
import { AreaRole } from "../auth/staff";
import type { Logger } from "../log";

// The sidebar's areas (A3b): the ones the signed-in person may open, asked of the database the way
// the guard asks it: public.staff_role_for(area, 'r') under the person's own JWT, from A2's role x area
// table. Asked once per area, all together, each with the guard's deadline and no retry. An area
// shows only when the answer is this person's own role. A failed or odd answer hides that area
// (never shows one): the page itself is still guarded, so the sidebar can only ever show less.

export interface NavAreas {
  areas: StaffArea[];
  /** Some answers failed: those areas are hidden, and the shell says so in one line. */
  incomplete: boolean;
}

export async function readableAreas(
  supabase: SupabaseClient,
  staff: StaffMember,
  log: Logger,
): Promise<NavAreas> {
  const answers = await Promise.all(
    STAFF_AREAS.map(async (area) => {
      try {
        const { data, error } = await supabase
          .rpc("staff_role_for", { p_area: area, p_access: "r" })
          .retry(false)
          .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS));
        if (error) return { area, failed: "area_lookup_failed" };
        const role = AreaRole.safeParse(data);
        if (!role.success) return { area, failed: "area_shape" };
        return { area, allowed: role.data === staff.role };
      } catch (err) {
        return { area, failed: err instanceof Error ? err.name : "unknown" };
      }
    }),
  );
  const failed = answers.filter((a) => "failed" in a);
  if (failed.length > 0) {
    // Reason codes and counts only.
    log("error", "shell_nav_lookup_failed", {
      failed: failed.length,
      reason: failed[0] && "failed" in failed[0] ? failed[0].failed : "unknown",
    });
  }
  return {
    areas: answers.filter((a) => "allowed" in a && a.allowed).map((a) => a.area),
    incomplete: failed.length > 0,
  };
}
