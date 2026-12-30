import { count } from "../../../lib/commercial/words";
import { dayWords, fullDay } from "../words";
import { ngenCopy as copy } from "./copy";
import type { Lasts, NgenClient } from "./figures";

const exact = new Intl.NumberFormat("en", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 3,
});
const dollars = new Intl.NumberFormat("en", { style: "currency", currency: "USD" });

export const usd = (amount: number) => dollars.format(amount);
/** A price small enough that its third decimal matters: "$0.025". */
export const unitUsd = (amount: number) => exact.format(amount);

/** How long the tokens last, and the pace that says so. */
export function lastsWords(lasts: Lasts): { until: string; pace: string | null } {
  const w = copy.lasts;
  const pace = "aDay" in lasts ? w.pace(count(Math.max(1, Math.round(lasts.aDay)))) : null;
  return { until: lasts.kind === "until" ? w.about(fullDay(lasts.day)) : w[lasts.kind], pace };
}

export function statusWords(c: NgenClient): string {
  const w = copy.status;
  if (c.internal) return w.ours;
  switch (c.status) {
    case "trial":
      return c.ends ? w.trialUntil(dayWords(c.ends)) : w.trialOpen;
    case "active":
    case "past_due":
    case "paused":
      return w[c.status];
    default:
      return w.none;
  }
}
