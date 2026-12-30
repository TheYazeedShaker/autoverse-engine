import { count, daysBetween, dayWords, money, nextDay, plural } from "../../lib/commercial/words";
import type { BadgeTone } from "../leads/lead-words";
import { marketsWords } from "./brands";
import type { ClientItem } from "./clients-table";
import { clientsCopy as copy, STATUS } from "./copy";
import { editCopy } from "./edit-copy";
import type { ClientsData } from "./load";
import type { ClientRecord, ClientRow, ContractStatus } from "./read";

// Where a contract stands, and what a client's tokens are, in words. Days are the Cairo days the
// database counts.

export interface ContractDates {
  status: ContractStatus | null;
  renews_on: string | null;
  ends_on: string | null;
  trial_ends_on: string | null;
}

export interface Standing {
  label: string;
  tone: BadgeTone;
  /** One line under it. */
  note: string | null;
}

const finished = (s: ContractStatus) => s === "ended" || s === "cancelled";
/** Within this many days, a date also says how far off it is. */
const SOON = 30;

function ends(on: string, today: string): string {
  const days = daysBetween(today, on);
  if (days === 0) return "Ends today";
  if (days < 0) return `Its last day was ${dayWords(on)}`;
  const left = days === 1 ? ", tomorrow" : days <= SOON ? `, in ${days} days` : "";
  return `Ends ${dayWords(on)}${left}`;
}

export function standing(c: ContractDates, today: string): Standing {
  if (!c.status) return { label: "No contract", tone: "neutral", note: null };
  const { label, tone } = STATUS[c.status];
  if (finished(c.status)) return { label, tone, note: c.ends_on && ends(c.ends_on, today) };
  if (c.status === "trial") {
    if (!c.trial_ends_on) return { label, tone, note: "No end date" };
    const over = c.trial_ends_on < today;
    return {
      label: over ? "Trial over" : label,
      tone: over ? "warning" : tone,
      note: ends(c.trial_ends_on, today),
    };
  }
  if (c.ends_on) {
    const over = c.ends_on < today;
    return {
      label: over ? "Past its end" : label,
      tone: over ? "warning" : tone,
      note: ends(c.ends_on, today),
    };
  }
  if (!c.renews_on) return { label, tone, note: "No end date" };
  const due = c.renews_on < today ? "Renewal was due" : "Renews";
  return { label, tone, note: `${due} ${dayWords(c.renews_on)}` };
}

export interface TokenWords {
  title: string;
  /** null: no allowance to show, and `lines` says why. */
  left: { left: string; of: string; percentUsed: number } | null;
  lines: string[];
}

/**
 * A client's tokens. A trial's are for the whole trial: never "a month". One with no end date is given
 * them once, so nothing is said about a next time, whether or not the database gives a last day.
 */
export function tokenWords({
  subscription: s,
  credits: c,
  packs,
  today,
}: Pick<ClientRecord, "subscription" | "credits" | "packs" | "today">): TokenWords {
  const trial = s?.status === "trial";
  const title = trial
    ? "Tokens for the trial"
    : s && c.period_from
      ? `Tokens this ${s.billing_cycle === "yearly" ? "year" : "month"}`
      : "Tokens";
  const lines: string[] = [];
  const running = s && c.period_from;
  if (!running) {
    lines.push(
      trial
        ? "The trial is over, so its tokens are gone."
        : "No contract is running, so there is no allowance.",
    );
  } else if (!s.plan_id) {
    lines.push("There is no plan, so no allowance is set.");
  } else {
    lines.push(`${count(c.used)} used since ${dayWords(c.period_from!)}.`);
    const again = c.period_to && nextDay(c.period_to);
    if (trial && !s.trial_ends_on)
      lines.push("The trial has no end date, and these tokens are given once.");
    else if (trial && s.trial_ends_on && (!again || again > s.trial_ends_on))
      lines.push(`They can be used until the trial's last day, ${dayWords(s.trial_ends_on)}.`);
    else if (again) lines.push(`The allowance starts again on ${dayWords(again)}.`);
  }
  if (s?.starts_on && s.ends_on)
    lines.push(
      "The AI Studio counts this contract's tokens over its whole term, so it can show another figure.",
    );
  const waiting = packs.some((p) => p.expires_on >= today);
  if (c.packs > 0) lines.push(`${count(c.packs)} more in top-ups.`);
  else if (waiting && s?.status !== "active" && s?.status !== "past_due")
    lines.push("Top-ups wait: they count only while a contract is running or late paying.");
  const shown = running && s.plan_id !== null && c.monthly > 0;
  return {
    title,
    left: shown
      ? {
          left: count(c.monthly_left),
          of: count(c.monthly),
          percentUsed: Math.min(100, (100 * c.used) / c.monthly),
        }
      : null,
    lines,
  };
}

