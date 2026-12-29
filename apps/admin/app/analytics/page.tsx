import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { TRACE_HEADER } from "../../lib/log";
import { STAFF_ROUTES } from "../../lib/routes";
import { Analytics } from "./analytics";
import { parseAnalyticsQuery, type SearchParams } from "./query";

export const metadata: Metadata = { title: "Analytics" };

// Analytics (A19b), behind its own flag: off, the shell with its one line, and no figure is read.
export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const staff = await requireStaff(STAFF_ROUTES.analytics);
  const enabled = await isFlagEnabled(
    FLAGS.adminAnalytics,
    ADMIN_DISTINCT_ID,
    undefined,
    undefined,
    (await headers()).get(TRACE_HEADER) ?? undefined,
  );
  return (
    <AdminShell staff={staff} area="analytics">
      {enabled ? (
        <Analytics staff={staff} query={parseAnalyticsQuery(await searchParams, new Date())} />
      ) : (
        <ArrivesIn area="analytics" />
      )}
    </AdminShell>
  );
}
