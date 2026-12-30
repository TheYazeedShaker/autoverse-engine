import type { ClientRow } from "../../clients/read";
import { financeCopy } from "../copy";
import { monthWords } from "../model";
import { amountWords } from "../money";
import type { CostRow, Currency, RateRow } from "../read";
import { TYPED } from "./limits";
import { costsCopy as copy } from "./copy";

// The typed costs and the rates as the page's lines. Pure.

export type TypedCategory = (typeof TYPED)[number];

export interface CostLine {
  id: number;
  month: string;
  monthName: string;
  category: TypedCategory;
  amount: number;
  currency: Currency;
  client: string | null;
  note: string | null;
  repeats: boolean;
  updatedAt: string;
  /** "Railway, December 2026": for a button's name and a question. */
  what: string;
  words: string;
  about: string;
  /** Removed, the daily run brings it back from last month's. */
  comesBack: boolean;
}
export interface CostMonthLines {
  month: string;
  name: string;
  lines: CostLine[];
}

const isTyped = (r: CostRow): r is CostRow & { category: TypedCategory } =>
  r.source === "manual" && TYPED.some((c) => c === r.category);

/** Every month, newest first, with what was typed in it. */
export function typedCosts(
  rows: readonly CostRow[],
  months: readonly string[],
  clients: readonly ClientRow[],
): CostMonthLines[] {
  const typed = rows.filter(isTyped);
  const [now, before] = months;
  const alike = (a: CostRow, b: CostRow) => a.category === b.category && a.org_id === b.org_id;
  return months.map((month) => ({
    month,
    name: monthWords(month),
    lines: typed
      .filter((r) => r.month === month)
      .map((r) => ({
        id: r.id,
        month,
        monthName: monthWords(month),
        category: r.category,
        amount: r.amount,
        currency: r.currency,
        client: r.org_id,
        note: r.note,
        repeats: r.recurring,
        updatedAt: r.updated_at,
        what: `${financeCopy.categories[r.category]}, ${monthWords(month)}`,
        words: amountWords(r.amount, r.currency),
        about: [
          r.org_id && (clients.find((c) => c.org_id === r.org_id)?.name ?? copy.aClient),
          r.recurring ? copy.repeatsTag : null,
          r.note,
        ]
          .filter(Boolean)
          .join(" · "),
        // The server fills this month from last month's repeating ones, where nothing of the same is typed.
        comesBack:
          month === now &&
          typed.filter((x) => x.month === now && alike(x, r)).length === 1 &&
          typed.some((x) => x.month === before && x.recurring && alike(x, r)),
      })),
  }));
}

export interface RateLine {
  month: string;
  name: string;
  rate: number | null;
  note: string | null;
}
export const rateLines = (rows: readonly RateRow[], months: readonly string[]): RateLine[] =>
  months.map((month) => {
    const row = rows.find((r) => r.month === month);
    return {
      month,
      name: monthWords(month),
      rate: row?.usd_to_egp ?? null,
      note: row?.note ?? null,
    };
  });
