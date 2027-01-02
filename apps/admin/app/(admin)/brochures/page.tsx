import type { Metadata } from "next";
import { headers } from "next/headers";
import { AlertBell } from "../../../components/shell/alert-bell";
import { ArrivesIn } from "../../../components/shell/arrives-in";
import { requireStaff } from "../../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { TRACE_HEADER } from "../../../lib/log";
import { STAFF_ROUTES } from "../../../lib/routes";
import { Brochures } from "../../brochures/brochures";
import { OneBrochure } from "../../brochures/one/one";
import { parseBrochure, parseBrochuresQuery, type SearchParams } from "../../brochures/query";

export const metadata: Metadata = { title: "Brochures" };

/** Publishing waits for the configurator server to make the page. */
export const maxDuration = 60;

// Brochures (A26), behind the admin_brochures flag. Off: the shell and its one line, and no
// brochure is read. With admin_brochures_v2 it is grouped by what to do; without, the table of before.
// One brochure's own page, where it is published and taken down, is behind admin_brochure_publish.
export default async function BrochuresPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const staff = await requireStaff(STAFF_ROUTES.brochures);
  const trace = (await headers()).get(TRACE_HEADER) ?? undefined;
  const [enabled, board, pages] = await Promise.all([
    isFlagEnabled(FLAGS.adminBrochures, ADMIN_DISTINCT_ID, trace),
    isFlagEnabled(FLAGS.adminBrochuresV2, ADMIN_DISTINCT_ID, trace),
    isFlagEnabled(FLAGS.adminBrochurePublish, ADMIN_DISTINCT_ID, trace),
  ]);
  const params = await searchParams;
  const one = pages ? parseBrochure(params.brochure) : null;
  return (
    <>
      <AlertBell staff={staff} />
      {enabled && one ? (
        <OneBrochure ids={one} staff={staff} noDraft={params.draft === "none"} />
      ) : enabled ? (
        <Brochures
          query={parseBrochuresQuery(params)}
          staff={staff}
          board={board}
          viewOnly={!pages}
        />
      ) : (
        <ArrivesIn area="brochures" />
      )}
    </>
  );
}
