import { carsHref } from "../../app/catalogue/query";

// The configurator's cars against the Catalogue's, as plain lookups. Pure.
//
// One brand here can be two in the configurator, one for each market, and a car sold in both is two cars
// there. So a car in the Catalogue has one or more "sides", each with the configurator's own ids, which
// are the ids every figure is kept by.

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
  market: string | null;
  /** The configurator's own names. */
  brandName: string;
  modelName: string;
  brand: { slug: string; name: string } | null;
}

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
  has: (brandKey: string, modelKey: string) => boolean;
  /** How much of a brand is in it: figures kept by brand can only be used when that is all or none. */
  brand: (brandKey: string) => "all" | "none" | "some";
  /** The car's market; null when it has none, or isn't in the Catalogue and its brand doesn't say. */
  marketOf: (brandKey: string, modelKey: string) => string | null;
}

export function scopeOf(sides: readonly CarSide[], chosen: Selection): Scope {
  const cars = new Map(sides.map((s) => [key(s.brandKey, s.modelKey), s.market]));
  const brandMarkets = new Map<string, Set<string | null>>();
  for (const s of sides)
    brandMarkets.set(s.brandKey, (brandMarkets.get(s.brandKey) ?? new Set()).add(s.market));
  const marketOf = (brandKey: string, modelKey: string) => {
    const known = cars.get(key(brandKey, modelKey));
    if (known !== undefined) return known;
    // A car the Catalogue doesn't have (an old one, or a new one not copied in yet) is where its brand is.
    const markets = [...(brandMarkets.get(brandKey) ?? [])];
    return markets.length === 1 ? (markets[0] ?? null) : null;
  };
  return {
    ...chosen,
    narrowed: chosen.market !== null || chosen.brands !== null || chosen.cars !== null,
    marketOf,
    has: (b, m) =>
      (chosen.brands === null || chosen.brands.has(b)) &&
      (chosen.cars === null || chosen.cars.has(key(b, m))) &&
      (chosen.market === null || marketOf(b, m) === chosen.market),
    brand: (b) => {
      if (chosen.brands && !chosen.brands.has(b)) return "none";
      if (chosen.cars) return [...chosen.cars].some((c) => c.startsWith(`${b}/`)) ? "some" : "none";
      if (chosen.market === null) return "all";
      const markets = brandMarkets.get(b) ?? new Set<string | null>();
      if (!markets.has(chosen.market)) return "none";
      return markets.size === 1 ? "all" : "some";
    },
  };
}

export interface Directory {
  /** The brand's address value: the Catalogue's own, or the configurator's id when that isn't known. */
  brandParam: (brandKey: string) => string;
  /** The car's address value: the Catalogue's id, or "<brand key>/<model key>". */
  carParam: (brandKey: string, modelKey: string) => string;
  /** The Catalogue's name for a brand the configurator holds more than once; else null. */
  sharedBrand: (brandKey: string) => string | null;
  /** The market of a car that is also sold in another one; else null. */
  sideMarket: (brandKey: string, modelKey: string) => string | null;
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
    sideMarket: (b, m) => {
      const side = cars.get(key(b, m));
      return side && (count.get(side.id) ?? 0) > 1 ? side.market : null;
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
