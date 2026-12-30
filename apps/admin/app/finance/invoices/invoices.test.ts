// Changing invoices: the requests are admin-mutate's own, the sums are the database's, the buttons follow the state,
// and what the configurator server answers is read by its code.
import { afterEach, describe, expect, it, vi } from "vitest";
import { prepare, type ActionName } from "../../../../../services/admin-mutate/registry";
import {
  INVOICE_LENGTHS,
  INVOICE_LINE_KINDS,
  INVOICE_LINES_MAX,
  INVOICE_PRICE_MAX,
  INVOICE_QUANTITY_MAX,
  PAYMENT_METHODS,
} from "../../../../../packages/engine-core/src/database.invoices-edit.types";
import type { InvoiceToEdit } from "../read";
import { DraftInput, InvoiceRequest, SendInput } from "./contract";
import { addDays, KINDS, MAX, METHODS, readSigned, sumsOf } from "./limits";
import { runMoney, sendClaimed } from "./server";
import { changeStart, invoiceActions, percent } from "./view";

vi.mock("server-only", () => ({}));

const ID = "00000000-0000-4000-8000-000000000001";
const SEEN = "2026-12-30T01:02:03.456789+00:00";
const DRAFT = {
  id: null,
  organisation_id: ID,
  currency: "USD",
  issue_date: "2026-12-30",
  due_date: "2027-01-13",
  period_from: null,
  period_to: null,
  tax_rate: 0.14,
  notes: null,
  lines: [
    {
      id: 7,
      description: "a",
      description_ar: null,
      kind: "plan",
      quantity: 1.5,
      unit_price: -2.5,
    },
  ],
  expected_updated_at: null,
};

it("asks only for what admin-mutate takes, with its limits", () => {
  expect([KINDS, METHODS]).toEqual([INVOICE_LINE_KINDS, PAYMENT_METHODS]);
  expect(MAX).toEqual({
    ...INVOICE_LENGTHS,
    lines: INVOICE_LINES_MAX,
    quantity: INVOICE_QUANTITY_MAX,
    price: INVOICE_PRICE_MAX,
  });
  const takes = (action: ActionName, input: unknown) =>
    expect(prepare(action, input, "input").ok, action).toBe(true);
  expect(DraftInput.safeParse(DRAFT).success).toBe(true);
  takes("save_invoice", DRAFT);
  const send = {
    id: ID,
    typed_number: "NM-2026-0001",
    send_to: "x@y.test",
    expected_updated_at: SEEN,
  };
  expect(SendInput.safeParse(send).success).toBe(true);
  takes("send_invoice", send);
  takes("ask_money_run", {});
  for (const r of [
    {
      action: "void_invoice",
      input: { id: ID, typed_number: null, reason: "x", expected_updated_at: SEEN },
    },
    {
      action: "record_payment",
      input: {
        invoice_id: ID,
        amount: 19.99,
        paid_on: "2026-12-30",
        method: "cash",
        reference: null,
        note: null,
        expected_updated_at: SEEN,
      },
    },
    { action: "void_payment", input: { id: 7, reason: "x", expected_updated_at: SEEN } },
    { action: "settle_invoice_send", input: { send_id: ID, arrived: true } },
  ] as const) {
    expect(InvoiceRequest.safeParse(r).success, r.action).toBe(true);
    takes(r.action, r.input);
  }
  for (const wrong of [
    { tax_rate: 14 },
    { lines: [] },
    { lines: [{ ...DRAFT.lines[0], ref: "x" }] },
  ])
    expect(DraftInput.safeParse({ ...DRAFT, ...wrong }).success).toBe(false);
});

describe("the sums", () => {
  it("are the database's: each line in cents, halves away from zero, then the tax", () => {
    // supabase/tests/0080 has the same lines: 100.50 and -15.015, 14%.
    expect(
      sumsOf(
        [
          { quantity: 2, unit_price: 50.25 },
          { quantity: 1.5, unit_price: -10.01 },
        ],
        0.14,
      ),
    ).toEqual({ lines: [100.5, -15.02], subtotal: 85.48, tax: 11.97, total: 97.45 });
    expect(sumsOf([{ quantity: 1.005, unit_price: 1 }], 0).lines).toEqual([1.01]);
    expect(sumsOf([{ quantity: 100_000, unit_price: 100_000_000 }], 0).total).toBe(1e13);
  });
  it("read a number strictly", () => {
    expect(["-1,234.50", " 2.5 ", "0"].map((t) => readSigned(t, 2))).toEqual([-1234.5, 2.5, 0]);
    for (const bad of ["", "1.005", "1e3", "--1", "abc", "1.", "99,50", "1,5", "12,34,567"])
      expect(readSigned(bad, 2)).toBe(null);
    expect(percent(0.14)).toBe("14");
    expect(percent(0.055)).toBe("5.5");
    expect(addDays("2026-12-30", 14)).toBe("2027-01-13");
  });
});

