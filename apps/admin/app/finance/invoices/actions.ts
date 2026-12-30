"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "../../../lib/action-result";
import { callAdminMutate, type MutateResult } from "../../../lib/admin-mutate";
import { evaluateStaff } from "../../../lib/auth/staff";
import { FLAGS } from "../../../lib/flags";
import { liveConfig } from "../../../lib/live/read";
import { runPageAction, type PageAction } from "../../../lib/page-action";
import { STAFF_ROUTES } from "../../../lib/routes";
import { DraftInput, InvoiceRequest, Nothing, SendInput } from "./contract";
import { invoicesCopy, invoicesFailure as words } from "./copy";
import { runMoney, sendClaimed } from "./server";

// Every change to an invoice and its payments. lib/page-action.ts checks the switch, the person and the request; then
// admin-mutate runs it with the person's own access token. The database checks again and is what protects them: the
// role, the number, that only a draft changes, that nobody else changed it first, and a row in the history for each.
// No amount and no address is logged.

const PAGE: PageAction = {
  flag: FLAGS.adminInvoicesEdit,
  guard: (supabase, log) => evaluateStaff(supabase, "finance", "w", log),
  path: STAFF_ROUTES.finance.path,
  words,
  onRefused: (log, reason) => log("warn", "invoice_action_refused", { reason }),
};

/** Why it wasn't done; null when it was. */
function failure(answer: MutateResult): Exclude<ActionResult, { kind: "done" }> | null {
  switch (answer.kind) {
    case "done":
      return null;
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
/** Also after a refusal: somebody else may have changed it first, and the page then shows what is there. */
function fresh<T>(result: T): T {
  revalidatePath(PAGE.path);
  return result;
}

export type Saved = { kind: "done"; id: string } | Exclude<ActionResult, { kind: "done" }>;

export async function saveDraft(input: unknown): Promise<Saved> {
  return fresh(
    await runPageAction(PAGE, DraftInput, input, async (send): Promise<Saved> => {
      const answer = await callAdminMutate(
        send.config,
        send.token,
        "save_invoice",
        send.request,
        send.log,
      );
      const failed = failure(answer);
      if (failed) return failed;
      const saved = z
        .object({ id: z.guid() })
        .safeParse(answer.kind === "done" ? answer.data : null);
      return saved.success
        ? { kind: "done", id: saved.data.id }
        : { kind: "unconfirmed", message: words.unconfirmed };
    }),
  );
}

export async function runInvoiceAction(input: unknown): Promise<ActionResult> {
  return fresh(
    await runPageAction(PAGE, InvoiceRequest, input, async (send): Promise<ActionResult> => {
      const { action, input: asked } = send.request;
      const answer = await callAdminMutate(send.config, send.token, action, asked, send.log);
      return failure(answer) ?? { kind: "done" };
    }),
  );
}

/**
 * The claim first, then the email. Once claimed, the invoice isn't a draft, so nobody can send it again: whatever is
 * lost on the way, no second email leaves by itself.
 */
export async function sendInvoice(input: unknown): Promise<ActionResult> {
  return fresh(
    await runPageAction(PAGE, SendInput, input, async (send): Promise<ActionResult> => {
      const { config, token, request, log } = send;
      const source = liveConfig();
      if (!source) return { kind: "refused", message: words.notConnected };
      const unknown: ActionResult = { kind: "unconfirmed", message: words.sendUnknown };
      const answer = await callAdminMutate(config, token, "send_invoice", request, log);
      const failed = failure(answer);
      if (failed) return failed.kind === "unconfirmed" ? unknown : failed;
      const claim = z
        .object({ send_id: z.guid() })
        .safeParse(answer.kind === "done" ? answer.data : null);
      if (!claim.success) return unknown;
      const { outcome, recorded } = await sendClaimed(source, claim.data.send_id, log);
      switch (outcome) {
        case "sent":
          return recorded
            ? { kind: "done" }
            : { kind: "unconfirmed", message: words.sentNotRecorded };
        case "failed":
          return recorded
            ? { kind: "refused", message: words.notSent }
            : { kind: "unconfirmed", message: words.notSentNotRecorded };
        case "unknown":
          return unknown;
        case "no_email":
        case "not_started": {
          // Given back. The database refuses that if the server did take it.
          const back = await callAdminMutate(
            config,
            token,
            "settle_invoice_send",
            { send_id: claim.data.send_id, arrived: false },
            log,
          );
          if (back.kind !== "done") return unknown;
          return {
            kind: "refused",
            message: outcome === "no_email" ? words.noEmail : words.notStarted,
          };
        }
      }
    }),
  );
}

export type Ran = { kind: "done"; said: string } | Exclude<ActionResult, { kind: "done" }>;

export async function runMoneyWork(input: unknown): Promise<Ran> {
  return fresh(
    await runPageAction(PAGE, Nothing, input, async (send): Promise<Ran> => {
      const c = invoicesCopy.run;
      const source = liveConfig();
      if (!source) return { kind: "refused", message: words.notConnected };
      const asked = await callAdminMutate(send.config, send.token, "ask_money_run", {}, send.log);
      const failed = failure(asked);
      if (failed) return failed;
      const run = await runMoney(source, send.log);
      switch (run.kind) {
        case "ran":
          return {
            kind: "done",
            said: [c.done(run.drafted, run.overdue), run.failed && c.part]
              .filter(Boolean)
              .join(" "),
          };
        case "running":
          return { kind: "refused", message: c.running };
        case "off":
          return { kind: "refused", message: words.notConnected };
        case "no_answer":
          return { kind: "unconfirmed", message: c.slow };
      }
    }),
  );
}
