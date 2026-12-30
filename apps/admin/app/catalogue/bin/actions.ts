"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "../../../lib/action-result";
import { callAdminMutate } from "../../../lib/admin-mutate";
import { evaluateStaff } from "../../../lib/auth/staff";
import { FLAGS } from "../../../lib/flags";
import { runPageAction, type PageAction } from "../../../lib/page-action";
import { STAFF_ROUTES } from "../../../lib/routes";
import { carsHref } from "../query";
import { BinRequest } from "./contract";
import { binFailure as words } from "./copy";

// Deleting and restoring a car or a brand. lib/page-action.ts checks the switch, the person and the request;
// then admin-mutate runs it with the person's own access token. The database checks again and is what protects
// them: the role, that a published car or a live brand stays, and a row in the history for each. Nothing is
// removed for good here.

const PAGE = {
  flag: FLAGS.adminRecycleBin,
  path: STAFF_ROUTES.catalogue.path,
  words,
  onRefused: (log, reason) => log("warn", "bin_action_refused", { reason }),
} satisfies Omit<PageAction, "guard">;

/** A car is the Catalogue's to change and a brand is the Clients area's, as the database has it. */
const GUARDS: Record<BinRequest["input"]["entity"], PageAction["guard"]> = {
  model: (supabase, log) => evaluateStaff(supabase, "catalogue", "w", log),
  brand: (supabase, log) => evaluateStaff(supabase, "clients", "w", log),
};

export async function runBinAction(input: unknown): Promise<ActionResult> {
  const asked = BinRequest.safeParse(input);
  // A request that isn't one is refused after the same checks as any other.
  const guard = GUARDS[asked.success ? asked.data.input.entity : "model"];
  const result = await runPageAction(
    { ...PAGE, guard },
    BinRequest,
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
  revalidatePath(PAGE.path);
  // Its own page is gone, so the person goes to where it is now.
  if (result.kind === "done" && asked.data?.action === "soft_delete")
    redirect(carsHref({ view: "deleted" }));
  return result;
}
