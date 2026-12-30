import type { Metadata } from "next";
import { headers } from "next/headers";
import { AlertBell } from "../../../components/shell/alert-bell";
import { ArrivesIn } from "../../../components/shell/arrives-in";
import { requireStaff } from "../../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { TRACE_HEADER } from "../../../lib/log";
import { STAFF_ROUTES } from "../../../lib/routes";
import { Brochures } from "../../brochures/brochures";
import { parseBrochuresQuery, type SearchParams } from "../../brochures/query";

export const metadata: Metadata = { title: "Brochures" };

// Brochures (A26, view only), behind the admin_brochures flag. Off: the shell and its one line, and no
// brochure is read.
export default async function BrochuresPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const staff = await requireStaff(STAFF_ROUTES.brochures);
  const enabled = await isFlagEnabled(
    FLAGS.adminBrochures,
    ADMIN_DISTINCT_ID,
    (await headers()).get(TRACE_HEADER) ?? undefined,
  );
  return (
    <>
      <AlertBell staff={staff} />
      {enabled ? (
        <Brochures query={parseBrochuresQuery(await searchParams)} staff={staff} />
      ) : (
        <ArrivesIn area="brochures" />
      )}
    </>
  );
}
