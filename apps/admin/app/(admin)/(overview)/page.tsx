import type { Metadata } from "next";
import { headers } from "next/headers";
import { Overview } from "../../../components/overview/overview";
import { OverviewV2 } from "../../../components/overview/v2/overview";
import { AlertBell } from "../../../components/shell/alert-bell";
import { ArrivesIn } from "../../../components/shell/arrives-in";
import { requireStaff } from "../../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { TRACE_HEADER } from "../../../lib/log";
import { STAFF_ROUTES } from "../../../lib/routes";
import { AskName } from "../../profile/ask-name";

export const metadata: Metadata = { title: "Overview" };

// Overview (A6), behind its own flag: off, the page is the shell and the one line it had before. The new
// one has a flag of its own and takes the first one's place while that is on.
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ as?: string | string[] }>;
}) {
  const staff = await requireStaff(STAFF_ROUTES.home);
  const trace = (await headers()).get(TRACE_HEADER) ?? undefined;
  const [first, second] = await Promise.all(
    [FLAGS.adminOverview, FLAGS.adminOverviewV2].map((flag) =>
      isFlagEnabled(flag, ADMIN_DISTINCT_ID, trace),
    ),
  );
  const { as } = await searchParams;
  return (
    <>
      <AlertBell staff={staff} />
      <AskName staff={staff} />
      {second ? (
        <OverviewV2 staff={staff} as={as} />
      ) : first ? (
        <Overview staff={staff} as={as} />
      ) : (
        <ArrivesIn area="overview" />
      )}
    </>
  );
}
