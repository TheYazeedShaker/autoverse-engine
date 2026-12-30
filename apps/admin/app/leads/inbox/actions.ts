"use server";

import { LEAD_TYPES } from "@autoverse/types";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { callAdminMutate, type MutateResult } from "../../../lib/admin-mutate";
import type { StaffAccess } from "../../../lib/auth/roles";
import { evaluateStaff } from "../../../lib/auth/staff";
import { FLAGS } from "../../../lib/flags";
import type { Logger } from "../../../lib/log";
import { runPageAction, type PageAction } from "../../../lib/page-action";
import { STAFF_ROUTES } from "../../../lib/routes";
import { LEAD_STATUSES } from "../lead-words";
import { failureCopy, NOTE_MAX_LENGTH } from "./copy";
import { exportFile, ExportAnswer } from "./export-file";
import type { ExportResult, Failed, RevealResult, SaveResult } from "./types";

// Everything the inbox does to a lead: reveal, export, status, note. lib/page-action.ts checks the
// page's flag, the person and the request; then admin-mutate runs it with the person's own access token.
// Reading leads is enough to reveal; everything else changes the leads area. The database checks again
// and is what protects the leads: owner and operations, and for a reveal sales and marketing too; one
// audit entry for each reveal and export, and a cap on both.
//
// Nothing here logs an input or an answer.

const id = z.guid();
const Reveal = z.strictObject({ id, field: z.enum(["phone", "email"]) });
const RevealAnswer = z.object({ field: z.enum(["phone", "email"]), value: z.string().min(1) });
const Status = z.strictObject({ id, status: z.enum(LEAD_STATUSES) });
const Note = z.strictObject({ id, note: z.string().trim().min(1).max(NOTE_MAX_LENGTH) });
const Export = z.strictObject({
  market: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullable(),
  type: z.enum(LEAD_TYPES).nullable(),
  status: z.enum(LEAD_STATUSES).nullable(),
  from: z.iso.date().nullable(),
  to: z.iso.date().nullable(),
});

const failed = (reason: string, unconfirmed = false): Failed =>
  unconfirmed ? { ok: false, reason, unconfirmed } : { ok: false, reason };

const page = (action: string, access: StaffAccess): PageAction => ({
  flag: FLAGS.adminLeads,
  guard: (supabase, log) => evaluateStaff(supabase, "leads", access, log),
  path: STAFF_ROUTES.leads.path,
  words: failureCopy,
  onRefused: (log, reason) => log("warn", "lead_action_refused", { action, reason }),
});

/** The checks, then the call. A Failed is the answer; anything else is the action's data. */
async function run(
  action: string,
  schema: z.ZodType<Record<string, unknown>>,
  input: unknown,
  access: StaffAccess = "w",
): Promise<{ ok: true; data: unknown; log: Logger } | Failed> {
  const result = await runPageAction(
    page(action, access),
    schema,
    input,
    async ({ config, token, request, log }) => {
      const answer = await callAdminMutate(config, token, action, request, log);
      return answer.kind === "done" ? { ...answer, log } : answer;
    },
  );
  return result.kind === "done"
    ? { ok: true, data: result.data, log: result.log }
    : explain(result);
}

function explain(result: Exclude<MutateResult, { kind: "done" }>): Failed {
  switch (result.kind) {
    case "refused":
      return failed(result.message);
    case "not_ready":
      return failed(failureCopy.notReady);
    case "signed_out":
      return failed(failureCopy.signInAgain);
    case "not_allowed":
      return failed(failureCopy.notAllowed);
    case "unconfirmed":
      return failed(failureCopy.unconfirmed, true);
  }
}

/** An answer that isn't what the action gives: the call landed, so it was recorded, but shows nothing. */
function unreadable(log: Logger, action: string): Failed {
  log("error", "lead_action_unreadable", { action });
  return failed(failureCopy.unreadable, true);
}

export async function revealLeadContact(leadId: string, field: string): Promise<RevealResult> {
  const result = await run("reveal_lead_contact", Reveal, { id: leadId, field }, "r");
  if (!result.ok) return result;
  const answer = RevealAnswer.safeParse(result.data);
  if (!answer.success || answer.data.field !== field)
    return unreadable(result.log, "reveal_lead_contact");
  return { ok: true, value: answer.data.value };
}

export async function exportLeads(request: unknown): Promise<ExportResult> {
  const result = await run("export_leads", Export, request);
  if (!result.ok) return result;
  const answer = ExportAnswer.safeParse(result.data);
  if (!answer.success || answer.data.rows.length !== answer.data.leads)
    return unreadable(result.log, "export_leads");
  return exportFile(answer.data, new Date());
}

export async function setLeadStatus(leadId: string, status: string): Promise<SaveResult> {
  return saved(await run("set_lead_status", Status, { id: leadId, status }));
}

export async function addLeadNote(leadId: string, note: string): Promise<SaveResult> {
  return saved(await run("add_lead_note", Note, { id: leadId, note }));
}

/** Reads the lead again after anything that may have changed it. */
function saved(result: { ok: true } | Failed): SaveResult {
  if (result.ok || result.unconfirmed) revalidatePath(STAFF_ROUTES.leads.path);
  return result.ok ? { ok: true } : result;
}
