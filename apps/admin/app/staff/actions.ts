"use server";

import { revalidatePath } from "next/cache";
import { evaluateStaff } from "../../lib/auth/staff";
import { FLAGS } from "../../lib/flags";
import { runPageAction, type PageAction } from "../../lib/page-action";
import { STAFF_ROUTES } from "../../lib/routes";
import { StaffRequest, type StaffActionResult } from "./contract";
import { failureCopy } from "./copy";
import { callStaffAdmin } from "./staff-admin";

const PAGE: PageAction = {
  flag: FLAGS.adminUsers,
  guard: (supabase, log) => evaluateStaff(supabase, "access", "w", log),
  path: STAFF_ROUTES.staff.path,
  words: failureCopy,
  onRefused(log, reason) {
    if (reason !== "no_token") log("warn", "staff_action_refused", { reason });
  },
};

// Every change the Users page makes: invite, resend, switch off, switch on, reset two-step sign-in,
// change a role. lib/page-action.ts checks the page's flag, the person and the request; then staff-admin
// runs it with the person's own access token. staff-admin and the database check again and are what
// protects the accounts: owner only, two-step sign-in, never yourself, never the last owner, and an
// audit row for each action.
export async function runStaffAction(input: unknown): Promise<StaffActionResult> {
  const result = await runPageAction(PAGE, StaffRequest, input, ({ config, token, request, log }) =>
    callStaffAdmin(config, token, request, log),
  );
  // Read the list again after anything that may have changed it.
  if (result.kind !== "refused") revalidatePath(PAGE.path);
  return result;
}
