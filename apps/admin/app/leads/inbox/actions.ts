"use server";

import { LEAD_TYPES } from "@autoverse/types";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { callAdminMutate, type MutateResult } from "../../../lib/admin-mutate";
import type { StaffMember } from "../../../lib/auth/decide";
import type { StaffAccess } from "../../../lib/auth/roles";
import { evaluateStaff } from "../../../lib/auth/staff";
import { requestCars } from "../../../lib/cars/car-map";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import type { Logger } from "../../../lib/log";
import { runPageAction, type PageAction } from "../../../lib/page-action";
import { STAFF_ROUTES } from "../../../lib/routes";
import { LEAD_STATUSES, OLDER_STATUSES } from "../lead-words";
import { failureCopy, inboxCopy, NOTE_MAX_LENGTH } from "./copy";
import { rowMaker } from "../rows";
import { exportFile, ExportAnswer, OlderExportAnswer } from "./export-file";
import type { ExportResult, Failed, RevealResult, SaveResult } from "./types";

// Everything the page does to a lead: reveal, status, note, and the new leads' export. lib/page-action.ts checks the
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
const olderId = z.number().int().positive();
const OlderReveal = Reveal.extend({ id: olderId });
const OlderStatus = z.strictObject({
  id: olderId,
  status: z.enum(OLDER_STATUSES),
  expected_status: z.enum(OLDER_STATUSES),
});
const OlderNote = Note.extend({ id: olderId });
const OlderExport = z.strictObject({ ids: z.array(olderId).min(1).max(500) });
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

type Kind = "new" | "older";
const page = (action: string, access: StaffAccess, kind: Kind): PageAction => ({
  flag: kind === "older" ? FLAGS.adminOlderLeads : FLAGS.adminLeads,
  guard: (supabase, log) => evaluateStaff(supabase, "leads", access, log),
  path: STAFF_ROUTES.leads.path,
  words: kind === "older" ? { ...failureCopy, pageOff: failureCopy.olderOff } : failureCopy,
  onRefused: (log, reason) => log("warn", "lead_action_refused", { action, reason }),
});

/** The checks, then the call. A Failed is the answer; anything else is the action's data. */
async function run(
  action: string,
  schema: z.ZodType<Record<string, unknown>>,
  input: unknown,
  access: StaffAccess = "w",
  kind: Kind = "new",
): Promise<{ ok: true; data: unknown; log: Logger; staff: StaffMember } | Failed> {
  // The older requests' own switch is on top of the page's.
  if (kind === "older" && !(await isFlagEnabled(FLAGS.adminLeads, ADMIN_DISTINCT_ID)))
    return failed(failureCopy.pageOff);
  let staff: StaffMember | null = null;
  const checked = page(action, access, kind);
  const result = await runPageAction(
    {
      ...checked,
      guard: async (supabase, log) => {
        const guard = await checked.guard(supabase, log);
        if (guard.kind === "allow") staff = guard.staff;
        return guard;
      },
    },
    schema,
    input,
    async ({ config, token, request, log }) => {
      const answer = await callAdminMutate(config, token, action, request, log);
      return answer.kind === "done" ? { ...answer, log } : answer;
    },
  );
  return result.kind === "done"
    ? { ok: true, data: result.data, log: result.log, staff: staff! }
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
  const action = "reveal_lead_contact";
  return shown(action, field, await run(action, Reveal, { id: leadId, field }, "r"));
}

function shown(
  action: string,
  field: string,
  result: Awaited<ReturnType<typeof run>>,
): RevealResult {
  if (!result.ok) return result;
  const answer = RevealAnswer.safeParse(result.data);
  if (!answer.success || answer.data.field !== field) return unreadable(result.log, action);
  return { ok: true, value: answer.data.value };
}

// The same three for an older request, whose id is a number.
export async function revealOlderContact(leadId: string, field: string): Promise<RevealResult> {
  const action = "reveal_legacy_lead_contact";
  const input = { id: Number(leadId), field };
  return shown(action, field, await run(action, OlderReveal, input, "r", "older"));
}

/** `seen`: the status on the screen. If somebody else changed it since, nothing is saved. */
export async function setOlderStatus(
  seen: string,
  leadId: string,
  status: string,
): Promise<SaveResult> {
  const input = { id: Number(leadId), status, expected_status: seen };
  return saved(await run("set_legacy_lead_status", OlderStatus, input, "w", "older"), true);
}

export async function addOlderNote(leadId: string, note: string): Promise<SaveResult> {
  const input = { id: Number(leadId), note };
  return saved(await run("add_legacy_lead_note", OlderNote, input, "w", "older"));
}

const Both = z.object({ fresh: z.unknown(), older: z.array(z.unknown()) });

/** One list's part of an export, read and counted: a cut answer is never a whole file. */
async function part<T extends { leads: number; rows: unknown[] }>(
  action: string,
  answer: z.ZodType<T>,
  ran: ReturnType<typeof run>,
): Promise<{ ok: true; data: T; staff: StaffMember } | Failed> {
  const result = await ran;
  if (!result.ok) return result;
  const read = answer.safeParse(result.data);
  if (!read.success || read.data.rows.length !== read.data.leads)
    return unreadable(result.log, action);
  return { ok: true, data: read.data, staff: result.staff };
}

/**
 * What the list shows, in one file. The two lists are two functions of the database, so an export of both is two
 * of the person's five in a day, and two audit rows. The older ones are asked first: refused, nothing was
 * exported. If then the new ones are refused, the older ones are recorded already, so the file has them and the
 * page says what isn't in it.
 */
export async function exportLeads(request: unknown): Promise<ExportResult> {
  const asked = Both.safeParse(request);
  const { fresh = null, older = [] } = asked.success ? asked.data : {};
  const olderPart =
    older.length > 0
      ? await part(
          "export_legacy_leads",
          OlderExportAnswer,
          run("export_legacy_leads", OlderExport, { ids: older }, "w", "older"),
        )
      : null;
  if (olderPart && !olderPart.ok) return olderPart;
  // With nothing asked for, this is what refuses it, after the checks.
  const freshPart =
    fresh !== null || !olderPart
      ? await part("export_leads", ExportAnswer, run("export_leads", Export, fresh))
      : null;
  if (freshPart && !freshPart.ok && !olderPart) return freshPart;
  const cars = olderPart ? (await requestCars(olderPart.staff)).map : null;
  return exportFile(
    freshPart?.ok ? freshPart.data : null,
    olderPart?.data ?? null,
    rowMaker(cars?.state === "ok" ? cars.sides : [], false).placeOf,
    freshPart && !freshPart.ok ? inboxCopy.export.newMissing(freshPart.reason) : null,
    new Date(),
  );
}

export async function setLeadStatus(leadId: string, status: string): Promise<SaveResult> {
  return saved(await run("set_lead_status", Status, { id: leadId, status }));
}

export async function addLeadNote(leadId: string, note: string): Promise<SaveResult> {
  return saved(await run("add_lead_note", Note, { id: leadId, note }));
}

/** Reads the lead again after anything that may have changed it; `again`: also after a refusal. */
function saved(result: { ok: true } | Failed, again = false): SaveResult {
  if (result.ok || result.unconfirmed || again) revalidatePath(STAFF_ROUTES.leads.path);
  return result.ok ? { ok: true } : result;
}
