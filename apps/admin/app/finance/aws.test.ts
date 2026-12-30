import { describe, expect, it } from "vitest";
import { awsWords, type AwsBudget } from "./aws-words";

const TODAY = "2026-12-30";
const of = (
  budget: Partial<NonNullable<AwsBudget["budget"]>> | null,
  more: Partial<AwsBudget> = {},
) =>
  awsWords(
    {
      at: "2026-12-29T08:00:00.000Z",
      budget: budget && { currency: "USD", amount: 200, spent: 150, forecast: 190, ...budget },
      month: { currency: "USD", total: 149.2 },
      ...more,
    },
    TODAY,
  );

describe("Amazon against its budget", () => {
  it("says what is spent of it, and how old that is", () => {
    expect(of({})).toEqual({
      figure: "$150",
      of: "of $200 spent in Dec 2026",
      share: 75,
      warning: null,
      past: false,
      note: "Amazon expects $190 by the end of the month. As Amazon had it on 29 Dec 2026.",
    });
  });

  it("warns when it is past it, or will be", () => {
    expect(of({ spent: 210.5 })).toMatchObject({
      past: true,
      warning: /^\$10\.50 past the budget/,
    });
    expect(of({ forecast: 233.4 })).toMatchObject({ past: false, warning: /expects \$233\.40/ });
  });

  it("warns of nothing from another month, and says it is old", () => {
    const old = of({ spent: 500 }, { at: "2026-11-30T08:00:00Z" });
    expect(old).toMatchObject({ warning: null, past: true });
    expect(old.of).toBe("of $200 spent in Nov 2026");
    expect(old.note).toMatch(/^Not read this month yet/);
  });

  it("does without a budget, a figure or an answer", () => {
    expect(of(null)).toMatchObject({
      figure: "$149.20",
      share: null,
      note: expect.stringMatching(/^No budget is set/),
    });
    expect(of(null, { month: null })).toMatchObject({
      figure: null,
      note: expect.stringMatching(/^Amazon gave no/),
    });
    expect(awsWords(null, TODAY)).toMatchObject({
      figure: null,
      note: expect.stringMatching(/^Not read yet/),
    });
  });
});
