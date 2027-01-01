import { marketName } from "../../../lib/shell/markets";
import type { CarPrices } from "../read";
import { day, moment, priceWords, sourced } from "../words";
import { pricesCopy as copy } from "./copy";

// A car's prices as the panel shows them: each trim in each market, with every earlier price. Pure.

/** What a price says, for the form to start from. */
export interface Typed {
  amount: number | null;
  /** Null: nobody recorded it. */
  official: boolean | null;
  link: string | null;
  /** The day it was seen, as the form takes it. */
  day: string | null;
}
export interface Source {
  href: string;
  host: string;
}
export interface Past {
  key: string;
  /** The price, or that it was removed. */
  text: string;
  official: boolean | null;
  source: Source | null;
  seen: string | null;
  /** When it was set, and who set it. */
  set: string;
  /** Null when it was removed: there is nothing to use again. */
  again: Typed | null;
}
export interface PriceLine {
  trim: string;
  trimId: string;
  market: string;
  name: string;
  currency: string;
  sold: boolean;
  price: (Typed & { text: string; source: Source | null; seen: string | null; at: string }) | null;
  /** Newest first, without the one that is there now. */
  past: Past[];
}
export interface CarPricesView {
  carId: string;
  trims: { id: string; name: string; lines: PriceLine[] }[];
  /** The car shows to buyers, and so does its official price. */
  published: boolean;
  /** Today in Cairo, the last day a price can have been seen. */
  today: string;
  maySetPrices: boolean;
  name: {
    english: string;
    /** As it is kept: the English one while there is no Arabic one. */
    kept: string;
    arabic: string | null;
    may: boolean;
  };
}

const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" });

export function carPricesView(answer: CarPrices, now: Date): CarPricesView {
  return {
    carId: answer.model_id,
    published: answer.publish_state === "published",
    today: TODAY.format(now),
    maySetPrices: answer.may_set_prices,
    name: {
      english: answer.name_en,
      kept: answer.name_ar,
      arabic: answer.name_ar === answer.name_en ? null : answer.name_ar,
      may: answer.may_set_name,
    },
    trims: answer.trims.map((t) => ({
      id: t.id,
      name: t.name_en,
      lines: answer.markets.flatMap((m) => {
        const price = t.prices.find((p) => p.market_code === m.market_code);
        const shown = sourced(price, m.currency);
        const history = answer.history.filter(
          (h) => h.trim_id === t.id && h.market_code === m.market_code,
        );
        // Where the car isn't sold any more, only what is or was there.
        if (!m.sold && !price && history.length === 0) return [];
        return [
          {
            trim: t.name_en,
            trimId: t.id,
            market: m.market_code,
            name: marketName(m.market_code),
            currency: m.currency,
            sold: m.sold,
            price:
              price && shown
                ? {
                    text: shown.text,
                    amount: price.amount,
                    official: price.is_official,
                    link: price.source_url,
                    day: price.seen_on,
                    source: shown.source && { href: shown.source.href, host: shown.source.host },
                    seen: price.seen_on ? day(price.seen_on) : null,
                    at: price.updated_at,
                  }
                : null,
            // The newest row is the price that is there now, or that it was removed.
            past: history.slice(price ? 1 : 0).map((h) => past(h, m.currency)),
          },
        ];
      }),
    })),
  };
}

function past(h: CarPrices["history"][number], currency: string): Past {
  const gone = h.change === "delete";
  const shown = sourced({ ...h, is_official: h.is_official ?? false }, currency);
  return {
    key: h.id,
    text: gone ? copy.history.removed : priceWords(h, currency),
    official: gone || h.on_request ? null : h.is_official,
    source: gone || !shown?.source ? null : { href: shown.source.href, host: shown.source.host },
    seen: !gone && h.seen_on ? day(h.seen_on) : null,
    set: copy.history.by(moment(h.at), h.by),
    again: gone
      ? null
      : { amount: h.amount, official: h.is_official, link: h.source_url, day: h.seen_on },
  };
}
