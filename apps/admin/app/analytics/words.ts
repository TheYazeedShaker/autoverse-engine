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
 * A brand or model by its id, written to be read: for a car with no official name (namesOf). "atto-08" → "Atto 08"; a brand of up to three letters is an acronym.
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

/** A car's official names (public.admin_analytics_car_names). */
export interface CarNamesRow {
  brand_id: string;
  model_id: string;
  brand_name: string | null;
  model_name: string | null;
}

export interface Names {
  brand: (brandId: string) => string;
  model: (brandId: string, modelId: string) => string;
  /** The brands the database knows; null when they couldn't be read. */
  known: ReadonlySet<string> | null;
}

/** The official names, and the id's own words for a car that has none or when they couldn't be read. */
export function namesOf(rows: readonly CarNamesRow[] | null): Names {
  const brands = new Map<string, string>();
  const models = new Map<string, string>();
  for (const r of rows ?? []) {
    if (r.brand_name && !brands.has(r.brand_id)) brands.set(r.brand_id, r.brand_name);
    if (r.model_name) models.set(`${r.brand_id}/${r.model_id}`, r.model_name);
  }
  return {
    brand: (brand) => brands.get(brand) ?? nameOf(brand, "brand"),
    model: (brand, model) => models.get(`${brand}/${model}`) ?? nameOf(model, "model"),
    known: rows && new Set(rows.map((r) => r.brand_id)),
  };
}

/** Milliseconds as the current admin writes them: "0.2 s", "0.08 s". */
export function speedWords(ms: number | null): string {
  if (ms === null) return copy.missing;
  const s = ms / 1000;
  return `${s.toFixed(s >= 0.1 || s === 0 ? 1 : s >= 0.01 ? 2 : 3)} s`;
}

const HOUR = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
/** "28 Dec, 13:00", in UTC. */
export const hourAt = (at: string) => HOUR.format(new Date(at));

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
