import { LEADS_TIME_ZONE } from "../query";

// How the leads' screens write times, in the zone the database counts days in.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "12 min", "6 h", "4 d": how long ago, as the approved design's Age column writes it. */
export function age(createdAt: string, now: number): string {
  const ms = Math.max(0, now - Date.parse(createdAt));
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)} min`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)} h`;
  return `${Math.floor(ms / DAY)} d`;
}

/** "2026-12-28 09:14", for the export: a spreadsheet reads it as a date. */
export function sheetTime(at: string): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: LEADS_TIME_ZONE,
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(at));
}

/** "28 Dec 2026, 09:14". */
export function shortTime(at: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: LEADS_TIME_ZONE,
    year: "numeric",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(at));
}

/** "28 Dec 2026". */
export function shortDay(at: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: LEADS_TIME_ZONE,
    year: "numeric",
    day: "numeric",
    month: "short",
  }).format(new Date(at));
}
