import { describe, expect, it } from "vitest";
import type { NgenClient } from "../../app/analytics/ngen/figures";
import type { ClientRow } from "../../app/clients/read";
import type { InvoiceRow } from "../../app/finance/read";
import { aheadOf, clientLines } from "./ahead";

const TODAY = "2026-12-30";
const client = (org_id: string, over: Partial<ClientRow> = {}): ClientRow => ({
  org_id,
  name: `Client ${org_id}`,
  kind: "client",
  status: "active",
  brand_ids: [],
  plan_id: "p",
  plan_name: "Growth",
  subscription_status: "active",
  contract_currency: null,
  billing_cycle: "monthly",
  renews_on: null,
  ends_on: null,
  trial_ends_on: null,
  monthly_value: null,
  money_withheld: true,
  ...over,
});
const tokens = (id: string, used: number, left: number, over: Partial<NgenClient> = {}) =>
  ({
    id,
    name: `Client ${id}`,
    internal: false,
    status: "active",
    ends: null,
    week: 0,
    used,
    left,
    period_to: null,
    ...over,
  }) satisfies NgenClient;
const invoice = (id: string, over: Partial<InvoiceRow>): InvoiceRow => ({
  id,
  number: `FX-${id}`,
  org_id: "a",
  org_name: "Client a",
  currency: "USD",
  status: "sent",
  issue_date: "2026-12-01",
  due_date: "2027-01-10",
  subtotal: 10,
  total: 10,
  outstanding: 10,
  auto_drafted: false,
  total_count: 1,
  ...over,
});

describe("the clients", () => {
  it("are the ones with a contract or a trial, the least tokens left first", () => {
    const { lines, active, trial, more } = clientLines(
      [
        client("a"),
        client("b"),
        client("c", { subscription_status: "trial" }),
        client("d", { subscription_status: "ended" }),
        client("e", { kind: "internal" }),
      ],
      [tokens("a", 10, 90), tokens("c", 60, 40)],
    );
    expect(lines.map((l) => [l.row.org_id, l.tokens?.left ?? null])).toEqual([
      ["c", 40],
      ["a", 90],
      ["b", null],
    ]);
    expect([active, trial, more]).toEqual([2, 1, 0]);
  });
});

describe("coming up", () => {
  const ahead = (from: Partial<Parameters<typeof aheadOf>[0]>) =>
    aheadOf({ today: TODAY, clients: null, ngen: null, invoices: null, ...from });
  it("has each date of the next 60 days, soonest first, then the trials nobody has ended", () => {
    const { lines } = ahead({
      clients: [
        client("a", { renews_on: "2027-01-20" }),
        client("b", { subscription_status: "trial" }),
        client("c", { subscription_status: "trial", trial_ends_on: "2027-01-02" }),
        client("d", { renews_on: "2027-01-20", ends_on: "2027-02-01" }),
        client("past", { renews_on: "2026-12-29" }),
        client("far", { renews_on: "2027-03-01" }),
      ],
      ngen: [
        tokens("a", 0, 5000, { period_to: "2027-01-12" }),
        tokens("x", 0, 5, { period_to: "2027-01-01" }),
      ],
      invoices: [
        invoice("1", {}),
        invoice("2", { status: "draft" }),
        invoice("3", { due_date: "2026-12-01" }),
        invoice("4", { outstanding: 0, status: "paid" }),
      ],
    });
    expect(lines.map((l) => [l.kind, l.day, l.name])).toEqual([
      ["trialEnds", "2027-01-02", "Client c"],
      ["invoice", "2027-01-10", "Client a"],
      ["tokens", "2027-01-13", "Client a"],
      ["renews", "2027-01-20", "Client a"],
      ["contractEnds", "2027-02-01", "Client d"],
      ["openTrial", null, "Client b"],
    ]);
  });
  it("is empty when nothing was read, and says how many it left out", () => {
    expect(ahead({})).toEqual({ lines: [], more: 0 });
    const many = Array.from({ length: 8 }, (_, i) => client(`${i}`, { renews_on: "2027-01-05" }));
    expect(ahead({ clients: many }).more).toBe(2);
  });
});
