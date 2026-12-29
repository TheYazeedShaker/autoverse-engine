import { dateIn } from "../../../lib/overview/figures";
import { shiftDay, type AnalyticsQuery } from "../query";

// The page visits' period: Cairo days, as moments in time, for the period and the one before it.

const TIME_ZONE = "Africa/Cairo";
/** The first day PostHog recorded these pages. Before it there is no figure, never a 0. */
export const RECORDED_FROM = "2026-12-09";

/** The first moment of a Cairo day. The clocks change at midnight there, so 00:00 may not exist. */
export function startOfDay(day: string): string {
  const midnight = Date.parse(`${day}T00:00:00Z`);
  const start = [3, 2]
    .map((hours) => new Date(midnight - hours * 3_600_000))
    .find((at) => dateIn(TIME_ZONE, at) === day);
  if (!start) throw new Error("no such day in Cairo");
  return start.toISOString();
}

export interface Window {
  /** The period before begins here… */
  before: string;
  /** …the period here… */
  from: string;
  /** …and it ends just before here. */
  until: string;
}

export const windowOf = (query: AnalyticsQuery): Window => ({
  before: startOfDay(query.previousFrom),
  from: startOfDay(query.from),
  until: startOfDay(shiftDay(query.to, 1)),
});
