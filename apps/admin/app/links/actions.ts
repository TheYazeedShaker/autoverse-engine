"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { z as schema } from "zod";
import type { ActionResult } from "../../lib/action-result";
import { callAdminMutate, type MutateResult } from "../../lib/admin-mutate";
import type { StaffAccess, StaffArea } from "../../lib/auth/roles";
import { serverClient } from "../../lib/auth/server";
import { evaluateStaff } from "../../lib/auth/staff";
import { FLAGS } from "../../lib/flags";
import { runPageAction, type PageAction } from "../../lib/page-action";
import { STAFF_ROUTES } from "../../lib/routes";
import { checkAll } from "./check";
import { HideLink, SaveLink } from "./contract";
import { linksFailure as words } from "./copy";
import { DAILY_MS, isDue } from "./model";
import { readStaffLinks } from "./read";

// What the Links page changes. lib/page-action.ts checks the switch, the person and the request; then
// admin-mutate runs it with the person's own access token, and the database checks again. Changing a link needs
// the brochures area; asking whether they work, only what opens the admin.
//
// Nothing here logs an address or a word of a link.

const page = (area: StaffArea, access: StaffAccess): PageAction => ({
  flag: FLAGS.adminLinks,
  guard: (supabase, log) => evaluateStaff(supabase, area, access, log),
  path: STAFF_ROUTES.links.path,
  words,
  onRefused: (log, reason) => log("warn", "link_action_refused", { reason }),
});

function explain(answer: MutateResult): ActionResult {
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

async function change(
  action: string,
  shape: z.ZodType<Record<string, unknown>>,
  input: unknown,
): Promise<ActionResult> {
  const result = await runPageAction(
    page("brochures", "w"),
    shape,
    input,
    async ({ config, token, request, log }) =>
      explain(await callAdminMutate(config, token, action, request, log)),
  );
  // Also after a refusal: somebody else may have changed it first, and the page then shows what is there.
  revalidatePath(STAFF_ROUTES.links.path);
  return result;
}

export async function saveLink(input: unknown): Promise<ActionResult> {
  return change("save_staff_link", SaveLink, input);
}

export async function hideLink(input: unknown): Promise<ActionResult> {
  return change("hide_staff_link", HideLink, input);
}

/** Pressing again at once asks nobody again. */
const FRESH_MS = 30_000;

/** "Check now": asks each link this person sees once, from here, and keeps what came back. */
export async function checkLinks(): Promise<ActionResult> {
  return check(FRESH_MS);
}

/**
 * The same, by itself when somebody opens the page: only the links whose last check is more than a day old, or
 * that were never checked. The list is read again here, so what a colleague has just checked isn't asked again.
 */
export async function checkLinksDaily(): Promise<ActionResult> {
  return check(DAILY_MS);
}

async function check(olderThan: number): Promise<ActionResult> {
  const result = await runPageAction(
    page("overview", "r"),
    schema.strictObject({}),
    {},
    async ({ config, token, log }): Promise<ActionResult> => {
      const read = await readStaffLinks(await serverClient(), log);
      if (read === "missing" || read === "failed")
        return { kind: "refused", message: words.notChecked };
      const now = Date.now();
      const due = read.links.filter((l) => isDue(l.offline, l.checked_at, olderThan, now));
      if (due.length === 0) return { kind: "done" };
      const results = (await checkAll(due)).map(({ link, ok }) => ({
        id: link.id,
        url: link.url,
        ok,
      }));
      log("info", "staff_links_checked", {
        daily: olderThan === DAILY_MS,
        asked: results.length,
        failed: results.filter((r) => !r.ok).length,
      });
      return explain(await callAdminMutate(config, token, "staff_links_checked", { results }, log));
    },
  );
  revalidatePath(STAFF_ROUTES.links.path);
  return result;
}
