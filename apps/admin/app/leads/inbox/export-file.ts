import { LEAD_TYPES } from "@autoverse/types";
import { z } from "zod";
import { LEADS_TIME_ZONE } from "../query";
import { LEAD_STATUSES, OLDER_STATUSES, STATUS_WORDS, TYPE_WORDS } from "../lead-words";
import { exportColumns, inboxCopy } from "./copy";
import { toCsv } from "./csv";
import type { ExportResult } from "./types";
import { sheetTime } from "./when";

// The export's file, made on the server from what the database gave: the new leads and the older requests, the
// newest first. Staff notes aren't in it, and an older request says that no consent was recorded.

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

export const OlderExportAnswer = z.object({
  leads: z.number().int().positive(),
  people: z.number().int().positive(),
  consent_recorded: z.literal(false),
  rows: z.array(
    z.object({
      id: z.number(),
      created_at: text,
      brand_id: text,
      model_id: text,
      trim_name: maybe,
      colour: maybe,
      type: z.enum(["test_drive", "quote"]).nullable(),
      legacy_kind: text,
      status: z.enum(OLDER_STATUSES),
      full_name: text,
      phone: text,
      email: maybe,
      city: maybe,
      preferred_date: maybe,
      source_host: maybe,
      answers: maybe,
    }),
  ),
});
export type OlderExportAnswer = z.output<typeof OlderExportAnswer>;

/** Names and market of the configurator's own two ids (rows.ts). */
type PlaceOf = (
  brandId: string,
  modelId: string,
) => { brand: string; car: string; market: string | null };

export function exportFile(
  fresh: ExportAnswer | null,
  older: OlderExportAnswer | null,
  placeOf: PlaceOf,
  missing: string | null,
  now: Date,
): ExportResult {
  const { noConsent, noConsentAt } = inboxCopy.export;
  const rows = [
    ...(fresh?.rows ?? []).map((r) => ({
      at: r.created_at,
      phone: r.phone,
      cells: [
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
        null,
        null,
      ],
    })),
    ...(older?.rows ?? []).map((r) => {
      const place = placeOf(r.brand_id, r.model_id);
      return {
        at: r.created_at,
        phone: r.phone,
        cells: [
          sheetTime(r.created_at),
          place.brand,
          place.market,
          r.type ? TYPE_WORDS[r.type].label : r.legacy_kind,
          STATUS_WORDS[r.status].label,
          r.full_name,
          r.phone,
          r.email,
          r.city,
          place.car,
          r.trim_name,
          r.preferred_date,
          null,
          r.source_host,
          noConsent,
          noConsentAt,
          r.colour,
          r.answers,
        ],
      };
    }),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: LEADS_TIME_ZONE }).format(now);
  return {
    ok: true,
    csv: toCsv(
      exportColumns,
      rows.map((r) => r.cells),
    ),
    // As the database counts them, over both lists.
    people: new Set(rows.map((r) => r.phone.replace(/[^0-9]/g, ""))).size,
    leads: rows.length,
    fileName: `leads-${day}.csv`,
    missing,
  };
}
