"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "../../lib/action-result";
import { ADMIN_MUTATE_TIMEOUT_MS, callAdminMutate } from "../../lib/admin-mutate";
import { evaluateStaff } from "../../lib/auth/staff";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { runPageAction, type PageAction } from "../../lib/page-action";
import { STAFF_ROUTES } from "../../lib/routes";
import { ClientsRequest } from "./contract";
import { clientsFailure as words } from "./edit-copy";

// Every change on the Clients page. lib/page-action.ts checks the switch, the person and the request; then
// admin-mutate, or client-people for the two that send an email, runs it with the person's own access token, and
// the database checks again and records it. Owner, operations and sales: whoever may change clients.
//
// Nothing here logs an input: a name, an address or a note is never in a log.

const PAGE: PageAction = {
  flag: FLAGS.adminClientsEdit,
  guard: (supabase, log) => evaluateStaff(supabase, "clients", "w", log),
  path: STAFF_ROUTES.clients.path,
  words,
  onRefused: (log, reason) => log("warn", "clients_action_refused", { reason }),
};

/** The database, Auth's email and the database again, each at most 10 s. */
const EMAIL_TIMEOUT_MS = 35_000;
const Added = z.object({ id: z.guid() });

export type ClientsResult = ActionResult & {
  /** The client that was added. */
  id?: string;
};

export async function changeClient(input: unknown): Promise<ClientsResult> {
  // The page's own switch comes first: without the page there is nothing to change.
  if (!(await isFlagEnabled(FLAGS.adminClients, ADMIN_DISTINCT_ID)))
    return { kind: "refused", message: words.pageOff };
  const result = await runPageAction(
    PAGE,
    ClientsRequest,
    input,
    async ({ config, token, request, log }): Promise<ClientsResult> => {
      const email = request.action === "invite" || request.action === "resend";
      const answer = await callAdminMutate(
        config,
        token,
        request.action,
        request.input,
        log,
        email ? EMAIL_TIMEOUT_MS : ADMIN_MUTATE_TIMEOUT_MS,
        email ? "client-people" : "admin-mutate",
      );
      switch (answer.kind) {
        case "done": {
          const added = request.action === "add_client" ? Added.safeParse(answer.data) : null;
          return added?.success ? { kind: "done", id: added.data.id } : { kind: "done" };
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
          return { kind: "unconfirmed", message: words.unconfirmed };
      }
    },
  );
  // Also after a refusal: somebody else may have changed it first, and the page then shows what is there.
  revalidatePath(PAGE.path);
  return result;
}
