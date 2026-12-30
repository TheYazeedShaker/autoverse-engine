import type { Metadata } from "next";
import { headers } from "next/headers";
import { AlertBell } from "../../../components/shell/alert-bell";
import { ArrivesIn } from "../../../components/shell/arrives-in";
import { requireStaff } from "../../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { TRACE_HEADER } from "../../../lib/log";
import { STAFF_ROUTES } from "../../../lib/routes";
import { Cars } from "../../catalogue/cars";
import { parseCarsQuery, type SearchParams } from "../../catalogue/query";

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
    (await headers()).get(TRACE_HEADER) ?? undefined,
  );
  return (
    <>
      <AlertBell staff={staff} />
      {enabled ? (
        <Cars query={parseCarsQuery(await searchParams)} staff={staff} />
      ) : (
        <ArrivesIn area="catalogue" />
      )}
    </>
  );
}
