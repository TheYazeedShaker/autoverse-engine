import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { TRACE_HEADER } from "../../lib/log";
import { STAFF_ROUTES } from "../../lib/routes";
import { Cars } from "./cars";
import { parseCarsQuery, type SearchParams } from "./query";

export const metadata: Metadata = { title: "Catalogue" };

// Catalogue (A12), behind the admin_cars flag. Off: the shell and its one line, and no car is read.
export default async function CataloguePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const staff = await requireStaff(STAFF_ROUTES.catalogue);
  const enabled = await isFlagEnabled(
    FLAGS.adminCars,
    ADMIN_DISTINCT_ID,
    undefined,
    undefined,
    (await headers()).get(TRACE_HEADER) ?? undefined,
  );
  return (
    <AdminShell staff={staff} area="catalogue">
      {enabled ? (
        <Cars query={parseCarsQuery(await searchParams)} userId={staff.userId} />
      ) : (
        <ArrivesIn area="catalogue" />
      )}
    </AdminShell>
  );
}
