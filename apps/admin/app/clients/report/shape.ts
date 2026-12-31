import { z } from "zod";

// A client's monthly report as the database gives it (supabase/migrations/20261231480000_client_reports.sql; the
// same shapes are in packages/engine-core, database.client-reports.types.ts). What a client must never get is left
// out there, not here.

const count = z.number().nonnegative();
const before = count.nullable();
/** "other": names with too few visits to say. "unknown": it wasn't recorded. */
const names = z.record(z.string(), count);
const month = z.string().regex(/^\d{4}-\d{2}-01$/);

const Cars = z.object({
  used: count,
  /** null, here and below: that month wasn't all recorded. */
  used_before: before,
  seen: before,
  seconds: before,
  seconds_before: before,
  test_drives: before,
  test_drives_before: before,
  list: z
    .array(
      z.object({
        brand: z.string(),
        model: z.string(),
        name: z.string().nullable(),
        market: z.string().nullable(),
        used: count,
        used_before: before,
        seconds: before,
        test_drives: count,
        colour: z.string().nullable(),
      }),
    )
    .nullable(),
  // Only from 50 used visits on.
  days: z.array(count).optional(),
  days_before: z.array(count).nullish(),
  countries: names.optional(),
  cities: names.optional(),
  sites: names.optional(),
  devices: names.optional(),
  colours: names.optional(),
  trims: names.optional(),
});
const Ngen = z.object({
  pictures: count,
  pictures_before: before,
  tokens: count,
  people: count,
  cars: names,
  days: z.array(count),
  left: before,
  used: before,
  period_to: z.string().nullable(),
});
export const Figures = z.object({
  format: z.literal(1),
  cars: Cars.nullable(),
  ngen: Ngen.nullable(),
});
export type Figures = z.output<typeof Figures>;
export type CarFigures = z.output<typeof Cars>;
export type ReportCar = NonNullable<CarFigures["list"]>[number];
export type NgenFigures = z.output<typeof Ngen>;

const sendState = z.enum(["asked", "taken", "sent", "failed", "unknown"]);
export type SendState = z.output<typeof sendState>;
const time = z.string();

export const ReportRows = z.array(
  z.object({
    org_id: z.string(),
    name: z.string(),
    plan_name: z.string().nullable(),
    state: z.enum(["draft", "sent"]),
    has_note: z.boolean(),
    has_address: z.boolean(),
    sent_at: time.nullable(),
    send_state: sendState.nullable(),
  }),
);
export type ReportRow = z.output<typeof ReportRows>[number];

export const ReportToCheck = z.object({
  client: z.object({ id: z.string(), name: z.string() }),
  month,
  /** The month is over in Cairo. */
  ready: z.boolean(),
  gets_report: z.boolean(),
  may_change: z.boolean(),
  note: z.string().nullable(),
  state: z.enum(["draft", "sent"]),
  sent_at: time.nullable(),
  sent_by: z.string().nullable(),
  updated_at: time.nullable(),
  addresses: z.array(z.string()),
  send: z
    .object({
      id: z.string(),
      state: sendState,
      sent_to: z.string(),
      asked_at: time,
      finished_at: time.nullable(),
      link_ends_at: time.nullable(),
    })
    .nullable(),
  figures: Figures,
  figures_mark: z.string(),
});
export type ReportToCheck = z.output<typeof ReportToCheck>;

/** What the private link gives; null for any key that doesn't open one. */
export const ReportByLink = z
  .object({
    client: z.object({ name: z.string() }),
    month,
    note: z.string().nullable(),
    figures: Figures,
    sent_at: time,
    link_ends_at: time,
  })
  .nullable();
export type ReportByLink = z.output<typeof ReportByLink>;
