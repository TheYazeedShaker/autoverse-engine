import { Button, pickTab, Tabs } from "@autoverse/ui";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { TRACE_HEADER } from "../../lib/log";
import { STAFF_ROUTES } from "../../lib/routes";
import { leadsCopy } from "./copy";
import { OlderLeads } from "./older-leads";
import { parseOlderQuery, type SearchParams } from "./older-query";

export const metadata: Metadata = { title: "Leads" };

// Leads (A9), behind the admin_leads flag (off: the shell and its one line, and no lead is read).
// Two tabs, each at its own address: the inbox, which waits for the database's masked read of the new
// leads (inbox/types.ts), and the older leads, read-only (D22 = B). Until the inbox has its read, the
// page opens on the older leads.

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
    "older",
  );
  return (
    <AdminShell staff={staff} area="leads">
      <Tabs label={leadsCopy.tabs.label} tabs={TABS} current={tab} link={Link} />
      {tab === "older" ? (
        <OlderLeads query={parseOlderQuery(params, new Date())} />
      ) : (
        <section className="admin-card border-admin-line text-dense flex flex-col items-start gap-3 rounded-lg border px-4 py-4">
          <h2 className="font-semibold">{leadsCopy.inboxNotReady.title}</h2>
          <p className="text-admin-ink-muted">{leadsCopy.inboxNotReady.sentence}</p>
          <Button asChild variant="secondary" className="min-h-11">
            <Link href="/leads?tab=older">{leadsCopy.inboxNotReady.action}</Link>
          </Button>
        </section>
      )}
    </AdminShell>
  );
}
