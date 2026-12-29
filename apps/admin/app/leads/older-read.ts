import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../../lib/auth/config";
import type { Logger } from "../../lib/log";

// The older leads (A8's public.admin_legacy_leads; D22 = B), read as the signed-in person. The
// database checks the person's role itself and masks every phone and email before they leave it, for
// every role: this app never holds a full one. Read-only: nothing here changes, moves or exports a
// row.
//
// Logs carry an outcome, a code and a count: never a row, a name or a filter's value.

/**
 * What a masked value may look like: A8's app_auth.mask_phone and mask_email. A row that doesn't
 * match is refused, not shown, so a change in the database can't put a full number on the page.
 */
export const MASKED_PHONE = /^(?:\+?\*{7}\d{2}|\*{9})$/;
export const MASKED_EMAIL = /^(?:[^@\s]\*{3}@\*{3}(?:\.[A-Za-z]{2,24})?|\*{3})$/;

export const OlderLeadRow = z.object({
  source: z.literal("legacy-configurator"),
  legacy_id: z.string(),
  created_at: z.string(),
  brand_id: z.string(),
  model_id: z.string(),
  trim_name: z.string().nullable(),
  colour: z.string().nullable(),
  type: z.enum(["test_drive", "quote"]).nullable(),
  status: z.enum(["new", "contacted", "scheduled", "closed"]).nullable(),
  legacy_kind: z.string(),
  legacy_status: z.string(),
  full_name: z.string(),
  phone_masked: z.string().regex(MASKED_PHONE),
  email_masked: z.string().regex(MASKED_EMAIL).nullable(),
  city: z.string().nullable(),
  preferred_date: z.string().nullable(),
  source_host: z.string().nullable(),
  has_notes: z.boolean(),
  consent_recorded: z.literal(false),
  total_count: z.number().int().nonnegative(),
});
export type OlderLead = z.output<typeof OlderLeadRow>;

/** The most one read gives, and the furthest it reaches (older-read.test.ts keeps them in step). */
export const OLDER_READ_SIZE = 200;
export const OLDER_MAX_OFFSET = 10_000;

const OlderLeadRows = z.array(OlderLeadRow).max(OLDER_READ_SIZE);

export type OlderResult =
  { kind: "ok"; leads: OlderLead[]; total: number } | { kind: "refused" } | { kind: "failed" };

export async function readOlderLeads(
  supabase: SupabaseClient,
  { from, to }: { from: string; to: string },
  offset: number,
  log: Logger,
): Promise<OlderResult> {
  try {
    const { data, error } = await supabase
      .rpc("admin_legacy_leads", {
        p_from: from,
        p_to: to,
        p_brand: null,
        p_limit: OLDER_READ_SIZE,
        p_offset: offset,
      })
      .retry(false)
      .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS));
    if (error) {
      // The code only: a database message can quote a value.
      const refused = error.code === "42501";
      log(refused ? "warn" : "error", "older_leads_failed", {
        reason: refused ? "refused" : "lookup_failed",
        code: error.code || "none",
      });
      return { kind: refused ? "refused" : "failed" };
    }
    const rows = OlderLeadRows.safeParse(data);
    if (!rows.success) {
      log("error", "older_leads_failed", { reason: "shape" });
      return { kind: "failed" };
    }
    const total = rows.data[0]?.total_count ?? 0;
    log("info", "older_leads_read", { rows: rows.data.length });
    return { kind: "ok", leads: rows.data, total };
  } catch (err) {
    log("error", "older_leads_failed", { reason: err instanceof Error ? err.name : "unknown" });
    return { kind: "failed" };
  }
}
