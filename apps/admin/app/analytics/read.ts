import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../../lib/auth/config";
import type { StaffMember } from "../../lib/auth/decide";
import type { Logger } from "../../lib/log";
import type { Scope } from "../../lib/cars/directory";
import { dateIn } from "../../lib/overview/figures";
import { ifAllowed, mayRead, rowsOf, type Loaded } from "../../lib/overview/read";
import {
  hourGrid,
  type DayRow,
  type HourGrid,
  type LeadCountRow,
  type TotalsRow,
  type TrafficRow,
} from "./figures";
import { shiftDay, type AnalyticsQuery } from "./query";
import type { HourCall } from "./view";
import type { CarNamesRow } from "./words";

// The Analytics page's reads (A19b), as the signed-in person through A5's role-checked wrappers, each
// with a deadline and no retry. The page's own guard has already asked for the analytics area; every
// wrapper asks again. Uptime is the system area's, so it is asked for only when the database says the
// person reads that area. None of them returns an amount of money or a person's details.

/** PostgREST's own row cap: a full answer may have been cut. */
const ROWS = 1000;
/** More pages of days than 400 days of brands could fill. */
const MAX_PAGES = 40;

const count = z.number().int().nonnegative();
const seconds = z.number().nonnegative().nullable();
const counts = z.record(z.string(), z.number().nonnegative());

const Totals = z
  .array(
    z.object({
      brand_id: z.string(),
      model_id: z.string(),
      opens: count,
      sessions: count,
      seen: count.nullable(),
      used: count,
      avg_seconds: seconds,
      used_avg_seconds: seconds,
      used_timed_sessions: count,
      // null for a car nobody changed.
      colours: counts.nullish(),
      trims: counts.nullish(),
      devices: counts,
      countries: counts,
      cities: counts,
    }),
  )
  .max(ROWS - 1);
const Day = z.object({
  brand_id: z.string(),
  day: z.string(),
  opens: count,
  sessions: count,
  seen: count.nullable(),
  used: count,
});
const Days = z.array(Day);
const CarDays = z.array(Day.extend({ model_id: z.string() }));
export type CarDayRow = z.output<typeof CarDays>[number];
const Hours = z.array(z.object({ dow: count, hour: count, opens: count }));
const Checks = z
  .array(z.object({ brand_id: z.string(), model_id: z.string(), checks: count, ok: count }))
  .max(ROWS - 1);

const CarNames = z.array(
  z.object({
    brand_id: z.string(),
    model_id: z.string(),
    brand_name: z.string().nullable(),
    model_name: z.string().nullable(),
  }),
);
const LeadCounts = z
  .array(
    z.object({ brand_id: z.string(), model_id: z.string(), kind: z.string(), requests: count }),
  )
  .max(ROWS - 1);
const Traffic = z.array(
  z.object({
    at: z.string().refine((at) => !Number.isNaN(Date.parse(at))),
    requests: count.nullable(),
    problems: count.nullable(),
    median_ms: count.nullable(),
    slow_ms: count.nullable(),
  }),
);

export interface VisitData {
  now: TotalsRow[];
  before: TotalsRow[];
  /** Both periods, every brand; null when only the days couldn't be read. */
  days: DayRow[] | null;
  /** The first day of the period before is inside the recorded history. */
  comparable: boolean;
  /** The first recorded day as far as these two periods can tell; null when nothing is recorded. */
  historyStart: string | null;
}

/** rowsOf, logged as this page's. */
const rowsFor = <T>(
  source: string,
  schema: z.ZodType<T>,
  log: Logger,
  read: Parameters<typeof rowsOf>[3],
) => rowsOf<T>(source, schema, log, read, undefined, "analytics");

/** What each configurator did between two days, a row for each car that was opened. */
export function readTotals(
  supabase: SupabaseClient,
  log: Logger,
  source: string,
  from: string,
  to: string,
) {
  return rowsFor(
    source,
    Totals,
    log,
    async () =>
      await supabase
        .rpc("admin_analytics_period_totals", { p_from: from, p_to: to })
        .retry(false)
        .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
  );
}

