import type { Metadata } from "next";
import { headers } from "next/headers";
import { AlertBell } from "../../../components/shell/alert-bell";
import { ArrivesIn } from "../../../components/shell/arrives-in";
import { requireStaff } from "../../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { TRACE_HEADER } from "../../../lib/log";
import { STAFF_ROUTES } from "../../../lib/routes";
import { OneLead } from "../../leads/inbox/one-lead";
import { OneOlderLead } from "../../leads/inbox/one-older-lead";
import { Leads } from "../../leads/leads";
import { parseLeadId, parseLeadsQuery, parseOlderId, type SearchParams } from "../../leads/query";

export const metadata: Metadata = { title: "Leads" };

// Leads (A9), behind the admin_leads flag (off: the shell and its one line, and no lead is read). One
// list of the new leads (public.leads) and the older ones, which stay where they are (D22 = B); or one
// lead, when the address names it. An older one opens only behind admin_older_leads.

export default async function LeadsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const staff = await requireStaff(STAFF_ROUTES.leads);
  const trace = (await headers()).get(TRACE_HEADER) ?? undefined;
  const on = (flag: string) => isFlagEnabled(flag, ADMIN_DISTINCT_ID, trace);
  const [enabled, olderOpen] = [await on(FLAGS.adminLeads), await on(FLAGS.adminOlderLeads)];
  const params = await searchParams;
  const query = parseLeadsQuery(params);
  const lead = parseLeadId(params);
  const older = olderOpen ? parseOlderId(params) : null;
  return (
    <>
      <AlertBell staff={staff} />
      {!enabled ? (
        <ArrivesIn area="leads" />
      ) : lead ? (
        <OneLead id={lead} query={query} />
      ) : older ? (
        <OneOlderLead staff={staff} id={older} query={query} />
      ) : (
        <Leads staff={staff} query={query} olderOpen={olderOpen} />
      )}
    </>
  );
}
