import type { OpenBrochure } from "../../lib/brochures/open-list";
import type { BrochureRow } from "../../lib/brochures/read";
import { marketsOf } from "../../lib/cars/directory";
import { linesOf } from "../brochures/model";
import { carsHref } from "./query";
import type { CarLink, ListedCar } from "./read";

export interface Brochure {
  market: string | null;
  /** null when no market is known. */
  marketName: string | null;
  state: "published" | "work" | "down" | "none";
  /** Live, and a new version is started. */
  newVersion: boolean;
  /** false: the brochure site couldn't be asked, so it may have one that the database doesn't. */
  sure: boolean;
}

/** One car's brochures, as the Brochures page works them out, so the two never disagree. */
export function brochuresOf(
  car: Pick<ListedCar, "id" | "name_en" | "brand_slug" | "brand_name"> | undefined,
  rows: readonly BrochureRow[],
  open: readonly OpenBrochure[] | "not_connected" | null,
  links: readonly CarLink[],
  market: string | null,
): Brochure[] {
  if (!car) return [];
  const brand = { slug: car.brand_slug, name: car.brand_name };
  const href = carsHref({ car: car.id });
  const asked = open !== null && open !== "not_connected";
  return linesOf({
    rows,
    open: asked ? open : [],
    cars: [{ id: car.id, name: car.name_en, brand }],
    sides: links.map((l) => ({
      id: l.model_id,
      brandKey: l.brand_key,
      modelKey: l.model_key,
      markets: marketsOf(l),
      brandName: l.brand_name,
      modelName: l.model_name,
      brand,
    })),
    linked: true,
    market,
    site: null,
    admin: null,
    editor: false,
    visits: null,
    used: null,
  })
    .filter((l) => l.carHref === href)
    .map((l) => ({
      market: l.market,
      marketName: l.market && l.marketName,
      state: l.state,
      newVersion: l.state === "published" && l.work,
      sure: asked,
    }));
}
