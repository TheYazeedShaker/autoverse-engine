import { pickTab, Tabs } from "@autoverse/ui";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "../../../components/link";
import { AlertBell } from "../../../components/shell/alert-bell";
import { ArrivesIn } from "../../../components/shell/arrives-in";
import { requireStaff } from "../../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { TRACE_HEADER } from "../../../lib/log";
import { STAFF_ROUTES } from "../../../lib/routes";
import { Analytics } from "../../analytics/analytics";
import { ngenCopy } from "../../analytics/ngen/copy";
import { Ngen } from "../../analytics/ngen/ngen";
import { ngenHref, parseNgenQuery } from "../../analytics/ngen/query";
import { pagesCopy } from "../../analytics/pages/copy";
import { OurPagesTab } from "../../analytics/pages/tab";
import { PeriodPicker } from "../../analytics/period-picker";
import { analyticsHref, parseAnalyticsQuery, TABS, type SearchParams } from "../../analytics/query";
import { webCopy } from "../../analytics/web/copy";
import { WebVisits } from "../../analytics/web/web-visits";
import { rangeWords } from "../../analytics/words";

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
  const isOn = (flag: string) => isFlagEnabled(flag, ADMIN_DISTINCT_ID, trace);
  const [enabled, visits, ourPages, ngen] = await Promise.all([
    isOn(FLAGS.adminAnalytics),
    isOn(FLAGS.adminPageVisits),
    isOn(FLAGS.adminOurPages),
    isOn(FLAGS.adminNgenAnalytics),
  ]);
  if (!enabled) {
    return (
      <>
        <AlertBell staff={staff} />
        <ArrivesIn area="analytics" />
      </>
    );
  }
  const params = await searchParams;
  const query = parseAnalyticsQuery(params, new Date());
  const tabs = TABS.filter((t) => (t === "visits" ? visits : t === "ngen" ? ngen : true));
  const tab = pickTab(params.tab, tabs);
  return (
    <>
      <AlertBell staff={staff} />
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
    </>
  );
}
