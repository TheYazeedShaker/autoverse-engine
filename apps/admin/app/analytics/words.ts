import { analyticsCopy as copy } from "./copy";
import type { Change } from "./figures";
import type { AnalyticsQuery } from "./query";

// The page's numbers, dates and names in words.

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
export const num = (n: number) => number.format(n);

/** One decimal under 10%, whole above: "0.4%", "63%". */
export function percent(n: number | null): string {
  if (n === null) return copy.missing;
  if (n > 0 && n < 0.1) return "under 0.1%";
  return n < 10 ? `${n.toFixed(1)}%` : `${Math.round(n)}%`;
}

export function duration(seconds: number | null): string {
  if (seconds === null) return copy.missing;
  const whole = Math.round(seconds);
  return whole < 60 ? `${whole}s` : `${Math.floor(whole / 60)}m ${whole % 60}s`;
}

const DAY = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });
const FULL_DAY = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  year: "numeric",
});
export const dayWords = (day: string) => DAY.format(new Date(`${day}T00:00:00Z`));
export const fullDay = (day: string) => FULL_DAY.format(new Date(`${day}T00:00:00Z`));

export const rangeWords = ({ from, to }: Pick<AnalyticsQuery, "from" | "to">) =>
  from === to ? fullDay(from) : `${fullDay(from)} – ${fullDay(to)}`;

export const previousWords = (days: number) =>
  days === 1 ? "the day before" : `the previous ${days} days`;

export function changeWords(change: Change, days: number): string | null {
  if (!change) return null;
  const than = previousWords(days);
  switch (change.kind) {
    case "up":
      return `Up ${num(change.percent)}% vs ${than}`;
    case "down":
      return `Down ${num(change.percent)}% vs ${than}`;
    case "same":
      return `No change vs ${than}`;
    case "new":
      return `New: nothing in ${than}`;
    case "partial":
      return copy.partial;
  }
}

/** The same, for a narrow column. */
export function shortChange(change: Change): string {
  switch (change?.kind) {
    case "up":
      return `▲ ${num(change.percent)}%`;
    case "down":
      return `▼ ${num(change.percent)}%`;
    case "same":
      return "No change";
    case "new":
      return "New";
    default:
      return copy.missing;
  }
}

/**
 * A brand or model by its id, written to be read: the reads carry ids only (no function gives the names
 * to this area yet). "atto-08" → "Atto 08"; a brand of up to three letters is an acronym.
 */
export function nameOf(id: string, kind: "brand" | "model"): string {
  return id
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) =>
      (kind === "brand" && id.length <= 3) || /\d/.test(word)
        ? word.toUpperCase()
        : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join(" ");
}

const regions = new Intl.DisplayNames(["en"], { type: "region", fallback: "code" });

export function countryName(code: string): string {
  if (code === "other") return copy.elsewhere;
  return /^[A-Z]{2}$/.test(code) ? (regions.of(code) ?? code) : code;
}

/** "Cairo, EG" → "Cairo, Egypt": two countries can each have an Alexandria. */
export function cityName(name: string): string {
  if (name === "other") return copy.elsewhere;
  const place = /^(.+), ([A-Z]{2})$/.exec(name);
  return place ? `${place[1]}, ${countryName(place[2] ?? "")}` : name;
}

export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export function hourWords(hour: number): string {
  if (hour === 0) return "midnight";
  if (hour === 12) return "noon";
  return hour < 12 ? `${hour} am` : `${hour - 12} pm`;
}

/** A trend's ink. The arrow and the number say it too. */
export const trendInk = (change: Change) =>
  change?.kind === "up"
    ? "text-admin-success font-semibold"
    : change?.kind === "down"
      ? "text-admin-error font-semibold"
      : "text-admin-ink-muted";
