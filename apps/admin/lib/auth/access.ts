import type { SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";
import { z } from "zod";
import type { Logger } from "../log";
import { AUTH_TIMEOUT_MS } from "./config";
import type { StaffMember } from "./decide";
import type { StaffAccess, StaffArea } from "./roles";

// What the signed-in person may open and change, all areas in one question: A2's role x area table as the
// database has it (public.admin_role_matrix, which answers only active staff at aal2). Asked once for each
// request. It decides what a page shows and links to; the guard still asks staff_role_for about the page's
// own area, and every read is refused by the database itself.

const Cells = z.array(z.object({ role: z.string(), area: z.string(), access: z.string() }));
export type AccessCells = z.output<typeof Cells>;

export const readAccess = cache(
  async (
    supabase: SupabaseClient,
    log: Logger,
  ): Promise<{ cells: AccessCells } | { failed: string }> => {
    const failed = (reason: string) => {
      log("error", "staff_access_failed", { reason });
      return { failed: reason };
    };
    try {
      const { data, error } = await supabase
        .rpc("admin_role_matrix")
        .retry(false)
        .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS));
      if (error) return failed(error.code || "unreachable");
      const cells = Cells.safeParse(data);
      return cells.success && cells.data.length > 0 ? { cells: cells.data } : failed("shape");
    } catch (err) {
      return failed(err instanceof Error ? err.name : "unknown");
    }
  },
);

/** Only "rw" changes; only "r" and "rw" read. Any other word, or no line, is no. */
export const allows = (
  cells: AccessCells,
  { role }: StaffMember,
  area: StaffArea,
  access: StaffAccess,
): boolean => {
  const cell = cells.find((c) => c.role === role && c.area === area)?.access;
  return cell === "rw" || (access === "r" && cell === "r");
};
