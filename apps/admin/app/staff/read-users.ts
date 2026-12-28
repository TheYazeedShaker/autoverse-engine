import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../../lib/auth/config";
import { PLATFORM_ROLES } from "../../lib/auth/roles";
import type { Logger } from "../../lib/log";
import type { StaffUser } from "./contract";

// The staff list, read as the signed-in person: profiles, whose policy (profiles_self_read) gives
// every staff profile only to a role that may read the staff area. Only the columns the live
// project grants by name. Emails, last sign-in and invite status live in Auth's own tables, which no
// function hands to the admin yet, so they aren't here.

const Rows = z.array(
  z.object({
    id: z.guid(),
    platform_role: z.enum(PLATFORM_ROLES),
    active: z.boolean(),
    display_name: z.string().nullable(),
  }),
);

/** The list, or null when it can't be read (logged with a reason, never a name or an id). */
export async function readUsers(
  supabase: SupabaseClient,
  selfId: string,
  log: Logger,
): Promise<StaffUser[] | null> {
  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, platform_role, active, display_name")
      .not("platform_role", "is", null)
      .retry(false)
      .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS));
    if (error) {
      log("error", "staff_list_failed", { reason: "lookup_failed" });
      return null;
    }
    const rows = Rows.safeParse(data);
    if (!rows.success) {
      log("error", "staff_list_failed", { reason: "shape" });
      return null;
    }
    return toUsers(rows.data, selfId);
  } catch (err) {
    log("error", "staff_list_failed", { reason: err instanceof Error ? err.name : "unknown" });
    return null;
  }
}

/** The person themself first, then who is active, then by name. */
export function toUsers(rows: z.output<typeof Rows>, selfId: string): StaffUser[] {
  const names = new Map<string, number>();
  const nameOf = (row: { display_name: string | null }) => row.display_name?.trim() || null;
  for (const row of rows) {
    const key = nameOf(row)?.toLocaleLowerCase("en") ?? "";
    names.set(key, (names.get(key) ?? 0) + 1);
  }
  return rows
    .map((row) => {
      const name = nameOf(row);
      const shared = (names.get(name?.toLocaleLowerCase("en") ?? "") ?? 0) > 1;
      return {
        id: row.id,
        name,
        role: row.platform_role,
        active: row.active,
        you: row.id === selfId,
        shortId: name === null || shared ? row.id.slice(-8) : null,
      };
    })
    .sort(
      (a, b) =>
        Number(b.you) - Number(a.you) ||
        Number(b.active) - Number(a.active) ||
        Number(a.name === null) - Number(b.name === null) ||
        (a.name ?? "").localeCompare(b.name ?? "", "en") ||
        a.id.localeCompare(b.id),
    );
}
