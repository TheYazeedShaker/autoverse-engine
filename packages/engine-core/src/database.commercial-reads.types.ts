// What the commercial reads return (A15, DB-6 part 1: supabase/migrations/20261230100000_commercial_reads.sql).
// Their arguments, areas and day caps are in database.read-rpcs.types.ts, with every other staff read.
//
// Amounts are exact in the database (numeric) and arrive as JSON numbers in the currency beside them.
// Add them up in whole cents, and never add two currencies together without a rate the page shows.
// An amount the caller may not see is null and `money_withheld` is true (D7 rule 1); a text that talks
// of money is withheld whole.

/** The two currencies accounts allows. */
export type AccountsCurrency = "USD" | "EGP";
export type OrganisationKind = "client" | "internal";
export type OrganisationStatus = "active" | "trial" | "paused" | "ended";
export type SubscriptionStatus = "trial" | "active" | "past_due" | "paused" | "cancelled" | "ended";
export type BillingCycle = "monthly" | "yearly";
export type InvoiceStatus = "draft" | "sent" | "paid" | "partly_paid" | "overdue" | "void";
export type InvoiceLineKind =
  "plan" | "configurator" | "addon" | "production" | "credits" | "other";
export type PaymentMethod = "bank transfer" | "cash" | "cheque" | "card" | "other";
export type CostCategory =
  | "aws"
  | "railway"
  | "supabase"
  | "vercel"
  | "anthropic"
  | "ai_providers"
  | "domains"
  | "production"
  | "salaries"
  | "other";
/** A feature's value: a flag, a number, a choice, or null for no limit. */
export type FeatureValue = boolean | number | string | null;

/** admin_invoices' page size: 1 to this (default 50); offset 0 to INVOICES_MAX_OFFSET. */
export const INVOICES_MAX_LIMIT = 200;
export const INVOICES_MAX_OFFSET = 10000;

/** One client and currency. Outstanding and overdue are as they stand today, whatever the period. */
export interface InvoiceTotalsRow {
  org_id: string;
  currency: AccountsCurrency;
  invoiced: number;
  collected: number;
  outstanding: number;
  overdue: number;
  invoices: number;
}

export interface CreditSummaryRow {
  org_id: string;
  sold_credits: number;
  sold_usd: number;
  sold_egp: number;
  used_credits: number;
  cost_usd: number;
  expired_credits: number;
}

export interface DirectCostsRow {
  org_id: string;
  ai_usd: number;
  other_usd: number;
}

export interface RevenueByProductRow {
  /** The month's first day. */
  month: string;
  currency: AccountsCurrency;
  kind: InvoiceLineKind;
  /** Before tax. */
  amount: number;
}

export interface CostEntryRow {
  id: number;
  /** The month's first day. */
  month: string;
  category: CostCategory;
  amount: number;
  currency: AccountsCurrency;
  org_id: string | null;
  product_key: string | null;
  note: string | null;
  /** auto: the daily run reads it; manual: a person typed it. */
  source: "auto" | "manual";
  recurring: boolean;
  updated_at: string;
}

export interface FxRateRow {
  /** The month's first day. */
  month: string;
  usd_to_egp: number;
  note: string | null;
  updated_at: string;
}

interface InvoiceFigures {
  id: string;
  number: string;
  currency: AccountsCurrency;
  status: InvoiceStatus;
  issue_date: string;
  due_date: string | null;
  period_from: string | null;
  period_to: string | null;
  subtotal: number;
  /** A fraction: 0.14 is 14%. */
  tax_rate: number;
  tax: number;
  total: number;
  /** Voided payments left out. */
  paid: number;
  /** Never below 0. */
  outstanding: number;
  auto_drafted: boolean;
  sent_at: string | null;
  paid_at: string | null;
  voided_at: string | null;
}

export interface InvoiceRow extends InvoiceFigures {
  org_id: string;
  org_name: string;
  /** Invoices the filters match, before paging. */
  total_count: number;
}

