import { carsHref } from "../../app/catalogue/query";

// The configurator's cars against the Catalogue's, as plain lookups. Pure.
//
// One brand here can be two in the configurator, one for each market, and a car sold in both is two cars
// there. So a car in the Catalogue has one or more "sides", each with the configurator's own ids, which
// are the ids every figure is kept by. One configurator can also serve several markets: that is one side
// with all of them. A visit doesn't say which market it came from, so such a side's visits are in no single
// market's totals.

export interface CatalogueCar {
  id: string;
  name: string;
  brand: { slug: string; name: string };
}

export interface CarSide {
  /** The Catalogue's car. */
  id: string;
  /** The configurator's own ids: a figure's brand_id and model_id. */
  brandKey: string;
  modelKey: string;
  /** Every market it serves; empty when nobody has said. */
  markets: readonly string[];
  /** The configurator's own names. */
  brandName: string;
  modelName: string;
  brand: { slug: string; name: string } | null;
}

/** The markets of a row of the database, whose older version says only the configurator's own. */
export const marketsOf = (row: {
  market_code: string | null;
  markets?: readonly string[] | undefined;
}): readonly string[] => row.markets ?? (row.market_code === null ? [] : [row.market_code]);

const key = (brandKey: string, modelKey: string) => `${brandKey}/${modelKey}`;

export interface Selection {
  market: string | null;
  /** The configurator's brands, or null for every one. */
  brands: ReadonlySet<string> | null;
  /** "<brand key>/<model key>", or null for every car. */
  cars: ReadonlySet<string> | null;
}
export const EVERYTHING: Selection = { market: null, brands: null, cars: null };

export interface Scope extends Selection {
  /** Something is chosen, so not every car is in it. */
  narrowed: boolean;
  /** In what was chosen, and its visits are all from there: what totals are made of. */
  has: (brandKey: string, modelKey: string) => boolean;
  /** In what was chosen, but its configurator serves other markets too: named, never added up. */
  shared: (brandKey: string, modelKey: string) => boolean;
  /** How much of a brand is in it: figures kept by brand can only be used when that is all or none. */
  brand: (brandKey: string) => "all" | "none" | "some";
  /** The car's markets; empty when none is known, or it isn't in the Catalogue and its brand doesn't say. */
  marketsOf: (brandKey: string, modelKey: string) => readonly string[];
}

export function scopeOf(sides: readonly CarSide[], chosen: Selection): Scope {
  const cars = new Map(sides.map((s) => [key(s.brandKey, s.modelKey), s.markets]));
  const ofBrand = new Map<string, (readonly string[])[]>();
  for (const s of sides) ofBrand.set(s.brandKey, [...(ofBrand.get(s.brandKey) ?? []), s.markets]);
  const marketsOf = (brandKey: string, modelKey: string) => {
    const known = cars.get(key(brandKey, modelKey));
    if (known) return known;
    // A car the Catalogue doesn't have (an old one, or a new one not copied in yet) is where its brand is.
    const all = ofBrand.get(brandKey) ?? [];
    const markets = [...new Set(all.flat())];
    return markets.length === 1 && all.every((m) => m.length === 1) ? markets : [];
  };
  const { market } = chosen;
  const only = (markets: readonly string[]) => markets.length === 1 && markets[0] === market;
  const picked = (b: string, m: string) =>
    (chosen.brands === null || chosen.brands.has(b)) &&
    (chosen.cars === null || chosen.cars.has(key(b, m))) &&
    (market === null || marketsOf(b, m).includes(market));
  const shared = (b: string, m: string) =>
    market !== null && picked(b, m) && marketsOf(b, m).length > 1;
  return {
    ...chosen,
    narrowed: market !== null || chosen.brands !== null || chosen.cars !== null,
    marketsOf,
    shared,
    // Asked for by name, a car has its figures, and the page says they are every market's.
    has: (b, m) => picked(b, m) && (chosen.cars !== null || !shared(b, m)),
    brand: (b) => {
      if (chosen.brands && !chosen.brands.has(b)) return "none";
      if (chosen.cars) return [...chosen.cars].some((c) => c.startsWith(`${b}/`)) ? "some" : "none";
      if (market === null) return "all";
      const all = ofBrand.get(b) ?? [];
      if (!all.some(only)) return "none";
      return all.every(only) ? "all" : "some";
    },
  };
}

