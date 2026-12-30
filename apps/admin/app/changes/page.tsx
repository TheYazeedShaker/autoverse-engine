import type { Metadata } from "next";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { STAFF_ROUTES } from "../../lib/routes";
import { parseChangesQuery, type SearchParams } from "./query";
import { AuditTrail } from "./trail";

export const metadata: Metadata = { title: "Changes" };

// Changes (A7b): the audit trail, read only. Every staff role may open it; the database decides which
// rows each one gets. Behind admin_changes: off, the shell and its one line, and the log isn't read.
export default async function ChangesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const staff = await requireStaff(STAFF_ROUTES.changes);
  const enabled = await isFlagEnabled(FLAGS.adminChanges, ADMIN_DISTINCT_ID);
  return (
    <AdminShell staff={staff} area="changes">
      {enabled ? (
        <AuditTrail query={parseChangesQuery(await searchParams, new Date())} staff={staff} />
      ) : (
        <ArrivesIn area="changes" />
      )}
    </AdminShell>
  );
}
