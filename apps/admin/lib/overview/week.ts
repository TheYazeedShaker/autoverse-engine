import { changeOf, daysOf, type Change } from "../../app/analytics/figures";
import { shiftDay } from "../../app/analytics/query";
import type { CarDayRow } from "../../app/analytics/read";
import type { CarSide, Directory, Scope } from "../cars/directory";
import { dateIn } from "./figures";

// How the configurators are used, from one read: each car's days, the last 30. The same rows are the
// chart, the last 7 full days against the 7 before, the biggest changes and the markets, so they agree.
// Days are UTC, as the Analytics page's. Today isn't a full day, so no comparison has it. Pure.

export interface Dates {
  /** The 30 days the Analytics page opens with: today is the last of them. */
  from: string;
  to: string;
  /** The last 7 full days, and the 7 before them. */
  week: [from: string, to: string];
  before: [from: string, to: string];
}

const MONTH_DAYS = 30;

export function datesAt(now: Date): Dates {
  const to = dateIn("Africa/Cairo", now);
  // Cairo's day begins before UTC's, which the figures are kept by.
  const last = shiftDay(dateIn("UTC", now), -1);
  return {
    from: shiftDay(to, 1 - MONTH_DAYS),
    to,
    week: [shiftDay(last, -6), last],
    before: [shiftDay(last, -13), shiftDay(last, -7)],
  };
}

const within = (day: string, [from, to]: readonly [string, string]) => day >= from && day <= to;
const used = (rows: readonly CarDayRow[]) => rows.reduce((n, r) => n + r.used, 0);

/** The days before are inside what was recorded, as far as these 30 can tell. */
const comparable = (rows: readonly CarDayRow[], dates: Dates) =>
  rows.some((r) => r.day <= dates.before[0]);

export interface Bar {
  day: string;
  used: number | null;
  part: "week" | "older" | "today";
}

export interface Visits {
  week: number;
  before: number;
  change: Change;
  month: number;
  bars: Bar[];
}

export function visitsOf(all: readonly CarDayRow[], has: Scope["has"], dates: Dates): Visits {
  const rows = all.filter((r) => has(r.brand_id, r.model_id));
  const [week, before] = [dates.week, dates.before].map((w) =>
    used(rows.filter((r) => within(r.day, w))),
  ) as [number, number];
  const start = all.reduce<string | null>((min, r) => (min && min < r.day ? min : r.day), null);
  return {
    week,
    before,
    change: changeOf(week, before, comparable(all, dates)),
    month: used(rows),
    bars: daysOf(rows, dates.from, dates.to, start, shiftDay(dates.week[1], 1)).map((d) => ({
      day: d.day,
      used: d.used,
      part: d.day > dates.week[1] ? "today" : within(d.day, dates.week) ? "week" : "older",
    })),
  };
}

export interface Mover {
  /** The Analytics page's own value for the car. */
  car: string;
  /** Its configurators, the ones counted. */
  keys: { brandKey: string; modelKey: string }[];
  week: number;
  before: number;
  change: Change;
}

/** A car seen by few people changes a lot for no reason. */
export const FEWEST = 50;
const MOVERS = 4;

/** The cars whose week changed most, in visits: the ones that grew first. */
export function moversOf(
  rows: readonly CarDayRow[],
  has: Scope["has"],
  directory: Pick<Directory, "carParam">,
  dates: Dates,
): Mover[] {
  const cars = new Map<string, Mover>();
  for (const r of rows) {
    const [now, was] = [within(r.day, dates.week), within(r.day, dates.before)];
    if (!(now || was) || !has(r.brand_id, r.model_id)) continue;
    const car = directory.carParam(r.brand_id, r.model_id);
    const m = cars.get(car) ?? { car, keys: [], week: 0, before: 0, change: null };
    if (!m.keys.some((k) => k.brandKey === r.brand_id && k.modelKey === r.model_id))
      m.keys.push({ brandKey: r.brand_id, modelKey: r.model_id });
    if (now) m.week += r.used;
    else m.before += r.used;
    cars.set(car, m);
  }
  const by = (m: Mover) => m.week - m.before;
  return comparable(rows, dates)
    ? [...cars.values()]
        .filter((m) => Math.max(m.week, m.before) >= FEWEST && by(m) !== 0)
        .sort((a, b) => Math.abs(by(b)) - Math.abs(by(a)) || a.car.localeCompare(b.car))
        .slice(0, MOVERS)
        .map((m) => ({ ...m, change: changeOf(m.week, m.before, true) }))
        .sort((a, b) => by(b) - by(a))
    : [];
}

/** The car used most in the last 7 full days; null when nobody used one. */
export function topOf(
  rows: readonly CarDayRow[],
  has: Scope["has"],
  directory: Pick<Directory, "carParam">,
  dates: Dates,
): { brandKey: string; modelKey: string; car: string; visits: number } | null {
  const cars = new Map<string, { brandKey: string; modelKey: string; visits: number }>();
  for (const r of rows) {
    if (!within(r.day, dates.week) || !has(r.brand_id, r.model_id)) continue;
    const car = directory.carParam(r.brand_id, r.model_id);
    const was = cars.get(car) ?? { brandKey: r.brand_id, modelKey: r.model_id, visits: 0 };
    cars.set(car, { ...was, visits: was.visits + r.used });
  }
  const [top] = [...cars].sort((a, b) => b[1].visits - a[1].visits || a[0].localeCompare(b[0]));
  return top && top[1].visits > 0 ? { car: top[0], ...top[1] } : null;
}

export interface MarketLine {
  key: string;
  /** More than one: configurators that serve all of them. None: nobody has said. */
  markets: readonly string[];
  sides: CarSide[];
  visits: number;
}

/**
 * The 30 days by market. A visit doesn't say which market it came from, so the configurators that serve
 * several are a line of their own. With a market chosen: its own line, and those it shares.
 */
export function marketLines(
  rows: readonly CarDayRow[],
  sides: readonly CarSide[],
  marketsOf: Scope["marketsOf"],
  market: string | null,
): MarketLine[] {
  const lines = new Map<string, MarketLine>();
  const at = (markets: readonly string[]) => {
    const sorted = [...markets].sort();
    const key = sorted.join(" ");
    const line = lines.get(key) ?? { key, markets: sorted, sides: [], visits: 0 };
    lines.set(key, line);
    return line;
  };
  for (const s of sides) at(s.markets).sides.push(s);
  for (const r of rows) at(marketsOf(r.brand_id, r.model_id)).visits += r.used;
  return [...lines.values()]
    .filter((l) => (market === null || l.markets.includes(market)) && (l.visits > 0 || l.sides[0]))
    .sort((a, b) => b.visits - a.visits || a.key.localeCompare(b.key));
}
