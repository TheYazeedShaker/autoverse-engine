"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "../../../lib/action-result";
import { callAdminMutate } from "../../../lib/admin-mutate";
import { evaluateStaff } from "../../../lib/auth/staff";
import { FLAGS } from "../../../lib/flags";
import { runPageAction, type PageAction } from "../../../lib/page-action";
import { STAFF_ROUTES } from "../../../lib/routes";
import { PriceRequest } from "./contract";
import { pricesFailure as words } from "./copy";

// Every change to a car's prices and its Arabic name. lib/page-action.ts checks the switch, the person and the
// request; then admin-mutate runs it with the person's own access token. The database checks again and is what
// protects them: that only an owner or operations sets a price, that nobody else changed it first, and an audit
// row and a row of history for each.

const PAGE: PageAction = {
  flag: FLAGS.adminCarPrices,
  guard: (supabase, log) => evaluateStaff(supabase, "catalogue", "w", log),
  path: STAFF_ROUTES.catalogue.path,
  words,
  onRefused: (log, reason) => log("warn", "price_action_refused", { reason }),
};

export async function runPriceAction(input: unknown): Promise<ActionResult> {
  const result = await runPageAction(
    PAGE,
    PriceRequest,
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
  revalidatePath(PAGE.path);
  return result;
}
