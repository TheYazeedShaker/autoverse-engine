import { withoutGroups } from "../../../lib/typed-number";
import type { LineKind, PaymentMethod } from "../read";

// What both the browser and the server know of an invoice that can be changed, and its sums. No validator here:
// it would make the page heavier than its limit (contract.ts has it, for the server).

export const MAX = {
  notes: 2000,
  line: 300,
  reason: 2000,
  reference: 200,
  lines: 60,
  quantity: 100_000,
  price: 100_000_000,
} as const;
export const KINDS = [
  "plan",
  "configurator",
  "addon",
  "production",
  "credits",
  "other",
] as const satisfies readonly LineKind[];
export const METHODS = [
  "bank transfer",
  "cash",
  "cheque",
  "card",
  "other",
] as const satisfies readonly PaymentMethod[];

/** "-1,234.50" as a number with at most so many decimals; null for anything else. */
export function readSigned(text: string, places: number): number | null {
  const plain = withoutGroups(text);
  return new RegExp(`^-?\\d{1,12}(\\.\\d{1,${places}})?$`).test(plain) ? Number(plain) : null;
}

/** Halves go away from zero, as the database rounds. */
function divide(n: bigint, by: bigint): bigint {
  const half = by / 2n;
  return n < 0n ? -((-n + half) / by) : (n + half) / by;
}
const whole = (n: number, places: number) => BigInt(Math.round(n * 10 ** places));

export interface Sums {
  lines: number[];
  subtotal: number;
  tax: number;
  total: number;
}
/** What accounts.open_invoice and replace_invoice_lines add up: each line in whole cents, then the tax. */
export function sumsOf(
  lines: readonly { quantity: number; unit_price: number }[],
  taxRate: number,
): Sums {
  const cents = lines.map((l) => divide(whole(l.quantity, 3) * whole(l.unit_price, 2), 1000n));
  const subtotal = cents.reduce((a, b) => a + b, 0n);
  const tax = divide(subtotal * whole(taxRate, 4), 10_000n);
  const money = (c: bigint) => Number(c) / 100;
  return {
    lines: cents.map(money),
    subtotal: money(subtotal),
    tax: money(tax),
    total: money(subtotal + tax),
  };
}

export function addDays(day: string, by: number): string {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + by);
  return at.toISOString().slice(0, 10);
}
