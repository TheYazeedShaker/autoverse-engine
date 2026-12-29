import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { adminPlans } from "../../e2e/fake-stack/plans.mjs";
import { adminPriceBook } from "../../e2e/fake-stack/price-book.mjs";
import { PlansDocument, readPlans } from "../../lib/commercial/plans-read";
import { PriceBookRows, readPriceBook, type PriceBookRow } from "../prices/read";
import { priceGroups, priceItem } from "../prices/words";
import { featureGroups } from "./words";

const row = (key: string, value: unknown, label = key): PriceBookRow => ({
  key,
  value,
  value_withheld: false,
  label,
});
const text = (r: PriceBookRow) => {
  const { value } = priceItem(r);
  return value.kind === "figure" ? value.text : value.kind;
};

describe("the plans", () => {
  it("groups features under their product, and keeps one whose product has no name", () => {
    const doc = PlansDocument.parse(adminPlans("finance"));
    expect(featureGroups(doc).map((g) => [g.name, g.features.length])).toEqual([
      ["Configurators", 2],
      ["AI Studio", 4],
    ]);
    const odd = { ...doc, products: doc.products.slice(0, 1) };
    expect(featureGroups(odd).map((g) => g.name)).toEqual(["Configurators", "studio"]);
  });
});

describe("the price book", () => {
  it("writes each figure in its unit", () => {
    expect(text(row("credit_retail", 0.12, "What one credit sells for (USD)"))).toBe("$0.12");
    expect(text(row("extra_x", 300, "Extra x (EGP)"))).toBe("EGP 300");
    expect(text(row("trial_days_default", 1))).toBe("1 day");
    expect(text(row("trial_tokens", 1000))).toBe("1,000 tokens");
    expect(text(row("somewhere_new", 5))).toBe("5");
  });
  it("reads the tax as the invoices do: above 1 a percentage, else a fraction", () => {
    expect([14, 0.14, 0].map((n) => text(row("invoice_tax_rate", n, "Tax (%)")))).toEqual([
      "14%",
      "14%",
      "0%",
    ]);
  });
  it("lists filled-in details only, and never a withheld value", () => {
    expect(priceItem(row("invoice_from", { tax_id: " T1 ", email: "" })).value).toEqual({
      kind: "details",
      rows: [{ name: "Tax ID", text: "T1" }],
    });
    const hidden = priceItem({ ...row("invoice_from", { tax_id: "T1" }), value_withheld: true });
    expect(hidden.value).toEqual({ kind: "hidden" });
  });
  it("puts every row in a group", () => {
    const rows = PriceBookRows.parse(adminPriceBook("finance"));
    const groups = priceGroups(rows);
    expect(groups.map((g) => g.name)).toEqual([
      "Studio credits",
      "Top-ups",
      "Extra charges",
      "Trials",
      "Invoices",
      "Other",
    ]);
    expect(groups.flatMap((g) => g.items)).toHaveLength(rows.length);
  });
});

describe("the reads", () => {
  it.each([
    ["PGRST202", "missing"],
    ["42501", "refused"],
    ["XX000", "failed"],
  ])("%s is %s, and no message is logged", async (code, kind) => {
    const answer = { data: null, error: { code, message: "IBAN 777" } };
    const rpc = vi.fn(() => ({ retry: () => ({ abortSignal: async () => answer }) }));
    const log = vi.fn();
    const client = { rpc } as unknown as SupabaseClient;
    expect((await readPlans(client, log)).kind).toBe(kind);
    expect((await readPriceBook(client, log)).kind).toBe(kind);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(log.mock.calls)).not.toContain("777");
  });
});
