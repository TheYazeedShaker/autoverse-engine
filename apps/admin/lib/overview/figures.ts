import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../auth/config";
import type { StaffMember } from "../auth/decide";
import { AreaRole } from "../auth/staff";
import type { Logger } from "../log";

// The Overview's figures (A6), read as the signed-in person through the role-checked wrappers of A5
// and A8, each once, with a deadline and no retry:
//   - visits (area analytics): public.admin_analytics_period_totals for today, and
//     admin_analytics_brand_daily for the seven days before it. Both read the configurator's daily
//     rollup, whose days are UTC, so "today" here is the UTC day;
//   - leads (area leads): the row count of public.admin_legacy_leads (ops.leads, which the
//     configurators' own form writes) for today and the seven days before it, in Cairo days, as that
//     function counts them. Only total_count leaves this file: a row also carries a person's name.
// Which of the two the person gets is the database's answer (staff_role_for), asked first, so an area
// they may not read is never requested and nothing about it is in the page. None of the four returns an
// amount of money.
//
// A figure that isn't there stays absent, never 0: no rollup row for today is "no figures yet", a
// `seen` the rollup didn't record is null (docs/merge-map/data.md), and a failed read is "failed".

/** hidden: the person may not read it. failed: it couldn't be read. */
export type Loaded<T> = { state: "hidden" } | { state: "failed" } | { state: "ok"; data: T };

export interface VisitFigures {
  opens: number;
  sessions: number;
  used: number;
  /** null: not recorded. */
  seen: number | null;
  /** Brands with at least one open. */
  brandsOpened: number;
  /** Models used at least once. */
  modelsUsed: number;
  /** Seconds per visit, weighted by visits; null when none was timed. */
  averageSeconds: number | null;
  /** 0 to 1; null when no device was recorded. */
  phoneShare: number | null;
}

export interface OverviewFigures {
  /** `today` is null when the rollup has no row for today yet. */
  visits: Loaded<{ today: VisitFigures | null; averageOpens: number | null }>;
  leads: Loaded<{ today: number; dailyAverage: number | null }>;
}

const DAY_MS = 86_400_000;
const AVERAGE_DAYS = 7;
/** PostgREST's own row cap: an answer this long may have been cut, so its sums can't be trusted. */
const ROW_LIMIT = 1000;

const count = z.number().int().nonnegative();
const Totals = z
  .array(
    z.object({
      brand_id: z.string(),
      opens: count,
      sessions: count,
      used: count,
      seen: count.nullable(),
      avg_seconds: z.number().nonnegative().nullable(),
      devices: z.record(z.string(), z.number().nonnegative()),
    }),
  )
  .max(ROW_LIMIT - 1);
const BrandDays = z.array(z.object({ day: z.string(), opens: count })).max(ROW_LIMIT - 1);
/** Every other column (a name among them) is dropped here. */
const LeadCount = z.array(z.object({ total_count: count })).max(1);

type TotalsRow = z.infer<typeof Totals>[number];

/** The calendar date at `at` in a time zone, moved by whole days: "2026-01-31". */
export function dateIn(timeZone: string, at: Date, addDays = 0): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
  return new Date(Date.parse(`${parts}T00:00:00Z`) + addDays * DAY_MS).toISOString().slice(0, 10);
}

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

export function sumVisits(rows: readonly TotalsRow[]): VisitFigures | null {
  if (rows.length === 0) return null;
  const seen = rows.flatMap((r) => (r.seen === null ? [] : [r.seen]));
  const timed = rows.filter((r) => r.avg_seconds !== null && r.sessions > 0);
  const timedSessions = sum(timed.map((r) => r.sessions));
  const devices = sum(rows.flatMap((r) => Object.values(r.devices)));
  return {
    opens: sum(rows.map((r) => r.opens)),
    sessions: sum(rows.map((r) => r.sessions)),
    used: sum(rows.map((r) => r.used)),
    seen: seen.length > 0 ? sum(seen) : null,
    brandsOpened: new Set(rows.filter((r) => r.opens > 0).map((r) => r.brand_id)).size,
    modelsUsed: rows.filter((r) => r.used > 0).length,
    averageSeconds:
      timedSessions > 0
        ? sum(timed.map((r) => (r.avg_seconds ?? 0) * r.sessions)) / timedSessions
        : null,
    phoneShare: devices > 0 ? sum(rows.map((r) => r.devices.phone ?? 0)) / devices : null,
  };
}

