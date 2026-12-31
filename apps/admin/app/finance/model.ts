import { daysBetween, dayWords, featureWords } from "../../lib/commercial/words";
import type { BadgeTone } from "../leads/lead-words";
import type { ClientRow } from "../clients/read";
import { endOf, isDue, standing, type ContractDates } from "../clients/words";
import { financeCopy as copy } from "./copy";
import { invoicesCopy } from "./invoices/copy";
import { CURRENCIES, isNothing, sumOf, sumWords, type Sum } from "./money";
import { financeHref, invoiceHref, type ContractFilter, type InvoiceFilter } from "./query";
import type {
  CostCategory,
  CostRow,
  ExceptionRow,
  InvoiceRow,
  LineKind,
  RevenueRow,
  TokensRow,
  TotalsRow,
} from "./read";

// The database's rows as the page's lines and figures. Pure. An invoice is late from the day after its due
// day, as the database's own totals count it, whether or not the nightly run has marked it yet.

const UNPAID = new Set<InvoiceRow["status"]>(["sent", "partly_paid", "overdue"]);

export interface InvoiceLine {
  id: string;
  number: string;
  /** Its own page here: its lines and payments. */
  href: string;
  /** To print, in the current admin. */
  print: string | null;
  client: string;
  clientHref: string | null;
  issued: string;
  due: string;
  daysLate: number;
  total: string;
  /** null: a draft, paid or void. */
  owed: string | null;
  state: InvoiceRow["status"];
  tone: BadgeTone;
  filters: InvoiceFilter[];
  /** here: on this admin's own page of the invoice. */
  action: { label: string; href: string; here: boolean } | null;
}

const TONES: Record<InvoiceRow["status"], BadgeTone> = {
  draft: "info",
  sent: "neutral",
  partly_paid: "warning",
  paid: "success",
  overdue: "warning",
  void: "neutral",
};

export interface Where {
  /** The current admin. */
  origin: string | null;
  /** May change finance, there. */
  editor: boolean;
  /** admin_invoices_edit: invoices and payments are changed here. */
  here?: boolean;
  /** The person can open the Clients page. */
  clients: boolean;
}

export const clientHref = (id: string, { clients }: Where) =>
  clients ? `/clients?client=${encodeURIComponent(id)}` : null;
export const currentFinance = (origin: string, tab?: "invoices" | "costs") =>
  `${origin}/admin/finance${tab ? `#${tab}` : ""}`;

const isUnpaid = (r: Pick<InvoiceRow, "status" | "outstanding">) =>
  UNPAID.has(r.status) && r.outstanding > 0;
const daysLate = (r: Pick<InvoiceRow, "status" | "outstanding" | "due_date">, today: string) =>
  isUnpaid(r) && r.due_date ? Math.max(0, daysBetween(r.due_date, today)) : 0;

/** Somebody has to act on it: check and send it, or ask for the money. */
export const needsWork = (
  r: Pick<InvoiceRow, "status" | "outstanding" | "due_date">,
  today: string,
) => r.status === "draft" || daysLate(r, today) > 0;

type LineOf = Omit<InvoiceRow, "auto_drafted" | "total_count">;
export function invoiceLine(r: LineOf, today: string, where: Where): InvoiceLine {
  const { origin, editor, here = false } = where;
  const late = daysLate(r, today);
  const unpaid = isUnpaid(r);
  const state = late > 0 && r.status === "sent" ? "overdue" : r.status;
  const said = here ? invoicesCopy : copy.current;
  const label = r.status === "draft" ? said.check : unpaid ? said.pay : null;
  const filters: InvoiceFilter[] = [
    ...(needsWork(r, today) ? (["todo"] as const) : []),
    ...(late > 0 ? (["overdue"] as const) : []),
    ...(unpaid ? (["unpaid"] as const) : []),
    ...(r.status === "draft" || r.status === "paid" || r.status === "void" ? [r.status] : []),
  ];
  const words = (amount: number) => sumWords(sumOf([amount], (a) => [[r.currency, a]]));
  return {
    id: r.id,
    number: r.number,
    href: invoiceHref(r.id),
    print: origin && `${origin}/admin/finance/invoice/${encodeURIComponent(r.id)}`,
    client: r.org_name,
    clientHref: clientHref(r.org_id, where),
    issued: copy.invoices.issued(dayWords(r.issue_date)),
    due: r.due_date ? dayWords(r.due_date) : copy.invoices.noDue,
    daysLate: late,
    total: words(r.total),
    owed: unpaid ? copy.invoices.owed(words(r.outstanding)) : null,
    state,
    tone: TONES[state],
    filters,
    action:
      !editor || !label
        ? null
        : here
          ? { label, href: invoiceHref(r.id), here }
          : origin
            ? { label, href: currentFinance(origin, "invoices"), here }
            : null,
  };
}

