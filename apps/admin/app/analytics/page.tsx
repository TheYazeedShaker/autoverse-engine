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
import { ngenCopy } from "./ngen/copy";
import { Ngen } from "./ngen/ngen";
import { ngenHref, parseNgenQuery } from "./ngen/query";
import { pagesCopy } from "./pages/copy";
import { OurPagesTab } from "./pages/tab";
import { PeriodPicker } from "./period-picker";
import { analyticsHref, parseAnalyticsQuery, TABS, type SearchParams } from "./query";
import { webCopy } from "./web/copy";
import { WebVisits } from "./web/web-visits";
import { rangeWords } from "./words";

export const metadata: Metadata = { title: "Analytics" };

// Analytics (A19b), behind its own flag: off, the shell with its one line, and no figure is read. The
// second tab (visits to the brochures and the showroom) and the third (N-Gen) have a flag of their own each:
// off, the tab isn't there and nothing of it is read. admin_our_pages makes the second one all our own pages.
export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const staff = await requireStaff(STAFF_ROUTES.analytics);
  const trace = (await headers()).get(TRACE_HEADER) ?? undefined;
  const isOn = (flag: string) =>
    isFlagEnabled(flag, ADMIN_DISTINCT_ID, undefined, undefined, trace);
  const [enabled, visits, ourPages, ngen] = await Promise.all([
    isOn(FLAGS.adminAnalytics),
    isOn(FLAGS.adminPageVisits),
    isOn(FLAGS.adminOurPages),
    isOn(FLAGS.adminNgenAnalytics),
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
  const tabs = TABS.filter((t) => (t === "visits" ? visits : t === "ngen" ? ngen : true));
  const tab = pickTab(params.tab, tabs);
  return (
    <AdminShell staff={staff} area="analytics">
      {tabs.length > 1 ? (
        <Tabs
          label={webCopy.tabs.label}
          tabs={tabs.map((id) => ({
            id,
            label:
              id === "ngen"
                ? ngenCopy.tab
                : id === "visits" && ourPages
                  ? pagesCopy.tab
                  : webCopy.tabs[id],
            href: id === "ngen" ? ngenHref({}) : analyticsHref(query, query, id),
          }))}
          current={tab}
          link={Link}
        />
      ) : null}
      {tab === "ngen" ? (
        <Ngen staff={staff} query={parseNgenQuery(params)} />
      ) : tab === "visits" && ourPages ? (
        <OurPagesTab staff={staff} query={query} pages={params.pages} />
      ) : tab === "visits" ? (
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
