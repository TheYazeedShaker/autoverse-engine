// The Finance page's reads (A15's finance functions, and A22's admin_finance_exceptions) as the contract
// fake answers them. The clients are clients.mjs's. Days are counted from today in Cairo. Made-up figures.
import { CLIENT_IDS } from "./clients.mjs";

const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Cairo" }).format(new Date());
const day = (offset) =>
  new Date(Date.parse(`${today()}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
const month = (back) => {
  const [y, m] = today().split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 - back, 1)).toISOString().slice(0, 10);
};
const NAMES = {
  yearly: "Fixture Motors",
  openTrial: "Open Trial Cars",
  trial: "Week Trial Cars",
  late: "Late Cars",
  left: "Gone Cars",
};

const invoice = (n, who, status, issued, due, total, outstanding, more = {}) => ({
  id: `47000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  number: `FX-2026-${String(n).padStart(4, "0")}`,
  org_id: CLIENT_IDS[who],
  org_name: NAMES[who],
  currency: "USD",
  status,
  issue_date: day(issued),
  due_date: due === null ? null : day(due),
  period_from: null,
  period_to: null,
  subtotal: total,
  tax_rate: 0,
  tax: 0,
  total,
  paid: total - outstanding,
  outstanding,
  auto_drafted: false,
  sent_at: null,
  paid_at: null,
  voided_at: null,
  ...more,
});
const EGP = { currency: "EGP" };

/** Newest first. */
const invoices = () => {
  const rows = [
    invoice(9, "yearly", "draft", 0, 14, 1777.5, 1777.5, { auto_drafted: true }),
    invoice(8, "late", "draft", -1, 13, 577.7, 577.7, { ...EGP, auto_drafted: true }),
    invoice(7, "yearly", "sent", -6, 8, 777, 777),
    // Past its due day, and the nightly run hasn't marked it yet.
    invoice(6, "yearly", "sent", -17, -3, 377.7, 377.7),
    invoice(5, "late", "overdue", -40, -26, 577.7, 577.7, EGP),
    invoice(4, "late", "partly_paid", -70, -56, 1155.4, 577.7, EGP),
    invoice(3, "yearly", "paid", -98, -84, 10777, 0),
    invoice(2, "left", "void", -120, -106, 277, 277),
    invoice(1, "left", "paid", -150, -136, 277.7, 0),
  ];
  return rows.map((r) => ({ ...r, total_count: rows.length }));
};

/** One of them, whole: two lines, and a payment for what is paid, after one that was voided. */
const oneInvoice = ({ p_id }) => {
  const row = invoices().find((i) => i.id === p_id);
  if (!row) return null;
  const { org_id, org_name, total_count: _count, ...r } = row;
  const line = (id, description, kind, quantity, unit_price, more = {}) => ({
    id,
    description,
    description_ar: null,
    kind,
    quantity,
    unit_price,
    amount: Math.round(quantity * unit_price * 100) / 100,
    ref: null,
    ...more,
  });
  const payment = (id, amount, more = {}) => ({
    id,
    paid_on: day(-30),
    amount,
    currency: r.currency,
    method: "bank transfer",
    reference: `FX-REF-${id}`,
    note: null,
    voided_at: null,
    void_reason: null,
    recorded_at: "2026-12-01T10:00:00+00:00",
    ...more,
  });
  const paid = r.status === "void" ? 0 : r.paid;
  return {
    ...r,
    paid,
    period_from: month(1),
    period_to: day(0),
    notes: r.status === "partly_paid" ? "The rest comes next month" : null,
    void_reason: r.status === "void" ? "Sent to the wrong client" : null,
    client: { id: org_id, name: org_name, name_ar: null, country: null, billing_email: null },
    lines: [
      line(1, "The plan, one month", "plan", 1, r.total - 77.7, {
        description_ar: "الباقة، شهر واحد",
      }),
      line(2, "Extra configurators", "configurator", 3, 25.9),
    ],
    payments: paid
      ? [
          payment(1, 77, { voided_at: "2026-12-02T10:00:00+00:00", void_reason: "Typed twice" }),
          payment(2, paid),
        ]
      : [],
  };
};

