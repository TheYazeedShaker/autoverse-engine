import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { readCommercial, type Read } from "../../lib/commercial/read";
import type { Logger } from "../../lib/log";

// The Finance page's reads (A15's, and A22's admin_finance_exceptions), as the signed-in person. The
// database lets only the finance area's roles call them, so an amount never reaches anyone else. Amounts
// are exact there and come as numbers in the currency beside them.

const day = z.iso.date();
const currency = z.enum(["USD", "EGP"]);
export type Currency = z.output<typeof currency>;
const amount = z.number();
const count = z.number().int().nonnegative();

const Invoices = z.array(
  z.object({
    id: z.uuid(),
    number: z.string(),
    org_id: z.string(),
    org_name: z.string(),
    currency,
    status: z.enum(["draft", "sent", "paid", "partly_paid", "overdue", "void"]),
    issue_date: day,
    due_date: day.nullable(),
    /** Before tax. */
    subtotal: amount,
    total: amount,
    outstanding: amount.nonnegative(),
    auto_drafted: z.boolean(),
    total_count: count,
  }),
);
export type InvoiceRow = z.output<typeof Invoices>[number];

const METHODS = ["bank transfer", "cash", "cheque", "card", "other"] as const;
const text = z.string().nullable();
const One = z.object({
  id: z.uuid(),
  number: z.string(),
  currency,
  status: Invoices.element.shape.status,
  issue_date: day,
  due_date: day.nullable(),
  period_from: day.nullable(),
  period_to: day.nullable(),
  subtotal: amount,
  tax_rate: amount,
  tax: amount,
  total: amount,
  paid: amount,
  outstanding: amount.nonnegative(),
  notes: text,
  auto_drafted: z.boolean(),
  void_reason: text,
  client: z.object({ id: z.string(), name: z.string() }),
  lines: z.array(
    z.object({
      id: z.number(),
      description: z.string(),
      description_ar: text,
      kind: z.enum(["plan", "configurator", "addon", "production", "credits", "other"]),
      quantity: amount,
      unit_price: amount,
      amount,
    }),
  ),
  payments: z.array(
    z.object({
      id: z.number(),
      paid_on: day,
      amount,
      currency,
      method: z.enum(METHODS),
      reference: text,
      note: text,
      voided_at: text,
      void_reason: text,
    }),
  ),
});
export type OneInvoice = z.output<typeof One>;

/** admin_invoice_to_edit: the same, with what a change needs. */
const ToEdit = One.extend({
  updated_at: z.string(),
  client: One.shape.client.extend({ billing_email: text }),
  lines: z.array(One.shape.lines.element.extend({ ref: text })),
  send: z
    .object({
      id: z.uuid(),
      state: z.enum(["asked", "taken", "sent", "failed", "unknown"]),
      sent_to: z.string(),
      asked_at: z.string(),
      asked_by: text,
      finished_at: text,
    })
    .nullable(),
});
export type InvoiceToEdit = z.output<typeof ToEdit>;

const Form = z.object({
  tax_rate: amount.nonnegative(),
  due_days: count,
  missing: z.array(z.enum(["from", "bank_usd", "bank_egp"])),
  today: day,
  clients: z.array(z.object({ id: z.uuid(), name: z.string(), currency, has_email: z.boolean() })),
});
export type InvoiceForm = z.output<typeof Form>;
export type PaymentMethod = (typeof METHODS)[number];

const Totals = z.array(
  z.object({
    org_id: z.string(),
    currency,
    invoiced: amount,
    collected: amount,
    outstanding: amount,
    overdue: amount,
  }),
);
export type TotalsRow = z.output<typeof Totals>[number];

const LINE_KINDS = ["plan", "configurator", "addon", "production", "credits", "other"] as const;
export type LineKind = (typeof LINE_KINDS)[number];
const Revenue = z.array(z.object({ month: day, currency, kind: z.enum(LINE_KINDS), amount }));
export type RevenueRow = z.output<typeof Revenue>[number];

const Tokens = z.array(
  z.object({
    org_id: z.string(),
    sold_credits: amount,
    sold_usd: amount,
    sold_egp: amount,
    used_credits: amount,
    cost_usd: amount,
    expired_credits: amount,
  }),
);
export type TokensRow = z.output<typeof Tokens>[number];

const CATEGORIES = [
  "aws",
  "railway",
  "supabase",
  "vercel",
  "domains",
  "anthropic",
  "ai_providers",
  "production",
  "salaries",
  "other",
] as const;
export type CostCategory = (typeof CATEGORIES)[number];
const Costs = z.array(
  z.object({
    id: z.number().int(),
    month: day,
    category: z.enum(CATEGORIES),
    amount,
    currency,
    source: z.enum(["auto", "manual"]),
    org_id: z.string().nullable(),
    note: z.string().nullable(),
    recurring: z.boolean(),
    updated_at: z.string(),
  }),
);
export type CostRow = z.output<typeof Costs>[number];

