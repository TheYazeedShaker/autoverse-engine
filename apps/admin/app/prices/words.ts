import { z } from "zod";
import { count, money, plural } from "../../lib/commercial/words";
import type { PriceBookRow } from "./read";

// The price book in groups and words. A label ends in its unit, "(USD)" or "(%)", when it has one; for
// the figures whose label doesn't, the unit is here, as in the current admin.

const UNITS: Record<string, string> = {
  credit_pack_credits: "credit",
  credit_pack_months: "month",
  topup_validity_months: "month",
  trial_days_default: "day",
  trial_tokens: "token",
  invoice_due_days: "day",
  invoice_overdue_days: "day",
  invoice_link_days: "day",
};

const GROUPS: { name: string; prefix: string }[] = [
  { name: "Studio credits", prefix: "credit_" },
  { name: "Top-ups", prefix: "topup_" },
  { name: "Extra charges", prefix: "extra_" },
  { name: "Trials", prefix: "trial_" },
  { name: "Invoices", prefix: "invoice_" },
];

const Packs = z.array(z.object({ tokens: z.number(), price: z.number() })).min(1);
const Details = z.record(z.string(), z.unknown());

export type PriceValue =
  | { kind: "figure"; text: string }
  | { kind: "packs"; rows: { tokens: string; price: string }[] }
  /** Only the details that are filled in. */
  | { kind: "details"; rows: { name: string; text: string }[] }
  | { kind: "hidden" };

export interface PriceItem {
  key: string;
  label: string;
  value: PriceValue;
}

/** A tax above 1 was typed as a percentage; at or under 1 it is a fraction. The current admin's rule. */
const taxPercent = (n: number) => `${count(n > 1 ? n : n * 100)}%`;

function figure(key: string, n: number, unit: string | undefined): string {
  if (key === "invoice_tax_rate") return taxPercent(n);
  if (unit === "USD" || unit === "EGP") return money(n, unit);
  if (unit === "%") return `${count(n)}%`;
  return UNITS[key] ? plural(n, UNITS[key]) : count(n);
}

export function priceItem({ key, label, value, value_withheld }: PriceBookRow): PriceItem {
  const unit = /\s*\(([^)]+)\)\s*$/.exec(label);
  const words = (unit ? label.slice(0, unit.index) : label).trim() || key;
  const said = (v: PriceValue): PriceItem => ({ key, label: words, value: v });
  if (value_withheld) return said({ kind: "hidden" });
  if (typeof value === "number")
    return said({ kind: "figure", text: figure(key, value, unit?.[1]) });
  const packs = Packs.safeParse(value);
  if (key === "topup_packs" && packs.success)
    return {
      key,
      label: "Sizes",
      value: {
        kind: "packs",
        rows: packs.data.map((p) => ({ tokens: count(p.tokens), price: money(p.price, "USD") })),
      },
    };
  const details = Details.safeParse(value);
  const rows = Object.entries(details.success ? details.data : {}).flatMap(([name, v]) => {
    const text = typeof v === "string" || typeof v === "number" ? String(v).trim() : "";
    const plain = name.replaceAll("_", " ").replace(/\b(iban|swift|id)\b/g, (w) => w.toUpperCase());
    return text ? [{ name: plain.charAt(0).toUpperCase() + plain.slice(1), text }] : [];
  });
  return { ...said({ kind: "details", rows }), label };
}

/** The rows in their groups, in the database's order; one that fits none is under "Other". */
export function priceGroups(rows: readonly PriceBookRow[]): { name: string; items: PriceItem[] }[] {
  const nameOf = (key: string) => GROUPS.find((g) => key.startsWith(g.prefix))?.name ?? "Other";
  return [...GROUPS.map((g) => g.name), "Other"].flatMap((name) => {
    const items = rows.filter((r) => nameOf(r.key) === name).map(priceItem);
    return items.length > 0 ? [{ name, items }] : [];
  });
}
