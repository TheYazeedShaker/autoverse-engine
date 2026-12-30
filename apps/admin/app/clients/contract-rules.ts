// What a form checks before it asks. Apart from contract-request.ts, so the browser doesn't load the schemas.
// The database's own limits (contract-edit.test.ts compares them).
export const SIZES = {
  notes: 2000,
  charge: 200,
  quantity: 99_999,
  reason: 500,
  correction: 400,
  tokens: 100_000_000,
} as const;

/** A comma that groups thousands goes; "99,50" keeps its own, so it is never read as 9950. */
export const withoutGroups = (text: string) =>
  /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text.trim()) ? text.trim().replaceAll(",", "") : text.trim();

/** "1,234.50" as a number with at most so many decimals; null for anything else. */
export function readNumber(text: string, places: number): number | null {
  const plain = withoutGroups(text);
  const right = places > 0 ? new RegExp(`^\\d{1,10}(\\.\\d{1,${places}})?$`) : /^\d{1,10}$/;
  return right.test(plain) ? Number(plain) : null;
}

export const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The same day so many months on, or the last day of a shorter month: as the database counts. */
export function addMonths(day: string, months: number): string {
  const [y = 0, m = 1, d = 1] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}