/** The visits no single market can have, of the cars somebody opened; null when there are none. */
export function sharedUse(
  rows: readonly { brand_id: string; model_id: string; used: number }[],
  scope: Pick<Scope, "shared">,
): LeftOut | null {
  const mine = rows.filter((r) => r.used > 0 && scope.shared(r.brand_id, r.model_id));
  return mine.length > 0
    ? { cars: mine.length, visits: mine.reduce((n, r) => n + r.used, 0) }
    : null;
}

export interface LeftOut {
  cars: number;
  visits: number;
}

/** The one line beside a market's totals. */
export function leftOutWords({ cars, visits }: LeftOut, of: "used" | "opens" = "used"): string {
  const n = visits.toLocaleString("en");
  const what = of === "opens" ? "of" : "that used";
  return `Not in these totals: ${n} ${visits === 1 ? "visit" : "visits"} ${what} ${
    cars === 1 ? "a car" : `${cars} cars`
  } sold in several markets from one configurator. A visit doesn't say which market it came from.`;
}

export interface Directory {
  /** The brand's address value: the Catalogue's own, or the configurator's id when that isn't known. */
  brandParam: (brandKey: string) => string;
  /** The car's address value: the Catalogue's id, or "<brand key>/<model key>". */
  carParam: (brandKey: string, modelKey: string) => string;
  /** The Catalogue's name for a brand the configurator holds more than once; else null. */
  sharedBrand: (brandKey: string) => string | null;
  /** The markets of this side of a car that is sold in more than one; else none. */
  sideMarkets: (brandKey: string, modelKey: string) => readonly string[];
  /** The Catalogue's pages; null when the person can't open them or the brand or car isn't there. */
  brandHref: (brandKey: string) => string | null;
  carHref: (brandKey: string, modelKey: string) => string | null;
}

export function directoryOf(sides: readonly CarSide[], linked: boolean): Directory {
  const brands = new Map(sides.flatMap((s) => (s.brand ? [[s.brandKey, s.brand] as const] : [])));
  const keysOf = new Map<string, Set<string>>();
  for (const [brandKey, { slug }] of brands)
    keysOf.set(slug, (keysOf.get(slug) ?? new Set()).add(brandKey));
  const cars = new Map(sides.map((s) => [key(s.brandKey, s.modelKey), s]));
  const count = new Map<string, number>();
  for (const s of sides) count.set(s.id, (count.get(s.id) ?? 0) + 1);
  return {
    brandParam: (b) => brands.get(b)?.slug ?? b,
    carParam: (b, m) => cars.get(key(b, m))?.id ?? key(b, m),
    sharedBrand: (b) => {
      const brand = brands.get(b);
      return brand && (keysOf.get(brand.slug)?.size ?? 0) > 1 ? brand.name : null;
    },
    sideMarkets: (b, m) => {
      const side = cars.get(key(b, m));
      return side && ((count.get(side.id) ?? 0) > 1 || side.markets.length > 1) ? side.markets : [];
    },
    brandHref: (b) => {
      const brand = brands.get(b);
      return linked && brand ? carsHref({ brand: brand.slug }) : null;
    },
    carHref: (b, m) => {
      const side = cars.get(key(b, m));
      return linked && side ? carsHref({ car: side.id }) : null;
    },
  };
}

/** The address's brand: the Catalogue's (every side of it), or else one of the configurator's ids. */
export function brandKeysOf(sides: readonly CarSide[], value: string): Set<string> {
  const mine = sides.filter((s) => s.brand?.slug === value).map((s) => s.brandKey);
  return new Set(mine.length > 0 ? mine : [value]);
}

/** The address's car: the Catalogue's id (every side), or "<brand key>/<model key>"; null: no such car. */
export function carKeysOf(sides: readonly CarSide[], value: string): Set<string> | null {
  if (value.includes("/")) return new Set([value]);
  const mine = sides.filter((s) => s.id.toLowerCase() === value.toLowerCase());
  return mine.length > 0 ? new Set(mine.map((s) => key(s.brandKey, s.modelKey))) : null;
}
