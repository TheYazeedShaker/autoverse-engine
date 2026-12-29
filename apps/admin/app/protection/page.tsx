import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { TRACE_HEADER } from "../../lib/log";
import { STAFF_ROUTES } from "../../lib/routes";
import { parseProtectionQuery, type SearchParams } from "./query";
import { Protection } from "./protection";

export const metadata: Metadata = { title: "Protection" };

// Protection (A19), behind the admin_protection flag. Off: the shell and its one line, and
// nothing is read, here or on today's server.
export default async function ProtectionPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const staff = await requireStaff(STAFF_ROUTES.protection);
  const enabled = await isFlagEnabled(
    FLAGS.adminProtection,
    ADMIN_DISTINCT_ID,
    undefined,
    undefined,
    (await headers()).get(TRACE_HEADER) ?? undefined,
  );
  return (
    <AdminShell staff={staff} area="protection">
      {enabled ? (
        <Protection query={parseProtectionQuery(await searchParams)} staff={staff} />
      ) : (
        <ArrivesIn area="protection" />
      )}
    </AdminShell>
  );
}
