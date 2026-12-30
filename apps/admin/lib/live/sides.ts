import type { SupabaseClient } from "@supabase/supabase-js";
import { readCars, readLinks, type CarLink, type ListedCar } from "../../app/catalogue/read";
import { list } from "../../app/catalogue/words";
import { marketsOf } from "../cars/directory";
import type { Logger } from "../log";
import { marketName } from "../shell/markets";

// A car's configurator: what Where it's shown lists. A car with one for each market is two of these, each
// with its own website figures; one configurator that serves two markets is one, with both.

export interface CarSide {
  /** Today's brand and car ids: how the figures and the live answers name it. */
  key: string;
  markets: readonly string[];
  marketName: string | null;
  carId: string;
  car: string;
  brand: string;
  brandName: string;
}

export const sideKey = (brand: string, model: string) => `${brand}/${model}`;

/** In the cars' own order. A car today's configurator doesn't have has no side. */
export function buildSides(
  cars: readonly ListedCar[],
  links: readonly CarLink[],
  market: string | null,
): CarSide[] {
  return cars.flatMap((car) =>
    links
      .filter((l) => l.model_id === car.id && (market === null || marketsOf(l).includes(market)))
      .map((l) => ({
        key: sideKey(l.brand_key, l.model_key),
        markets: marketsOf(l),
        marketName: list(marketsOf(l).map(marketName)) || null,
        carId: car.id,
        car: car.name_en,
        brand: car.brand_slug,
        brandName: car.brand_name,
      })),
  );
}

export type SidesRead =
  | { kind: "ok"; sides: CarSide[]; everywhere: CarSide[] }
  | { kind: "missing" | "refused" | "failed" | "not_found" };

/** `sides`: the chosen market's. Both reads are needed: without the links no market can be told. */
export async function readSides(
  supabase: SupabaseClient,
  market: string | null,
  log: Logger,
): Promise<SidesRead> {
  const [cars, links] = await Promise.all([
    readCars(supabase, log),
    readLinks(supabase, null, log),
  ]);
  if (cars.kind !== "ok") return cars;
  if (links.kind !== "ok") return links;
  const everywhere = buildSides(cars.data.cars, links.data, null);
  return {
    kind: "ok",
    everywhere,
    sides: market ? everywhere.filter((s) => s.markets.includes(market)) : everywhere,
  };
}
