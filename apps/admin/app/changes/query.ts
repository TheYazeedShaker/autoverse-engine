import { STAFF_AREAS } from "../../lib/auth/roles";
import { dateIn } from "../../lib/overview/figures";

// The audit trail's filters, from the address (`?from=…&to=…&area=…&before=…`): dates, an area and a
// row number, never anything about a person. Each value is checked to what public.admin_audit_log
// accepts; anything else falls back, and the page says so.

/** The read's own limits (20261228180000_overview_reads.sql; query.test.ts keeps them in step). */
export const MAX_DAYS = 400;
export const PAGE_SIZE = 50;
export const TIME_ZONE = "Africa/Cairo";
const DEFAULT_DAYS = 90;
const DAY_MS = 86_400_000;

/**
 * The areas something is recorded under today (app_auth.audited_tables, and staff-admin's own rows
 * under access). query.test.ts checks the list against the migrations.
 */
export const RECORDED_AREAS = [
  "brochures",
  "catalogue",
  "distribution",
  "clients",
  "staff",
  "access",
] as const satisfies readonly (typeof STAFF_AREAS)[number][];
export type RecordedArea = (typeof RECORDED_AREAS)[number];

export type SearchParams = Record<string, string | string[] | undefined>;
export type Problem = "dates" | "range" | "area";

export interface ChangesQuery {
  from: string;
  to: string;
  area: RecordedArea | null;
  /** Only rows older than this one: the next page. */
  before: number | null;
  problems: Problem[];
}

/** A real calendar date the read accepts, in days; null for anything else. */
function dayNumber(value: string | string[] | undefined): number | null {
  if (typeof value !== "string" || !/^2[01]\d{2}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value) return null;
  return value <= "2100-12-31" ? time / DAY_MS : null;
}

export function parseChangesQuery(params: SearchParams, now: Date): ChangesQuery {
  const problems: Problem[] = [];
  let from = dateIn(TIME_ZONE, now, 1 - DEFAULT_DAYS);
  let to = dateIn(TIME_ZONE, now);
  if (params.from || params.to) {
    const first = dayNumber(params.from);
    const last = dayNumber(params.to);
    if (first === null || last === null) problems.push("dates");
    else if (first > last || last - first + 1 > MAX_DAYS) problems.push("dates", "range");
    else [from, to] = [String(params.from), String(params.to)];
  }
  const area = RECORDED_AREAS.find((a) => a === params.area) ?? null;
  if (params.area && !area) problems.push("area");
  const asked = typeof params.before === "string" && /^[1-9]\d{0,14}$/.test(params.before);
  return { from, to, area, before: asked ? Number(params.before) : null, problems };
}

/** The address of these filters, from the newest row or from the one before `before`. */
export function changesHref(query: Pick<ChangesQuery, "from" | "to" | "area">, before?: number) {
  const params = new URLSearchParams({ from: query.from, to: query.to });
  if (query.area) params.set("area", query.area);
  if (before) params.set("before", String(before));
  return `/changes?${params}`;
}