const totals = () =>
  [
    {
      currency: "USD",
      org: "yearly",
      invoiced: 777,
      collected: 0,
      outstanding: 1154.7,
      overdue: 377.7,
    },
    {
      currency: "EGP",
      org: "late",
      invoiced: 0,
      collected: 577.7,
      outstanding: 1155.4,
      overdue: 1155.4,
    },
  ].map(({ org, ...r }) => ({ org_id: CLIENT_IDS[org], ...r, invoices: 1 }));

const line = (back, currency, kind, amount) => ({ month: month(back), currency, kind, amount });
const revenue = () => [
  line(0, "USD", "plan", 777),
  line(1, "USD", "credits", 377.7),
  line(1, "EGP", "plan", 577.7),
  line(2, "EGP", "plan", 577.7),
  line(2, "EGP", "configurator", 577.7),
  line(3, "USD", "plan", 9777),
  line(3, "USD", "production", 1000),
  line(5, "USD", "plan", 277.7),
];

const tokens = () =>
  [
    ["yearly", 8000, 777.77, 0, 1240.5, 12.4, 100],
    ["openTrial", 600, 0, 777, 384, 3.77, 0],
    ["trial", 0, 0, 0, 0, 0, 0],
  ].map(([who, sold_credits, sold_usd, sold_egp, used_credits, cost_usd, expired_credits]) => ({
    org_id: CLIENT_IDS[who],
    sold_credits,
    sold_usd,
    sold_egp,
    used_credits,
    cost_usd,
    expired_credits,
  }));

const cost = (back, category, amount, source = "manual", currency = "USD") => ({
  month: month(back),
  category,
  amount,
  currency,
  source,
});
const costs = () =>
  [
    cost(0, "aws", 77.7, "auto"),
    cost(0, "railway", 27.7),
    cost(0, "anthropic", 7.77, "auto"),
    cost(0, "ai_providers", 16.17, "auto"),
    cost(0, "salaries", 7770, "manual", "EGP"),
    cost(1, "aws", 87.7, "auto"),
    cost(1, "railway", 27.7),
    cost(1, "anthropic", 17.7, "auto"),
    cost(1, "production", 377),
    cost(2, "aws", 97.7, "auto"),
  ].map((c, i) => ({
    id: i + 1,
    org_id: null,
    product_key: null,
    note: null,
    recurring: false,
    updated_at: "2026-12-01T10:00:00+00:00",
    ...c,
  }));

const exceptions = () =>
  [
    ["yearly", "configurator.interior", "Interior view", "flag", true, "Until the launch", 5],
    ["yearly", "studio.seats", "Seats in the Studio", "number", 9, "Paid 777 for it", 41],
  ].map(([who, feature_key, feature_label, feature_kind, value, reason, left]) => ({
    org_id: CLIENT_IDS[who],
    org_name: NAMES[who],
    feature_key,
    feature_label,
    feature_kind,
    value,
    reason,
    expires_on: day(left),
  }));

const READS = {
  admin_invoices: ({ p_limit = 50, p_offset = 0 }) =>
    invoices().slice(p_offset, p_offset + p_limit),
  admin_invoice: oneInvoice,
  admin_finance_invoice_totals: totals,
  admin_finance_revenue_by_product: revenue,
  admin_finance_credit_summary: tokens,
  admin_finance_costs: costs,
  admin_finance_exceptions: exceptions,
};
export const FINANCE_READS = Object.keys(READS);

const refusal = (status, code) => ({
  status,
  body: { code, message: "refused", details: null, hint: null },
});

export function answerFinance(mode, name, args, allowed) {
  if (mode === "missing" || (mode === "no-exceptions" && name === "admin_finance_exceptions"))
    return refusal(404, "PGRST202");
  if (!allowed) return refusal(403, "42501");
  if (mode === "down") return refusal(500, "XX000");
  if (name === "admin_invoice") {
    const one = oneInvoice(args);
    return one ? { status: 200, body: one } : refusal(404, "PT404");
  }
  return { status: 200, body: mode === "empty" ? [] : READS[name](args) };
}
