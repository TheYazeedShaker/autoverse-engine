import { cache } from "react";
import { parseAnalyticsQuery } from "../../app/analytics/query";
import { readCarDays, type CarDayRow } from "../../app/analytics/read";
import { asWebRows } from "../../app/analytics/pages/figures";
import { readOurPages } from "../../app/analytics/pages/posthog";
import { readWebVisits } from "../../app/analytics/web/cached";
import type { Kind } from "../../app/analytics/web/figures";
import type { WebRows } from "../../app/analytics/web/posthog";
import { RECORDED_FROM, windowOf } from "../../app/analytics/web/window";
import { loadBrochures } from "../../app/brochures/load";
import { loadCatalogue } from "../../app/catalogue/load";
import { lastMonths } from "../../app/finance/model";
import { readCosts, readInvoices, readInvoiceTotals } from "../../app/finance/read";
import { loadLeads } from "../../app/leads/load";
import { parseLeadsQuery } from "../../app/leads/query";
import { readProblems } from "../../app/system/read";
import type { StaffMember } from "../auth/decide";
import { requestLogger, serverClient } from "../auth/server";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../flags";
import { dateIn } from "./figures";
import { datesAt, type Dates } from "./week";

// The Overview's questions: the loaders of the pages it links to, each asked once for each request however
// many parts show its answer. Whether a person may ask is the caller's to check, and the database's.

/** The Overview offers no export, so what one would hold isn't asked for. */
export const askLeads = cache((staff: StaffMember) =>
  loadLeads(staff, parseLeadsQuery({}), { download: false }),
);
export const askCatalogue = cache((staff: StaffMember) => loadCatalogue(staff));
export const askBrochures = cache((staff: StaffMember) => loadBrochures(staff, { figures: false }));
export const askInvoices = cache(async () =>
  readInvoices(await serverClient(), await requestLogger()),
);
export const askProblems = cache(async () =>
  readProblems(await serverClient(), await requestLogger()),
);

/** Each car's last 30 days; rows null: they couldn't be read. In two halves, so neither meets the row cap. */
export const askDays = cache(async (): Promise<{ dates: Dates; rows: CarDayRow[] | null }> => {
  const dates = datesAt(new Date());
  const [middle, next] = [dates.before[0], dates.from].sort().reverse() as [string, string];
  const before = new Date(Date.parse(`${middle}T00:00:00Z`) - 86_400_000);
  const rows = await readCarDays(
    await serverClient(),
    {
      previousFrom: next,
      previousTo: before.toISOString().slice(0, 10),
      from: middle,
      to: dates.to,
    },
    [{}],
    await requestLogger(),
  );
  return { dates, rows: rows === "missing" ? null : rows };
});

export interface PageVisits {
  rows: WebRows["admin_page_visits"];
  /** The first day each was counted; null: never, which isn't 0. */
  since: Record<Kind, string | null>;
}

/**
 * The last 30 days' visits to the brochures and the showroom, from the answer Analytics' second tab shows:
 * "Our pages" where that is on. "off": this admin doesn't show them; null: they couldn't be read.
 */
export const askPageVisits = cache(async (): Promise<PageVisits | "off" | null> => {
  const [on, ours] = await Promise.all(
    [FLAGS.adminPageVisits, FLAGS.adminOurPages].map((flag) =>
      isFlagEnabled(flag, ADMIN_DISTINCT_ID),
    ),
  );
  if (!on) return "off";
  const [window, log] = [windowOf(parseAnalyticsQuery({}, new Date())), await requestLogger()];
  if (ours) {
    const answer = await readOurPages(window, log);
    if (!answer || answer === "not_connected") return answer && "off";
    const since = new Map(answer.rows.our_pages_since);
    return {
      rows: asWebRows(answer.rows.our_pages_totals),
      since: { brochure: since.get("brochures") ?? null, showroom: since.get("showroom") ?? null },
    };
  }
  const answer = await readWebVisits(window, log);
  if (!answer || answer === "not_connected") return answer && "off";
  return {
    rows: answer.rows.admin_page_visits,
    since: { brochure: RECORDED_FROM, showroom: RECORDED_FROM },
  };
});

/** This month so far and the whole one before: what was invoiced, and what running it all costs. */
export const askMoney = cache(async () => {
  const [supabase, log] = [await serverClient(), await requestLogger()];
  const today = dateIn("Africa/Cairo", new Date());
  const [month = today, before = today] = lastMonths(today, 2);
  const lastDay = new Date(Date.parse(`${month}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10);
  const [invoiced, invoicedBefore, costs] = await Promise.all([
    readInvoiceTotals(supabase, { p_from: month, p_to: today }, log),
    readInvoiceTotals(supabase, { p_from: before, p_to: lastDay }, log),
    readCosts(supabase, { p_from: before, p_to: today }, log),
  ]);
  return { month, before, invoiced, invoicedBefore, costs };
});
