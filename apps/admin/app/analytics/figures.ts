import { shiftDay } from "./query";

// How each figure is worked out: the current admin's own sums (NMESIS backend/analytics.js foldCars and
// placeList, assets/ui/engagement.js and period-picker.js), so the same period and brand give the same
// number in both. Pure: rows in, figures out. "Not recorded" is null everywhere, never 0.

/** One brand and model over a period (public.admin_analytics_period_totals). */
export interface TotalsRow {
  brand_id: string;
  model_id: string;
  opens: number;
  sessions: number;
  seen: number | null;
  used: number;
  avg_seconds: number | null;
  used_avg_seconds: number | null;
  used_timed_sessions: number;
  /** What visitors changed to, by its id; null for a car nobody changed. */
  colours?: Record<string, number> | null;
  trims?: Record<string, number> | null;
  devices: Record<string, number>;
  countries: Record<string, number>;
  cities: Record<string, number>;
}

/** One brand on one UTC day (public.admin_analytics_brand_daily). */
export interface DayRow {
  brand_id: string;
  day: string;
  opens: number;
  sessions: number;
  seen: number | null;
  used: number;
}

/** The day the configurator began to report `seen` (NMESIS engagement.js, RECORDING_SEEN_FROM). */
export const SEEN_FROM = "2026-11-18";

export interface Totals {
  opens: number;
  sessions: number;
  used: number;
  /** null: not recorded in the period. */
  seen: number | null;
  /** Seconds per used visit; null when none was timed. */
  usedSeconds: number | null;
  /** Seconds per timed visit, used or not; null when none was timed. */
  visitSeconds: number | null;
}

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
function groupBy<T>(rows: readonly T[], key: (row: T) => string): Map<string, T[]> {
  const all = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    const got = all.get(k);
    if (got) got.push(row);
    else all.set(k, [row]);
  }
  return all;
}
const oneDecimal = (n: number) => Math.round(n * 10) / 10;

export function totalsOf(rows: readonly TotalsRow[]): Totals {
  const seen = rows.flatMap((r) => (r.seen === null ? [] : [r.seen]));
  const weighted = (pairs: (readonly [number | null, number])[]) => {
    const timed = pairs.filter(([seconds, visits]) => seconds !== null && visits > 0);
    const visits = sum(timed.map(([, n]) => n));
    return visits > 0
      ? oneDecimal(sum(timed.map(([seconds, n]) => (seconds ?? 0) * n)) / visits)
      : null;
  };
  return {
    opens: sum(rows.map((r) => r.opens)),
    sessions: sum(rows.map((r) => r.sessions)),
    used: sum(rows.map((r) => r.used)),
    seen: seen.length > 0 ? sum(seen) : null,
    usedSeconds: weighted(rows.map((r) => [r.used_avg_seconds, r.used_timed_sessions])),
    visitSeconds: weighted(rows.map((r) => [r.avg_seconds, r.sessions])),
  };
}

/** A part of a whole in percent, to one decimal; null when the whole is 0 (0 of 0 is not 0%). */
export function rate(part: number | null, whole: number): number | null {
  return part === null || whole <= 0 ? null : Math.round((part / whole) * 1000) / 10;
}

export type Change =
  | { kind: "up" | "down"; percent: number }
  /** same: no change. new: nothing in the period before. partial: that period isn't fully recorded. */
  | { kind: "same" | "new" | "partial" }
  | null;

export function changeOf(now: number | null, before: number | null, comparable: boolean): Change {
  if (now === null || before === null) return null;
  if (!comparable) return { kind: "partial" };
  if (before === 0) return now > 0 ? { kind: "new" } : null;
  const percent = Math.round(((now - before) / before) * 100);
  if (percent === 0) return { kind: "same" };
  return { kind: percent > 0 ? "up" : "down", percent: Math.abs(percent) };
}

/** One car's requests of one kind (public.admin_analytics_lead_counts). */
export interface LeadCountRow {
  brand_id: string;
  model_id: string;
  kind: string;
  requests: number;
}

/** Test drives only, as the current admin counts them: a price request is a different question. */
export const testDrivesOf = (rows: readonly LeadCountRow[]) =>
  sum(rows.filter((r) => r.kind === "test_drive").map((r) => r.requests));

export interface Ranked {
  name: string;
  count: number;
  /** Percent of the whole, one decimal. */
  share: number;
}

function merged(maps: readonly Record<string, number>[]): Record<string, number> {
  const all: Record<string, number> = {};
  for (const map of maps)
    for (const [name, n] of Object.entries(map)) all[name] = (all[name] ?? 0) + n;
  return all;
}

/** Busiest first; the rollup's "other" (every city past the twentieth) always last. */
export function ranked(maps: readonly Record<string, number>[]): Ranked[] {
  const rows = Object.entries(merged(maps)).filter(([, n]) => n > 0);
  const total = sum(rows.map(([, n]) => n));
  return rows
    .map(([name, count]) => ({ name, count, share: Math.round((count / total) * 1000) / 10 }))
    .sort(
      (a, b) =>
        Number(a.name === "other") - Number(b.name === "other") ||
        b.count - a.count ||
        a.name.localeCompare(b.name),
    );
}

export const DEVICES = ["phone", "desktop", "tablet"] as const;

/** Counted by visit. Whole percents of the three together, as the current admin shows them. */
export function deviceShares(
  rows: readonly TotalsRow[],
): { name: (typeof DEVICES)[number]; count: number; share: number }[] {
  const all = merged(rows.map((r) => r.devices));
  const total = sum(DEVICES.map((d) => all[d] ?? 0));
  if (total === 0) return [];
  return DEVICES.map((name) => {
    const count = all[name] ?? 0;
    return { name, count, share: Math.round((count / total) * 100) };
  }).filter((d) => d.count > 0);
}

