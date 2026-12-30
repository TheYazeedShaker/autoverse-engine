import type { Metadata } from "next";
import { headers } from "next/headers";
import { AlertBell } from "../../../components/shell/alert-bell";
import { ArrivesIn } from "../../../components/shell/arrives-in";
import { requireStaff } from "../../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { TRACE_HEADER } from "../../../lib/log";
import { STAFF_ROUTES } from "../../../lib/routes";
import { OneLead } from "../../leads/inbox/one-lead";
import { Leads } from "../../leads/leads";
import { parseLeadId, parseLeadsQuery, type SearchParams } from "../../leads/query";

export const metadata: Metadata = { title: "Leads" };

// Leads (A9), behind the admin_leads flag (off: the shell and its one line, and no lead is read). One
// list of the new leads (public.leads) and the older ones, read-only (D22 = B); or one new lead, when
// the address names it.

export default async function LeadsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const staff = await requireStaff(STAFF_ROUTES.leads);
  const enabled = await isFlagEnabled(
    FLAGS.adminLeads,
    ADMIN_DISTINCT_ID,
    (await headers()).get(TRACE_HEADER) ?? undefined,
  );
  if (!enabled) {
    return (
      <>
        <AlertBell staff={staff} />
        <ArrivesIn area="leads" />
      </>
    );
  }
  const params = await searchParams;
  const query = parseLeadsQuery(params);
  const lead = parseLeadId(params);
  return <>{lead ? <OneLead id={lead} query={query} /> : <Leads staff={staff} query={query} />}</>;
}
