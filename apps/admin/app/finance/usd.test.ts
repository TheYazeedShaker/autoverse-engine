import { describe, expect, it } from "vitest";
import type { ClientRow } from "../clients/read";
import { monthWords } from "./model";
import { profitOf } from "./profit";
import type { CostRow, InvoiceRow, RevenueRow } from "./read";
import { at, inUsd, plainSay, rateLine, rateNotes, rateOf, revenueInUsd, usdSay } from "./usd";
import { profitCopy } from "./usd-copy";

const spaced = (text: string | null | undefined) => text?.replaceAll("\u00a0", " ");
const [SEP, OCT, NOV, DEC] = ["2026-09-01", "2026-10-01", "2026-11-01", "2026-12-01"] as const;
const MONTHS = [DEC, NOV, OCT, SEP];
const RATES = [
  { month: NOV, usd_to_egp: 50, note: null },
  { month: OCT, usd_to_egp: 40, note: null },
];
const egp = (EGP: number) => ({ USD: 0, EGP });

describe("a month's rate", () => {
  it("is its own, else the newest before it, never a later one", () => {
    expect(rateOf(RATES, OCT)?.usd_to_egp).toBe(40);
    expect(rateOf(RATES, DEC)?.month).toBe(NOV);
    expect(rateOf(RATES, SEP)).toBeNull();
  });
  it("is said on the page, with the month it is from", () => {
    expect(rateLine(RATES, NOV)).toContain(
      "This month's pounds are counted at 50 to the dollar, the rate typed for Nov 2026.",
    );
    expect(rateLine(RATES, DEC)).toContain(
      "the rate of Nov 2026, because none is typed for Dec 2026",
    );
    expect(rateLine(RATES, SEP)).toContain(
      `No exchange rate is typed for ${monthWords(SEP)} or before it`,
    );
    expect(rateLine(null, DEC)).toContain("couldn't be loaded");
  });
});

describe("a total in dollars", () => {
  it("counts each month at its own rate, and rounds once", () => {
    expect(
      inUsd(
        [
          [NOV, egp(50)],
          [OCT, egp(40)],
          [NOV, { USD: 0.1, EGP: 0 }],
        ],
        RATES,
      ).total,
    ).toBe(2.1);
    // Three thirds of a cent are one cent; rounded one by one they would be none.
    const third = [{ month: DEC, usd_to_egp: 30, note: null }];
    expect(
      inUsd(
        [
          [DEC, egp(0.1)],
          [DEC, egp(0.1)],
          [DEC, egp(0.1)],
        ],
        third,
      ).total,
    ).toBe(0.01);
  });
  it("needs no rate when there are no pounds", () => {
    expect(inUsd(at(SEP, { USD: 7, EGP: 0 }), []).total).toBe(7);
  });
  it("is never guessed: without a rate the two currencies stay beside each other", () => {
    expect(inUsd(at(SEP, { USD: 7, EGP: 50 }), RATES).total).toBeNull();
    expect(spaced(usdSay(RATES).exact(at(SEP, { USD: 7, EGP: 50 })))).toBe("$7 + EGP 50");
    expect(usdSay(RATES).madeOf(at(SEP, egp(50)))).toBeNull();
  });
  it("says what it was made of, and switched off nothing is converted", () => {
    const both = at(DEC, { USD: 7, EGP: 50 });
    expect(usdSay(RATES).figure(both)).toBe("$8");
    expect(spaced(usdSay(RATES).madeOf(both))).toBe("In dollars and pounds: $7 + EGP 50.");
    expect(spaced(plainSay.figure(both))).toBe("$7\nEGP 50");
  });
});

it("less than a dollar is said with its cents, and half a cent goes one way", () => {
  expect(usdSay(RATES).figure(at(NOV, egp(20)))).toBe("$0.40");
  expect(usdSay(RATES).about(at(NOV, { USD: 0, EGP: 0 }))).toBe("$0");
  expect(inUsd(at(NOV, egp(1.25)), RATES).total).toBe(0.03);
  expect(inUsd(at(NOV, egp(-1.25)), RATES).total).toBe(-0.03);
});

