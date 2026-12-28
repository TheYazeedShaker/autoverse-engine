"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requestLogger, requireConfig, serverClient } from "../../lib/auth/server";
import { evaluateStaff } from "../../lib/auth/staff";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { STAFF_ROUTES, withNext } from "../../lib/routes";
import { StaffRequest, type StaffActionResult } from "./contract";
import { failureCopy } from "./copy";
import { callStaffAdmin } from "./staff-admin";

// Every change the Users page makes: invite, resend, switch off, switch on, reset two-step sign-in.
// A server action is a POST anyone can send, so it checks everything itself, in this order: the
// page's flag (the kill path), the full staff guard for changing the access area, the request's
// shape. Then staff-admin runs it with the person's own access token. staff-admin and the database
// check again and are what protects the accounts: owner only, two-step sign-in, never yourself, never
// the last owner, and an audit row for each action.
export async function runStaffAction(input: unknown): Promise<StaffActionResult> {
  const log = await requestLogger();
  if (!(await isFlagEnabled(FLAGS.adminUsers, ADMIN_DISTINCT_ID))) {
    log("warn", "staff_action_refused", { reason: "flag_off" });
    return { kind: "refused", message: failureCopy.pageOff };
  }

  const supabase = await serverClient();
  const guard = await evaluateStaff(supabase, "access", "w", log);
  switch (guard.kind) {
    case "allow":
      break;
    case "signed_out":
      return redirect(withNext("/sign-in", STAFF_ROUTES.staff.path));
    case "needs_totp":
      return redirect(withNext("/sign-in/verify", STAFF_ROUTES.staff.path));
    case "not_staff":
    case "inactive":
      return redirect(`/auth/end?reason=${guard.kind}`);
    case "no_access":
      return { kind: "refused", message: failureCopy.notAllowed };
    case "error":
      return { kind: "refused", message: failureCopy.guardFailed };
  }

  const request = StaffRequest.safeParse(input);
  if (!request.success) {
    log("warn", "staff_action_refused", { reason: "invalid" });
    return { kind: "refused", message: failureCopy.invalid };
  }

  // The token the guard has just verified, only to pass on: staff-admin verifies it again.
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { kind: "refused", message: failureCopy.signInAgain };

  const result = await callStaffAdmin(requireConfig(), token, request.data, log);
  // Read the list again after anything that may have changed it.
  if (result.kind !== "refused") revalidatePath(STAFF_ROUTES.staff.path);
  return result;
}
