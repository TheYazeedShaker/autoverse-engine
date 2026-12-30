// Times and places in words. The two shared ones are the Analytics page's.
export { countryName, nameOf } from "../analytics/words";
export { shiftDay as shiftDays } from "../analytics/query";

const DAY = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  day: "numeric",
  month: "short",
});
const CLOCK = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  hour: "2-digit",
  minute: "2-digit",
});

/** "today 14:05", or "28 Dec, 14:05", in Cairo. */
export function when(at: string, now: Date): string {
  const [day, clock] = [DAY.format(new Date(at)), CLOCK.format(new Date(at))];
  const recent = now.getTime() - Date.parse(at) < 86_400_000;
  return recent && day === DAY.format(now) ? `today ${clock}` : `${day}, ${clock}`;
}