describe("the invoiced months in dollars", () => {
  const row = (month: string, currency: "USD" | "EGP", amount: number): RevenueRow => ({
    month,
    currency,
    kind: "plan",
    amount,
  });
  it("are one set of bars, a total and the months whose rate isn't their own", () => {
    const made = revenueInUsd([row(DEC, "EGP", 500), row(NOV, "USD", 20)], MONTHS, RATES);
    expect(made.rows.map((r) => [r.name, r.figure, r.bar])).toEqual([
      ["Dec 2026, so far", "$10", 50],
      ["Nov 2026", "$20", 100],
    ]);
    expect(made.total).toBe("$30");
    expect(made.kinds).toEqual([{ kind: "plan", words: "$30" }]);
    expect(made.notes).toEqual([
      expect.stringContaining("No rate is typed for Dec 2026, so the newest"),
    ]);
  });
  it("say which month has no rate at all, and leave its bar empty", () => {
    const made = revenueInUsd([row(SEP, "EGP", 500), row(NOV, "USD", 20)], MONTHS, RATES);
    expect(made.whole).toBe(false);
    expect(spaced(made.total)).toBe("$20 + EGP 500");
    expect(made.notes).toEqual([
      expect.stringContaining(`No rate is typed for ${monthWords(SEP)}, or earlier`),
    ]);
    expect(revenueInUsd([], MONTHS, RATES).rows).toEqual([]);
  });
  it("name every month in one note", () => {
    expect(
      rateNotes(
        [
          [SEP, egp(1)],
          [DEC, egp(1)],
          ["2026-08-01", egp(1)],
        ],
        RATES,
      ),
    ).toEqual([
      expect.stringContaining("Dec 2026"),
      expect.stringContaining(`Aug 2026 and ${monthWords(SEP)}`),
    ]);
  });
});

