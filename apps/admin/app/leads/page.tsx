import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { TRACE_HEADER } from "../../lib/log";
import { STAFF_ROUTES } from "../../lib/routes";
import { OneLead } from "./inbox/one-lead";
import { OneOlderLead } from "./inbox/one-older-lead";
import { Leads } from "./leads";
import { parseLeadId, parseLeadsQuery, parseOlderId, type SearchParams } from "./query";

export const metadata: Metadata = { title: "Leads" };

// Leads (A9), behind the admin_leads flag (off: the shell and its one line, and no lead is read). One
// list of the new leads (public.leads) and the older ones, which stay where they are (D22 = B); or one
// lead, when the address names it. An older one opens only behind admin_older_leads.

export default async function LeadsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const staff = await requireStaff(STAFF_ROUTES.leads);
  const enabled = await isFlagEnabled(
    FLAGS.adminLeads,
    ADMIN_DISTINCT_ID,
    undefined,
    undefined,
    (await headers()).get(TRACE_HEADER) ?? undefined,
  );
  if (!enabled) {
    return (
      <AdminShell staff={staff} area="leads">
        <ArrivesIn area="leads" />
      </AdminShell>
    );
  }
  const params = await searchParams;
  const query = parseLeadsQuery(params);
  const lead = parseLeadId(params);
  const olderOpen = await isFlagEnabled(FLAGS.adminOlderLeads, ADMIN_DISTINCT_ID);
  const older = olderOpen ? parseOlderId(params) : null;
  return (
    <AdminShell staff={staff} area="leads">
      {lead ? (
        <OneLead id={lead} query={query} />
      ) : older ? (
        <OneOlderLead staff={staff} id={older} query={query} />
      ) : (
        <Leads staff={staff} query={query} olderOpen={olderOpen} />
      )}
    </AdminShell>
  );
}
