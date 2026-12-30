import { amountWords } from "../money";
import type { Currency, InvoiceForm, InvoiceToEdit } from "../read";
import type { LineKind } from "../read";

// One invoice as its buttons and its form need it. Pure.

/** How long an email may still be on its way: the database's two minutes from when it was taken, and a little. */
const ON_ITS_WAY_MS = 150_000;

export interface EmailState {
  sendId: string;
  to: string;
  /** asked: it never left. moving: it may be on its way. unknown: somebody has to say. */
  state: "asked" | "moving" | "unknown";
}
export interface InvoiceActions {
  id: string;
  number: string;
  updatedAt: string;
  currency: Currency;
  total: string;
  owed: number;
  owedWords: string;
  draft: boolean;
  /** The buttons it has. */
  may: { change: boolean; send: boolean; pay: boolean; void: boolean };
  to: string | null;
  /** What it would print and isn't there; null when that couldn't be read. */
  missing: InvoiceForm["missing"] | null;
  email: EmailState | null;
  /** Something on it is billed again once it is void. */
  billed: boolean;
  /** The nightly work makes another one today. */
  billedToday: boolean;
  today: string;
}

export function invoiceActions(
  r: InvoiceToEdit,
  form: Pick<InvoiceForm, "missing"> | null,
  today: string,
  now: number,
): InvoiceActions {
  const s = r.send;
  const email: EmailState | null =
    s && (s.state === "asked" || s.state === "taken" || s.state === "unknown")
      ? {
          sendId: s.id,
          to: s.sent_to,
          state:
            s.state === "taken"
              ? now - Date.parse(s.asked_at) > ON_ITS_WAY_MS
                ? "unknown"
                : "moving"
              : s.state,
        }
      : null;
  const draft = r.status === "draft";
  const owes = r.status === "sent" || r.status === "partly_paid" || r.status === "overdue";
  return {
    id: r.id,
    number: r.number,
    updatedAt: r.updated_at,
    currency: r.currency,
    total: amountWords(r.total, r.currency),
    owed: r.outstanding,
    owedWords: amountWords(r.outstanding, r.currency),
    draft,
    may: {
      change: draft,
      send: draft,
      pay: owes && r.outstanding > 0,
      // The database refuses one with a payment on it, or whose email isn't settled.
      void: r.status !== "void" && r.paid === 0 && email === null,
    },
    to: r.client.billing_email?.trim() || null,
    missing: form?.missing ?? null,
    email,
    billed: r.lines.some((l) => l.ref !== null),
    billedToday: r.auto_drafted && r.period_from === today,
    today,
  };
}

export interface FormLine {
  /** Only for the page: a new line has no number yet. */
  key: number;
  id: number | null;
  description: string;
  descriptionAr: string;
  kind: LineKind;
  quantity: string;
  price: string;
  billed: boolean;
}
export interface FormStart {
  id: string | null;
  updatedAt: string | null;
  client: string;
  clientName: string | null;
  currency: Currency;
  issued: string;
  due: string;
  from: string;
  to: string;
  tax: string;
  notes: string;
  lines: FormLine[];
}

export const emptyLine = (key: number): FormLine => ({
  key,
  id: null,
  description: "",
  descriptionAr: "",
  kind: "other",
  quantity: "1",
  price: "",
  billed: false,
});
/** 0.14 is 14: without the float's own tail. */
export const percent = (rate: number) => String(Number((rate * 100).toFixed(2)));

export const newStart = (form: InvoiceForm, due: string): FormStart => ({
  id: null,
  updatedAt: null,
  client: "",
  clientName: null,
  currency: "USD",
  issued: form.today,
  due,
  from: "",
  to: "",
  tax: percent(form.tax_rate),
  notes: "",
  lines: [emptyLine(1)],
});

export const changeStart = (r: InvoiceToEdit): FormStart => ({
  id: r.id,
  updatedAt: r.updated_at,
  client: r.client.id,
  clientName: r.client.name,
  currency: r.currency,
  issued: r.issue_date,
  due: r.due_date ?? r.issue_date,
  from: r.period_from ?? "",
  to: r.period_to ?? "",
  tax: percent(r.tax_rate),
  notes: r.notes ?? "",
  lines: r.lines.map((l, i) => ({
    key: i + 1,
    id: l.id,
    description: l.description,
    descriptionAr: l.description_ar ?? "",
    kind: l.kind,
    quantity: String(l.quantity),
    price: String(l.unit_price),
    billed: l.ref !== null,
  })),
});
