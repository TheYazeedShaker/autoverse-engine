import { pickTab, Tabs } from "@autoverse/ui";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { TRACE_HEADER } from "../../lib/log";
import { STAFF_ROUTES } from "../../lib/routes";
import { leadsCopy } from "./copy";
import { Inbox } from "./inbox/inbox";
import { parseInboxQuery, parseLeadId } from "./inbox/query";
import { OlderLeads } from "./older-leads";
import { parseOlderQuery, type SearchParams } from "./older-query";

export const metadata: Metadata = { title: "Leads" };

// Leads (A9), behind the admin_leads flag (off: the shell and its one line, and no lead is read).
// Two tabs, each at its own address: the inbox (new leads, public.leads) and the older leads,
// read-only (D22 = B).

const TABS = [
  {
    id: "inbox",
    // A short word: padded to the 44 px every target has.
    label: <span className="min-w-11 text-center">{leadsCopy.tabs.inbox}</span>,
    href: "/leads?tab=inbox",
  },
  { id: "older", label: leadsCopy.tabs.older, href: "/leads?tab=older" },
];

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
  const tab = pickTab(
    params.tab,
    TABS.map((t) => t.id),
    "inbox",
  );
  return (
    <AdminShell staff={staff} area="leads">
      <Tabs label={leadsCopy.tabs.label} tabs={TABS} current={tab} link={Link} />
      {tab === "older" ? (
        <OlderLeads query={parseOlderQuery(params, new Date())} />
      ) : (
        <Inbox query={parseInboxQuery(params)} leadId={parseLeadId(params)} userId={staff.userId} />
      )}
    </AdminShell>
  );
}
