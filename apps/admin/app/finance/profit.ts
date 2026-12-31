import { count } from "../../lib/commercial/words";
import type { ClientRow } from "../clients/read";
import { financeCopy } from "./copy";
import { clientHref, monthWords, type Where } from "./model";
import { sumOf, sumWords, type Sum } from "./money";
import type { CostCategory, CostRow, InvoiceRow, Invoices } from "./read";
import { dollars, inUsd, rateNotes, type Parts, type Rates } from "./usd";
import { profitCopy as copy } from "./usd-copy";

// Profit by client: what each was invoiced before tax, less the costs that carry its name. A cost for everybody
// is never split between clients, because no rule for that is written down: it comes off the company's profit
// alone. The costs are the rows the page's own cost table adds up, so the two agree. Pure.

export interface ProfitLine {
  id: string;
  client: string;
  href: string | null;
  invoiced: string;
  costs: string;
  profit: string;
  margin: string | null;
}

export interface Profit {
  lines: ProfitLine[];
  company: { key: string; name: string; note?: string; figure: string; strong?: boolean }[];
  shared: { key: CostCategory; name: string; figure: string }[];
  notes: string[];
}

interface Facts {
  invoices: Invoices;
  costs: readonly CostRow[];
  clients: readonly ClientRow[];
  rates: Rates;
  today: string;
  /** The period's months, newest first. */
  months: readonly string[];
  where: Where;
}

/** The most rows one answer of the database's API holds. */
export const MAX_COSTS = 1000;

const one = (currency: "USD" | "EGP", amount: number): Sum =>
  sumOf([amount], (a) => [[currency, a]]);
const less = (parts: Parts): Parts =>
  parts.map(([month, s]) => [month, { USD: -s.USD, EGP: -s.EGP }]);