const INVOICE: InvoiceToEdit = {
  id: ID,
  number: "NM-2026-0001",
  currency: "USD",
  status: "draft",
  issue_date: "2026-12-30",
  due_date: "2027-01-13",
  period_from: "2026-12-30",
  period_to: "2027-01-29",
  subtotal: 10,
  tax_rate: 0.14,
  tax: 1.4,
  total: 11.4,
  paid: 0,
  outstanding: 11.4,
  notes: null,
  auto_drafted: true,
  void_reason: null,
  updated_at: SEEN,
  send: null,
  client: { id: ID, name: "Fixture", billing_email: "x@y.test" },
  lines: [
    {
      id: 7,
      description: "a",
      description_ar: null,
      kind: "plan",
      quantity: 1,
      unit_price: 10,
      amount: 10,
      ref: "item:7",
    },
  ],
  payments: [],
};
const NOW = Date.parse("2026-12-30T12:00:00Z");
const of = (more: Partial<InvoiceToEdit>) =>
  invoiceActions({ ...INVOICE, ...more }, { missing: [] }, "2026-12-30", NOW);

describe("the buttons", () => {
  it("follow the invoice's state", () => {
    expect(of({}).may).toEqual({ change: true, send: true, pay: false, void: true });
    expect(of({})).toMatchObject({ billed: true, billedToday: true });
    expect(of({ status: "overdue" }).may).toEqual({
      change: false,
      send: false,
      pay: true,
      void: true,
    });
    expect(of({ status: "partly_paid", paid: 1, outstanding: 10.4 }).may).toMatchObject({
      pay: true,
      void: false,
    });
    for (const status of ["paid", "void"] as const)
      expect(of({ status, paid: status === "paid" ? 11.4 : 0, outstanding: 0 }).may).toEqual({
        change: false,
        send: false,
        pay: false,
        void: false,
      });
  });
  it("say how its email stands, and don't void it while nobody knows", () => {
    const send = (state: NonNullable<InvoiceToEdit["send"]>["state"], minutes: number) =>
      of({
        status: "sent",
        send: {
          id: ID,
          state,
          sent_to: "x@y.test",
          asked_at: new Date(NOW - minutes * 60_000).toISOString(),
          asked_by: null,
          finished_at: null,
        },
      });
    expect(send("taken", 1).email?.state).toBe("moving");
    expect(send("taken", 3).email?.state).toBe("unknown");
    expect(send("asked", 0).email?.state).toBe("asked");
    expect(send("unknown", 0).may.void).toBe(false);
    for (const state of ["sent", "failed"] as const) expect(send(state, 0).email).toBe(null);
  });
  it("a changed draft starts from what it has, and keeps each line's number", () => {
    expect(changeStart(INVOICE)).toMatchObject({
      tax: "14",
      lines: [{ id: 7, quantity: "1", price: "10", billed: true }],
    });
  });
});

describe("the configurator server's answers", () => {
  afterEach(() => vi.unstubAllGlobals());
  const source = { origin: "https://c.test", secret: "s".repeat(24) };
  const log = vi.fn();
  const answers = (status: number, body: unknown) => {
    const ask = vi.fn(() => Promise.resolve(Response.json(body, { status })));
    vi.stubGlobal("fetch", ask);
    return ask;
  };
  it("a sending is given back only for a code that says it wasn't taken", async () => {
    for (const [status, body, want] of [
      [200, { ok: true, outcome: "sent" }, "sent"],
      [200, { ok: true, outcome: "sent", recorded: false }, "sent"],
      [200, { ok: true, outcome: "failed", code: "refused" }, "failed"],
      [200, { ok: true, outcome: "unknown" }, "unknown"],
      [200, { ok: true }, "unknown"],
      [503, { error: "off" }, "not_started"],
      [503, { error: "no_email" }, "no_email"],
      [429, { error: "busy" }, "not_started"],
      // The same status, and it may have been taken.
      [503, { error: "cant_claim" }, "unknown"],
      [409, { error: "not_claimed" }, "unknown"],
      [500, { error: "failed" }, "unknown"],
      [404, {}, "unknown"],
    ] as const) {
      const ask = answers(status, body);
      expect(await sendClaimed(source, ID, log), JSON.stringify(body)).toEqual({
        outcome: want,
        recorded: !("recorded" in body),
      });
      expect(ask).toHaveBeenCalledTimes(1);
    }
    vi.stubGlobal("fetch", () => Promise.reject(new Error("lost")));
    expect((await sendClaimed(source, ID, log)).outcome).toBe("unknown");
    expect(JSON.stringify(log.mock.calls)).not.toContain(ID);
  });
  it("the money work says what it did, or that it may still run", async () => {
    answers(200, {
      ok: true,
      drafted: 2,
      overdue: 0,
      past_due: 0,
      cost_rows: 3,
      failed: ["costs"],
    });
    expect(await runMoney(source, log)).toEqual({
      kind: "ran",
      drafted: 2,
      overdue: 0,
      failed: true,
    });
    for (const [status, error, kind] of [
      [409, "running", "running"],
      [503, "off", "off"],
      [500, "failed", "no_answer"],
    ] as const) {
      answers(status, { error });
      expect((await runMoney(source, log)).kind).toBe(kind);
    }
  });
});
