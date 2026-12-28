// How the new leads' screens write times. The zone is given by the page, never guessed.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "12 min", "6 h", "4 d": how long ago, as the approved design's Age column writes it. */
export function age(createdAt: string, now: number): string {
  const ms = Math.max(0, now - Date.parse(createdAt));
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)} min`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)} h`;
  return `${Math.floor(ms / DAY)} d`;
}

/** "28 Dec, 09:14" in the zone the page names. */
export function shortTime(at: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(at));
}
