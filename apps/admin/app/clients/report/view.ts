import type { BadgeTone } from "../../leads/lead-words";
import { reportCopy as copy } from "./copy";
import type { ReportRow, ReportToCheck, SendState } from "./shape";

// Where a report stands, in words, and what can be done to it now. Pure.

/** `/clients?client=…&tab=report&month=2027-01` */
export const reportHref = (client: string, month: string) =>
  `/clients?client=${client}&tab=report&month=${month}`;
export const reportsHref = (month?: string) =>
  `/clients?view=reports${month ? `&month=${month}` : ""}`;

const SHORT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  day: "numeric",
  month: "short",
  year: "numeric",
});
/** "3 Feb 2027", Cairo's day. */
export const dayOf = (at: string) => SHORT.format(new Date(at));

/** The configurator server is done with an email long before this. */
const STILL_GOING_MS = 120_000;

export interface Standing {
  label: string;
  tone: BadgeTone;
  /** It waits for one of us. */
  waits: boolean;
}

export function standingOf(
  { state, send_state, sent_at }: Pick<ReportRow, "state" | "send_state" | "sent_at">,
  over: boolean,
): Standing {
  const s = copy.state;
  if (send_state === "asked") return { label: s.asked, tone: "warning", waits: true };
  if (send_state === "unknown") return { label: s.unknown, tone: "warning", waits: true };
  if (send_state === "taken") return { label: s.taken, tone: "info", waits: true };
  if (state === "sent")
    return { label: s.sent(sent_at ? dayOf(sent_at) : ""), tone: "success", waits: false };
  if (send_state === "failed") return { label: s.failed, tone: "warning", waits: true };
  return over
    ? { label: s.draft, tone: "info", waits: true }
    : { label: s.running, tone: "neutral", waits: false };
}

export interface LastEmail {
  sendId: string;
  to: string;
  state: "asked" | "moving" | "unknown";
}

/** An email that waits for somebody to say how it went; null when none does. */
export function openEmail(send: ReportToCheck["send"], now: number): LastEmail | null {
  if (!send) return null;
  const open = (state: LastEmail["state"]) => ({ sendId: send.id, to: send.sent_to, state });
  const states: Record<SendState, LastEmail | null> = {
    asked: open("asked"),
    taken: open(now - Date.parse(send.asked_at) < STILL_GOING_MS ? "moving" : "unknown"),
    unknown: open("unknown"),
    sent: null,
    failed: null,
  };
  return states[send.state];
}

/** Why it can't be sent now; null when it can. */
export function whyNot(r: ReportToCheck): string | null {
  if (!r.gets_report) return copy.check.noPlan;
  if (!r.ready) return null;
  if (!r.figures.cars && !r.figures.ngen) return copy.check.nothing;
  return r.addresses.length === 0 ? copy.check.noAddress : null;
}
