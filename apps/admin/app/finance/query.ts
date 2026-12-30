// The Finance page's address: `?invoices=<filter>`, `?contracts=<filter>`, and `?exceptions=soon`, which
// only opens that list on a phone; `?invoice=<id>` is one invoice, `&change=1` its form,
// and `?invoice=new` the form of a new one. What isn't one of those is dropped.

export type SearchParams = Record<string, string | string[] | undefined>;

export const INVOICE_FILTERS = ["todo", "overdue", "unpaid", "draft", "paid", "void"] as const;
export type InvoiceFilter = (typeof INVOICE_FILTERS)[number];

export const CONTRACT_FILTERS = [
  "ending",
  "trials-ending",
  "trials",
  "running",
  "finished",
] as const;
export type ContractFilter = (typeof CONTRACT_FILTERS)[number];

export interface FinanceQuery {
  invoices: InvoiceFilter | "";
  contracts: ContractFilter | "";
  exceptions: boolean;
  /** One invoice, or the form of a new one, instead of the page. */
  invoice: string | null;
  /** That invoice's form. */
  change: boolean;
}

/** `?invoice=new`. */
export const NEW = "new";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const parseFinanceQuery = ({
  invoices,
  contracts,
  exceptions,
  invoice,
  change,
}: SearchParams): FinanceQuery => ({
  invoices: INVOICE_FILTERS.find((f) => f === invoices) ?? "",
  contracts: CONTRACT_FILTERS.find((f) => f === contracts) ?? "",
  exceptions: exceptions === "soon",
  invoice: typeof invoice === "string" && (invoice === NEW || UUID.test(invoice)) ? invoice : null,
  change: change === "1",
});

/** A list on the page, with its filter chosen. */
export const financeHref = (list: "invoices" | "contracts" | "exceptions", filter?: string) =>
  `/finance${filter ? `?${list}=${filter}` : ""}#${list}`;

export const invoiceHref = (id: string) => `/finance?invoice=${encodeURIComponent(id)}`;
