// The months a report can be about: Cairo's calendar months, as the database counts them.

/** The first month with a report: records began on 9 November 2026. */
const FIRST = "2026-11";

const shift = (month: string, by: number) => {
  const [year = 0, number = 1] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
};
const NAME = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long" });
const NAME_YEAR = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  month: "long",
  year: "numeric",
});
const first = (month: string) => new Date(`${month.slice(0, 7)}-01T00:00:00Z`);

/** "January", from "2027-01" or its first day. */
export const monthName = (month: string) => NAME.format(first(month));
/** "January 2027". */
export const monthYear = (month: string) => NAME_YEAR.format(first(month));
/** Its first day, as the database takes a month. */
export const firstDay = (month: string) => `${month}-01`;
export const monthBefore = (month: string) => shift(month.slice(0, 7), -1);
export const daysIn = (month: string) =>
  new Date(Date.parse(`${shift(month.slice(0, 7), 1)}-01T00:00:00Z`) - 86_400_000).getUTCDate();

export interface PickedMonth {
  month: string;
  /** null: there is none. */
  earlier: string | null;
  later: string | null;
}

/** The month in the address; without one, or with one that has no report, the last that is over. */
export function pickMonth(asked: unknown, today: string): PickedMonth {
  const now = today.slice(0, 7);
  const last = shift(now, -1);
  const month =
    typeof asked === "string" &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) &&
    asked >= FIRST &&
    asked <= now
      ? asked
      : last < FIRST
        ? FIRST
        : last;
  return {
    month,
    earlier: month > FIRST ? shift(month, -1) : null,
    later: month < now ? shift(month, 1) : null,
  };
}
