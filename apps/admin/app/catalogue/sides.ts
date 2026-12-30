import { marketsOf } from "../../lib/cars/directory";
import { marketName } from "../../lib/shell/markets";
import { carsCopy as copy } from "./copy";
import type { CatalogueCar } from "./groups";
import type { Catalogue } from "./load";
import type { CarAnswer, SideSettings } from "./read";

// A car's configurators, one for each market it has its own in: which are shown, and whose settings each has.

export interface SidesProps {
  record: CarAnswer;
  car: CatalogueCar;
  catalogue: Catalogue;
  /** The market asked for in the address. */
  side: string | null;
}

/** One market's configurator, with what its settings say. */
export interface Shown {
  /** The market it is shown for, and the others it serves. */
  market: string | null;
  others: string[];
  marketName: string;
  brandKey: string | undefined;
  modelKey: string | undefined;
  settings: { saved_at: string; document: Record<string, unknown> } | null;
  /** null: not read. */
  more: Pick<SideSettings, "turns" | "ambient"> | null;
  folder: string | null;
}

const onlyOne = <T>(of: readonly T[]) => (of.length === 1 ? of[0] : undefined);

/** The sides that can be shown, the one asked for first. */
export function shownSides({ record, car, catalogue, side }: SidesProps): Shown[] {
  if (!catalogue.sides?.length) {
    const [main] = car.everywhere;
    return [
      {
        market: null,
        others: [],
        marketName: main?.marketName ?? "",
        brandKey: main?.brandKey,
        modelKey: main?.modelKey,
        settings: record.settings,
        more: null,
        folder: record.asset_base_path,
      },
    ];
  }
  const wanted = side ?? catalogue.market;
  const all = catalogue.sides.map((s) => {
    const markets = marketsOf(s);
    const market = markets.find((m) => m === wanted) ?? markets[0] ?? null;
    return {
      market,
      others: markets.filter((m) => m !== market).map(marketName),
      marketName: market ? marketName(market) : copy.noMarket,
      brandKey: s.brand_key,
      modelKey: onlyOne(car.everywhere.filter((e) => e.brandKey === s.brand_key))?.modelKey,
      settings: s.settings ?? null,
      more: s.settings ?? null,
      folder: s.frames_url,
    };
  });
  return [...all].sort((a, b) => Number(b.market === wanted) - Number(a.market === wanted));
}
