"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "../../../lib/action-result";
import { callAdminMutate, type MutateResult } from "../../../lib/admin-mutate";
import { evaluateStaff } from "../../../lib/auth/staff";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { liveConfig } from "../../../lib/live/read";
import { runPageAction, type PageAction } from "../../../lib/page-action";
import { STAFF_ROUTES } from "../../../lib/routes";
import { sendClaimed } from "../../finance/invoices/server";
import { ReportRequest, SendReport } from "./contract";
import { reportFailure as words } from "./copy";

// Every change to a client's monthly report. lib/page-action.ts checks the switch, the person and the request; then
// admin-mutate runs it with the person's own access token, and the database checks again and records it: the role, that
// the month is over, that the address is one of the client's, that nobody else changed it first. A sending is claimed
// there once; the configurator server takes the claim and emails it, as for an invoice.
//
// Nothing here logs an input: a note, an address or a figure is never in a log.

const PAGE: PageAction = {
  flag: FLAGS.adminClientReports,
  guard: (supabase, log) => evaluateStaff(supabase, "clients", "w", log),
  path: STAFF_ROUTES.clients.path,
  words,
  onRefused: (log, reason) => log("warn", "report_action_refused", { reason }),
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

/** The page's own switch first; and the page is read again also after a refusal, so it shows what is there. */
async function onPage(run: () => Promise<ActionResult>): Promise<ActionResult> {
  if (!(await isFlagEnabled(FLAGS.adminClients, ADMIN_DISTINCT_ID)))
    return { kind: "refused", message: words.pageOff };
  const result = await run();
  revalidatePath(PAGE.path);
  return result;
}

export async function changeReport(input: unknown): Promise<ActionResult> {
  return onPage(() =>
    runPageAction(PAGE, ReportRequest, input, async (send): Promise<ActionResult> => {
      const { action, input: asked } = send.request;
      const answer = await callAdminMutate(send.config, send.token, action, asked, send.log);
      return failure(answer) ?? { kind: "done" };
    }),
  );
}

export async function sendReport(input: unknown): Promise<ActionResult> {
  return onPage(() =>
    runPageAction(PAGE, SendReport, input, async (send): Promise<ActionResult> => {
      const { config, token, request, log } = send;
      const unknown = { kind: "unconfirmed", message: words.sendUnknown } as const;
      // Asked first: without the server there is nothing to claim.
      const source = liveConfig();
      if (!source) return { kind: "refused", message: words.notConnected };
      const answer = await callAdminMutate(config, token, "send_client_report", request, log);
      const failed = failure(answer);
      if (failed) return failed.kind === "unconfirmed" ? unknown : failed;
      const claim = z
        .object({ send_id: z.guid() })
        .safeParse(answer.kind === "done" ? answer.data : null);
      if (!claim.success) return unknown;
      const { outcome, recorded } = await sendClaimed(source, claim.data.send_id, log, "report");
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
            "settle_report_send",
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
