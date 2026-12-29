import type { Metadata } from "next";
import { headers } from "next/headers";
import { Overview } from "../components/overview/overview";
import { AdminShell, ArrivesIn } from "../components/shell/admin-shell";
import { requireStaff } from "../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../lib/flags";
import { TRACE_HEADER } from "../lib/log";
import { STAFF_ROUTES } from "../lib/routes";

export const metadata: Metadata = { title: "Overview" };

// Overview (A6), behind its own flag: off, the page is the shell and the one line it had before.
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ as?: string | string[] }>;
}) {
  const staff = await requireStaff(STAFF_ROUTES.home);
  const enabled = await isFlagEnabled(
    FLAGS.adminOverview,
    ADMIN_DISTINCT_ID,
    undefined,
    undefined,
    (await headers()).get(TRACE_HEADER) ?? undefined,
  );
  return (
    <AdminShell staff={staff} area="overview">
      {enabled ? (
        <Overview staff={staff} as={(await searchParams).as} />
      ) : (
        <ArrivesIn area="overview" />
      )}
    </AdminShell>
  );
}
