// The Finance page's changes: the requests are admin-mutate's own, a number is read strictly, and a fixed cost
// that would come back says so.
import { expect, it } from "vitest";
import { prepare, type ActionName } from "../../../../../services/admin-mutate/registry";
import { TYPED_COST_CATEGORIES } from "../../../../../packages/engine-core/src/database.costs.types";
import type { CostRow } from "../read";
import { CostRequest } from "./contract";
import { readNumber, TYPED } from "./limits";
import { rateLines, typedCosts } from "./view";

const SEEN = "2026-12-30T01:02:03.456789+00:00";
const COST = {
  id: null,
  month: "2026-12-01",
  category: "other",
  amount: 19.99,
  currency: "USD",
  organisation_id: null,
  note: null,
  recurring: true,
  expected_updated_at: null,
};

it("asks only for what admin-mutate takes", () => {
  expect(TYPED).toEqual(TYPED_COST_CATEGORIES);
  for (const r of [
    { action: "save_cost", input: COST },
    { action: "save_cost", input: { ...COST, id: 7, expected_updated_at: SEEN } },
    { action: "remove_cost", input: { id: 7, expected_updated_at: SEEN } },
    {
      action: "set_fx_rate",
      input: { month: "2026-12-01", usd_to_egp: 50.123456, note: "x", expected_usd_to_egp: null },
    },
  ]) {
    expect(CostRequest.safeParse(r).success, r.action).toBe(true);
    expect(prepare(r.action as ActionName, r.input, "input").ok, r.action).toBe(true);
  }
  for (const wrong of [
    { category: "aws" },
    { amount: 1.005 },
    { amount: -1 },
    { month: "2026-12-02" },
  ])
    expect(
      CostRequest.safeParse({ action: "save_cost", input: { ...COST, ...wrong } }).success,
    ).toBe(false);
});

it("reads an amount as it is written, and nothing that could mean something else", () => {
  expect(["1,234.50", " 7 ", "0.1", "0"].map((t) => readNumber(t, 2))).toEqual([1234.5, 7, 0.1, 0]);
  for (const text of ["", "1.234", "-1", "1e3", "99,50", "1,5", "12 000", "USD 5", ".5", "٥"])
    expect(readNumber(text, 2), text).toBeNull();
});

const MONTHS = ["2026-12-01", "2026-11-01"];
const row = (id: number, month: string, over: Partial<CostRow> = {}): CostRow => ({
  id,
  month,
  category: "railway",
  amount: 27.7,
  currency: "USD",
  source: "manual",
  org_id: null,
  note: null,
  recurring: true,
  updated_at: SEEN,
  ...over,
});
const back = (rows: CostRow[]) => typedCosts(rows, MONTHS, [])[0]?.lines[0]?.comesBack;

it("a fixed cost comes back when last month repeats it, and only then", () => {
  const [now, before] = MONTHS as [string, string];
  expect(back([row(1, now), row(2, before)])).toBe(true);
  expect(back([row(1, now), row(2, before, { recurring: false })])).toBe(false);
  expect(back([row(1, now), row(2, before, { category: "other" })])).toBe(false);
  // Another of the same this month: the server then leaves the month alone.
  expect(back([row(1, now), row(3, now), row(2, before)])).toBe(false);
  expect(typedCosts([row(1, now), row(2, before)], MONTHS, [])[1]?.lines[0]?.comesBack).toBe(false);
  // What is read is never offered.
  expect(
    typedCosts([row(1, now, { category: "aws", source: "auto" })], MONTHS, [])[0]?.lines,
  ).toEqual([]);
});

it("every month has a line for its rate, with one or without", () => {
  expect(
    rateLines([{ month: "2026-11-01", usd_to_egp: 50.25, note: null }], MONTHS).map((r) => r.rate),
  ).toEqual([null, 50.25]);
});

it("writes each amount as it is, in its own currency", () => {
  const [month] = MONTHS as [string];
  const lines = typedCosts(
    [
      row(1, month),
      row(2, month, { amount: 1234.5, currency: "EGP" }),
      row(3, month, { amount: 0, currency: "EGP" }),
    ],
    MONTHS,
    [],
  )[0]!.lines;
  expect(lines.map((l) => l.words)).toEqual(["$27.70", "EGP\u00a01,234.50", "EGP\u00a00"]);
});