export function profitOf({ invoices, costs, clients, rates, today, months, where }: Facts): Profit {
  const [first, last] = [months.at(-1) ?? "", months[0] ?? ""];
  const monthOf = (day: string) => `${day.slice(0, 7)}-01`;
  const within = (month: string) => month >= first && month <= last;
  const internal = new Set(clients.filter((c) => c.kind === "internal").map((c) => c.org_id));

  // Up to today, as "Invoiced, month by month" counts them.
  const issued = invoices.rows.filter(
    (r) =>
      r.status !== "draft" &&
      r.status !== "void" &&
      r.issue_date <= today &&
      within(monthOf(r.issue_date)),
  );
  const spent = costs.filter((r) => within(r.month));
  const invoicedParts = (rows: readonly InvoiceRow[]): Parts =>
    rows.map((r) => [monthOf(r.issue_date), one(r.currency, r.subtotal)]);
  const costParts = (rows: readonly CostRow[]): Parts =>
    rows.map((r) => [r.month, one(r.currency, r.amount)]);

  const usd = (parts: Parts) => inUsd(parts, rates).total;
  /** What was recorded, in dollars or, without a rate, as it is. */
  const recorded = (parts: Parts) => {
    const { total, sum } = inUsd(parts, rates);
    return total === null ? sumWords(sum) : dollars(total);
  };
  /** A cost as what it takes away. */
  const taken = (rows: readonly CostRow[]) => orNoRate(usd(less(costParts(rows))));
  const orNoRate = (amount: number | null) =>
    amount === null ? (rates ? copy.noRate : copy.ratesFailed) : dollars(amount);

  const names = new Map([
    ...issued.map((r) => [r.org_id, r.org_name] as const),
    ...clients.map((c) => [c.org_id, c.name] as const),
  ]);
  const listed = new Set(clients.map((c) => c.org_id));
  const ids = new Set(
    [...issued.map((r) => r.org_id), ...spent.flatMap((r) => r.org_id ?? [])].filter(
      (id) => !internal.has(id),
    ),
  );
  const made = [...ids]
    .map((id) => {
      const came = invoicedParts(issued.filter((r) => r.org_id === id));
      const own = spent.filter((r) => r.org_id === id);
      const went = costParts(own);
      const [invoiced, profit] = [usd(came), usd([...came, ...less(went)])];
      const known = own.length > 0;
      return {
        rank: profit ?? -Infinity,
        known: known || came.length === 0,
        id,
        client: names.get(id) ?? financeCopy.tokens.unknown,
        href: listed.has(id) ? clientHref(id, where) : null,
        invoiced: recorded(came),
        costs: known ? recorded(went) : copy.noCosts,
        // No cost recorded isn't a cost of 0.
        profit: known || profit === null ? orNoRate(profit) : copy.upTo(dollars(profit)),
        margin:
          known && profit !== null && invoiced !== null && invoiced > 0
            ? copy.margin(
                `${count(Math.floor((1000 * Math.round(profit * 100)) / Math.round(invoiced * 100)) / 10)}%`,
              )
            : null,
      };
    })
    .sort((a, b) => b.rank - a.rank || a.client.localeCompare(b.client, "en"));
  // One client's costs unknown: what they all left us is unknown too, but for the most it can be.
  const unknown = made.some((l) => !l.known);
  const atMost = (amount: number | null) =>
    unknown && amount !== null ? copy.upTo(dollars(amount)) : orNoRate(amount);

  const isOurs = (r: CostRow) => r.org_id !== null && internal.has(r.org_id);
  const shared = spent.filter((r) => r.org_id === null);
  const ours = spent.filter(isOurs);
  // An invoice to ourselves isn't money from a client.
  const came = invoicedParts(issued.filter((r) => !internal.has(r.org_id)));
  const toUs = invoicedParts(issued.filter((r) => internal.has(r.org_id)));
  const salaried = new Set(spent.filter((r) => r.category === "salaries").map((r) => r.month)).size;
  const theirs = costParts(spent.filter((r) => r.org_id !== null && !isOurs(r)));
  const everything: Parts = [...came, ...costParts(spent)];

  const oldest = spent.map((r) => r.month).sort()[0];
  const before = issued.some((r) => oldest !== undefined && monthOf(r.issue_date) < oldest);
  const cut = invoices.all > invoices.rows.length;
  // The rows come newest first, so the last one says how far back they reach.
  const reach = invoices.rows.at(-1)?.issue_date ?? "";

  return {
    lines: made.map(({ rank: _rank, known: _known, ...line }) => line),
    company: [
      {
        key: "clients",
        name: copy.allClients,
        figure: atMost(usd([...came, ...less(theirs)])),
      },
      {
        key: "shared",
        name: copy.shared,
        note: copy.sharedNote,
        figure: shared.length > 0 ? taken(shared) : copy.noCosts,
      },
      ...(ours.length > 0 ? [{ key: "ours", name: copy.ours, figure: taken(ours) }] : []),
      {
        key: "left",
        name: copy.left,
        figure: atMost(usd([...came, ...less(costParts(spent))])),
        strong: true,
      },
    ],
    shared: (Object.keys(financeCopy.categories) as CostCategory[]).flatMap((key) => {
      const rows = shared.filter((r) => r.category === key);
      return rows.length > 0
        ? [{ key, name: financeCopy.categories[key], figure: recorded(costParts(rows)) }]
        : [];
    }),
    notes: [
      copy.notes.shared,
      ...(oldest === undefined
        ? [copy.notes.noCosts]
        : [
            ...(before ? [copy.notes.costsFrom(monthWords(oldest))] : []),
            ...(unknown ? [copy.notes.someUnknown] : []),
            ...(salaried === 0
              ? [copy.notes.noSalaries]
              : salaried < months.length
                ? [copy.notes.someSalaries(salaried, months.length)]
                : []),
          ]),
      ...(toUs.length > 0 ? [copy.notes.toOurselves(recorded(toUs))] : []),
      ...(costs.length >= MAX_COSTS ? [copy.notes.oldCosts(count(costs.length))] : []),
      ...(cut && monthOf(reach) >= first
        ? [copy.notes.oldInvoices(count(invoices.rows.length))]
        : []),
      ...rateNotes(everything, rates),
    ],
  };
}
