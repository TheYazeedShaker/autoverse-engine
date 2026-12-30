import { count, plural } from "../../lib/commercial/words";

// A client's use against its plan, and until when it lets our staff in, in words. Pure: the reads are in
// limits-read.ts.

export interface ClientLimit {
  org_id: string;
  feature_key: "configurator.cars_max" | "studio.seats";
  used: number;
  /** What the plan and the client's exceptions allow. */
  allowed: number;
}

export const isOver = (l: ClientLimit) => l.used > l.allowed;

const WHAT: Record<ClientLimit["feature_key"], (used: number) => string> = {
  "configurator.cars_max": (used) => `${plural(used, "car")} online`,
  "studio.seats": (used) => `${plural(used, "seat")} used`,
};
/** "5 cars online, plan allows 3". An exception counts as the plan's own. */
export const overWords = (limits: readonly ClientLimit[]) =>
  limits
    .filter(isOver)
    .map((l) => `${WHAT[l.feature_key](l.used)}, plan allows ${count(l.allowed)}`)
    .join(". ");

const UNTIL = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
/** "until Fri, 2 Jan, 14:00, Cairo time". */
export const untilWords = (at: string) => `until ${UNTIL.format(new Date(at))}, Cairo time`;