/** Every page of a read past the row cap; null if any page fails, "missing" without the function. */
async function everyPage<T>(
  log: Logger,
  source: string,
  schema: z.ZodType<T[]>,
  read: (from: number, to: number) => ReturnType<Parameters<typeof rowsOf>[3]>,
): Promise<T[] | "missing" | null> {
  const all: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const rows = await rowsOf<T[], "missing">(
      source,
      schema,
      log,
      () => read(page * ROWS, page * ROWS + ROWS - 1),
      "missing",
      "analytics",
    );
    if (!rows || rows === "missing") return rows;
    all.push(...rows);
    if (rows.length < ROWS) return all;
  }
  log("error", "analytics_read_failed", { source, reason: "too_many_rows" });
  return null;
}

/** Every brand's days. */
async function brandDays(
  supabase: SupabaseClient,
  log: Logger,
  from: string,
  to: string,
): Promise<DayRow[] | null> {
  const rows = await everyPage(
    log,
    "brand_daily",
    Days,
    async (first, last) =>
      await supabase
        .rpc("admin_analytics_brand_daily", { p_from: from, p_to: to })
        .range(first, last)
        .retry(false)
        .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
  );
  return rows === "missing" ? null : rows;
}

/**
 * The days of the cars or brands asked for, a row for each car, over both periods. "missing": the
 * database keeps days by brand only (it hasn't 20261231120000_analytics_car_markets.sql).
 */
export async function readCarDays(
  supabase: SupabaseClient,
  query: Pick<AnalyticsQuery, "from" | "to" | "previousFrom" | "previousTo">,
  calls: readonly HourCall[],
  log: Logger,
): Promise<CarDayRow[] | "missing" | null> {
  const periods = [
    [query.previousFrom, query.previousTo],
    [query.from, query.to],
  ] as const;
  const answers = await Promise.all(
    calls.flatMap(({ brand, model }) =>
      periods.map(([from, to]) =>
        everyPage(
          log,
          "car_daily",
          CarDays,
          async (first, last) =>
            await supabase
              .rpc("admin_analytics_car_daily", {
                p_from: from,
                p_to: to,
                ...(brand ? { p_brand: brand } : {}),
                ...(model ? { p_model: model } : {}),
              })
              .range(first, last)
              .retry(false)
              .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
        ),
      ),
    ),
  );
  if (answers.includes("missing")) return "missing";
  if (answers.includes(null)) return null;
  return answers.flatMap((a) => (a === "missing" || a === null ? [] : a));
}

/** Whether anything was recorded on `day` or in the 399 days before it; null when it can't be read. */
async function recordedBy(
  supabase: SupabaseClient,
  log: Logger,
  day: string,
): Promise<boolean | null> {
  const rows = await rowsFor(
    "history",
    Days,
    log,
    async () =>
      await supabase
        .rpc("admin_analytics_brand_daily", { p_from: shiftDay(day, -399), p_to: day })
        .limit(1)
        .retry(false)
        .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
  );
  return rows && rows.length > 0;
}

export async function readVisits(
  supabase: SupabaseClient,
  query: AnalyticsQuery,
  log: Logger,
): Promise<VisitData | null> {
  const [now, before, days, daysBefore, recorded] = await Promise.all([
    readTotals(supabase, log, "period_totals", query.from, query.to),
    readTotals(supabase, log, "period_totals_before", query.previousFrom, query.previousTo),
    brandDays(supabase, log, query.from, query.to),
    brandDays(supabase, log, query.previousFrom, query.previousTo),
    recordedBy(supabase, log, query.previousFrom),
  ]);
  if (!now || !before) return null;
  const both = days && daysBefore && [...daysBefore, ...days];
  const first = both?.reduce<string | null>(
    (min, r) => (min === null || r.day < min ? r.day : min),
    null,
  );
  return {
    now,
    before,
    days: both,
    // Unknown counts as not comparable: no percentage is better than a wrong one.
    comparable: recorded === true,
    historyStart: recorded ? query.previousFrom : (first ?? null),
  };
}

