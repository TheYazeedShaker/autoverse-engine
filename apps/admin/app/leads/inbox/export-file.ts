import { LEAD_TYPES } from "@autoverse/types";
import { z } from "zod";
import { LEADS_TIME_ZONE } from "../query";
import { LEAD_STATUSES, STATUS_WORDS, TYPE_WORDS } from "../lead-words";
import { exportColumns } from "./copy";
import { toCsv } from "./csv";
import type { ExportResult } from "./types";
import { sheetTime } from "./when";

// The export's file, made on the server from what the database gave. Staff notes aren't in it.

const text = z.string();
const maybe = z.string().nullable();
export const ExportAnswer = z.object({
  leads: z.number().int().positive(),
  people: z.number().int().positive(),
  rows: z.array(
    z.object({
      created_at: text,
      brand_name: text,
      market_code: text,
      type: z.enum(LEAD_TYPES),
      status: z.enum(LEAD_STATUSES),
      full_name: text,
      phone: text,
      email: maybe,
      city: maybe,
      model_name: maybe,
      trim_name: maybe,
      preferred_time: maybe,
      reference: maybe,
      source: maybe,
      consent_text_version: text,
      consent_at: text,
    }),
  ),
});
export type ExportAnswer = z.output<typeof ExportAnswer>;

export function exportFile(answer: ExportAnswer, now: Date): ExportResult {
  const csv = toCsv(
    exportColumns,
    answer.rows.map((r) => [
      sheetTime(r.created_at),
      r.brand_name,
      r.market_code,
      TYPE_WORDS[r.type].label,
      STATUS_WORDS[r.status].label,
      r.full_name,
      r.phone,
      r.email,
      r.city,
      r.model_name,
      r.trim_name,
      r.preferred_time,
      r.reference,
      r.source,
      r.consent_text_version,
      sheetTime(r.consent_at),
    ]),
  );
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: LEADS_TIME_ZONE }).format(now);
  return {
    ok: true,
    csv,
    people: answer.people,
    leads: answer.leads,
    fileName: `leads-${day}.csv`,
  };
}
