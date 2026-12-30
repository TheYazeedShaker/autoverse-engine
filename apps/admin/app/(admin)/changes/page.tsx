import type { Metadata } from "next";
import { AlertBell } from "../../../components/shell/alert-bell";
import { ArrivesIn } from "../../../components/shell/arrives-in";
import { requireStaff } from "../../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { STAFF_ROUTES } from "../../../lib/routes";
import { parseChangesQuery, type SearchParams } from "../../changes/query";
import { AuditTrail } from "../../changes/trail";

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
    <>
      <AlertBell staff={staff} />
      {enabled ? (
        <AuditTrail query={parseChangesQuery(await searchParams, new Date())} staff={staff} />
      ) : (
        <ArrivesIn area="changes" />
      )}
    </>
  );
}