export function seatWords({ allowed, used, active, invited }: ClientRecord["seats"]) {
  return {
    figure: allowed === null ? `${count(used)} used` : `${count(used)} of ${count(allowed)}`,
    line: `${count(active)} active, ${count(invited)} invited.${
      allowed === null
        ? " No limit is set."
        : used > allowed
          ? ` ${plural(used - allowed, "seat")} over.`
          : ""
    }`,
  };
}

/** null is every market: the Studio's "global". */
export const marketWords = (market: string | null) =>
  market === null ? editCopy.brand.noMarket : market.toUpperCase();

/** Within this many days, or already past, a contract's date is something to act on. */
const DUE_DAYS = 60;

/**
 * The day a contract that still counts ends or comes up for renewal; null when it has none. A trial's
 * own last day is what ends it.
 */
export function endOf(c: ContractDates): string | null {
  if (!c.status || finished(c.status)) return null;
  return c.status === "trial" ? c.trial_ends_on : (c.ends_on ?? c.renews_on);
}

export const isDue = (c: ContractDates, today: string) => {
  const end = endOf(c);
  return end !== null && daysBetween(today, end) <= DUE_DAYS;
};

const datesOf = (r: ClientRow): ContractDates => ({ ...r, status: r.subscription_status });

/** The list's own filters (`?show=…`), which the Overview's lines count and open. */
export const SHOWS = {
  "open-trial": (r: ClientRow, _today: string) =>
    r.subscription_status === "trial" && !r.trial_ends_on,
  ending: (r: ClientRow, today: string) => isDue(datesOf(r), today),
} as const;
/** "over": past the plan, which isn't in the client's row (limits.ts). "archived": put away. */
export type Show = keyof typeof SHOWS | "over" | "archived";
export const parseShow = (value: unknown): Show | null =>
  value === "open-trial" || value === "ending" || value === "over" || value === "archived"
    ? value
    : null;

/** Contracts ending soon first, the nearest (or longest past) on top; then everyone by name. */
export function byWhatEndsFirst<T extends { row: ClientRow }>(
  rows: readonly T[],
  today: string,
): T[] {
  const due = ({ row }: T) => (isDue(datesOf(row), today) ? endOf(datesOf(row)) : null);
  return [...rows].sort((a, b) => {
    const [x, y] = [due(a), due(b)];
    if (x !== null && y !== null && x !== y) return x < y ? -1 : 1;
    if ((x === null) !== (y === null)) return x === null ? 1 : -1;
    return a.row.name.localeCompare(b.row.name, "en");
  });
}

export function toItem(
  { row: r, brands, users, used, over }: ClientsData["clients"][number],
  today: string,
): ClientItem {
  const value =
    r.money_withheld || !r.monthly_value || r.contract_currency === null
      ? null
      : `${money(r.monthly_value, r.contract_currency)} a month`;
  return {
    id: r.org_id,
    name: r.name,
    under:
      r.kind === "internal"
        ? copy.ours
        : marketsWords([...new Set(brands.flatMap((b) => b.markets))].sort()) || copy.unknownMarket,
    brands: brands.map(({ name, href, cars }) => ({ name, href, cars })),
    plan: [r.plan_name ?? copy.noPlan, value].filter(Boolean).join(" · "),
    standing: standing(datesOf(r), today),
    over,
    due: isDue(datesOf(r), today),
    users: users === null ? copy.none : count(users),
    used: used === null ? copy.none : count(used),
  };
}
