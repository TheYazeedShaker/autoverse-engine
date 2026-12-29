import type { LiveProtection, ProtectedCar } from "../../lib/live/read";
import { sideKey, type CarSide } from "../../lib/live/sides";

// Each car in each of its markets, with whether its pictures are protected there. A car sold in two
// markets has its own pictures, and its own key, for each.

export type PictureState = "protected" | "not" | "unknown";

export interface PictureRow extends CarSide {
  state: PictureState;
  /** Why it isn't, as today's server says; null when it is, or isn't known. */
  reason: ProtectedCar["reason"];
  needsRetry: boolean;
  keyVersion: number | null;
  keyMadeAt: string | null;
  picturesAt: string | null;
}

export function buildPictures(sides: readonly CarSide[], live: LiveProtection): PictureRow[] {
  const bySide = new Map(live.cars.map((c) => [sideKey(c.brand, c.model), c]));
  return sides.map((side) => {
    const car = bySide.get(side.key);
    return {
      ...side,
      // A car that server no longer has isn't "not protected": it has no pictures there.
      state: car ? (car.protected ? "protected" : "not") : "unknown",
      reason: car?.reason ?? null,
      needsRetry: car?.needsRetry ?? false,
      keyVersion: car?.keyVersion ?? null,
      keyMadeAt: car?.keyMadeAt ?? null,
      picturesAt: car?.picturesAt ?? null,
    };
  });
}

export interface BrandRow {
  key: string;
  slug: string;
  name: string;
  marketName: string | null;
  cars: string[];
  protected: number;
  all: number;
  /** When the last of them was done; null until all are, or when a date isn't recorded. */
  since: string | null;
}

/** A row for each brand in each market, the ones with most left to do first. */
export function byBrand(rows: readonly PictureRow[]): BrandRow[] {
  const groups = new Map<string, PictureRow[]>();
  for (const r of rows) {
    const key = `${r.brand} ${r.market ?? ""}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups]
    .flatMap(([key, cars]): BrandRow[] => {
      const [first] = cars;
      if (!first) return [];
      const done = cars.filter((c) => c.state === "protected");
      const dates = done.flatMap((c) => c.picturesAt ?? []);
      return [
        {
          key,
          slug: first.brand,
          name: first.brandName,
          marketName: first.marketName,
          cars: cars.map((c) => c.car),
          protected: done.length,
          all: cars.length,
          since: dates.length === cars.length ? (dates.sort().at(-1) ?? null) : null,
        },
      ];
    })
    .sort(
      (a, b) => b.all - b.protected - (a.all - a.protected) || a.name.localeCompare(b.name, "en"),
    );
}