describe("profit by client", () => {
  const client = (org_id: string, kind: ClientRow["kind"] = "client") =>
    ({ org_id, kind, name: `Client ${org_id}` }) as ClientRow;
  const clients = [client("a"), client("b"), client("c"), client("us", "internal")];
  const invoice = (
    org_id: string,
    issue_date: string,
    subtotal: number,
    more = {},
  ): InvoiceRow => ({
    id: `${org_id}${issue_date}`,
    number: "N",
    org_id,
    org_name: `Invoiced ${org_id}`,
    currency: "USD",
    status: "sent",
    issue_date,
    due_date: null,
    subtotal,
    total: subtotal * 1.14,
    outstanding: 0,
    auto_drafted: false,
    total_count: 1,
    ...more,
  });
  let id = 0;
  const cost = (
    org_id: string | null,
    month: string,
    amount: number,
    category: CostRow["category"] = "ai_providers",
    currency: CostRow["currency"] = "USD",
  ): CostRow => ({
    id: (id += 1),
    month,
    category,
    amount,
    currency,
    source: "auto",
    org_id,
    note: null,
    recurring: false,
    updated_at: "",
  });
  const make = (
    rows: InvoiceRow[],
    costs: CostRow[],
    all = rows.length,
    rates: Parameters<typeof rateOf>[0] = RATES,
  ) =>
    profitOf({
      invoices: { rows, all },
      costs,
      clients,
      rates,
      today: "2026-12-20",
      months: MONTHS,
      where: { origin: null, editor: false, clients: true },
    });
  const figures = (p: ReturnType<typeof make>) =>
    Object.fromEntries(p.company.map((c) => [c.key, c.figure]));

  it("is what was invoiced before tax less the client's own costs, in both currencies", () => {
    const p = make(
      [
        invoice("a", "2026-11-13", 100),
        invoice("b", "2026-11-30", 5000, { currency: "EGP", status: "paid" }),
        // Not money yet, not money at all, and too old.
        invoice("a", "2026-12-01", 999, { status: "draft" }),
        invoice("a", "2026-12-01", 999, { status: "void" }),
        invoice("a", "2026-08-31", 999),
        // Dated after today, as an invoice may be: it counts from its day on.
        invoice("a", "2026-12-21", 999),
      ],
      [cost("a", NOV, 25), cost("b", NOV, 500, "production", "EGP"), cost("a", "2026-08-01", 999)],
    );
    expect(p.lines.map((l) => [l.client, l.invoiced, l.costs, l.profit, l.margin])).toEqual([
      ["Client b", "$100", "$10", "$90", "90% of invoiced"],
      ["Client a", "$100", "$25", "$75", "75% of invoiced"],
    ]);
    expect(p.lines[0]?.href).toBe("/clients?client=b");
  });

  it("keeps shared costs and our own use off every client, and takes them off the company", () => {
    const p = make(
      [invoice("a", "2026-11-13", 100), invoice("us", "2026-11-13", 40)],
      [
        cost("a", NOV, 25),
        cost(null, NOV, 30, "aws"),
        cost(null, DEC, 500, "salaries", "EGP"),
        cost("us", NOV, 7.5),
      ],
    );
    expect(p.lines.map((l) => [l.id, l.profit])).toEqual([["a", "$75"]]);
    expect(figures(p)).toEqual({ clients: "$75", shared: "-$40", ours: "-$7.50", left: "$27.50" });
    expect(p.shared.map((s) => [s.key, s.figure])).toEqual([
      ["aws", "$30"],
      ["salaries", "$10"],
    ]);
    expect(p.notes[0]).toBe(profitCopy.notes.shared);
    expect(p.notes).toContain(profitCopy.notes.someSalaries(1, 4));
    expect(p.notes).toContain(profitCopy.notes.toOurselves("$40"));
  });

  it("never calls a cost nobody recorded 0", () => {
    const p = make([invoice("a", "2026-11-13", 100)], []);
    expect(p.lines[0]).toMatchObject({
      costs: "None recorded",
      profit: "Up to $100",
      margin: null,
    });
    expect(figures(p)).toMatchObject({ shared: "None recorded" });
    expect(p.notes).toContain(profitCopy.notes.noCosts);
  });

  it("is the most it can be for the company when one client's costs are unknown", () => {
    const p = make(
      [invoice("a", "2026-11-13", 100), invoice("b", "2026-11-13", 100)],
      [cost("a", NOV, 67.7), cost(null, NOV, 30, "aws")],
    );
    expect(p.lines.map((l) => [l.profit, l.margin])).toEqual([
      ["Up to $100", null],
      ["$32.30", "32.3% of invoiced"],
    ]);
    expect(figures(p)).toMatchObject({ clients: "Up to $132.30", left: "Up to $102.30" });
    expect(p.notes).toContain(profitCopy.notes.someUnknown);
  });

  it("tells rates that couldn't be read from rates nobody typed", () => {
    const p = make(
      [invoice("a", "2026-11-13", 100, { currency: "EGP" })],
      [cost("a", NOV, 1)],
      1,
      null,
    );
    expect(p.lines[0]?.profit).toBe("Couldn't be loaded");
    expect(p.notes.at(-1)).toContain("couldn't be loaded");
    expect(p.notes.join()).not.toContain("typed");
  });

  it("says when the costs were cut short", () => {
    const p = make(
      [],
      Array.from({ length: 1000 }, () => cost(null, NOV, 1, "aws")),
    );
    expect(p.notes).toContain(profitCopy.notes.oldCosts("1,000"));
  });

  it("a client that only cost us money is below 0, without a margin", () => {
    const p = make([], [cost("c", DEC, 7.1)]);
    expect(p.lines[0]).toMatchObject({
      invoiced: "$0",
      costs: "$7.10",
      profit: "-$7.10",
      margin: null,
    });
    expect(p.notes).toContain(profitCopy.notes.noSalaries);
  });

  it("says when pounds have no rate, when costs start late and when invoices are missing", () => {
    const p = make(
      [invoice("a", "2026-10-13", 100), invoice("b", "2026-09-13", 100, { currency: "EGP" })],
      [cost("a", NOV, 1), cost("b", NOV, 1)],
      1300,
    );
    expect(p.lines.find((l) => l.id === "b")).toMatchObject({ profit: "No rate", margin: null });
    expect(p.lines.at(-1)?.id).toBe("b");
    expect(figures(p)).toMatchObject({ clients: "No rate", left: "No rate" });
    expect(p.notes).toEqual([
      profitCopy.notes.shared,
      profitCopy.notes.costsFrom("Nov 2026"),
      profitCopy.notes.noSalaries,
      profitCopy.notes.oldInvoices("2"),
      expect.stringContaining(`No rate is typed for ${monthWords(SEP)}, or earlier`),
    ]);
  });

  it("names a client that isn't on the list from its invoice, without a link", () => {
    const p = make([invoice("gone", "2026-11-13", 100)], [cost("x", NOV, 1)]);
    expect(p.lines.map((l) => [l.client, l.href])).toEqual([
      ["Invoiced gone", null],
      ["A client", null],
    ]);
  });
});
