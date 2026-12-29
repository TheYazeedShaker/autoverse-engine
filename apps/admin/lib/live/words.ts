const DAY = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** "5 Dec 2026", the day in Cairo; a dash when it isn't known. */
export const dayWords = (at: string | null) => (at ? DAY.format(new Date(at)) : "—");

export const num = (n: number) => n.toLocaleString("en");
export const many = (n: number, one: string, more: string) => `${num(n)} ${n === 1 ? one : more}`;