export interface GroupFigures extends Totals {
  brandId: string;
  /** null on a brand's own line. */
  modelId: string | null;
  usedRate: number | null;
  change: Change;
}

/**
 * One line per brand, or per model: the ones with a visit, most used first, since a page that opens a
 * configurator nobody touches says little about the car. `brandOf` joins a brand the configurator holds
 * twice, one for each market.
 */
export function groups(
  by: "brand" | "model",
  now: readonly TotalsRow[],
  before: readonly TotalsRow[],
  comparable: boolean,
  brandOf: (brandId: string) => string = (id) => id,
): GroupFigures[] {
  const keyOf = (r: TotalsRow) =>
    by === "brand" ? brandOf(r.brand_id) : `${r.brand_id}/${r.model_id}`;
  const grouped = groupBy(now, keyOf);
  const was = groupBy(before, keyOf);
  return [...grouped]
    .flatMap(([key, rows]) => {
      const first = rows[0];
      if (!first) return [];
      const totals = totalsOf(rows);
      return [
        {
          ...totals,
          brandId: first.brand_id,
          modelId: by === "model" ? first.model_id : null,
          usedRate: rate(totals.used, totals.opens),
          change: changeOf(totals.used, totalsOf(was.get(key) ?? []).used, comparable),
        },
      ];
    })
    .filter((g) => g.opens > 0 || g.sessions > 0)
    .sort((a, b) => b.used - a.used || b.opens - a.opens);
}

export interface Day {
  day: string;
  opens: number | null;
  sessions: number | null;
  seen: number | null;
  used: number | null;
}

/**
 * Every day of a range. A day with no row is a true 0 once the history has begun and before today, and
 * null outside that: before the first recorded day, and today or later until the rollup has it.
 */
export function daysOf(
  rows: readonly DayRow[],
  from: string,
  to: string,
  historyStart: string | null,
  today: string,
): Day[] {
  const byDay = groupBy(rows, (r) => r.day);
  const days: Day[] = [];
  for (let day = from; day <= to; day = shiftDay(day, 1)) {
    const got = byDay.get(day);
    if (got) {
      const seen = got.flatMap((r) => (r.seen === null ? [] : [r.seen]));
      days.push({
        day,
        opens: sum(got.map((r) => r.opens)),
        sessions: sum(got.map((r) => r.sessions)),
        seen: seen.length > 0 ? sum(seen) : null,
        used: sum(got.map((r) => r.used)),
      });
    } else {
      const quiet = historyStart !== null && day >= historyStart && day < today ? 0 : null;
      days.push({
        day,
        opens: quiet,
        sessions: quiet,
        seen: day >= SEEN_FROM ? quiet : null,
        used: quiet,
      });
    }
  }
  return days;
}

export interface HourGrid {
  /** Sunday first, 24 hours each, Cairo time. */
  grid: number[][];
  most: number;
  total: number;
  busiest: { dow: number; hour: number } | null;
}

/** Several answers can hold the same hour: they add up. */
export function hourGrid(rows: readonly { dow: number; hour: number; opens: number }[]): HourGrid {
  const grid = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  let busiest: HourGrid["busiest"] = null;
  let most = 0;
  for (const { dow, hour, opens } of rows) {
    const day = grid[dow];
    if (!day || hour < 0 || hour > 23) continue;
    day[hour] = (day[hour] ?? 0) + opens;
  }
  grid.forEach((day, dow) =>
    day.forEach((opens, hour) => {
      if (opens > most) [most, busiest] = [opens, { dow, hour }];
    }),
  );
  return { grid, most, total: sum(grid.flat()), busiest };
}

/** The configurator server's traffic in one hour or one UTC day (public.admin_ops_traffic). */
export interface TrafficRow {
  at: string;
  requests: number | null;
  problems: number | null;
  median_ms: number | null;
  slow_ms: number | null;
}

/** The current admin's own bands: up to the first is fast, up to the second still fine. */
export const FAST_MS = 200;
export const FINE_MS = FAST_MS * 4;

export interface SpeedPoint {
  /** The hour or day it began, UTC, as an ISO time. */
  at: string;
  requests: number | null;
  problems: number | null;
  middle: number | null;
  slow: number | null;
}

/** By hour for one or two days, by day for more: the function's own rule. */
export const speedGrain = (days: number) => (days <= 2 ? "hour" : "day");

/** Every hour or day of the range, with null where nothing was recorded. */
export function speedPoints(
  rows: readonly TrafficRow[],
  { from, days }: { from: string; days: number },
): SpeedPoint[] {
  const step = speedGrain(days) === "hour" ? 3_600_000 : 86_400_000;
  const start = Date.parse(`${from}T00:00:00Z`);
  const byTime = new Map(rows.map((r) => [Date.parse(r.at), r]));
  return Array.from({ length: (days * 86_400_000) / step }, (_, i) => {
    const row = byTime.get(start + i * step);
    return {
      at: new Date(start + i * step).toISOString(),
      requests: row?.requests ?? null,
      problems: row?.problems ?? null,
      middle: row?.median_ms ?? null,
      slow: row?.slow_ms ?? null,
    };
  });
}

export const HEAT_STEPS = 5;
/** 0 for nothing, then 1 to 5 by the square root of the share of the busiest hour. */
export function heatStep(value: number, most: number): number {
  if (value <= 0 || most <= 0) return 0;
  return Math.min(HEAT_STEPS, Math.max(1, Math.ceil(Math.sqrt(value / most) * HEAT_STEPS)));
}
