import { allowanceOf, type Allowance, type NgenClient } from "../../app/analytics/ngen/figures";
import type { ClientRow } from "../../app/clients/read";
import { endOf } from "../../app/clients/words";
import type { InvoiceRow } from "../../app/finance/read";
import { daysBetween } from "../commercial/words";

// The new Overview's clients and what is coming up, from the rows the Clients, N-Gen and Finance pages
// read. Pure.

const running = (r: ClientRow) =>
  r.kind === "client" &&
  (r.subscription_status === "active" ||
    r.subscription_status === "past_due" ||
    r.subscription_status === "trial");

export interface ClientLine {
  row: ClientRow;
  /** null: no allowance, or N-Gen's figures aren't shown to this person. */
  tokens: (Allowance & { week: number }) | null;
}

const CLIENTS = 5;

/** The clients with a contract or a trial, the ones with the least of their tokens left first. */
export function clientLines(
  clients: readonly ClientRow[],
  ngen: readonly NgenClient[] | null,
): { lines: ClientLine[]; more: number; active: number; trial: number } {
  const tokens = new Map(
    (ngen ?? []).flatMap((c) => {
      const allowance = allowanceOf(c);
      return allowance ? [[c.id, { ...allowance, week: c.week }] as const] : [];
    }),
  );
  const part = ({ tokens: t }: ClientLine) => (t && t.has > 0 ? t.left / t.has : 2);
  const all = clients
    .filter(running)
    .map((row): ClientLine => ({ row, tokens: tokens.get(row.org_id) ?? null }))
    .sort((a, b) => part(a) - part(b) || a.row.name.localeCompare(b.row.name, "en"));
  const trial = all.filter((c) => c.row.subscription_status === "trial").length;
  return {
    lines: all.slice(0, CLIENTS),
    more: Math.max(0, all.length - CLIENTS),
    active: all.length - trial,
    trial,
  };
}

export type Ahead = {
  key: string;
  kind: "trialEnds" | "contractEnds" | "renews" | "tokens" | "invoice" | "openTrial";
  /** null: it runs until somebody ends it. */
  day: string | null;
  org: string;
  name: string;
  /** The invoice's number, or how many tokens. */
  what: string | number | null;
};

const DAYS_AHEAD = 60;
const LINES = 6;

/** The dates of the next 60 days, the soonest first; the trials with no end date after them. */
export function aheadOf({
  today,
  clients,
  ngen,
  invoices,
}: {
  today: string;
  clients: readonly ClientRow[] | null;
  ngen: readonly NgenClient[] | null;
  invoices: readonly InvoiceRow[] | null;
}): { lines: Ahead[]; more: number } {
  const names = new Map((clients ?? []).map((c) => [c.org_id, c.name]));
  const all: Ahead[] = [];
  for (const c of (clients ?? []).filter(running)) {
    const base = { org: c.org_id, name: c.name, what: null };
    const day = endOf({ ...c, status: c.subscription_status });
    if (day)
      all.push({
        ...base,
        key: `contract ${c.org_id}`,
        kind:
          c.subscription_status === "trial" ? "trialEnds" : c.ends_on ? "contractEnds" : "renews",
        day,
      });
    else if (c.subscription_status === "trial")
      all.push({ ...base, key: `trial ${c.org_id}`, kind: "openTrial", day: null });
  }
  for (const c of ngen ?? []) {
    const [allowance, name] = [allowanceOf(c), names.get(c.id)];
    if (allowance?.renewsOn && allowance.has > 0 && name)
      all.push({
        key: `tokens ${c.id}`,
        kind: "tokens",
        day: allowance.renewsOn,
        org: c.id,
        name,
        what: allowance.has,
      });
  }
  for (const r of invoices ?? [])
    if (r.due_date && r.outstanding > 0 && (r.status === "sent" || r.status === "partly_paid"))
      all.push({
        key: `invoice ${r.id}`,
        kind: "invoice",
        day: r.due_date,
        org: r.id,
        name: r.org_name,
        what: r.number,
      });
  const soon = all
    .filter((a) => {
      const days = a.day === null ? 0 : daysBetween(today, a.day);
      return days >= 0 && days <= DAYS_AHEAD;
    })
    .sort(
      (a, b) => (a.day ?? "9").localeCompare(b.day ?? "9") || a.name.localeCompare(b.name, "en"),
    );
  return { lines: soon.slice(0, LINES), more: Math.max(0, soon.length - LINES) };
}
