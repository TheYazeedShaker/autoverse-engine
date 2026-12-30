import type { LeadType } from "@autoverse/types";
import {
  brandKeysOf,
  directoryOf,
  EVERYTHING,
  scopeOf,
  type CarSide,
} from "../../lib/cars/directory";
import { dateIn } from "../../lib/overview/figures";
import { nameOf } from "../analytics/words";
import { carsHref } from "../catalogue/query";
import type { LeadListRow } from "./inbox/inbox-read";
import type { LeadStatus } from "./lead-words";
import type { OlderLead } from "./older-read";
import type { LeadFilters } from "./query";

// The new leads and the older ones as one kind of row, and the filters over them. The older ones carry
// the configurator's own brand and model ids; the new ones carry the Catalogue's names. Both end at the
// same brand and car here, so one filter finds both. Pure.

export interface Place {
  /** The address's value for it. */
  value: string;
  name: string;
  /** Its Catalogue page; null when the person can't open it or it isn't there. */
  href: string | null;
}

export interface LeadRow {
  key: string;
  /** Opens a new lead. */
  id: string | null;
  /** Opens an older request, where that is switched on. */
  olderId: string | null;
  older: boolean;
  name: string;
  /** Masked by the database, both. */
  phone: string;
  email: string | null;
  city: string | null;
  at: string;
  type: LeadType | null;
  /** The older form's own word, when it isn't one of ours. */
  typeWord: string | null;
  prefers: string | null;
  status: LeadStatus | null;
  statusWord: string | null;
  hasNotes: boolean;
  brand: Place;
  /** The configurator's ids of the brand: what a client is linked by. */
  brandKeys: string[];
  car: Place | null;
  trim: string | null;
  source: string | null;
  /** null: not known. */
  market: string | null;
}

const slugged = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "_";
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The one thing they all are, or null: a name that could be two cars isn't linked to either. */
function only<T>(values: readonly T[]): T | null {
  const [first, ...more] = [...new Set(values)];
  return first !== undefined && more.length === 0 ? first : null;
}

export function rowMaker(sides: readonly CarSide[], linked: boolean) {
  const directory = directoryOf(sides, linked);
  const { marketsOf } = scopeOf(sides, EVERYTHING);

  /** Names and market for the configurator's own two ids, which are all an older request has. */
  const placeOf = (brandId: string, modelId: string) => {
    const side = sides.find((s) => s.brandKey === brandId && s.modelKey === modelId);
    const brand = sides.find((s) => s.brandKey === brandId);
    return {
      brand: brand?.brand?.name ?? brand?.brandName ?? nameOf(brandId, "brand"),
      car: side?.modelName ?? nameOf(modelId, "model"),
      // A configurator that serves several markets doesn't say which one asked.
      market: only(marketsOf(brandId, modelId)),
    };
  };

  const fromOlder = (l: OlderLead): LeadRow => {
    const place = placeOf(l.brand_id, l.model_id);
    return {
      key: `older ${l.legacy_id}`,
      id: null,
      olderId: l.legacy_id,
      older: true,
      name: l.full_name,
      phone: l.phone_masked,
      email: l.email_masked,
      city: l.city,
      at: l.created_at,
      type: l.type,
      typeWord: l.type ? null : l.legacy_kind,
      prefers: l.preferred_date,
      status: l.status,
      statusWord: l.status ? null : l.legacy_status,
      hasNotes: l.has_notes,
      brand: {
        value: directory.brandParam(l.brand_id),
        name: place.brand,
        href: directory.brandHref(l.brand_id),
      },
      brandKeys: [l.brand_id],
      car: {
        value: directory.carParam(l.brand_id, l.model_id),
        name: place.car,
        href: directory.carHref(l.brand_id, l.model_id),
      },
      trim: [l.trim_name, l.colour].filter(Boolean).join(" · ") || null,
      source: l.source_host,
      market: place.market,
    };
  };

  const fromNew = (l: LeadListRow): LeadRow => {
    const slug = only(
      sides.flatMap((s) => (s.brand && same(s.brand.name, l.brand_name) ? [s.brand.slug] : [])),
    );
    const theirs = sides.filter((s) => slug !== null && s.brand?.slug === slug);
    // A brand held once for each market can have a client in one of them only: the lead is its own market's.
    const there = theirs.filter((s) => s.markets.includes(l.market_code));
    const model = l.model_name;
    const car = model
      ? only(theirs.filter((s) => same(s.modelName, model)).map((s) => s.id))
      : null;
    const brand = slug ?? slugged(l.brand_name);
    return {
      key: l.id,
      id: l.id,
      olderId: null,
      older: false,
      name: l.full_name,
      phone: l.phone_masked,
      email: null,
      city: l.city,
      at: l.created_at,
      type: l.type,
      typeWord: null,
      prefers: null,
      status: l.status,
      statusWord: null,
      hasNotes: false,
      brand: {
        value: brand,
        name: theirs[0]?.brand?.name ?? l.brand_name,
        href: linked && slug ? carsHref({ brand: slug }) : null,
      },
      brandKeys: [...new Set((there.length > 0 ? there : theirs).map((s) => s.brandKey))],
      car: model
        ? {
            value: car ?? `${brand}/${slugged(model)}`,
            name: theirs.find((s) => s.id === car)?.modelName ?? model,
            href: linked && car ? carsHref({ car }) : null,
          }
        : null,
      trim: null,
      source: l.source,
      market: l.market_code,
    };
  };

  return { fromOlder, fromNew, placeOf };
}