export interface ContractLine {
  id: string;
  client: string;
  clientHref: string | null;
  plan: string;
  billed: string | null;
  value: string;
  standing: { label: string; tone: BadgeTone };
  ends: string | null;
  due: boolean;
  filters: ContractFilter[];
}

const datesOf = (r: ClientRow): ContractDates => ({ ...r, status: r.subscription_status });
const counts = (r: ClientRow) =>
  r.subscription_status === "active" || r.subscription_status === "past_due";
const finished = (r: ClientRow) =>
  r.subscription_status === "ended" || r.subscription_status === "cancelled";

/** The clients with a contract, what ends soonest first; then the running ones by name, then the finished. */
export function contractLines(
  clients: readonly ClientRow[],
  today: string,
  where: Where,
): ContractLine[] {
  const rank = (r: ClientRow) => (isDue(datesOf(r), today) ? 0 : finished(r) ? 2 : 1);
  return clients
    .filter((r) => r.kind === "client" && r.subscription_status !== null)
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        (rank(a) === 0 ? (endOf(datesOf(a)) ?? "").localeCompare(endOf(datesOf(b)) ?? "") : 0) ||
        a.name.localeCompare(b.name, "en"),
    )
    .map((r) => {
      const now = standing(datesOf(r), today);
      const due = isDue(datesOf(r), today);
      const trial = r.subscription_status === "trial";
      return {
        id: r.org_id,
        client: r.name,
        clientHref: clientHref(r.org_id, where),
        plan: r.plan_name ?? copy.contracts.noPlan,
        billed: r.billing_cycle && copy.contracts[r.billing_cycle],
        value:
          counts(r) && r.contract_currency && r.monthly_value !== null
            ? sumWords(sumOf([r.monthly_value], (v) => [[r.contract_currency ?? "USD", v]]))
            : "–",
        standing: { label: now.label, tone: now.tone },
        ends: now.note,
        due,
        filters: [
          ...(due ? ([trial ? "trials-ending" : "ending"] as const) : []),
          ...(trial ? (["trials"] as const) : []),
          ...(counts(r) ? (["running"] as const) : []),
          ...(finished(r) ? (["finished"] as const) : []),
        ],
      };
    });
}

export interface ExceptionLine {
  key: string;
  client: string;
  clientHref: string | null;
  what: string;
  value: string;
  why: string;
  last: string;
  left: string;
}

export const exceptionLine = (r: ExceptionRow, today: string, where: Where): ExceptionLine => ({
  key: `${r.org_id} ${r.feature_key}`,
  client: r.org_name,
  clientHref: clientHref(r.org_id, where),
  what: r.feature_label ?? r.feature_key,
  value: featureWords(r.feature_kind ?? undefined, r.value),
  why: r.reason ?? "–",
  last: dayWords(r.expires_on),
  left: copy.exceptions.in(daysBetween(today, r.expires_on)),
});

export interface TodoLine {
  key: string;
  count: number;
  title: string;
  detail: string | null;
  href: string;
}

export interface Facts {
  today: string;
  invoices: readonly InvoiceRow[] | null;
  clients: readonly ClientRow[] | null;
  exceptions: readonly ExceptionRow[] | null;
}

