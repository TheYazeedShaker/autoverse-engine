import { money } from "../../lib/commercial/words";
import type { Currency } from "./read";

// Adding money up: whole cents, one sum for each currency. Two currencies are never added together here:
// one total in dollars is ./usd.ts's.

export type Sum = Record<Currency, number>;
export const CURRENCIES = ["USD", "EGP"] as const;

export function sumOf<T>(
  rows: readonly T[],
  pick: (row: T) => readonly (readonly [Currency, number])[],
): Sum {
  const cents: Sum = { USD: 0, EGP: 0 };
  for (const row of rows)
    for (const [currency, amount] of pick(row)) cents[currency] += Math.round(amount * 100);
  return { USD: cents.USD / 100, EGP: cents.EGP / 100 };
}

export const addSums = (...sums: readonly Sum[]) =>
  sumOf(sums, (s) => [
    ["USD", s.USD],
    ["EGP", s.EGP],
  ]);

export const isNothing = (sum: Sum) => sum.USD === 0 && sum.EGP === 0;

/** The space inside "EGP 300" never breaks, so an amount stays on one line. */
export const amountWords = (amount: number, currency: Currency) =>
  money(amount, currency).replaceAll(" ", "\u00a0");

/** "$10,777", "EGP 300.50", or both; "$0" when there is nothing. */
export function sumWords(sum: Sum): string {
  const parts = CURRENCIES.filter((c) => sum[c] !== 0).map((c) => amountWords(sum[c], c));
  return parts.length > 0 ? parts.join(" + ") : amountWords(0, "USD");
}

/** The same without cents, for the large figures: the lists have the exact amounts. */
const whole = (sum: Sum): Sum => ({ USD: Math.round(sum.USD), EGP: Math.round(sum.EGP) });
export const aboutWords = (sum: Sum) => sumWords(whole(sum));

/** A large figure: two currencies are two lines, dollars first. */
export const figureWords = (sum: Sum) => aboutWords(sum).replace(" + ", "\n");
