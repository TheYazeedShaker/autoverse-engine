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
import { PublishRequest, TakeDownRequest } from "./contract";
import { oneFailure as words, whyRefused } from "./copy";
import { publishAsked, readDraft } from "./server";

// Publishing a brochure, putting an older version back and taking one down. lib/page-action.ts checks the switch, the
// person and the request; then admin-mutate runs it with the person's own access token, and the database checks again and
// records it. Publishing has a second half: the configurator server takes the database's request, once, makes the page
// and hands it back. Taking down has none, so it works whatever that server does.
//
// Nothing here logs an input: who agreed at the client is never in a log.

const PAGE: PageAction = {
  flag: FLAGS.adminBrochurePublish,
  guard: (supabase, log) => evaluateStaff(supabase, "brochures", "w", log),
  path: STAFF_ROUTES.brochures.path,
  words,
  onRefused: (log, reason) => log("warn", "brochure_action_refused", { reason }),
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
  if (!(await isFlagEnabled(FLAGS.adminBrochures, ADMIN_DISTINCT_ID)))
    return { kind: "refused", message: words.pageOff };
  const result = await run();
  revalidatePath(PAGE.path);
  return result;
}

export async function publishBrochure(input: unknown): Promise<ActionResult> {
  return onPage(() =>
    runPageAction(PAGE, PublishRequest, input, async (send): Promise<ActionResult> => {
      const { config, token, request, log } = send;
      const refused = (message: string) => ({ kind: "refused", message }) as const;
      // Asked first, so that a page that can't go out leaves no request waiting.
      const source = liveConfig();
      if (!source) return refused(words.notConnected);
      const { brand, market, model } = request;
      const now = await readDraft(source, { brand, market, model }, log);
      if (now.kind === "failed") return refused(words.noAnswer);
      if (now.kind === "off" || (now.kind === "ok" && !now.draft.can_publish))
        return refused(words.notMoved);
      if (
        request.action === "publish" &&
        (now.kind !== "ok" || now.draft.fingerprint !== request.fingerprint)
      )
        return refused(words.codes.changed);

      const answer = await callAdminMutate(config, token, "request_brochure_publish", request, log);
      const failed = failure(answer);
      if (failed) return failed;
      const asked = z
        .object({ request_id: z.guid() })
        .safeParse(answer.kind === "done" ? answer.data : null);
      if (!asked.success) return { kind: "unconfirmed", message: words.unconfirmed };
      const result = await publishAsked(source, asked.data.request_id, log);
      switch (result.outcome) {
        case "published":
          return { kind: "done" };
        case "refused":
          return refused(whyRefused(result.code, result.reasons));
        case "not_started":
          return refused(words.notStarted);
        case "unknown":
          return { kind: "unconfirmed", message: words.publishUnknown };
      }
    }),
  );
}

export async function takeDownBrochure(input: unknown): Promise<ActionResult> {
  return onPage(() =>
    runPageAction(PAGE, TakeDownRequest, input, async (send): Promise<ActionResult> => {
      const { config, token, request, log } = send;
      const answer = await callAdminMutate(config, token, "take_down_brochure", request, log);
      return failure(answer) ?? { kind: "done" };
    }),
  );
}