/** Opens per day over the days that have figures; null when none has. */
export function averageOpens(rows: readonly { day: string; opens: number }[]): number | null {
  const days = new Set(rows.map((r) => r.day)).size;
  return days > 0 ? sum(rows.map((r) => r.opens)) / days : null;
}

interface Answer {
  data: unknown;
  error: { code?: string } | null;
}

/** One read's rows, or null when it failed (logged with a reason code, never the message). */
async function rowsOf<T>(
  source: string,
  schema: z.ZodType<T>,
  log: Logger,
  read: () => Promise<Answer>,
): Promise<T | null> {
  const failed = (reason: string) => {
    log("error", "overview_read_failed", { source, reason });
    return null;
  };
  try {
    const { data, error } = await read();
    if (error) return failed(error.code || "unreachable");
    const parsed = schema.safeParse(data);
    return parsed.success ? parsed.data : failed("shape");
  } catch (err) {
    return failed(err instanceof Error ? err.name : "unknown");
  }
}

/** Whether the person may read an area, asked of the database; null when it couldn't answer. */
async function mayRead(
  supabase: SupabaseClient,
  staff: StaffMember,
  area: "analytics" | "leads",
  log: Logger,
): Promise<boolean | null> {
  const role = await rowsOf(
    `area_${area}`,
    AreaRole.transform((value) => ({ value })),
    log,
    async () =>
      await supabase
        .rpc("staff_role_for", { p_area: area, p_access: "r" })
        .retry(false)
        .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
  );
  return role && role.value === staff.role;
}

async function loadVisits(
  supabase: SupabaseClient,
  now: Date,
  log: Logger,
): Promise<OverviewFigures["visits"]> {
  const today = dateIn("UTC", now);
  const [totals, days] = await Promise.all([
    rowsOf(
      "period_totals",
      Totals,
      log,
      async () =>
        await supabase
          .rpc("admin_analytics_period_totals", { p_from: today, p_to: today })
          .retry(false)
          .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
    ),
    rowsOf(
      "brand_daily",
      BrandDays,
      log,
      async () =>
        await supabase
          .rpc("admin_analytics_brand_daily", {
            p_from: dateIn("UTC", now, -AVERAGE_DAYS),
            p_to: dateIn("UTC", now, -1),
          })
          .retry(false)
          .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
    ),
  ]);
  if (!totals) return { state: "failed" };
  return {
    state: "ok",
    data: { today: sumVisits(totals), averageOpens: days && averageOpens(days) },
  };
}

async function countLeads(
  supabase: SupabaseClient,
  source: string,
  from: string,
  to: string,
  log: Logger,
): Promise<number | null> {
  const rows = await rowsOf(
    source,
    LeadCount,
    log,
    async () =>
      await supabase
        .rpc("admin_legacy_leads", { p_from: from, p_to: to, p_limit: 1 })
        .retry(false)
        .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
  );
  // No row at all is no lead: the count comes on the rows themselves.
  return rows && (rows[0]?.total_count ?? 0);
}

async function loadLeads(
  supabase: SupabaseClient,
  now: Date,
  log: Logger,
): Promise<OverviewFigures["leads"]> {
  const day = (add = 0) => dateIn("Africa/Cairo", now, add);
  const [today, before] = await Promise.all([
    countLeads(supabase, "leads_today", day(), day(), log),
    countLeads(supabase, "leads_before", day(-AVERAGE_DAYS), day(-1), log),
  ]);
  if (today === null) return { state: "failed" };
  return {
    state: "ok",
    data: { today, dailyAverage: before === null ? null : before / AVERAGE_DAYS },
  };
}

async function ifAllowed<T>(
  allowed: boolean | null,
  load: () => Promise<Loaded<T>>,
): Promise<Loaded<T>> {
  if (allowed === null) return { state: "failed" };
  return allowed ? load() : { state: "hidden" };
}

export async function readOverview(
  supabase: SupabaseClient,
  staff: StaffMember,
  log: Logger,
  now: Date = new Date(),
): Promise<OverviewFigures> {
  const started = Date.now();
  const [analytics, leadsArea] = await Promise.all([
    mayRead(supabase, staff, "analytics", log),
    mayRead(supabase, staff, "leads", log),
  ]);
  const [visits, leads] = await Promise.all([
    ifAllowed(analytics, () => loadVisits(supabase, now, log)),
    ifAllowed(leadsArea, () => loadLeads(supabase, now, log)),
  ]);
  log("info", "overview_read", {
    visits: visits.state,
    leads: leads.state,
    ms: Date.now() - started,
  });
  return { visits, leads };
}
