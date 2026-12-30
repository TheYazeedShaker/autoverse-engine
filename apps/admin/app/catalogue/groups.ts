import type { LeftOut } from "../../lib/cars/directory";
import type { Need } from "./query";
import type { ListedCar } from "./read";
import type { ShownPrice } from "./words";

// The Catalogue's cars as the browser gets them, and how a page puts them in groups. model.ts makes them.

export type HealthState = "working" | "failing" | "unchecked";

/** One configurator of a car, with every market it serves. */
export interface Side {
  key: string;
  /** Empty when nobody has said. */
  markets: readonly string[];
  /** Their names in words. */
  marketName: string;
  /** One market is chosen and it serves others too: its visits are in no total. */
  shared: boolean;
  brandKey: string;
  modelKey: string;
  /** Where its small picture is; null without one, undefined while pictures are off or can't be listed. */
  picture: string | null | undefined;
  href: string | null;
  code: string | null;
  used: number | null;
  opens: number | null;
  health: HealthState | null;
  checks: number;
  ok: number;
}

export interface CatalogueCar extends Pick<
  ListedCar,
  "id" | "publish_state" | "trims" | "colours" | "interiors" | "badge_label" | "year"
> {
  name: string;
  brand: string;
  brandName: string;
  sides: Side[];
  /** Its main side's picture, else another's; null and undefined as for a side. */
  picture: string | null | undefined;
  /** Every market it is in, whichever is chosen: the main side, whose settings are read, comes first. */
  everywhere: { marketName: string; brandKey: string }[];
  prices: ShownPrice[];
  /** The names of the markets whose showroom has it, all of them; null when that isn't known. */
  showroom: string[] | null;
  used: number | null;
  opens: number | null;
  clients: { id: string; name: string }[] | null;
  needs: Need[];
  /** The markets where its pictures aren't protected, once that is known (pictures.ts). */
  unprotected?: (string | null)[];
}

/** The sum, or null when any part of it isn't known. */
export const total = (values: readonly (number | null)[]) =>
  values.some((v) => v === null) ? null : values.reduce<number>((n, v) => n + (v ?? 0), 0);

/** The visits that count in the market shown; null when they aren't known, or no market can have them. */
export function countedUse(cars: readonly Pick<CatalogueCar, "sides">[]): number | null {
  const sides = cars.flatMap((c) => c.sides);
  const counted = sides.filter((s) => !s.shared);
  return sides.length > 0 && counted.length === 0 ? null : total(counted.map((s) => s.used));
}

/** The others: how many cars, and their visits. */
export function leftOut(cars: readonly Pick<CatalogueCar, "sides">[]): LeftOut | null {
  const mine = cars.filter((c) => c.sides.some((s) => s.shared && s.used));
  const visits = total(mine.flatMap((c) => c.sides.flatMap((s) => (s.shared ? [s.used] : []))));
  return mine.length > 0 && visits ? { cars: mine.length, visits } : null;
}

export const marketCodes = (car: CatalogueCar) =>
  [...new Set(car.sides.flatMap((s) => s.markets))].join(" · ");

/** The sides that have no picture yet, or every side to make them again. */
export const picturesToMake = (cars: readonly CatalogueCar[], again = false) =>
  cars
    .flatMap((c) => c.sides)
    .filter((s) => (again ? s.picture : s.picture === null))
    .map(({ brandKey, modelKey }) => ({ brandKey, modelKey }));

/** The configurators that were checked, and how many of them work; null when that isn't known. */
export function healthOf(sides: readonly Side[]) {
  if (sides.some((s) => s.health === null)) return null;
  const count = (state: HealthState) => sides.filter((s) => s.health === state).length;
  return { working: count("working"), failing: count("failing"), unchecked: count("unchecked") };
}

export interface BrandGroup {
  slug: string;
  name: string;
  cars: CatalogueCar[];
  used: number | null;
}

export type Sort = "used" | "name" | "work";

export function groupByBrand(cars: readonly CatalogueCar[], sort: Sort): BrandGroup[] {
  const groups = new Map<string, BrandGroup>();
  for (const car of cars) {
    const group = groups.get(car.brand);
    if (group) group.cars.push(car);
    else groups.set(car.brand, { slug: car.brand, name: car.brandName, cars: [car], used: null });
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "en");
  const work = (list: readonly CatalogueCar[]) => list.reduce((n, c) => n + c.needs.length, 0);
  const all = [...groups.values()].map((g) => ({
    ...g,
    used: countedUse(g.cars),
    cars: [...g.cars].sort(
      (a, b) =>
        (sort === "used" ? (b.used ?? 0) - (a.used ?? 0) : 0) ||
        (sort === "work" ? b.needs.length - a.needs.length : 0) ||
        byName(a, b),
    ),
  }));
  return all.sort(
    (a, b) =>
      (sort === "used" ? (b.used ?? 0) - (a.used ?? 0) : 0) ||
      (sort === "work" ? work(b.cars) - work(a.cars) : 0) ||
      byName(a, b),
  );
}

/** The brand's old ids, a side for each: two for a brand today's configurator holds once per market. */
export function brandSides(cars: readonly CatalogueCar[]): Side[] {
  const sides = new Map<string, Side>();
  for (const s of cars.flatMap((c) => c.sides))
    if (!sides.get(s.brandKey)?.markets.length) sides.set(s.brandKey, s);
  return [...sides.values()];
}
