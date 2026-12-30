import type { BadgeTone } from "../leads/lead-words";
import { carsCopy as copy } from "./copy";
import type { ListedCar, Price, PriceFrom, Stats, TrimPrice } from "./read";

export const STATE_TONES: Record<ListedCar["publish_state"], BadgeTone> = {
  draft: "neutral",
  ready: "info",
  published: "success",
};

/** "AED 129,900": the currency's code, and decimals only when there are some. */
export function money(amount: number, currency: string): string {
  const decimals = Number.isInteger(amount) ? 0 : 2;
  const figure = amount.toLocaleString("en", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${currency} ${figure}`;
}

/** A price in words, and whether it is the maker's own. One that isn't is never shown without saying so. */
export interface ShownPrice {
  text: string;
  official: boolean;
}

/**
 * A car's lowest prices: in the top bar's market, or in each when it is on all of them. Where a market
 * has an official price, that one stands alone; the car's page has the others, each marked.
 */
export function pricesFrom(prices: readonly PriceFrom[], market: string | null): ShownPrice[] {
  const official = new Set(prices.flatMap((p) => (p.is_official ? [p.market_code] : [])));
  return prices
    .filter((p) => market === null || p.market_code === market)
    .filter((p) => p.is_official || !official.has(p.market_code))
    .map((p) => ({ text: money(p.amount, p.currency), official: p.is_official }));
}

const DAY = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Africa/Cairo" });
export const day = (at: string) => DAY.format(new Date(at));
const MOMENT = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Africa/Cairo",
});
export const moment = (at: string) => MOMENT.format(new Date(at));

/** A trim's price with where it came from. */
export function sourced(price: TrimPrice | undefined, currency: string) {
  if (!price) return null;
  const { source_url: href, seen_on } = price;
  const host = href && URL.canParse(href) ? new URL(href).hostname.replace(/^www\./, "") : null;
  return {
    text: priceWords(price, currency),
    official: price.is_official,
    source: href && host ? { href, host, seen: seen_on ? day(seen_on) : null } : null,
  };
}

/** A price as a row says it, for a market whose currency is known. */
export function priceWords(price: Price | undefined, currency: string): string {
  if (!price) return copy.trims.notSet;
  if (price.on_request || price.amount === null) return copy.trims.onRequest;
  return money(price.amount, currency);
}

/** The recorded figures, in the design's order; the ones that aren't recorded are left out. */
export function statWords(s: Stats): { label: string; value: string }[] {
  const figures: [string, number | null, string][] = [
    [copy.stats.accel, s.accel_0_100_s, " s"],
    [copy.stats.power, s.power_hp, " hp"],
    [copy.stats.speed, s.top_speed_kph, " km/h"],
    [copy.stats.torque, s.torque_nm, " Nm"],
    [copy.stats.seats, s.seats, ""],
  ];
  return figures.flatMap(([label, value, unit]) =>
    value === null ? [] : [{ label, value: `${value.toLocaleString("en")}${unit}` }],
  );
}

/** Today's ids as words: "Pearl_White" is "Pearl White". */
export const idWords = (id: string) => id.replaceAll("_", " ");

const whole = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
export const num = (n: number) => whole.format(n);

/** Two letters for a brand without a logo here. */
export const monogram = (name: string) =>
  name
    .replace(/[^\p{L}\p{N}]/gu, "")
    .slice(0, 2)
    .toUpperCase();

export const list = (words: readonly string[]) =>
  new Intl.ListFormat("en", { type: "conjunction" }).format(words);