/** What needs doing, the most urgent first. What couldn't be read has no line. `words`: how a sum is said. */
export function todoLines(
  { today, invoices, clients, exceptions }: Facts,
  words: (sum: Sum) => string = sumWords,
): TodoLine[] {
  const t = copy.todo;
  const owedOf = (rows: readonly InvoiceRow[]) =>
    words(sumOf(rows, (r) => [[r.currency, r.status === "draft" ? r.total : r.outstanding]]));
  const lines: TodoLine[] = [];
  const add = (
    key: "overdue" | "draft" | "waiting" | "ending" | "trials" | "exceptions",
    rows: number,
    detail: string | null,
    href: string,
  ) => rows > 0 && lines.push({ key, count: rows, title: t[key](rows), detail, href });

  const unpaid = (invoices ?? []).filter(isUnpaid);
  const late = unpaid
    .filter((r) => daysLate(r, today) > 0)
    .sort((a, b) => daysLate(b, today) - daysLate(a, today));
  const [longest] = late;
  if (longest)
    add(
      "overdue",
      late.length,
      `${owedOf(late)}. ${t.longest(longest.org_name, daysLate(longest, today))}`,
      financeHref("invoices", "overdue"),
    );
  const drafts = (invoices ?? []).filter((r) => r.status === "draft");
  add("draft", drafts.length, owedOf(drafts), financeHref("invoices", "draft"));

  const due = (clients ?? [])
    .filter((r) => r.kind === "client" && isDue(datesOf(r), today))
    .sort((a, b) => (endOf(datesOf(a)) ?? "").localeCompare(endOf(datesOf(b)) ?? ""));
  for (const [key, trial, filter] of [
    ["trials", true, "trials-ending"],
    ["ending", false, "ending"],
  ] as const) {
    const mine = due.filter((r) => (r.subscription_status === "trial") === trial);
    const [first] = mine;
    add(
      key,
      mine.length,
      first ? t.first(first.name, standing(datesOf(first), today).note ?? "") : null,
      financeHref("contracts", filter),
    );
  }
  const [soonest] = exceptions ?? [];
  if (exceptions && soonest)
    add(
      "exceptions",
      exceptions.length,
      t.first(
        soonest.org_name,
        `${soonest.feature_label ?? soonest.feature_key}, ${copy.exceptions.in(daysBetween(today, soonest.expires_on))}`,
      ),
      financeHref("exceptions", "soon"),
    );
  // The least urgent: they still have time to pay.
  const waiting = unpaid.filter((r) => daysLate(r, today) === 0);
  add("waiting", waiting.length, owedOf(waiting), financeHref("invoices", "unpaid"));
  return lines;
}

export interface Recurring {
  sum: Sum;
  contracts: number;
}
/** What the contracts are worth a month today: the database's own figure for each. */
export function recurring(clients: readonly ClientRow[]): Recurring {
  const paying = clients.filter((r) => counts(r) && (r.monthly_value ?? 0) > 0);
  return {
    sum: sumOf(paying, (r) => [[r.contract_currency ?? "USD", r.monthly_value ?? 0]]),
    contracts: paying.length,
  };
}

export const totalOf = (
  rows: readonly TotalsRow[],
  what: "invoiced" | "collected" | "outstanding" | "overdue",
) => sumOf(rows, (r) => [[r.currency, r[what]]]);

const MONTH = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  month: "short",
  year: "numeric",
});
export const monthWords = (month: string) => MONTH.format(new Date(`${month}T00:00:00Z`));

/** The first days of this month and the ones before it, newest first. */
export function lastMonths(today: string, count: number): string[] {
  const [year, month] = today.split("-").map(Number);
  return Array.from({ length: count }, (_, i) =>
    new Date(Date.UTC(year ?? 0, (month ?? 1) - 1 - i, 1)).toISOString().slice(0, 10),
  );
}

export interface MonthBars {
  currency: (typeof CURRENCIES)[number];
  rows: { key: string; name: string; figure: string; bar: number }[];
}

/** One set of bars for each currency that has something, each on its own scale. */
export function revenueBars(rows: readonly RevenueRow[], months: readonly string[]): MonthBars[] {
  return CURRENCIES.flatMap((currency) => {
    const sums = months.map((m) =>
      sumOf(
        rows.filter((r) => r.month === m && r.currency === currency),
        (r) => [[currency, r.amount]],
      ),
    );
    const most = Math.max(...sums.map((s) => s[currency]));
    if (most <= 0) return [];
    // From the first month with something in it: the ones before it aren't news.
    const last = Math.max(...sums.map((s, i) => (s[currency] === 0 ? -1 : i)));
    return [
      {
        currency,
        rows: months.slice(0, last + 1).map((m, i) => {
          const sum = sums[i] ?? { USD: 0, EGP: 0 };
          return {
            key: m,
            name: i === 0 ? `${monthWords(m)}, ${copy.revenue.soFar}` : monthWords(m),
            figure: sum[currency] === 0 ? "–" : sumWords(sum),
            bar: (100 * sum[currency]) / most,
          };
        }),
      },
    ];
  });
}

