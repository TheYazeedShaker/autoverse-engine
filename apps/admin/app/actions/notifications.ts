"use server";

import { z } from "zod";
import { callAdminMutate } from "../../lib/admin-mutate";
import type { ActionResult } from "../../lib/action-result";
import { evaluateStaff } from "../../lib/auth/staff";
import { shellCopy } from "../../lib/copy";
import { FLAGS } from "../../lib/flags";
import { runPageAction, type PageAction } from "../../lib/page-action";
import { NOTIFICATIONS_READ } from "../../lib/shell/notifications";

// Marks notifications as read, for the signed-in person alone. lib/page-action.ts checks the switch, the person
// and the request; the database marks only what this person is given. Nothing is read again: the bell keeps
// what was marked, and the next page has it from the database. Marking twice is harmless, so a lost answer is
// only "try again".

const words = shellCopy.bell.failure;
const PAGE: PageAction = {
  flag: FLAGS.adminRoleNotifications,
  guard: (supabase, log) => evaluateStaff(supabase, "overview", "r", log),
  path: "/",
  words,
  onRefused: (log, reason) => log("warn", "notification_action_refused", { reason }),
};
const Keys = z.strictObject({
  keys: z
    .array(z.string().regex(/^[a-z_]+:[A-Za-z0-9:._-]{1,200}$/))
    .min(1)
    .max(NOTIFICATIONS_READ),
});

export async function markNotificationsRead(keys: string[]): Promise<ActionResult> {
  return runPageAction(PAGE, Keys, { keys }, async ({ config, token, request, log }) => {
    const answer = await callAdminMutate(config, token, "mark_notifications_read", request, log);
    switch (answer.kind) {
      case "done":
        return { kind: "done" };
      case "not_ready":
        return { kind: "refused", message: words.notReady };
      case "signed_out":
        return { kind: "refused", message: words.signInAgain };
      case "not_allowed":
        return { kind: "refused", message: words.notAllowed };
      case "refused":
      case "unconfirmed":
        return { kind: "refused", message: words.notSaved };
    }
  });
}
