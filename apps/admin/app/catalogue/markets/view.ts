import type { CarMarkets } from "../read";
import { marketName } from "../../../lib/shell/markets";
import { list } from "../words";
import { marketsCopy as copy } from "./copy";
import type { OnSite } from "./on-site";

// A car's markets as the panel shows them. Pure.

export interface Choice {
  value: string;
  label: string;
}
/** The value of "none" in a list: a configurator's id never is. */
export const NONE = "none";

export interface MarketLine {
  market: string;
  name: string;
  /** What serves it, in words. */
  serves: string;
  configurator: string | null;
  /** Why it stays; empty: it may be removed. */
  keeps: string[];
  /** The configurators it can have; one or none: nothing to change. */
  choices: Choice[];
}

export interface CarMarketsView {
  carId: string;
  lines: MarketLine[];
  /** The brand's other markets, each with what can serve it, the likeliest first. */
  free: { market: string; name: string; choices: Choice[]; fixed: boolean }[];
  /** Configurators that already serve a market: choosing one shares it. */
  busy: Record<string, string[]>;
  /** Whether the brochure site was asked. */
  siteAsked: boolean;
}

export function carMarketsView(answer: CarMarkets, site: OnSite): CarMarketsView {
  const { configurators, markets } = answer;
  const nameOf = (c: CarMarkets["configurators"][number]) => {
    const name = c.own_market ? copy.own(marketName(c.own_market)) : copy.unset;
    const twin = configurators.filter((x) => x.own_market === c.own_market).length > 1;
    return twin ? `${name} (${c.brand_key}/${c.model_key})` : name;
  };
  const busy: Record<string, string[]> = {};
  for (const m of markets)
    if (m.configurator_id)
      busy[m.configurator_id] = [...(busy[m.configurator_id] ?? []), m.market_code];

  /** The database's own rule: where today's admin has a configurator for the market, that one serves it. */
  const choicesFor = (market: string) => {
    const own = configurators.filter((c) => c.own_market === market);
    return own.length > 0
      ? { fixed: true, choices: own.map((c) => ({ value: c.id, label: nameOf(c) })) }
      : {
          fixed: false,
          choices: [
            ...configurators.map((c) => ({ value: c.id, label: nameOf(c) })),
            { value: NONE, label: copy.noneYet },
          ],
        };
  };

  return {
    carId: answer.model_id,
    busy,
    siteAsked: site.kind === "ok",
    lines: markets.map((m) => {
      const c = configurators.find((x) => x.id === m.configurator_id);
      const others = (c ? (busy[c.id] ?? []) : []).filter((code) => code !== m.market_code);
      const keepers = new Set(m.kept_by);
      if (site.kind === "ok" && site.markets.includes(m.market_code)) keepers.add("brochure");
      return {
        market: m.market_code,
        name: marketName(m.market_code),
        configurator: m.configurator_id,
        serves: !c
          ? copy.none
          : c.own_market === m.market_code
            ? copy.itsOwn
            : others.length > 0
              ? copy.sameAs(list(others.map(marketName)))
              : nameOf(c),
        keeps: [...keepers].map((k) => copy.car.keeps[k]),
        choices: choicesFor(m.market_code).choices,
      };
    }),
    free: answer.brand_markets
      .filter((code) => !markets.some((m) => m.market_code === code))
      .map((code) => ({ market: code, name: marketName(code), ...choicesFor(code) })),
  };
}