/** How many Egyptian pounds a dollar buys, for the months somebody typed one. */
const Rates = z.array(
  z.object({ month: day, usd_to_egp: amount.positive(), note: z.string().nullable() }),
);
export type RateRow = z.output<typeof Rates>[number];

const Exceptions = z.array(
  z.object({
    org_id: z.string(),
    org_name: z.string(),
    feature_key: z.string(),
    feature_label: z.string().nullable(),
    feature_kind: z.string().nullable(),
    value: z.unknown(),
    reason: z.string().nullable(),
    expires_on: day,
  }),
);
export type ExceptionRow = z.output<typeof Exceptions>[number];

interface Period {
  p_from: string;
  p_to: string;
}

const PAGE = 200;
/** Past this many the newest are shown and the page says so. */
export const MAX_INVOICES = 1000;

export interface Invoices {
  rows: InvoiceRow[];
  /** How many there are, which can be more than the rows. */
  all: number;
}

/** Every invoice, newest first, a page after another. */
export async function readInvoices(supabase: SupabaseClient, log: Logger): Promise<Read<Invoices>> {
  const rows: InvoiceRow[] = [];
  let all = 0;
  while (rows.length < MAX_INVOICES) {
    const page = await readCommercial(
      "admin_invoices",
      Invoices,
      log,
      async (deadline) =>
        await supabase
          .rpc("admin_invoices", { p_limit: PAGE, p_offset: rows.length })
          .retry(false)
          .abortSignal(deadline),
    );
    if (page.kind !== "ok") return page;
    rows.push(...page.data);
    all = page.data[0]?.total_count ?? rows.length;
    if (page.data.length < PAGE) break;
  }
  return { kind: "ok", data: { rows, all } };
}

/** One invoice, with its lines and its payments, the voided ones too. */
export const readInvoice = (supabase: SupabaseClient, id: string, log: Logger) =>
  readCommercial(
    "admin_invoice",
    One,
    log,
    async (deadline) =>
      await supabase.rpc("admin_invoice", { p_id: id }).retry(false).abortSignal(deadline),
  );

/** The same with when it last changed and how its last sending went. Only behind admin_invoices_edit. */
export const readInvoiceToEdit = (supabase: SupabaseClient, id: string, log: Logger) =>
  readCommercial(
    "admin_invoice_to_edit",
    ToEdit,
    log,
    async (deadline) =>
      await supabase.rpc("admin_invoice_to_edit", { p_id: id }).retry(false).abortSignal(deadline),
  );

/** What an invoice's form starts from, for who may change finance. */
export const readInvoiceForm = (supabase: SupabaseClient, log: Logger) =>
  readCommercial(
    "admin_invoice_form",
    Form,
    log,
    async (deadline) => await supabase.rpc("admin_invoice_form").retry(false).abortSignal(deadline),
  );

export const readInvoiceTotals = (supabase: SupabaseClient, period: Period, log: Logger) =>
  readCommercial(
    "admin_finance_invoice_totals",
    Totals,
    log,
    async (deadline) =>
      await supabase.rpc("admin_finance_invoice_totals", period).retry(false).abortSignal(deadline),
  );

export const readRevenue = (supabase: SupabaseClient, period: Period, log: Logger) =>
  readCommercial(
    "admin_finance_revenue_by_product",
    Revenue,
    log,
    async (deadline) =>
      await supabase
        .rpc("admin_finance_revenue_by_product", period)
        .retry(false)
        .abortSignal(deadline),
  );

export const readTokens = (supabase: SupabaseClient, period: Period, log: Logger) =>
  readCommercial(
    "admin_finance_credit_summary",
    Tokens,
    log,
    async (deadline) =>
      await supabase.rpc("admin_finance_credit_summary", period).retry(false).abortSignal(deadline),
  );

export const readCosts = (supabase: SupabaseClient, period: Period, log: Logger) =>
  readCommercial(
    "admin_finance_costs",
    Costs,
    log,
    async (deadline) =>
      await supabase.rpc("admin_finance_costs", period).retry(false).abortSignal(deadline),
  );

export const readRates = (supabase: SupabaseClient, log: Logger) =>
  readCommercial(
    "admin_finance_fx_rates",
    Rates,
    log,
    async (deadline) =>
      await supabase.rpc("admin_finance_fx_rates").retry(false).abortSignal(deadline),
  );

export const readExceptions = (supabase: SupabaseClient, days: number, log: Logger) =>
  readCommercial(
    "admin_finance_exceptions",
    Exceptions,
    log,
    async (deadline) =>
      await supabase
        .rpc("admin_finance_exceptions", { p_days: days })
        .retry(false)
        .abortSignal(deadline),
  );
