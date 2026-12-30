"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "../../../lib/action-result";
import { callAdminMutate } from "../../../lib/admin-mutate";
import { serverClient } from "../../../lib/auth/server";
import { evaluateStaff } from "../../../lib/auth/staff";
import { FLAGS } from "../../../lib/flags";
import { runPageAction, type PageAction } from "../../../lib/page-action";
import { STAFF_ROUTES } from "../../../lib/routes";
import { readCar } from "../read";
import { MarketRequest, toMutate } from "./contract";
import { marketsFailure as words } from "./copy";
import { brochuresOnSite } from "./on-site";

// Every change to a car's and a brand's markets. lib/page-action.ts checks the switch, the person and the
// request; then admin-mutate runs it with the person's own access token. The database checks again and is what
// protects them: the role, what keeps a market, that nobody else changed it first, and an audit row for each.
// One thing it can't check is asked here first: a brochure the brochure site draws from its own files.

const PAGE: PageAction = {
  flag: FLAGS.adminCarMarkets,
  guard: (supabase, log) => evaluateStaff(supabase, "catalogue", "w", log),
  path: STAFF_ROUTES.catalogue.path,
  words,
  onRefused: (log, reason) => log("warn", "market_action_refused", { reason }),
};

export async function runMarketAction(input: unknown): Promise<ActionResult> {
  const result = await runPageAction(
    PAGE,
    MarketRequest,
    input,
    async ({ config, token, request, log }): Promise<ActionResult> => {
      if (request.action === "remove_car_market") {
        const supabase = await serverClient();
        const car = await readCar(supabase, request.input.model_id, log);
        const site =
          car.kind === "ok" ? await brochuresOnSite(supabase, car.data, log) : { kind: "unknown" };
        if (site.kind === "unknown") return { kind: "refused", message: words.siteUnknown };
        if ("markets" in site && site.markets.includes(request.input.market))
          return { kind: "refused", message: words.onSite };
      }
      const answer = await callAdminMutate(config, token, request.action, toMutate(request), log);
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