export const newestFirst = (rows: readonly LeadRow[]) =>
  [...rows].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

/** In the market, or nobody knows where it is: such a lead is never left out. */
export const inMarket = (row: LeadRow, market: string | null) =>
  market === null || row.market === null || row.market === market;

/** What the page is about: the brand and the car. */
export function aboutThem(
  sides: readonly CarSide[],
  { brand, car }: Pick<LeadFilters, "brand" | "car">,
): (row: LeadRow) => boolean {
  // An old address names a brand by the configurator's id: its leads now carry the Catalogue's.
  const keys = brand ? brandKeysOf(sides, brand) : null;
  const side = sides.find((s) => `${s.brandKey}/${s.modelKey}` === car);
  const wanted = (side?.id ?? car)?.toLowerCase();
  return (row) =>
    (!keys || row.brand.value === brand || row.brandKeys.some((k) => keys.has(k))) &&
    (wanted === undefined || row.car?.value.toLowerCase() === wanted);
}

export const matches = (row: LeadRow, { type, status }: Pick<LeadFilters, "type" | "status">) =>
  (type === null || row.type === type) && (status === null || row.status === status);

export interface Option {
  value: string;
  label: string;
}

/** The brands and cars these leads are about, by name: a filter offers nothing that finds nobody. */
export function optionsOf(rows: readonly LeadRow[]): { brands: Option[]; cars: Option[] } {
  const [brands, cars] = [new Map<string, string>(), new Map<string, string>()];
  for (const { brand, car } of rows) {
    brands.set(brand.value, brand.name);
    if (car) cars.set(car.value, `${brand.name} ${car.name}`);
  }
  const sorted = (from: Map<string, string>) =>
    [...from]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, "en"));
  return { brands: sorted(brands), cars: sorted(cars) };
}

const DAY_MS = 86_400_000;

export interface LeadFigures {
  waiting: number;
  /** Whole days the one waiting longest has waited; null: nobody waits. */
  oldestDays: number | null;
  /** The one waiting longest. */
  longest: LeadRow | null;
  lastWeek: number;
  lastWeekTestDrives: number;
  /** The last 30 days. */
  lastMonth: number;
  /** This month in Cairo so far, and the whole one before. */
  thisMonth: number;
  monthBefore: number;
  all: number;
  /** When the first of them came. */
  since: string | null;
}

export function figuresOf(rows: readonly LeadRow[], now: number): LeadFigures {
  const waiting = newestFirst(rows).filter((r) => r.status === "new");
  const longest = waiting.at(-1) ?? null;
  const monthOf = (at: number) => dateIn("Africa/Cairo", new Date(at)).slice(0, 7);
  const month = monthOf(now);
  const before = new Date(Date.parse(`${month}-01T00:00:00Z`) - DAY_MS).toISOString().slice(0, 7);
  const inMonth = (m: string) => rows.filter((r) => monthOf(Date.parse(r.at)) === m).length;
  const week = rows.filter((r) => now - Date.parse(r.at) < 7 * DAY_MS);
  return {
    waiting: waiting.length,
    oldestDays: longest && Math.max(0, Math.floor((now - Date.parse(longest.at)) / DAY_MS)),
    longest,
    lastWeek: week.length,
    lastWeekTestDrives: week.filter((r) => r.type === "test_drive").length,
    lastMonth: rows.filter((r) => now - Date.parse(r.at) < 30 * DAY_MS).length,
    thisMonth: inMonth(month),
    monthBefore: inMonth(before),
    all: rows.length,
    since: newestFirst(rows).at(-1)?.at ?? null,
  };
}
