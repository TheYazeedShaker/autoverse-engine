import { dateIn } from "../../lib/overview/figures";

// What /analytics shows, from the address: a period (`?period=7d`, or `?from=…&to=…`) and one brand
// or car (`&brand=…`, `&car=…`: the Catalogue's own values). The periods, and the one each is compared with, are the current admin's
// (NMESIS assets/ui/period-picker.js and backend/analytics.js, parsePeriod), so the same choice gives
// the same dates in both. "Today" is the day in Cairo; the rollup's days are UTC, which the page says.

export const PERIODS = ["today", "7d", "30d", "month", "lastmonth"] as const;
export type PeriodKey = (typeof PERIODS)[number];
/** The approved design's own period. */
export const DEFAULT_PERIOD: PeriodKey = "30d";
/** The read's own limit (20261216120000_staff_read_wrappers.sql), and the current admin's. */
export const MAX_DAYS = 400;
/** The raw events' limit there: "when they come" can't be asked for longer. */
export const MAX_HOUR_DAYS = 93;

const DAY_MS = 86_400_000;

export type SearchParams = Record<string, string | string[] | undefined>;

export interface AnalyticsQuery {
  key: PeriodKey | "custom";
  from: string;
  to: string;
  days: number;
  /** The same number of days, just before. */
  previousFrom: string;
  previousTo: string;
  brand: string | null;
  /** One car; its brand is dropped, since the car says it. */
  car: string | null;
  /** The brochures' and the showroom's market: a code, "all" or "none" (not recorded); null: the top bar's. */
  market: string | null;
  problems: ("dates" | "range" | "brand" | "car")[];
}

export const shiftDay = (day: string, by: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + by * DAY_MS).toISOString().slice(0, 10);

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;

function isDay(value: string | string[] | undefined): value is string {
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function preset(key: PeriodKey, today: string): [string, string] {
  const firstOfMonth = `${today.slice(0, 7)}-01`;
  const lastOfPrevious = shiftDay(firstOfMonth, -1);
  switch (key) {
    case "today":
      return [today, today];
    case "7d":
      return [shiftDay(today, -6), today];
    case "30d":
      return [shiftDay(today, -29), today];
    case "month":
      return [firstOfMonth, today];
    case "lastmonth":
      return [`${lastOfPrevious.slice(0, 7)}-01`, lastOfPrevious];
  }
}

/** A brand's id as the catalogue has it: nothing else is ever sent to the database. */
const BRAND = /^[a-z0-9][a-z0-9_-]{0,99}$/i;
const MARKET = /^(?:all|none|[A-Z]{2})$/;
/** The Catalogue's id of a car, or the configurator's own two ids: "<brand>/<model>". */
const CAR =
  /^(?:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|[a-z0-9][a-z0-9_-]{0,99}\/[a-z0-9][a-z0-9._-]{0,99})$/i;

export function parseAnalyticsQuery(params: SearchParams, now: Date): AnalyticsQuery {
  const problems: AnalyticsQuery["problems"] = [];
  let key: AnalyticsQuery["key"] = PERIODS.find((p) => p === params.period) ?? DEFAULT_PERIOD;
  let [from, to] = preset(key, dateIn("Africa/Cairo", now));
  if (params.from || params.to) {
    if (!isDay(params.from) || !isDay(params.to)) problems.push("dates");
    else if (params.from > params.to || daysBetween(params.from, params.to) > MAX_DAYS)
      problems.push("range");
    else [key, from, to] = ["custom", params.from, params.to];
  }
  const car = typeof params.car === "string" && CAR.test(params.car) ? params.car : null;
  if (params.car && !car) problems.push("car");
  const named = typeof params.brand === "string" && BRAND.test(params.brand) ? params.brand : null;
  if (params.brand && !named) problems.push("brand");
  const brand = car ? null : named;
  const market =
    typeof params.market === "string" && MARKET.test(params.market) ? params.market : null;
  const days = daysBetween(from, to);
  const previousTo = shiftDay(from, -1);
  return {
    key,
    from,
    to,
    days,
    previousFrom: shiftDay(previousTo, 1 - days),
    previousTo,
    brand,
    car,
    market,
    problems,
  };
}

/** The page's parts: how the configurators are used, visits to the brochures and showroom, and N-Gen. */
export const TABS = ["configurators", "visits", "ngen"] as const;
export type Tab = (typeof TABS)[number];

/** What the page is about: one brand, one car, or everything. */
export type Subject = Partial<Pick<AnalyticsQuery, "brand" | "car" | "market">>;

/** The address of a period and a brand or car, on the first tab unless told otherwise. */
export function analyticsHref(
  query: Pick<AnalyticsQuery, "key" | "from" | "to">,
  { brand, car }: Subject,
  tab: Tab = "configurators",
): string {
  const params = new URLSearchParams(
    query.key === "custom" ? { from: query.from, to: query.to } : { period: query.key },
  );
  if (car) params.set("car", car);
  else if (brand) params.set("brand", brand);
  if (tab === "visits") params.set("tab", tab);
  return `/analytics?${params}`;
}

/** The second tab's group of pages in the address (`&pages=…`). A car's or a brand's link means its brochures. */
export function pagesHref(
  query: Pick<AnalyticsQuery, "key" | "from" | "to">,
  subject: Subject,
  pages: string,
): string {
  // Only the brochures and the showroom are about a car or a brand.
  const about = pages === "brochures" || pages === "showroom" ? subject : {};
  const market = about.market ? `&market=${about.market}` : "";
  return `${analyticsHref(query, about, "visits")}&pages=${pages}${market}`;
}
