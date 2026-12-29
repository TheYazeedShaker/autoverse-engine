// The older leads' filters, from the address bar (`?tab=older&from=…&to=…&brand=…&page=…`). Dates, a
// brand ID and a page number only: nothing about a person ever goes in the address. Every value is
// checked here to what public.admin_legacy_leads accepts; anything else falls back and says so.

/** The read's own limits (A8's migration; older-leads.contract.test.ts keeps them in step). */
export const OLDER_MAX_DAYS = 400;
export const OLDER_MAX_OFFSET = 10_000;
/** The time zone the database counts these days in. */
export const OLDER_TIME_ZONE = "Africa/Cairo";

export const OLDER_PAGE_SIZE = 50;
const DEFAULT_DAYS = 90;
const DAY_MS = 86_400_000;
const MAX_PAGE = OLDER_MAX_OFFSET / OLDER_PAGE_SIZE + 1;

/**
 * The configurator's own brand ID format, less anything with a long run of digits: that is a phone
 * number in the wrong box. The browser checks the same pattern before it sends the form, so a phone
 * never reaches the address bar.
 */
export const BRAND_ID_PATTERN = "(?!.*\\d{6})[A-Za-z0-9_\\-]{1,64}";
const BRAND_ID = new RegExp(`^(?:${BRAND_ID_PATTERN})$`, "v");

export type SearchParams = Record<string, string | string[] | undefined>;
export type OlderProblem = "dates" | "range" | "brand";

export interface OlderQuery {
  from: string;
  to: string;
  brand: string | null;
  /** 1 is the newest page. */
  page: number;
  problems: OlderProblem[];
}

/** Today's date where the database counts days, as YYYY-MM-DD. */
function today(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: OLDER_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** A real calendar date the read accepts, as a UTC day number; null for anything else. */
export function dayNumber(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "2000-01-01" || value > "2100-12-31")
    return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value) return null;
  return time / DAY_MS;
}

const isoDay = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

export function parseOlderQuery(params: SearchParams, now: Date): OlderQuery {
  const problems: OlderProblem[] = [];
  const end = dayNumber(today(now)) ?? Math.floor(now.getTime() / DAY_MS);
  let from = isoDay(end - DEFAULT_DAYS + 1);
  let to = isoDay(end);
  if (params.from || params.to) {
    const first = typeof params.from === "string" ? dayNumber(params.from) : null;
    const last = typeof params.to === "string" ? dayNumber(params.to) : null;
    if (first === null || last === null) problems.push("dates");
    else if (first > last || last - first + 1 > OLDER_MAX_DAYS) problems.push("dates", "range");
    else [from, to] = [isoDay(first), isoDay(last)];
  }

  let brand: string | null = null;
  if (params.brand) {
    const value = typeof params.brand === "string" ? params.brand.trim() : "";
    if (BRAND_ID.test(value)) brand = value;
    else problems.push("brand");
  }

  const asked = typeof params.page === "string" && /^\d{1,4}$/.test(params.page);
  const page = asked ? Math.min(MAX_PAGE, Math.max(1, Number(params.page))) : 1;
  return { from, to, brand, page, problems };
}

/** The address of one page of these filters. */
export function olderHref(query: Pick<OlderQuery, "from" | "to" | "brand">, page = 1): string {
  const params = new URLSearchParams({ tab: "older", from: query.from, to: query.to });
  if (query.brand) params.set("brand", query.brand);
  if (page > 1) params.set("page", String(page));
  return `/leads?${params}`;
}

/** Whether the read can reach the page after this one. */
export function hasNextPage(page: number, total: number): boolean {
  return page < MAX_PAGE && page * OLDER_PAGE_SIZE < total;
}
