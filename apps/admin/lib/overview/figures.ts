const DAY_MS = 86_400_000;

/** The calendar date at `at` in a time zone, moved by whole days: "2026-01-31". */
export function dateIn(timeZone: string, at: Date, addDays = 0): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
  return new Date(Date.parse(`${parts}T00:00:00Z`) + addDays * DAY_MS).toISOString().slice(0, 10);
}
