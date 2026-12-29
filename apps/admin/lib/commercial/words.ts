// Amounts, days and plan values in words, for the commercial pages.

export type Currency = "USD" | "EGP";

/** An amount in its own currency, to the cent: "$10,777", "$866.66", "EGP 300.33". Never converted. */
export function money(amount: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  })
    .format(amount)
    .replace(/\u00a0/g, " ");
}

const counts = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
export const count = (n: number) => counts.format(n);

export const plural = (n: number, one: string, many = `${one}s`) =>
  `${count(n)} ${n === 1 ? one : many}`;

const DAY = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  year: "numeric",
});
/** "9 Dec 2026", from the database's YYYY-MM-DD. */
export const dayWords = (day: string) => DAY.format(new Date(`${day.slice(0, 10)}T00:00:00Z`));

/** Whole days from one YYYY-MM-DD to another. */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export const nextDay = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** What a plan or an exception gives. A limit of null is no limit; undefined is not in the plan. */
export function featureWords(kind: string | undefined, value: unknown): string {
  if (value === undefined) return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return count(value);
  if (value === null) return kind === "number" ? "No limit" : "—";
  return typeof value === "string" ? value : "—";
}
