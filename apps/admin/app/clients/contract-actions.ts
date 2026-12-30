"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { callAdminMutate } from "../../lib/admin-mutate";
import { evaluateStaff } from "../../lib/auth/staff";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { runPageAction, type PageAction } from "../../lib/page-action";
import { STAFF_ROUTES } from "../../lib/routes";
import { contractFailure as words } from "./contract-copy";
import { ContractRequest, type ContractResult } from "./contract-request";

// Every change to a client's contract, charges, exceptions and top-ups. lib/page-action.ts checks the switch, the
// person and the request; then admin-mutate runs it with the person's own access token, and the database checks
// again and records it. The contract and its charges: whoever may change clients; an amount, only the owner.
// Exceptions and top-ups: whoever may change prices.
//
// Nothing here logs an input or an answer: an amount, a name or a note is never in a log.

const page = (guard: PageAction["guard"]): PageAction => ({
  flag: FLAGS.adminContractsEdit,
  guard,
  path: STAFF_ROUTES.clients.path,
  words,
  onRefused: (log, reason) => log("warn", "contracts_action_refused", { reason }),
});
const CONTRACT = page((supabase, log) => evaluateStaff(supabase, "clients", "w", log));
const PRICES = page((supabase, log) => evaluateStaff(supabase, "prices", "w", log));
/** Which of the two an action is; anything else is refused by the request's own check. */
const PRICE_ACTIONS = ["save_exception", "end_exception", "add_topup", "correct_topup"];

const figure = z.number().nullish();
const day = z.string().nullish();
const Use = z.object({
  status: z.string().nullable(),
  managed: z.boolean().nullable(),
  trial_ended: z.boolean(),
  tokens: z.object({
    monthly: figure,
    allowance: figure,
    term: z.boolean().optional(),
    period_from: day,
    period_to: day,
    packs: figure,
    total: figure,
  }),
  bills: z.boolean(),
  next_invoice_on: z.string().nullable(),
  configurators_pause_on: z.string().nullable(),
});
const Previewed = z.object({
  saved: z.literal(false),
  changed: z.boolean(),
  effect: z.object({
    confirm: z.string().nullable(),
    features: z.array(
      z.object({ key: z.string(), before: z.unknown().optional(), after: z.unknown().optional() }),
    ),
    before: Use,
    after: Use,
  }),
});

export async function changeContract(input: unknown): Promise<ContractResult> {
  // The page's own switch comes first: without the page there is nothing to change.
  if (!(await isFlagEnabled(FLAGS.adminClients, ADMIN_DISTINCT_ID)))
    return { kind: "refused", message: words.pageOff };
  const named = z.object({ action: z.string() }).safeParse(input);
  const which = named.success && PRICE_ACTIONS.includes(named.data.action) ? PRICES : CONTRACT;
  const result = await runPageAction(
    which,
    ContractRequest,
    input,
    async ({ config, token, request, log }): Promise<ContractResult> => {
      const looking = "preview" in request.input && request.input.preview;
      const answer = await callAdminMutate(config, token, request.action, request.input, log);
      switch (answer.kind) {
        case "done": {
          if (!looking) return { kind: "done" };
          const got = Previewed.safeParse(answer.data);
          if (!got.success) return { kind: "refused", message: words.noAnswer };
          const { changed, effect } = got.data;
          return { kind: "done", preview: { changed, effect } };
        }
        case "refused":
          return answer;
        case "not_ready":
          return { kind: "refused", message: words.notReady };
        case "signed_out":
          return { kind: "refused", message: words.signInAgain };
        case "not_allowed":
          return { kind: "refused", message: words.notAllowed };
        case "unconfirmed":
          // A preview saves nothing, whether or not its answer arrived.
          return looking
            ? { kind: "refused", message: words.noAnswer }
            : { kind: "unconfirmed", message: words.unconfirmed };
      }
    },
  );
  // Also after a refusal: somebody else may have changed it first, and the page then shows what is there.
  if (result.kind !== "done" || !("preview" in result)) revalidatePath(STAFF_ROUTES.clients.path);
  return result;
}
