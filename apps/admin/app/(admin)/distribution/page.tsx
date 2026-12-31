import type { Metadata } from "next";
import { headers } from "next/headers";
import { AlertBell } from "../../../components/shell/alert-bell";
import { ArrivesIn } from "../../../components/shell/arrives-in";
import { requireStaff } from "../../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { TRACE_HEADER } from "../../../lib/log";
import { STAFF_ROUTES } from "../../../lib/routes";
import { parseWhereQuery, type SearchParams } from "../../distribution/query";
import { WhereShown } from "../../distribution/where";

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
    (await headers()).get(TRACE_HEADER) ?? undefined,
  );
  return (
    <>
      <AlertBell staff={staff} />
      {enabled ? (
        <WhereShown
          query={parseWhereQuery(await searchParams)}
          staff={staff}
          changes={await isFlagEnabled(FLAGS.adminDistributionEdit, ADMIN_DISTINCT_ID)}
        />
      ) : (
        <ArrivesIn area="distribution" />
      )}
    </>
  );
}
