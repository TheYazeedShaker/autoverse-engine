import type { ProtectedCar } from "../../lib/live/read";
import type { CatalogueCar, Side } from "./groups";
import { NEEDS } from "./query";

// Whether each car's pictures are protected in each of its markets (A19). Only today's configurator
// server knows, and it can be slow or away, so a page never waits for it: the answer comes after the
// cars, and these put the two together. A car sold in two markets has its own pictures, and its own key,
// for each.

type Protected = Pick<
  ProtectedCar,
  "protected" | "reason" | "needsRetry" | "keyVersion" | "keyMadeAt" | "picturesAt"
>;

export type Pictures =
  | {
      kind: "ok";
      /** By the side's key. A side that isn't here isn't "not protected": nobody can say. */
      sides: Record<string, Protected>;
      /** false: when each key was made couldn't be read. */
      keyDates: boolean;
      /** Protection in today's admin, for a person who may change it. */
      change: string | null;
    }
  | { kind: "not_connected" | "failed" | "not_known" };

/** null: still being asked. */
export type LaterPictures = Pictures | null;

/** The cars with "not protected" among what they need, once that is known. */
export function withPictures(
  cars: readonly CatalogueCar[],
  pictures: LaterPictures,
): CatalogueCar[] {
  if (pictures?.kind !== "ok") return [...cars];
  return cars.map((car) => {
    const unprotected = car.sides.filter((s) => pictures.sides[s.key]?.protected === false);
    if (unprotected.length === 0) return car;
    return {
      ...car,
      unprotected: unprotected.flatMap((s): readonly (string | null)[] =>
        s.markets.length > 0 ? s.markets : [null],
      ),
      needs: NEEDS.filter((n) => n === "unprotected" || car.needs.includes(n)),
    };
  });
}

/** How many configurators have protected pictures; null when that isn't known for any. */
export function protectedOf(sides: readonly Side[], pictures: LaterPictures) {
  if (pictures?.kind !== "ok") return null;
  const known = sides.flatMap((s) => pictures.sides[s.key] ?? []);
  if (known.length === 0) return null;
  const done = known.filter((p) => p.protected).length;
  return { done, undone: known.length - done, unknown: sides.length - known.length };
}
