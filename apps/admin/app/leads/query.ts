import { LEAD_TYPES, type LeadType } from "@autoverse/types";
import { LEAD_STATUSES, type LeadStatus } from "./lead-words";

// What /leads shows, from the address: `?brand=…&car=…&type=…&status=…&from=…&to=…&page=…`, and the
// open lead (`&lead=<id>`). Closed lists, dates, the Catalogue's values and ids only: nothing about a
// person ever goes in the address. What can't be used is dropped and the page says so. The market is
// not here: it is the top bar's (D32). The old two tabs' addresses (`?tab=older&brand=…`) still work:
// the tab is ignored, and a brand may be the configurator's own id.

/** Both reads' own limit (inbox/server.test.ts and older-read.test.ts keep it in step). */
export const MAX_DAYS = 400;
export const PAGE_SIZE = 50;
/** The time zone the database counts these days in. */
export const LEADS_TIME_ZONE = "Africa/Cairo";
const DAY_MS = 86_400_000;

export type SearchParams = Record<string, string | string[] | undefined>;

export interface LeadFilters {
  /** The Catalogue's brand, or one of the configurator's brand ids. */
  brand: string | null;
  /** The Catalogue's car, or "<brand>/<model>". */
  car: string | null;
  type: LeadType | null;
  status: LeadStatus | null;
  /** Both or neither: Cairo days, both included. */
  from: string | null;
  to: string | null;
}

export interface LeadsQuery extends LeadFilters {
  /** 1 is the newest page. */
  page: number;
  problems: ("dates" | "brand" | "car")[];
}

export const NO_FILTERS: LeadFilters = {
  brand: null,
  car: null,
  type: null,
  status: null,
  from: null,
  to: null,
};

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** An id, less anything with a long run of digits: that is a phone number in the wrong place. */
const ID = "(?!.*\\d{6})[A-Za-z0-9_][A-Za-z0-9_.\\-]{0,99}";
const BRAND = new RegExp(`^${ID}$`);
const CAR = new RegExp(`^${ID}/[A-Za-z0-9_.\\-]{1,100}$`);

/** A real calendar date the reads accept, as a UTC day number; null for anything else. */
function dayNumber(value: unknown): number | null {
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value) return null;
  return time / DAY_MS;
}

const oneOf = <T extends string>(list: readonly T[], value: unknown): T | null =>
  list.find((item) => item === value) ?? null;

export function parseLeadsQuery(params: SearchParams): LeadsQuery {
  const problems: LeadsQuery["problems"] = [];
  const named = (key: "brand" | "car", ok: (value: string) => boolean) => {
    const value = params[key];
    if (!value) return null;
    if (typeof value === "string" && ok(value)) return value;
    problems.push(key);
    return null;
  };
  const brand = named("brand", (v) => BRAND.test(v));
  const car = named("car", (v) => UUID.test(v) || CAR.test(v));
  const [first, last] = [dayNumber(params.from), dayNumber(params.to)];
  const usable = first !== null && last !== null && first <= last && last - first < MAX_DAYS;
  if ((params.from || params.to) && !usable) problems.push("dates");
  const page = typeof params.page === "string" && /^\d{1,4}$/.test(params.page);
  return {
    brand,
    car,
    type: oneOf(LEAD_TYPES, params.type),
    status: oneOf(LEAD_STATUSES, params.status),
    from: usable ? (params.from as string) : null,
    to: usable ? (params.to as string) : null,
    page: page ? Math.max(1, Number(params.page)) : 1,
    problems,
  };
}

/** The open lead's id, or null: anything that isn't an id opens the list. */
export function parseLeadId(params: SearchParams): string | null {
  return typeof params.lead === "string" && UUID.test(params.lead) ? params.lead : null;
}

/** An older request's number, from `?lead=older-12`. Never long enough to be a phone number. */
export function parseOlderId(params: SearchParams): number | null {
  const number = typeof params.lead === "string" && /^older-([1-9]\d{0,7})$/.exec(params.lead)?.[1];
  return number ? Number(number) : null;
}
export const olderKey = (id: number | string) => `older-${id}`;

/** The address of a page of these filters, or of one lead that goes back to it. */
export function leadsHref(filters: Partial<LeadFilters>, page = 1, leadId?: string): string {
  const params = new URLSearchParams();
  for (const key of ["brand", "car", "type", "status", "from", "to"] as const) {
    const value = filters[key];
    if (value) params.set(key, value);
  }
  if (page > 1) params.set("page", String(page));
  if (leadId) params.set("lead", leadId);
  return params.size > 0 ? `/leads?${params}` : "/leads";
}

/** The days to read: the ones chosen, or the longest the database gives, up to today in Cairo. */
export function daysToRead(filters: LeadFilters, now: Date): { from: string; to: string } {
  if (filters.from && filters.to) return { from: filters.from, to: filters.to };
  const to = new Intl.DateTimeFormat("en-CA", { timeZone: LEADS_TIME_ZONE }).format(now);
  const from = new Date(Date.parse(`${to}T00:00:00Z`) - (MAX_DAYS - 1) * DAY_MS);
  return { from: from.toISOString().slice(0, 10), to };
}
