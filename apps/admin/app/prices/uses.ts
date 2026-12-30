import type { NamedClient } from "../../components/client-links";
import type { PlansDocument } from "../../lib/commercial/plans-read";
import { dayWords, featureWords, money } from "../../lib/commercial/words";
import type { ClientRecords } from "../clients/records";
import { pricesCopy as copy } from "./copy";

// Where each figure of the price book is used, and which clients get something else. What a figure is for
// is what the current admin, its invoices and the AI Studio do with it; one nobody has traced says
// nothing. The clients come from their own records. Pure.

const FOR: Record<string, string> = {
  credit_retail: "Shown on the current admin's Plans page",
  credit_basis: "How many tokens an AI Studio action takes, except pictures",
  extra_seat: "To go by when adding a line to a client's bill",
  extra_market: "To go by when adding a line to a client's bill",
  extra_website: "To go by when adding a line to a client's bill",
  topup_validity_months: "The last day of each new top-up",
  topup_packs: "The sizes offered when a top-up is added",
  trial_days_default: "Filled in when a trial starts",
  trial_tokens: "Every client on trial",
  invoice_tax_rate: "Added to every new invoice",
  invoice_due_days: "The due date of every new invoice",
  invoice_overdue_days: "When a late client's contract turns late paying",
  invoice_link_days: "The link in every emailed invoice",
  invoice_from: "Printed on every invoice",
  invoice_bank_usd: "Printed on invoices in dollars",
  invoice_bank_egp: "Printed on invoices in Egyptian pounds",
};
const PER_CAR = "extra_configurator.";

export function usedFor(key: string): string | null {
  if (key.startsWith(PER_CAR)) return "Suggested for each car on the bill of a client on this plan";
  if (key.startsWith("studio_cost.tokens.")) return "The tokens a picture takes in the AI Studio";
  if (key.startsWith("studio_cost.")) return "What this costs us in the AI Studio";
  return FOR[key] ?? null;
}

type Records = ClientRecords["records"];
const over = (last: string | null, today: string) => last !== null && last < today;

/** The clients a figure is about today. Empty is "none that these reads can tell", so it is never said. */
export function clientsOf(key: string, records: Records): NamedClient[] {
  return records
    .filter(({ record: r }) => {
      const s = r.subscription;
      const billed = (match: (i: (typeof r.items)[number]) => boolean) =>
        r.items.some((i) => match(i) && !over(i.ends_on, r.today));
      if (key.startsWith(PER_CAR))
        return s?.plan_id === key.slice(PER_CAR.length) && billed((i) => i.kind === "configurator");
      if (key.startsWith("extra_")) return billed((i) => i.kind === "addon" && i.ref === key);
      if (key === "trial_tokens") return s?.status === "trial" && !over(s.trial_ends_on, r.today);
      if (key === "topup_packs") return r.packs.some((p) => !over(p.expires_on, r.today));
      return false;
    })
    .map(({ row }) => ({ id: row.org_id, name: row.name }));
}

export interface ExceptionLine {
  key: string;
  clientId: string;
  client: string;
  what: string;
  gets: string;
  /** What everybody else on the plan gets. */
  instead: string | null;
  until: string;
  why: string;
}

/**
 * What a client gets that its plan doesn't say: the exceptions that still count, and a price of its own
 * where the plan's list has one to compare with.
 */
export function exceptionLines(records: Records, plans: PlansDocument | null): ExceptionLine[] {
  return records.flatMap(({ row, record: r }) => {
    const s = r.subscription;
    const plan = plans?.plans.find((p) => p.id === s?.plan_id);
    const line = (
      key: string,
      rest: Omit<ExceptionLine, "key" | "clientId" | "client">,
    ): ExceptionLine => ({
      key: `${row.org_id} ${key}`,
      clientId: row.org_id,
      client: row.name,
      ...rest,
    });
    const lines = r.overrides
      .filter((o) => !over(o.expires_on, r.today))
      .map((o) => {
        const feature = plans?.features.find((f) => f.key === o.feature_key);
        return line(o.feature_key, {
          what: feature?.label ?? o.feature_key,
          gets: featureWords(feature?.kind ?? "number", o.value),
          instead:
            plan && feature ? featureWords(feature.kind, plan.features[o.feature_key]) : null,
          until: o.expires_on ? dayWords(o.expires_on) : copy.exceptions.noEnd,
          why: o.reason ?? copy.exceptions.noReason,
        });
      });
    const yearly = s?.billing_cycle === "yearly";
    const list = yearly ? plan?.price_yearly : plan?.price_monthly;
    if (!s || !plan || s.price === null || typeof list !== "number") return lines;
    if (plan.currency !== s.currency || s.price === list) return lines;
    const per = yearly ? "a year" : "a month";
    return [
      line("price", {
        what: copy.exceptions.ownPrice(plan.name),
        gets: `${money(s.price, s.currency)} ${per}`,
        instead: `${money(list, s.currency)} ${per}`,
        until: copy.exceptions.contract,
        why: s.notes ? copy.exceptions.contractNote(s.notes) : copy.exceptions.noReason,
      }),
      ...lines,
    ];
  });
}
