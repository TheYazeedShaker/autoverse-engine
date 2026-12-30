"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "../../lib/action-result";
import { callAdminMutate } from "../../lib/admin-mutate";
import type { StaffArea } from "../../lib/auth/roles";
import { evaluateStaff } from "../../lib/auth/staff";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { runPageAction, type PageAction } from "../../lib/page-action";
import { STAFF_ROUTES } from "../../lib/routes";
import { SystemRequest, type SystemAction } from "./contract";
import { systemFailure as words } from "./edit-copy";

// Every change on the System page. lib/page-action.ts checks the switch, the person and the request; then
// admin-mutate runs it with the person's own access token, and the database checks again and records it.
//
// Changing System is for owner, operations and tech. Two things are the owner's alone: who gets alert emails,
// and answering unusual activity (the database asks for the Overview's change there, which is the owner's).
//
// Nothing here logs an input: an address or a person is never in a log.

const OWNERS: Partial<Record<SystemAction, StaffArea>> = {
  save_alert_recipient: "system",
  remove_alert_recipient: "system",
  solve_problem: "overview",
  put_away_problems: "overview",
  bring_back_problems: "overview",
};

function page(action: unknown): PageAction {
  const owners = typeof action === "string" && Object.hasOwn(OWNERS, action);
  const area = owners ? OWNERS[action as SystemAction]! : "system";
  return {
    flag: FLAGS.adminSystemEdit,
    guard: async (supabase, log) => {
      const guard = await evaluateStaff(supabase, area, "w", log);
      return guard.kind === "allow" && owners && guard.staff.role !== "superadmin"
        ? { kind: "no_access" }
        : guard;
    },
    path: STAFF_ROUTES.system.path,
    words,
    onRefused: (log, reason) => log("warn", "system_action_refused", { reason }),
  };
}

export async function changeSystem(input: unknown): Promise<ActionResult> {
  // The page's own switch comes first: without the page there is nothing to change.
  if (!(await isFlagEnabled(FLAGS.adminSystem, ADMIN_DISTINCT_ID)))
    return { kind: "refused", message: words.pageOff };
  const action = typeof input === "object" && input && "action" in input ? input.action : null;
  const result = await runPageAction(
    page(action),
    SystemRequest,
    input,
    async ({ config, token, request, log }): Promise<ActionResult> => {
      const answer = await callAdminMutate(config, token, request.action, request.input, log);
      switch (answer.kind) {
        case "done":
          return { kind: "done" };
        case "refused":
          return answer;
        case "not_ready":
          return { kind: "refused", message: words.notReady };
        case "signed_out":
          return { kind: "refused", message: words.signInAgain };
        case "not_allowed":
          return { kind: "refused", message: words.notAllowed };
        case "unconfirmed":
          return { kind: "unconfirmed", message: words.unconfirmed };
      }
    },
  );
  // Also after a refusal: somebody else may have changed it first, and the page then shows what is there.
  revalidatePath(STAFF_ROUTES.system.path);
  return result;
}
