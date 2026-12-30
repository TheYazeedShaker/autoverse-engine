"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "../../lib/action-result";
import { callAdminMutate } from "../../lib/admin-mutate";
import { evaluateStaff } from "../../lib/auth/staff";
import { FLAGS } from "../../lib/flags";
import { runPageAction, type PageAction, type Send } from "../../lib/page-action";
import { STAFF_ROUTES } from "../../lib/routes";
import { validName } from "../staff/invite-rules";
import { nameFailure as words } from "./copy";

// A person's name: their own, for every active staff member, and another's, for who may change Staff.
// lib/page-action.ts checks the switch, the person and the request; then admin-mutate runs it with the person's
// own access token, and the database decides whose name it may be. A name is never logged.

const name = z.string().trim().refine(validName);
/** What the person was looking at; null for no name. */
const expected = z.string().nullable();
const Own = z.strictObject({ name, expected_name: expected });
const Other = z.strictObject({ user_id: z.guid(), name, expected_name: expected });

const page = (path: string, guard: PageAction["guard"]): PageAction => ({
  flag: FLAGS.adminProfile,
  guard,
  path,
  words,
  onRefused: (log, reason) => log("warn", "name_change_refused", { reason }),
});

export async function setOwnName(input: unknown): Promise<ActionResult> {
  const result = await runPageAction(
    page(STAFF_ROUTES.profile.path, (supabase, log) => evaluateStaff(supabase, null, "r", log)),
    Own,
    input,
    (send) => mutate("set_own_name", send),
  );
  // The button at the top right has the name too, on every page.
  revalidatePath("/", "layout");
  return result;
}

export async function setStaffName(input: unknown): Promise<ActionResult> {
  const result = await runPageAction(
    page(STAFF_ROUTES.staff.path, (supabase, log) => evaluateStaff(supabase, "staff", "w", log)),
    Other,
    input,
    (send) => mutate("set_staff_name", send),
  );
  revalidatePath(STAFF_ROUTES.staff.path);
  return result;
}

async function mutate(
  action: "set_own_name" | "set_staff_name",
  { config, token, request, log }: Send<Record<string, unknown>>,
): Promise<ActionResult> {
  const answer = await callAdminMutate(config, token, action, request, log);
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
}
