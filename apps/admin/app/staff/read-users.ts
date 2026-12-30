import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../../lib/auth/config";
import { PLATFORM_ROLES } from "../../lib/auth/roles";
import type { Logger } from "../../lib/log";
import { rowsOf } from "../../lib/overview/read";
import { ago } from "../../lib/overview/words";
import type { StaffAccount, StaffUser } from "./contract";

// The staff list, read as the signed-in person: profiles, whose policy (profiles_self_read) gives
// every staff profile only to a role that may read the staff area, and public.admin_staff_accounts,
// which checks the same area, for the email, the last activity and the invite. Without the second the
// list still stands: "missing" is a database that doesn't have it (nor the role change, which came in
// the same migration), "failed" one that couldn't answer.

export interface StaffList {
  users: StaffUser[];
  accounts: "ok" | "missing" | "failed";
}

const Accounts = z.array(
  z.object({
    user_id: z.guid(),
    email: z.string().nullable(),
    last_active_at: z.string().nullable(),
    invite_status: z.enum(["pending", "accepted"]),
  }),
);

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
  now: Date = new Date(),
): Promise<StaffList | null> {
  const [rows, accounts] = await Promise.all([
    rowsOf(
      "staff_list",
      Rows,
      log,
      async () =>
        await supabase
          .from("profiles")
          .select("id, platform_role, active, display_name")
          .not("platform_role", "is", null)
          .retry(false)
          .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
    ),
    rowsOf(
      "staff_accounts",
      Accounts,
      log,
      async () =>
        await supabase
          .rpc("admin_staff_accounts")
          .retry(false)
          .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
      "missing" as const,
    ),
  ]);
  if (!rows) return null;
  if (accounts === "missing") return { users: toUsers(rows, selfId), accounts };
  if (!accounts) return { users: toUsers(rows, selfId), accounts: "failed" };
  const byId = new Map(
    accounts.map((a) => [
      a.user_id,
      {
        email: a.email,
        lastActive: a.last_active_at && ago(a.last_active_at, now),
        pending: a.invite_status === "pending",
      },
    ]),
  );
  return { users: toUsers(rows, selfId, byId), accounts: "ok" };
}

/** The person themself first, then who is active, then by name. */
export function toUsers(
  rows: z.output<typeof Rows>,
  selfId: string,
  accounts?: ReadonlyMap<string, StaffAccount>,
): StaffUser[] {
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
        saved: row.display_name,
        role: row.platform_role,
        active: row.active,
        you: row.id === selfId,
        shortId: name === null || shared ? row.id.slice(-8) : null,
        account: accounts?.get(row.id) ?? null,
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
