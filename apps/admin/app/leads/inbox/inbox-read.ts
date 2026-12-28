import { LEAD_TYPES } from "@autoverse/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../../../lib/auth/config";
import type { Logger } from "../../../lib/log";
import { LEAD_STATUSES } from "../lead-words";
import { MASKED_EMAIL, MASKED_PHONE } from "../older-read";
import { INBOX_PAGE_SIZE, type InboxQuery } from "./query";

// The new leads (public.admin_leads and public.admin_lead), read as the signed-in person. The
// database checks the person's role, masks every phone and email for every role, and says whether
// they may work leads. A row whose phone or email doesn't look masked is refused, not shown.
//
// Logs carry an outcome, a code and a count: never a row, an id or a filter's value.

const type = z.enum(LEAD_TYPES);
const status = z.enum(LEAD_STATUSES);
const count = z.number().int().nonnegative();

const LeadListRow = z.object({
  id: z.string(),
  created_at: z.string(),
  full_name: z.string(),
  phone_masked: z.string().regex(MASKED_PHONE),
  city: z.string().nullable(),
  type,
  status,
  market_code: z.string(),
  brand_name: z.string(),
  model_name: z.string().nullable(),
  source: z.string().nullable(),
});
export type LeadListRow = z.output<typeof LeadListRow>;

export const LeadsPage = z.object({
  total: count,
  people: count,
  can_work: z.boolean(),
  kpis: z.object({
    new_today: count,
    new_today_by_type: z.partialRecord(type, count),
    awaiting_first_contact: count,
    test_drives_7_days: count,
    test_drives_7_days_before: count,
  }),
  leads: z.array(LeadListRow).max(INBOX_PAGE_SIZE),
});
export type LeadsPage = z.output<typeof LeadsPage>;

const TimelineRow = z.object({
  id: z.string(),
  at: z.string(),
  event: z.enum(["captured", "status_change", "contact_attempt", "note", "score_update"]),
  from: status.nullable(),
  to: status.nullable(),
  source: z.string().nullable(),
  note: z.string().nullable(),
  note_withheld: z.boolean(),
  by_staff: z.boolean(),
  actor_name: z.string().nullable(),
});
export type TimelineRow = z.output<typeof TimelineRow>;

export const LeadDetailRow = LeadListRow.extend({
  email_masked: z.string().regex(MASKED_EMAIL).nullable(),
  trim_name: z.string().nullable(),
  preferred_time: z.string().nullable(),
  reference: z.string().nullable(),
  consent_text_version: z.string(),
  consent_at: z.string(),
  can_work: z.boolean(),
  timeline: z.array(TimelineRow),
});
export type LeadDetailRow = z.output<typeof LeadDetailRow>;

/** missing: the database doesn't have the function yet. not_found: no such lead. */
export type ReadFailure = { kind: "missing" | "refused" | "failed" | "not_found" };
type Read<T> = { kind: "ok"; data: T } | ReadFailure;

const FAILURES: Record<string, ReadFailure["kind"]> = {
  PGRST202: "missing",
  "42501": "refused",
  PT404: "not_found",
};

/** One read's answer: checked, or a failure with its code logged (never the message). */
function settle<T>(
  read: string,
  schema: z.ZodType<T>,
  answer: { data: unknown; error: { code?: string } | null },
  log: Logger,
): Read<T> {
  if (answer.error) {
    const kind = FAILURES[answer.error.code ?? ""] ?? "failed";
    log(kind === "failed" ? "error" : "warn", "leads_read_failed", {
      read,
      reason: kind,
      code: answer.error.code || "none",
    });
    return { kind };
  }
  const parsed = schema.safeParse(answer.data);
  if (parsed.success) return { kind: "ok", data: parsed.data };
  log("error", "leads_read_failed", { read, reason: "shape" });
  return { kind: "failed" };
}

function threw(read: string, err: unknown, log: Logger): ReadFailure {
  log("error", "leads_read_failed", { read, reason: err instanceof Error ? err.name : "unknown" });
  return { kind: "failed" };
}

export async function readInbox(
  supabase: SupabaseClient,
  query: InboxQuery,
  market: string | null,
  log: Logger,
): Promise<Read<LeadsPage>> {
  try {
    const answer = await supabase
      .rpc("admin_leads", {
        p_market: market,
        p_type: query.type,
        p_status: query.status,
        p_from: query.from,
        p_to: query.to,
        p_limit: INBOX_PAGE_SIZE,
        p_offset: (query.page - 1) * INBOX_PAGE_SIZE,
      })
      .retry(false)
      .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS));
    const read = settle("list", LeadsPage, answer, log);
    if (read.kind === "ok") log("info", "leads_read", { rows: read.data.leads.length });
    return read;
  } catch (err) {
    return threw("list", err, log);
  }
}

export async function readLead(
  supabase: SupabaseClient,
  id: string,
  log: Logger,
): Promise<Read<LeadDetailRow>> {
  try {
    const answer = await supabase
      .rpc("admin_lead", { p_id: id })
      .retry(false)
      .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS));
    return settle("lead", LeadDetailRow, answer, log);
  } catch (err) {
    return threw("lead", err, log);
  }
}
