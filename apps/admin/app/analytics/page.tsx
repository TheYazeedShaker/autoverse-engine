import { pickTab, Tabs } from "@autoverse/ui";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { TRACE_HEADER } from "../../lib/log";
import { STAFF_ROUTES } from "../../lib/routes";
import { Analytics } from "./analytics";
import { PeriodPicker } from "./period-picker";
import { analyticsHref, parseAnalyticsQuery, TABS, type SearchParams } from "./query";
import { webCopy } from "./web/copy";
import { WebVisits } from "./web/web-visits";
import { rangeWords } from "./words";

export const metadata: Metadata = { title: "Analytics" };

// Analytics (A19b), behind its own flag: off, the shell with its one line, and no figure is read. The
// second tab, visits to the brochures and the showroom, has a flag of its own: off, there are no tabs.
export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const staff = await requireStaff(STAFF_ROUTES.analytics);
  const trace = (await headers()).get(TRACE_HEADER) ?? undefined;
  const isOn = (flag: string) =>
    isFlagEnabled(flag, ADMIN_DISTINCT_ID, undefined, undefined, trace);
  const [enabled, visitsEnabled] = await Promise.all([
    isOn(FLAGS.adminAnalytics),
    isOn(FLAGS.adminPageVisits),
  ]);
  if (!enabled) {
    return (
      <AdminShell staff={staff} area="analytics">
        <ArrivesIn area="analytics" />
      </AdminShell>
    );
  }
  const params = await searchParams;
  const query = parseAnalyticsQuery(params, new Date());
  const tab = visitsEnabled ? pickTab(params.tab, TABS) : TABS[0];
  return (
    <AdminShell staff={staff} area="analytics">
      {visitsEnabled ? (
        <Tabs
          label={webCopy.tabs.label}
          tabs={TABS.map((id) => ({
            id,
            label: webCopy.tabs[id],
            href: analyticsHref(query, query, id),
          }))}
          current={tab}
          link={Link}
        />
      ) : null}
      {tab === "visits" ? (
        <>
          <PeriodPicker query={query} tab="visits" />
          <p className="text-dense font-semibold">{rangeWords(query)}</p>
          <WebVisits staff={staff} query={query} />
        </>
      ) : (
        <Analytics staff={staff} query={query} />
      )}
    </AdminShell>
  );
}
