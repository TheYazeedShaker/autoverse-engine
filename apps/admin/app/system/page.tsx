import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { TRACE_HEADER } from "../../lib/log";
import { STAFF_ROUTES } from "../../lib/routes";
import { parseTab, type SearchParams } from "./query";
import { System } from "./system";

export const metadata: Metadata = { title: "System" };

// System (A7b), view only, behind the admin_system flag. Off: the shell and its one line, and nothing is
// read. Viewers, sales, finance, artists, advisors, marketing and HR are refused either way.
export default async function SystemPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const staff = await requireStaff(STAFF_ROUTES.system);
  const enabled = await isFlagEnabled(
    FLAGS.adminSystem,
    ADMIN_DISTINCT_ID,
    undefined,
    undefined,
    (await headers()).get(TRACE_HEADER) ?? undefined,
  );
  return (
    <AdminShell staff={staff} area="system">
      {enabled ? (
        <System staff={staff} tab={parseTab(await searchParams)} />
      ) : (
        <ArrivesIn area="system" />
      )}
    </AdminShell>
  );
}