export interface InvoiceDetail extends InvoiceFigures {
  notes: string | null;
  void_reason: string | null;
  client: {
    id: string;
    name: string;
    name_ar: string | null;
    country: string | null;
    billing_email: string | null;
  };
  lines: {
    id: number;
    description: string;
    description_ar: string | null;
    kind: InvoiceLineKind;
    quantity: number;
    unit_price: number;
    amount: number;
    ref: string | null;
  }[];
  payments: {
    id: number;
    paid_on: string;
    amount: number;
    currency: AccountsCurrency;
    method: PaymentMethod;
    reference: string | null;
    note: string | null;
    voided_at: string | null;
    void_reason: string | null;
    recorded_at: string;
  }[];
}

/** One client and its live contract, or the last one that finished. */
export interface ClientRow {
  org_id: string;
  name: string;
  name_ar: string | null;
  kind: OrganisationKind;
  country: string | null;
  currency: AccountsCurrency;
  billing_email: string | null;
  status: OrganisationStatus;
  created_at: string;
  /** The current admin's brand ids, not public.brands'. */
  brand_ids: string[];
  /** Null, like every contract field after it, when the client never had one. */
  subscription_id: string | null;
  plan_id: string | null;
  plan_name: string | null;
  subscription_status: SubscriptionStatus | null;
  billing_cycle: BillingCycle | null;
  contract_currency: AccountsCurrency | null;
  starts_on: string | null;
  renews_on: string | null;
  ends_on: string | null;
  trial_ends_on: string | null;
  /** A trial with no end date: it runs until somebody ends it. */
  trial_open_ended: boolean;
  /** A trial whose last day has passed. */
  trial_ended: boolean;
  /** The agreed price; null when withheld, or when the plan's list price applies. */
  price: number | null;
  /** What the contract is worth a month; 0 unless active or past due. */
  monthly_value: number | null;
  money_withheld: boolean;
}

export interface ContractRecord {
  id: string;
  plan_id: string | null;
  plan_name: string | null;
  status: SubscriptionStatus;
  billing_cycle: BillingCycle;
  currency: AccountsCurrency;
  price: number | null;
  monthly_value: number | null;
  starts_on: string | null;
  renews_on: string | null;
  ends_on: string | null;
  trial_ends_on: string | null;
  trial_open_ended: boolean;
  trial_ended: boolean;
  auto_pause_on_end: boolean;
  auto_paused_for: string | null;
  notes: string | null;
  updated_at: string;
}

/**
 * accounts.credits_balance's answer. `monthly` is the allowance of the period, whatever its length: a
 * year on a yearly contract, and on a trial the trial's whole allowance. A trial with no end date has
 * one period from its first day: `period_to` is null and nothing renews.
 */
export interface CreditsBalance {
  period_from: string | null;
  period_to: string | null;
  monthly: number;
  used: number;
  monthly_left: number;
  packs: number;
  total: number;
}

/** accounts.entitlements' answer. A client with no plan gets the short, legacy one. */
export interface EntitlementsRecord {
  org: string;
  org_name: string;
  managed: boolean;
  legacy: boolean;
  status: SubscriptionStatus | null;
  plan_id: string | null;
  plan_name: string | null;
  starts_on: string | null;
  ends_on: string | null;
  features: Record<string, FeatureValue>;
  billing_cycle?: BillingCycle;
  currency?: AccountsCurrency;
  /** Left out when withheld. */
  price?: number | null;
  renews_on?: string | null;
  trial_ends_on?: string | null;
  /** Only on a trial that is over. */
  trial_ended?: true;
}