export function revenueByKind(rows: readonly RevenueRow[]): { kind: LineKind; words: string }[] {
  return (Object.keys(copy.kinds) as LineKind[]).flatMap((kind) => {
    const sum = sumOf(
      rows.filter((r) => r.kind === kind),
      (r) => [[r.currency, r.amount]],
    );
    return isNothing(sum) ? [] : [{ kind, words: sumWords(sum) }];
  });
}

const HOSTING = new Set<CostCategory>(["aws", "railway", "supabase", "vercel", "domains"]);
const AI = new Set<CostCategory>(["anthropic", "ai_providers"]);
export const groupOf = (category: CostCategory) =>
  HOSTING.has(category) ? "hosting" : AI.has(category) ? "ai" : "other";

export interface CostMonth {
  month: string;
  hosting: Sum;
  ai: Sum;
  other: Sum;
}
const costSum = (rows: readonly CostRow[]) => sumOf(rows, (r) => [[r.currency, r.amount]]);

export function costMonths(rows: readonly CostRow[], months: readonly string[]): CostMonth[] {
  return months.flatMap((month) => {
    const mine = rows.filter((r) => r.month === month);
    if (mine.length === 0) return [];
    const of = (group: string) => costSum(mine.filter((r) => groupOf(r.category) === group));
    return [{ month, hosting: of("hosting"), ai: of("ai"), other: of("other") }];
  });
}

/** Hosting and AI in one month; null when nothing is recorded for it yet. */
export function hostingAndAi(rows: readonly CostRow[], month: string): Sum | null {
  const mine = rows.filter((r) => r.month === month && groupOf(r.category) !== "other");
  return mine.length > 0 ? costSum(mine) : null;
}

export function costsByCategory(
  rows: readonly CostRow[],
  month: string,
  words: (sum: Sum) => string = sumWords,
) {
  const mine = rows.filter((r) => r.month === month);
  return (Object.keys(copy.categories) as CostCategory[]).flatMap((category) => {
    const its = mine.filter((r) => r.category === category);
    return its.length > 0
      ? [
          {
            category,
            words: words(costSum(its)),
            typed: its.every((r) => r.source === "manual"),
          },
        ]
      : [];
  });
}

export interface TokenLine {
  id: string;
  client: string;
  href: string | null;
  sold: number;
  used: number;
  expired: number;
  soldFor: string;
  cost: string;
}

const soldFor = (rows: readonly TokensRow[]) =>
  sumOf(rows, (r) => [
    ["USD", r.sold_usd],
    ["EGP", r.sold_egp],
  ]);
const costOf = (rows: readonly TokensRow[]) => sumOf(rows, (r) => [["USD", r.cost_usd]]);

export function tokenFigures(rows: readonly TokensRow[], words: (sum: Sum) => string = sumWords) {
  const total = (pick: (r: TokensRow) => number) =>
    Math.round(rows.reduce((sum, r) => sum + pick(r), 0) * 100) / 100;
  return {
    sold: total((r) => r.sold_credits),
    used: total((r) => r.used_credits),
    expired: total((r) => r.expired_credits),
    soldFor: words(soldFor(rows)),
    cost: words(costOf(rows)),
  };
}

export function tokenLines(
  rows: readonly TokensRow[],
  clients: readonly ClientRow[] | null,
  where: Where,
): TokenLine[] {
  const names = new Map((clients ?? []).map((c) => [c.org_id, c.name]));
  return rows
    .filter((r) => r.sold_credits || r.used_credits || r.expired_credits)
    .map((r) => ({
      id: r.org_id,
      client: names.get(r.org_id) ?? copy.tokens.unknown,
      href: names.has(r.org_id) ? clientHref(r.org_id, where) : null,
      sold: r.sold_credits,
      used: r.used_credits,
      expired: r.expired_credits,
      soldFor: sumWords(soldFor([r])),
      cost: sumWords(costOf([r])),
    }))
    .sort((a, b) => b.used - a.used || a.client.localeCompare(b.client, "en"));
}
