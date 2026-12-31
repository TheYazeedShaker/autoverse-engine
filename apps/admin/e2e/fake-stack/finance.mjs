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
  number: `NM-2026-${String(n).padStart(4, "0")}`,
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
const raise = (status, code, message) => ({
  status,
  body: { code, message, details: null, hint: null },
});

/** What a write changed, whole, newest first; null until one does. Kept until reset. */
let kept = null;
let asked = 0;
const invoices = () =>
  kept?.map(({ lines: _l, payments: _p, client, updated_at: _u, send: _s, notes: _n, ...r }) => ({
    ...r,
    org_id: client.id,
    org_name: client.name,
    total_count: kept.length,
  })) ?? firstInvoices();
/** Newest first. */
const firstInvoices = () => {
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
  if (kept) {
    const { send: _send, updated_at: _at, ...one } = kept.find((i) => i.id === p_id) ?? {};
    return one.id ? one : null;
  }
  return firstOne(p_id);
};
const firstOne = (p_id) => {
  const row = firstInvoices().find((i) => i.id === p_id);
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
    client: {
      id: org_id,
      name: org_name,
      name_ar: null,
      country: null,
      billing_email: r.currency === "USD" ? "bills@example.test" : null,
    },
    lines: [
      line(1, "The plan, one month", "plan", 1, r.total - 77.7, {
        description_ar: "الباقة، شهر واحد",
      }),
      line(
        2,
        "Extra configurators",
        "configurator",
        3,
        25.9,
        r.auto_drafted ? { ref: "item:7" } : {},
      ),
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
const typedAndRead = () =>
  [
    cost(0, "aws", 77.7, "auto"),
    { ...cost(0, "railway", 27.7), recurring: true, note: "The servers" },
    cost(0, "anthropic", 7.77, "auto"),
    cost(0, "ai_providers", 16.17, "auto"),
    cost(0, "salaries", 7770, "manual", "EGP"),
    cost(1, "aws", 87.7, "auto"),
    { ...cost(1, "railway", 27.7), recurring: true },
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

const RATES = () => [
  { month: month(1), usd_to_egp: 50.25, note: "Bank", updated_at: "2026-12-01T10:00:00+00:00" },
];
let [costRows, rateRows] = [null, null];
const costs = () => costRows ?? typedAndRead();
const rates = () => rateRows ?? RATES();
export const resetFinance = () => {
  [costRows, rateRows, kept, asked] = [null, null, null, 0];
  Object.assign(server, { send: "sent", run: "ok" });
};

const FIRST = () => raise(409, "PT409", "somebody else changed this first: look at it again");
/**
 * Typed costs and rates as supabase/migrations/20261231280000_costs.sql writes them (supabase/tests/0068 proves
 * the real one): a figure that is read stays, and nobody else's change is saved over. Kept until reset.
 */
const WRITES = {
  admin_save_cost: (a) => {
    const was = costs().find((c) => c.id === a.p_id);
    if (a.p_id !== null && !was) return raise(404, "PT404", "no such cost");
    if (was?.source === "auto") return raise(409, "PT409", "this figure is read automatically");
    if (was && was.updated_at !== a.p_expected_updated_at) return FIRST();
    const now = {
      id: was?.id ?? Math.max(...costs().map((c) => c.id)) + 1,
      month: a.p_month,
      category: a.p_category,
      amount: a.p_amount,
      currency: a.p_currency,
      source: "manual",
      org_id: a.p_org_id,
      product_key: null,
      note: a.p_note,
      recurring: a.p_recurring,
      updated_at: new Date().toISOString(),
    };
    costRows = was ? costs().map((c) => (c.id === was.id ? now : c)) : [...costs(), now];
    return { id: now.id, updated_at: now.updated_at, changed: true };
  },
  admin_remove_cost: ({ p_id, p_expected_updated_at }) => {
    const was = costs().find((c) => c.id === p_id);
    if (!was) return raise(404, "PT404", "no such cost");
    if (was.updated_at !== p_expected_updated_at) return FIRST();
    costRows = costs().filter((c) => c.id !== p_id);
    return { id: p_id, removed: true };
  },
  admin_set_fx_rate: ({ p_month, p_usd_to_egp, p_note, p_expected_usd_to_egp }) => {
    const was = rates().find((r) => r.month === p_month);
    if ((was?.usd_to_egp ?? null) !== p_expected_usd_to_egp) return FIRST();
    const now = { month: p_month, usd_to_egp: p_usd_to_egp, note: p_note, updated_at: "" };
    rateRows = [...rates().filter((r) => r.month !== p_month), now];
    return { month: p_month, usd_to_egp: p_usd_to_egp, changed: true };
  },
};
/** Each invoice whole, as a change finds it. */
function all() {
  kept ??= firstInvoices().map((i) => ({
    ...firstOne(i.id),
    updated_at: "2026-12-01T10:00:00.123456+00:00",
    send: null,
  }));
  return kept;
}
const cents = (n) => Math.sign(n) * Math.round(Math.abs(n) * 100 + 1e-7);
const settle = (i) => {
  i.paid = i.payments.filter((p) => !p.voided_at).reduce((a, p) => a + cents(p.amount), 0) / 100;
  i.outstanding = Math.max(0, cents(i.total) - cents(i.paid)) / 100;
  if (i.status !== "void" && i.status !== "draft")
    i.status =
      i.outstanding === 0
        ? "paid"
        : i.paid > 0
          ? "partly_paid"
          : i.due_date < today()
            ? "overdue"
            : "sent";
};
/** The invoice as the screen showed it, then changed; or why not. */
function change(id, seen, act) {
  const i = all().find((x) => x.id === id);
  if (!i) return raise(404, "PT404", "no such invoice");
  if (i.updated_at !== seen) return FIRST();
  const no = act(i);
  if (no) return no;
  settle(i);
  i.updated_at = new Date().toISOString();
  return { id: i.id, number: i.number, updated_at: i.updated_at, status: i.status };
}
const conflict = (message) => raise(409, "PT409", message);
const open = (i) => i.send && ["asked", "taken", "unknown"].includes(i.send.state);
const sendOf = (id) => all().find((i) => i.send?.id === id);
let lineId = 100;

/** Invoices and payments as 20261231400000_invoices_edit.sql writes them (supabase/tests/0080 proves the real one). */
Object.assign(WRITES, {
  admin_save_invoice: (a) => {
    const fill = (i) => {
      const lines = a.p_lines.map((l) => ({
        ...l,
        id: (lineId += 1),
        ref: i.lines.find((was) => was.id === l.id)?.ref ?? null,
        amount: cents(l.quantity * l.unit_price) / 100,
      }));
      const subtotal = lines.reduce((sum, l) => sum + cents(l.amount), 0) / 100;
      const tax = cents(subtotal * a.p_tax_rate) / 100;
      Object.assign(i, {
        currency: a.p_currency,
        issue_date: a.p_issue_date,
        due_date: a.p_due_date,
        period_from: a.p_period_from,
        period_to: a.p_period_to,
        tax_rate: a.p_tax_rate,
        notes: a.p_notes,
        lines,
        subtotal,
        tax,
        total: (cents(subtotal) + cents(tax)) / 100,
      });
    };
    if (a.p_id)
      return change(a.p_id, a.p_expected_updated_at, (i) =>
        i.status === "draft"
          ? fill(i)
          : conflict("only a draft can be changed: void this one and make a new one"),
      );
    const client = Object.keys(CLIENT_IDS).find((k) => CLIENT_IDS[k] === a.p_org_id);
    if (!client) return raise(404, "PT404", "no such client");
    const number = all().length + 1;
    const made = {
      ...firstOne(firstInvoices()[0].id),
      id: `47000000-0000-4000-8000-${String(number).padStart(12, "0")}`,
      number: `NM-2026-${String(number).padStart(4, "0")}`,
      auto_drafted: false,
      status: "draft",
      client: {
        id: a.p_org_id,
        name: NAMES[client],
        name_ar: null,
        country: null,
        billing_email: "bills@example.test",
      },
      lines: [],
      payments: [],
      send: null,
      updated_at: new Date().toISOString(),
    };
    fill(made);
    settle(made);
    kept.unshift(made);
    return { id: made.id, number: made.number, updated_at: made.updated_at, changed: true };
  },
  admin_void_invoice: (a) =>
    change(a.p_id, a.p_expected_updated_at, (i) => {
      if (i.status !== "draft" && a.p_typed_number !== i.number)
        return raise(400, "22023", "the number typed isn't this invoice's");
      if (open(i)) return conflict("say first whether its email arrived");
      if (i.paid > 0) return conflict("a payment is recorded on it: void the payment first");
      Object.assign(i, { status: "void", void_reason: a.p_reason });
    }),
  admin_record_payment: (a) =>
    change(a.p_invoice_id, a.p_expected_updated_at, (i) => {
      if (["draft", "void"].includes(i.status))
        return conflict("a payment is recorded only on an invoice that was sent");
      if (a.p_amount > i.outstanding)
        return conflict("that is more than is still owed on this invoice");
      i.payments.push({
        id: (lineId += 1),
        paid_on: a.p_paid_on,
        amount: a.p_amount,
        currency: i.currency,
        method: a.p_method,
        reference: a.p_reference,
        note: a.p_note,
        voided_at: null,
        void_reason: null,
        recorded_at: new Date().toISOString(),
      });
    }),
  admin_void_payment: (a) => {
    const of = all().find((i) => i.payments.some((p) => p.id === a.p_id));
    if (!of) return raise(404, "PT404", "no such payment");
    return change(of.id, a.p_expected_updated_at, (i) => {
      const p = i.payments.find((x) => x.id === a.p_id);
      if (p.voided_at) return conflict("this payment is void already");
      Object.assign(p, { voided_at: new Date().toISOString(), void_reason: a.p_reason });
    });
  },
  admin_send_invoice: (a) => {
    let send = null;
    const answer = change(a.p_id, a.p_expected_updated_at, (i) => {
      if (i.status !== "draft") return conflict("only a draft can be sent");
      if (a.p_typed_number !== i.number)
        return raise(400, "22023", "the number typed isn't this invoice's");
      if (a.p_send_to !== i.client.billing_email)
        return conflict("the client's billing email isn't the one shown: look at it again");
      asked += 1;
      send = {
        id: `48000000-0000-4000-8000-${String(asked).padStart(12, "0")}`,
        state: "asked",
        sent_to: a.p_send_to,
        asked_at: new Date().toISOString(),
        asked_by: null,
        finished_at: null,
      };
      Object.assign(i, { status: "sent", send });
    });
    return answer.body ? answer : { ...answer, send_id: send.id };
  },
  admin_settle_invoice_send: ({ p_send_id, p_arrived }) => {
    const i = sendOf(p_send_id);
    if (!i) return raise(404, "PT404", "no such sending");
    if (!open(i)) return conflict("this sending is settled already");
    if (i.send.state === "taken")
      return conflict("it may still be on its way: look again in two minutes");
    return change(i.id, i.updated_at, () => {
      i.send.state = p_arrived ? "sent" : "failed";
      if (!p_arrived) i.status = "draft";
    });
  },
  admin_ask_money_run: () => ({ asked_at: new Date().toISOString() }),
});
export const FINANCE_WRITES = Object.keys(WRITES);

/**
 * The configurator server's two addresses (its docs/new-admin.md). send: what becomes of an email: sent, failed,
 * unknown, or a refusal before it takes the claim (no_email, off), or drop: it takes it and never answers.
 */
const server = { send: "sent", run: "ok" };
export const setMoneyServer = (change) => Object.assign(server, change);
/** null: the connection is dropped. */
export function answerMoneyServer(path, args) {
  if (path.endsWith("/money-run"))
    return server.run === "ok"
      ? {
          status: 200,
          body: { ok: true, drafted: 2, overdue: 1, past_due: 0, cost_rows: 3, failed: [] },
        }
      : { status: 409, body: { error: server.run } };
  if (server.send === "no_email" || server.send === "off")
    return { status: 503, body: { error: server.send } };
  const i = sendOf(args.send_id);
  if (i?.send.state !== "asked") return { status: 409, body: { error: "not_claimed" } };
  if (server.send === "drop") {
    i.send.state = "taken";
    return null;
  }
  i.send.state = server.send;
  if (server.send === "failed") i.status = "draft";
  i.updated_at = new Date().toISOString();
  return { status: 200, body: { ok: true, outcome: server.send, code: null, recorded: true } };
}

const editForm = () => ({
  tax_rate: 0.14,
  due_days: 14,
  missing: [],
  today: today(),
  clients: Object.entries(NAMES)
    .map(([key, name]) => ({
      id: CLIENT_IDS[key],
      name,
      currency: key === "late" ? "EGP" : "USD",
      has_email: true,
    }))
    .sort((a, b) => a.name.localeCompare(b.name)),
});
export function writeFinance(name, args, allowed) {
  if (!allowed) return raise(403, "42501", "not allowed");
  const answer = WRITES[name](args);
  // A refusal has a body; an invoice's answer has a status of its own.
  return answer.body ? answer : { status: 200, body: answer };
}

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
  admin_invoice_to_edit: ({ p_id }) => all().find((i) => i.id === p_id) ?? null,
  admin_invoice_form: editForm,
  admin_finance_invoice_totals: totals,
  admin_finance_revenue_by_product: revenue,
  admin_finance_credit_summary: tokens,
  admin_finance_costs: costs,
  admin_finance_exceptions: exceptions,
  admin_finance_fx_rates: rates,
};
export const FINANCE_READS = Object.keys(READS);

const refusal = (status, code) => raise(status, code, "refused");

export function answerFinance(mode, name, args, allowed) {
  if (mode === "missing" || (mode === "no-exceptions" && name === "admin_finance_exceptions"))
    return refusal(404, "PGRST202");
  if (mode === "no-rates" && name === "admin_finance_fx_rates") return refusal(500, "XX000");
  if (!allowed) return refusal(403, "42501");
  if (mode === "down") return refusal(500, "XX000");
  if (name === "admin_invoice" || name === "admin_invoice_to_edit") {
    const one = READS[name](args);
    return one ? { status: 200, body: one } : refusal(404, "PT404");
  }
  return { status: 200, body: mode === "empty" ? [] : READS[name](args) };
}