export interface ClientDetail {
  /** Today in Cairo, the day every "ended" here is counted from. */
  today: string;
  money_withheld: boolean;
  client: {
    id: string;
    name: string;
    name_ar: string | null;
    kind: OrganisationKind;
    country: string | null;
    currency: AccountsCurrency;
    billing_email: string | null;
    status: OrganisationStatus;
    notes: string | null;
    created_at: string;
  };
  brands: { brand_id: string; brand_uuid: string | null; market: string | null }[];
  subscription: ContractRecord | null;
  /** The newest 50. */
  past_subscriptions: ContractRecord[];
  items: {
    id: number;
    kind: "configurator" | "addon" | "production";
    ref: string | null;
    label: string | null;
    quantity: number;
    unit_price: number | null;
    recurring: boolean;
    starts_on: string | null;
    ends_on: string | null;
  }[];
  overrides: {
    feature_key: string;
    value: FeatureValue;
    reason: string | null;
    expires_on: string | null;
    created_at: string;
  }[];
  packs: {
    id: number;
    /** Credits sold are an amount too. */
    credits: number | null;
    price: number | null;
    currency: AccountsCurrency | null;
    bought_on: string;
    expires_on: string;
    note: string | null;
  }[];
  access: { brand_id: string; model_id: string }[];
  /** allowed null: no limit. */
  seats: {
    allowed: number | null;
    used: number;
    active: number;
    invited: number;
    legacy: boolean;
  };
  entitlements: EntitlementsRecord;
  credits: CreditsBalance;
}

export interface PlansDocument {
  money_withheld: boolean;
  plans: {
    id: string;
    /** From accounts.plans: Starter, Growth, Enterprise (D13). */
    name: string;
    description: string | null;
    price_monthly: number | null;
    price_yearly: number | null;
    currency: AccountsCurrency | null;
    active: boolean;
    sort: number;
    updated_at: string;
    /** Unfinished contracts on it. */
    contracts: number;
    features: Record<string, FeatureValue>;
  }[];
  products: { key: string; name: string }[];
  features: {
    key: string;
    product_key: string;
    label: string;
    label_ar: string | null;
    kind: "flag" | "number" | "choice";
    choices: string[] | null;
    help: string | null;
  }[];
}

/**
 * A client's exception that runs out soon: something its plan doesn't give, or takes away. From today to
 * the last day asked for, soonest first (A22: 20261231180000_finance_exceptions.sql).
 */
export interface FinanceExceptionRow {
  org_id: string;
  org_name: string;
  feature_key: string;
  /** Null when the feature is no longer on the list. */
  feature_label: string | null;
  feature_kind: "flag" | "number" | "choice" | null;
  value: FeatureValue;
  reason: string | null;
  /** The last day it counts. */
  expires_on: string;
}

export interface PriceBookRow {
  key: string;
  value: unknown;
  /** Our own details and the bank details, for a role that may not change finance. */
  value_withheld: boolean;
  label: string;
  sort: number;
  updated_at: string;
}

type Period = { p_from: string; p_to: string };
type NoArgs = Record<never, never>;

export interface CommercialReadFunctions {
  admin_finance_invoice_totals: { Args: Period; Returns: InvoiceTotalsRow[] };
  admin_finance_credit_summary: { Args: Period; Returns: CreditSummaryRow[] };
  admin_finance_direct_costs: { Args: Period; Returns: DirectCostsRow[] };
  /** By month issued; no drafts, no voided invoices. */
  admin_finance_revenue_by_product: { Args: Period; Returns: RevenueByProductRow[] };
  /** Every entry of every month the range touches, whole. */
  admin_finance_costs: { Args: Period; Returns: CostEntryRow[] };
  /** p_days: 0 to 400, 60 when left out. */
  admin_finance_exceptions: { Args: { p_days?: number }; Returns: FinanceExceptionRow[] };
  /** Newest first. */
  admin_finance_fx_rates: { Args: NoArgs; Returns: FxRateRow[] };
  admin_invoices: {
    /** Newest first. Dates are issue dates; either end may be left out. */
    Args: {
      p_status?: InvoiceStatus;
      p_org_id?: string;
      p_from?: string;
      p_to?: string;
      p_limit?: number;
      p_offset?: number;
    };
    Returns: InvoiceRow[];
  };
  admin_invoice: { Args: { p_id: string }; Returns: InvoiceDetail };
  /** By name. */
  admin_clients: { Args: NoArgs; Returns: ClientRow[] };
  admin_client: { Args: { p_org_id: string }; Returns: ClientDetail };
  admin_plans: { Args: NoArgs; Returns: PlansDocument };
  admin_price_book: { Args: NoArgs; Returns: PriceBookRow[] };
}
