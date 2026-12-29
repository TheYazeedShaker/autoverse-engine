import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { TRACE_HEADER } from "../../lib/log";
import { STAFF_ROUTES } from "../../lib/routes";
import { parseWhereQuery, type SearchParams } from "./query";
import { WhereShown } from "./where";

export const metadata: Metadata = { title: "Where it's shown" };

// Where it's shown (A17), behind the admin_distribution flag. Off: the shell and its one line, and
// nothing is read, here or on today's server.
export default async function DistributionPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const staff = await requireStaff(STAFF_ROUTES.distribution);
  const enabled = await isFlagEnabled(
    FLAGS.adminDistribution,
    ADMIN_DISTINCT_ID,
    undefined,
    undefined,
    (await headers()).get(TRACE_HEADER) ?? undefined,
  );
  return (
    <AdminShell staff={staff} area="distribution">
      {enabled ? (
        <WhereShown query={parseWhereQuery(await searchParams)} staff={staff} />
      ) : (
        <ArrivesIn area="distribution" />
      )}
    </AdminShell>
  );
}
