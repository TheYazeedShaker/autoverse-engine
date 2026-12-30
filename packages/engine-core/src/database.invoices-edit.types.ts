// What changing an invoice starts from (supabase/migrations/20261231400000_invoices_edit.sql). The writes are in
// database.types.ts, with admin-mutate's others; the page's other reads in database.commercial-reads.types.ts.

import type { AccountsCurrency, InvoiceDetail } from "./database.commercial-reads.types";
import type { InvoiceLineToSave, PaymentMethodToSave } from "./database.types";

/** Longest texts, as the database checks them. */
export const INVOICE_LENGTHS = { notes: 2000, line: 300, reason: 2000, reference: 200 } as const;
export const INVOICE_LINES_MAX = 60;
export const INVOICE_QUANTITY_MAX = 100_000;
export const INVOICE_PRICE_MAX = 100_000_000;
export const INVOICE_LINE_KINDS = [
  "plan",
  "configurator",
  "addon",
  "production",
  "credits",
  "other",
] as const satisfies readonly InvoiceLineToSave["kind"][];
export const PAYMENT_METHODS = [
  "bank transfer",
  "cash",
  "cheque",
  "card",
  "other",
] as const satisfies readonly PaymentMethodToSave[];

export interface InvoiceForm {
  /** A fraction: 0.14 is 14%. */
  tax_rate: number;
  due_days: number;
  /** What an invoice prints and the price list doesn't have: nothing is sent until it does. */
  missing: ("from" | "bank_usd" | "bank_egp")[];
  /** In Cairo. */
  today: string;
  clients: { id: string; name: string; currency: AccountsCurrency; has_email: boolean }[];
}

/**
 * asked: claimed, and it never left. taken: the configurator server has it. unknown: nobody can say whether it
 * arrived, until a person does. failed: the invoice is a draft again.
 */
export type InvoiceSendState = "asked" | "taken" | "sent" | "failed" | "unknown";

export interface InvoiceToEdit extends InvoiceDetail {
  /** Goes back with every change. */
  updated_at: string;
  /** The last sending from this admin; null for none. */
  send: {
    id: string;
    state: InvoiceSendState;
    sent_to: string;
    asked_at: string;
    asked_by: string | null;
    finished_at: string | null;
  } | null;
}

export interface InvoiceEditReadFunctions {
  admin_invoice_form: { Args: Record<never, never>; Returns: InvoiceForm };
  admin_invoice_to_edit: { Args: { p_id: string }; Returns: InvoiceToEdit };
}
