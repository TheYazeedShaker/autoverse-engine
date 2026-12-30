import type { CarMap } from "../../../lib/cars/car-map";
import { directoryOf, type CarSide } from "../../../lib/cars/directory";
import { brandsOf } from "../../clients/brands";
import type { Row } from "./figures";

// Where N-Gen's work belongs. N-Gen keeps a car as words ("Brand Model") and a client by its organisation's
// id; the Catalogue says which car that is and where it is sold, and the client's brands say where it
// works. Pure.

export interface Car {
  name: string;
  /** Its Catalogue page; null when the person can't open it, or no one car has that name. */
  href: string | null;
  markets: string[];
}

export interface Places {
  carOf: (words: string) => Car;
  /** Empty: not known. */
  marketsOf: (client: string) => string[];
  /** The car's markets, or the client's when the car isn't known. Empty: neither is. */
  marketsOfRow: (row: Pick<Row, "client" | "car">) => string[];
}

const plain = (words: string) => words.trim().toLowerCase().replace(/\s+/g, " ");

export function placesOf(
  map: CarMap,
  linked: boolean,
  brandIds: ReadonlyMap<string, readonly string[]>,
): Places {
  const sides = map.state === "ok" ? map.sides : [];
  const directory = directoryOf(sides, linked);
  const named = new Map<string, CarSide[]>();
  for (const s of sides)
    for (const brand of new Set([s.brandName, s.brand?.name ?? s.brandName])) {
      const key = plain(`${brand} ${s.modelName}`);
      named.set(key, [...(named.get(key) ?? []), s]);
    }
  const cars = new Map<string, Car>();
  const carOf = (words: string) => {
    const seen = cars.get(words);
    if (seen) return seen;
    const mine = named.get(plain(words)) ?? [];
    const [first] = mine;
    // Two different cars with one name: neither can be linked, and no market can be told.
    const one = first && mine.every((s) => s.id === first.id) ? first : null;
    const car = {
      name: words,
      href: one && directory.carHref(one.brandKey, one.modelKey),
      markets: one ? [...new Set(mine.flatMap((s) => s.markets))] : [],
    };
    cars.set(words, car);
    return car;
  };
  const marketsOf = (client: string) => [
    ...new Set(brandsOf(brandIds.get(client) ?? [], map, linked).flatMap((b) => b.markets)),
  ];
  return {
    carOf,
    marketsOf,
    marketsOfRow: ({ client, car }) => {
      const cars = car ? carOf(car).markets : [];
      return cars.length > 0 ? cars : marketsOf(client);
    },
  };
}

/** In the market and in others too: N-Gen doesn't say which of them the work was for. */
export const isShared = (markets: readonly string[], market: string | null) =>
  market !== null && markets.length > 1 && markets.includes(market);

/** In the market, or nobody knows where it is: such a one is never left out. */
export const isIn = (markets: readonly string[], market: string | null) =>
  market === null || markets.length === 0 || markets.includes(market);