/** Opens by weekday and hour, from the raw events, for each brand or car asked for; null when any can't be read. */
export async function readHours(
  supabase: SupabaseClient,
  query: Pick<AnalyticsQuery, "from" | "to">,
  calls: readonly HourCall[],
  log: Logger,
): Promise<HourGrid | null> {
  const answers = await Promise.all(
    calls.map(({ brand, model }) =>
      rowsFor(
        "weekday_hour_opens",
        Hours,
        log,
        async () =>
          await supabase
            .rpc("admin_analytics_weekday_hour_opens", {
              p_from: query.from,
              p_to: query.to,
              ...(brand ? { p_brand: brand } : {}),
              ...(model ? { p_model: model } : {}),
            })
            .retry(false)
            .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
      ),
    ),
  );
  const rows = answers.flatMap((a) => a ?? []);
  return answers.includes(null) ? null : hourGrid(rows);
}

export interface Uptime {
  checks: number;
  ok: number;
  /** One decimal; null when nothing was checked. */
  percent: number | null;
}

/** Picture checks over the last thirty Cairo days, whichever period is chosen. */
export async function readUptime(
  supabase: SupabaseClient,
  staff: StaffMember,
  has: Scope["has"],
  now: Date,
  log: Logger,
): Promise<Loaded<Uptime>> {
  return ifAllowed(
    await mayRead(supabase, staff, "system", log),
    async (): Promise<Loaded<Uptime>> => {
      const rows = await rowsFor(
        "uptime",
        Checks,
        log,
        async () =>
          await supabase
            .rpc("admin_ops_uptime", {
              p_from: dateIn("Africa/Cairo", now, -29),
              p_to: dateIn("Africa/Cairo", now),
            })
            .retry(false)
            .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
      );
      if (!rows) return { state: "failed" };
      const mine = rows.filter((r) => has(r.brand_id, r.model_id));
      const checks = mine.reduce((n, r) => n + r.checks, 0);
      const ok = mine.reduce((n, r) => n + r.ok, 0);
      const percent = checks > 0 ? Math.round((1000 * ok) / checks) / 10 : null;
      return { state: "ok", data: { checks, ok, percent } };
    },
  );
}

// The three reads of 20261230120000_analytics_gaps.sql. A database without them ("missing") is a page
// without what they show, exactly as before them; it isn't a failure.

/** Every car's official names; null when they can't be read, and the ids' own words stand in. */
export async function readCarNames(
  supabase: SupabaseClient,
  log: Logger,
): Promise<CarNamesRow[] | null> {
  const rows = await rowsOf<CarNamesRow[], "missing">(
    "car_names",
    CarNames,
    log,
    async () =>
      await supabase
        .rpc("admin_analytics_car_names")
        .retry(false)
        .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
    "missing",
    "analytics",
  );
  return rows === "missing" ? null : rows;
}

/** Requests in the period and the one before it, every brand; null when either can't be read. */
export async function readLeadCounts(
  supabase: SupabaseClient,
  query: AnalyticsQuery,
  log: Logger,
): Promise<{ now: LeadCountRow[]; before: LeadCountRow[] } | "missing" | null> {
  const between = (source: string, from: string, to: string) =>
    rowsOf<LeadCountRow[], "missing">(
      source,
      LeadCounts,
      log,
      async () =>
        await supabase
          .rpc("admin_analytics_lead_counts", { p_from: from, p_to: to })
          .retry(false)
          .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
      "missing",
      "analytics",
    );
  const [now, before] = await Promise.all([
    between("lead_counts", query.from, query.to),
    between("lead_counts_before", query.previousFrom, query.previousTo),
  ]);
  if (now === "missing" || before === "missing") return "missing";
  return now && before && { now, before };
}

/** The configurator server's speed: the system area's, like the picture checks. */
export async function readTraffic(
  supabase: SupabaseClient,
  staff: StaffMember,
  query: Pick<AnalyticsQuery, "from" | "to">,
  log: Logger,
): Promise<Loaded<TrafficRow[]>> {
  // Unknown is hidden too: the picture checks' card already says the question failed.
  if ((await mayRead(supabase, staff, "system", log)) !== true) return { state: "hidden" };
  const rows = await rowsOf<TrafficRow[], "missing">(
    "traffic",
    Traffic,
    log,
    async () =>
      await supabase
        .rpc("admin_ops_traffic", { p_from: query.from, p_to: query.to })
        .retry(false)
        .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
    "missing",
    "analytics",
  );
  if (rows === "missing") return { state: "hidden" };
  return rows ? { state: "ok", data: rows } : { state: "failed" };
}
