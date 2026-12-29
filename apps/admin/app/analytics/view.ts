import { cache } from "react";
import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { requestCars } from "../../lib/cars/car-map";
import {
  brandKeysOf,
  carKeysOf,
  directoryOf,
  scopeOf,
  type CarSide,
  type Directory,
  type Scope,
} from "../../lib/cars/directory";
import type { AnalyticsQuery } from "./query";
import { readCarNames } from "./read";
import { namesOf, type Names } from "./words";

export interface AnalyticsView {
  scope: Scope;
  directory: Directory;
  names: Names;
  sides: readonly CarSide[];
  /** Why the chosen market can't be followed; null when it is, or when none is chosen. */
  everyMarket: "role" | "failed" | null;
  /** The address names a car nobody could find. */
  noSuchCar: boolean;
  /** What the page is about, when that is one brand or one car. */
  subject: { name: string; href: string | null } | null;
}

/** The names, the brand or car in the address and the top bar's market, worked out once a request. */
export const analyticsView = cache(
  async (staff: StaffMember, query: AnalyticsQuery): Promise<AnalyticsView> => {
    const [cars, rows] = await Promise.all([
      requestCars(staff),
      readCarNames(await serverClient(), await requestLogger()),
    ]);
    return viewOf(cars, namesOf(rows), query);
  },
);

export function viewOf(
  { map, market, linked }: Awaited<ReturnType<typeof requestCars>>,
  names: Names,
  { brand, car }: Pick<AnalyticsQuery, "brand" | "car">,
): AnalyticsView {
  const sides = map.state === "ok" ? map.sides : [];
  const carKeys = car ? carKeysOf(sides, car) : null;
  const brands = brand && !carKeys ? brandKeysOf(sides, brand) : null;
  const directory = directoryOf(sides, linked);
  const [b = "", ...rest] = carKeys ? ([...carKeys][0] ?? "").split("/") : [...(brands ?? [])];
  const m = rest.join("/");
  return {
    scope: scopeOf(sides, {
      market: map.state === "ok" ? market : null,
      brands,
      cars: carKeys,
    }),
    directory,
    names,
    sides,
    everyMarket:
      market === null || map.state === "ok" ? null : map.state === "hidden" ? "role" : "failed",
    noSuchCar: car !== null && !carKeys,
    subject: carKeys
      ? { name: names.model(b, m), href: directory.carHref(b, m) }
      : brands
        ? { name: directory.sharedBrand(b) ?? names.brand(b), href: directory.brandHref(b) }
        : null,
  };
}

export interface HourCall {
  brand?: string;
  model?: string;
}
/** The cars or brands to ask the days of, one by one, because analytics.brand_daily can't tell them apart. */
export function dayCalls(scope: Scope, sides: readonly CarSide[]): HourCall[] {
  if (scope.cars) return hourCalls(scope, sides, null) ?? [];
  return [...new Set(sides.map((s) => s.brandKey))]
    .filter((brand) => scope.brand(brand) === "some")
    .map((brand) => ({ brand }));
}

/** More than this many questions of the raw events for one card is too many. */
const MAX_HOUR_CALLS = 12;

/**
 * What to ask for "When they come", which answers for everything, one brand or one car: null when that
 * would be too many questions. `known`: the brands the read accepts (it refuses one it doesn't know).
 */
export function hourCalls(
  scope: Scope,
  sides: readonly CarSide[],
  known: ReadonlySet<string> | null,
): HourCall[] | null {
  if (!scope.narrowed) return [{}];
  const sold = (brand: string, model: string) =>
    scope.market === null || scope.marketOf(brand, model) === scope.market;
  let calls: HourCall[];
  if (scope.cars) {
    calls = [...scope.cars].flatMap((c) => {
      const at = c.indexOf("/");
      const [brand, model] = [c.slice(0, at), c.slice(at + 1)];
      return sold(brand, model) ? [{ brand, model }] : [];
    });
  } else {
    const brands = scope.brands ?? new Set(sides.map((s) => s.brandKey));
    calls = [...brands].flatMap((brand): HourCall[] => {
      const part = scope.brand(brand);
      if (part === "none") return [];
      if (part === "all") return [{ brand }];
      return sides
        .filter((s) => s.brandKey === brand && scope.has(brand, s.modelKey))
        .map((s) => ({ brand, model: s.modelKey }));
    });
  }
  const asked = calls.filter((c) => !known || known.has(c.brand ?? ""));
  return asked.length > MAX_HOUR_CALLS ? null : asked;
}
