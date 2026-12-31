import { financeCopy } from "./copy";
import { monthWords } from "./model";
import {
  aboutWords,
  amountWords,
  figureWords,
  isNothing,
  sumOf,
  sumWords,
  type Sum,
} from "./money";
import type { LineKind, RateRow, RevenueRow } from "./read";
import { usdCopy as copy } from "./usd-copy";

// One total in US dollars, behind admin_finance_usd. Pounds are counted at the rate finance typed for their
// month, else at the newest one before it, as the current admin does. With neither there is no total: the two
// currencies stay beside each other, never a guess. Dollars and pounds are added exactly, turned into dollars
// last, and rounded once.

/** Amounts with the month they are from, because each month has its own rate. */
export type Parts = readonly (readonly [month: string, sum: Sum])[];

type Rate = Pick<RateRow, "month" | "usd_to_egp">;
/** null: they couldn't be read, which isn't the same as none typed. */
export type Rates = readonly Rate[] | null;

export function rateOf(rates: Rates, month: string): Rate | null {
  const before = (rates ?? []).filter((r) => r.month <= month);
  return before.reduce<Rate | null>(
    (newest, r) => (!newest || r.month > newest.month ? r : newest),
    null,
  );
}

export interface Usd {
  /** null: there are pounds, and no rate for them. */
  total: number | null;
  /** The same as it was recorded. */
  sum: Sum;
}

export function inUsd(parts: Parts, rates: Rates): Usd {
  const sum = sumOf(parts, ([, s]) => [
    ["USD", s.USD],
    ["EGP", s.EGP],
  ]);
  let cents = Math.round(sum.USD * 100);
  for (const [month, { EGP }] of parts) {
    if (EGP === 0) continue;
    const rate = rateOf(rates, month);
    if (!rate) return { total: null, sum };
    cents += (EGP * 100) / rate.usd_to_egp;
  }
  // Half a cent goes the same way for a cost and for what it takes off. "+ 0": never "-$0".
  return { total: (Math.sign(cents) * Math.round(Math.abs(cents))) / 100 + 0, sum };
}

/** How the page says an amount: exactly, without cents, or as a large figure. */
export interface Say {
  exact: (parts: Parts) => string;
  about: (parts: Parts) => string;
  figure: (parts: Parts) => string;
  /** What a large figure was made of; null when it was dollars already. */
  madeOf: (parts: Parts) => string | null;
}

export const at = (month: string, sum: Sum): Parts => [[month, sum]];
const whole = (parts: Parts) => inUsd(parts, []).sum;

/** Each currency by itself, as it was recorded. */
export const plainSay: Say = {
  exact: (parts) => sumWords(whole(parts)),
  about: (parts) => aboutWords(whole(parts)),
  figure: (parts) => figureWords(whole(parts)),
  madeOf: () => null,
};

export function usdSay(rates: Rates): Say {
  const say = (words: (sum: Sum) => string) => (parts: Parts) => {
    const { total, sum } = inUsd(parts, rates);
    return words(total === null ? sum : { USD: total, EGP: 0 });
  };
  // Without its cents, less than a dollar would read as nothing.
  const small = (words: (sum: Sum) => string) => (sum: Sum) =>
    sum.EGP === 0 && Math.abs(sum.USD) < 1 ? sumWords(sum) : words(sum);
  return {
    exact: say(sumWords),
    about: say(small(aboutWords)),
    figure: say(small(figureWords)),
    madeOf: (parts) => {
      const { total, sum } = inUsd(parts, rates);
      return total === null || sum.EGP === 0 ? null : copy.madeOf(aboutWords(sum));
    },
  };
}

/** What the page says first: how pounds are counted this month. */
export function rateLine(rates: Rates, month: string): string {
  if (!rates) return copy.failed;
  const rate = rateOf(rates, month);
  if (!rate) return copy.none(monthWords(month));
  return rate.month === month
    ? copy.own(String(rate.usd_to_egp), monthWords(month))
    : copy.earlier(String(rate.usd_to_egp), monthWords(rate.month), monthWords(month));
}

/** What is said under figures of several months: the months with pounds and no rate of their own. */
export function rateNotes(parts: Parts, rates: Rates): string[] {
  const months = [...new Set(parts.filter(([, s]) => s.EGP !== 0).map(([m]) => m))].sort();
  if (!rates) return months.length > 0 ? [copy.failed] : [];
  const [earlier, none]: [string[], string[]] = [[], []];
  for (const month of months) {
    const rate = rateOf(rates, month);
    if (!rate) none.push(monthWords(month));
    else if (rate.month !== month) earlier.push(monthWords(month));
  }
  return [
    ...(earlier.length > 0 ? [copy.usesEarlier(listed(earlier))] : []),
    ...(none.length > 0 ? [copy.noRate(listed(none))] : []),
  ];
}

const revenueParts = (rows: readonly RevenueRow[]): Parts =>
  rows.map((r) => [r.month, sumOf([r], () => [[r.currency, r.amount]])]);

/** The invoiced months as one set of bars, each month at its own rate, and all of them together. */
export function revenueInUsd(rows: readonly RevenueRow[], months: readonly string[], rates: Rates) {
  const mine = rows.filter((r) => months.includes(r.month));
  const say = usdSay(rates);
  const each = months.map((month) => {
    const parts = revenueParts(mine.filter((r) => r.month === month));
    return { month, parts, ...inUsd(parts, rates) };
  });
  const most = Math.max(...each.map((m) => m.total ?? 0));
  // From the first month with something in it: the ones before it aren't news.
  const last = Math.max(...each.map((m, i) => (isNothing(m.sum) ? -1 : i)));
  return {
    /** Every month could be counted, so one set of bars is true to all of them. */
    whole: each.every((m) => m.total !== null),
    rows: each.slice(0, last + 1).map(({ month, parts, total, sum }, i) => ({
      key: month,
      name: i === 0 ? `${monthWords(month)}, ${financeCopy.revenue.soFar}` : monthWords(month),
      figure: isNothing(sum) ? "–" : say.exact(parts),
      bar: total && most > 0 ? (100 * total) / most : 0,
    })),
    total: say.exact(revenueParts(mine)),
    kinds: (Object.keys(financeCopy.kinds) as LineKind[]).flatMap((kind) => {
      const parts = revenueParts(mine.filter((r) => r.kind === kind));
      return isNothing(inUsd(parts, rates).sum) ? [] : [{ kind, words: say.exact(parts) }];
    }),
    notes: rateNotes(revenueParts(mine), rates),
  };
}

const listed = (names: readonly string[]) => new Intl.ListFormat("en-GB").format(names);

export const dollars = (amount: number) => amountWords(amount, "USD");
