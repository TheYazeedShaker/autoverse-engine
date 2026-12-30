import type { Metadata } from "next";
import { headers } from "next/headers";
import { AlertBell } from "../../../components/shell/alert-bell";
import { ArrivesIn } from "../../../components/shell/arrives-in";
import { requireStaff } from "../../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { TRACE_HEADER } from "../../../lib/log";
import { STAFF_ROUTES } from "../../../lib/routes";
import { parseTab, type SearchParams } from "../../system/query";
import { System } from "../../system/system";

export const metadata: Metadata = { title: "System" };

// System (A7b), behind the admin_system flag. Off: the shell and its one line, and nothing is read. Its forms
// have a flag of their own, admin_system_edit. Viewers, sales, finance, artists, advisors, marketing and HR are refused either way.
export default async function SystemPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const staff = await requireStaff(STAFF_ROUTES.system);
  const trace = (await headers()).get(TRACE_HEADER) ?? undefined;
  const [enabled, edit] = await Promise.all([
    isFlagEnabled(FLAGS.adminSystem, ADMIN_DISTINCT_ID, trace),
    isFlagEnabled(FLAGS.adminSystemEdit, ADMIN_DISTINCT_ID, trace),
  ]);
  return (
    <>
      <AlertBell staff={staff} />
      {enabled ? (
        <System staff={staff} tab={parseTab(await searchParams)} edit={edit} />
      ) : (
        <ArrivesIn area="system" />
      )}
    </>
  );
}
