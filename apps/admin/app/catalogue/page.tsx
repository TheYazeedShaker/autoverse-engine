import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { TRACE_HEADER } from "../../lib/log";
import { STAFF_ROUTES } from "../../lib/routes";
import { Cars } from "./cars";
import { ImportCars } from "./import/import-cars";
import { parseCarsQuery, type SearchParams } from "./query";

export const metadata: Metadata = { title: "Catalogue" };

// Catalogue (A12), behind the admin_cars flag. Off: the shell and its one line, and no car is read.
// Bringing today's cars in has a flag of its own and is for owners; for anyone else the address is the
// list. The database checks both again.
export default async function CataloguePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const staff = await requireStaff(STAFF_ROUTES.catalogue);
  const trace = (await headers()).get(TRACE_HEADER) ?? undefined;
  const isOn = (flag: string) =>
    isFlagEnabled(flag, ADMIN_DISTINCT_ID, undefined, undefined, trace);
  const isOwner = staff.role === "superadmin";
  const [enabled, mayImport] = await Promise.all([
    isOn(FLAGS.adminCars),
    isOwner ? isOn(FLAGS.adminCarsImport) : false,
  ]);
  const query = parseCarsQuery(await searchParams);
  return (
    <AdminShell staff={staff} area="catalogue">
      {!enabled ? (
        <ArrivesIn area="catalogue" />
      ) : mayImport && query.importing ? (
        <ImportCars />
      ) : (
        <Cars query={query} userId={staff.userId} mayImport={mayImport} />
      )}
    </AdminShell>
  );
}
