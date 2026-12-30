"use server";

import { LEAD_TYPES } from "@autoverse/types";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { callAdminMutate, type MutateResult } from "../../../lib/admin-mutate";
import type { StaffAccess } from "../../../lib/auth/roles";
import { requestLogger, requireConfig, serverClient } from "../../../lib/auth/server";
import { evaluateStaff } from "../../../lib/auth/staff";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import type { Logger } from "../../../lib/log";
import { STAFF_ROUTES, withNext } from "../../../lib/routes";
import { LEAD_STATUSES } from "../lead-words";
import { failureCopy, NOTE_MAX_LENGTH } from "./copy";
import { exportFile, ExportAnswer } from "./export-file";
import type { ExportResult, Failed, RevealResult, SaveResult } from "./types";

// Everything the inbox does to a lead: reveal, export, status, note. A server action is a POST anyone
// can send, so each one checks everything itself, in this order: the page's flag (the kill path), the
// full staff guard (reading leads is enough to reveal, everything else changes the leads area), the
// request's shape. Then admin-mutate runs it with the person's own access token. The database checks
// again and is what protects the leads: owner and operations, and for a reveal sales and marketing too;
// one audit entry for each reveal and export, and a cap on both.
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

/** The checks, then the call. A Failed is the answer; anything else is the action's data. */
async function run(
  action: string,
  schema: z.ZodType<Record<string, unknown>>,
  input: unknown,
  access: StaffAccess = "w",
): Promise<{ ok: true; data: unknown; log: Logger } | Failed> {
  const log = await requestLogger();
  const refuse = (reason: string, message: string) => {
    log("warn", "lead_action_refused", { action, reason });
    return failed(message);
  };
  if (!(await isFlagEnabled(FLAGS.adminLeads, ADMIN_DISTINCT_ID)))
    return refuse("flag_off", failureCopy.pageOff);

  const supabase = await serverClient();
  const guard = await evaluateStaff(supabase, "leads", access, log);
  switch (guard.kind) {
    case "allow":
      break;
    case "signed_out":
      return redirect(withNext("/sign-in", STAFF_ROUTES.leads.path));
    case "needs_totp":
      return redirect(withNext("/sign-in/verify", STAFF_ROUTES.leads.path));
    case "not_staff":
    case "inactive":
      return redirect(`/auth/end?reason=${guard.kind}`);
    case "no_access":
      return failed(failureCopy.notAllowed);
    case "error":
      return failed(failureCopy.guardFailed);
  }

  const request = schema.safeParse(input);
  if (!request.success) return refuse("invalid", failureCopy.invalid);

  // The token the guard has just verified, only to pass on: the database verifies it again.
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return refuse("no_token", failureCopy.signInAgain);
  const result = await callAdminMutate(requireConfig(), token, action, request.data, log);
  return result.kind === "done" ? { ok: true, data: result.data, log } : explain(result);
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
