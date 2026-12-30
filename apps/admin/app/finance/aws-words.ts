import { dayWords, money } from "../../lib/commercial/words";
import { financeCopy } from "./copy";
import { monthWords } from "./model";

const c = financeCopy.aws;

/** What the read answers; null when Amazon was never asked. */
export interface AwsBudget {
  at: string;
  budget: {
    currency: string | null;
    amount: number | null;
    spent: number | null;
    forecast: number | null;
  } | null;
  month: { currency: string | null; total: number | null } | null;
}

export interface AwsWords {
  figure: string | null;
  of: string | null;
  /** Of the budget, in percent; null without a budget. */
  share: number | null;
  warning: string | null;
  /** Already over, not only expected to be. */
  past: boolean;
  note: string;
}

const NOTHING: AwsWords = {
  figure: null,
  of: null,
  share: null,
  warning: null,
  past: false,
  note: c.never,
};

/** `today` in UTC, as Amazon's months are. Figures from another month warn of nothing: they are history. */
export function awsWords(data: AwsBudget | null, today: string): AwsWords {
  if (!data) return NOTHING;
  const { budget, month } = data;
  const read = data.at.slice(0, 10);
  const old = read.slice(0, 7) !== today.slice(0, 7);
  const note = old ? c.old(dayWords(read)) : c.asOf(dayWords(read));
  const spent = budget?.spent ?? month?.total ?? null;
  if (spent === null) return { ...NOTHING, note: `${c.noFigure} ${note}` };
  const currency = budget?.currency ?? month?.currency ?? "USD";
  const when = monthWords(`${read.slice(0, 7)}-01`);
  const limit = budget?.amount ?? null;
  if (limit === null || limit <= 0)
    return {
      ...NOTHING,
      figure: money(spent, currency),
      of: c.spent(when),
      note: `${c.noBudget} ${note}`,
    };
  const forecast = budget?.forecast ?? null;
  const past = spent > limit;
  return {
    figure: money(spent, currency),
    of: c.of(money(limit, currency), when),
    share: (100 * spent) / limit,
    past,
    warning: old
      ? null
      : past
        ? c.past(money(spent - limit, currency))
        : forecast !== null && forecast > limit
          ? c.willPass(money(forecast, currency))
          : null,
    note:
      !old && !past && forecast !== null && forecast <= limit
        ? `${c.forecast(money(forecast, currency))} ${note}`
        : note,
  };
}
