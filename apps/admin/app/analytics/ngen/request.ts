import { headers } from "next/headers";
import { cache } from "react";
import type { StaffMember } from "../../../lib/auth/decide";
import { requestLogger, serverClient } from "../../../lib/auth/server";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { TRACE_HEADER } from "../../../lib/log";
import { openAreas } from "../../../lib/shell/open-areas";
import { readNgen } from "./read";

/** Read once for each request and client, however many parts of the page ask. */
export const requestNgen = cache(async (days: number, client: string | null) =>
  readNgen(await serverClient(), days, client, await requestLogger()),
);

/** Whether other pages may show N-Gen's figures and link to them: Analytics is open, and their flag is on. */
export const ngenIsOpen = cache(async (staff: StaffMember): Promise<boolean> => {
  const trace = (await headers()).get(TRACE_HEADER) ?? undefined;
  const [open, on] = await Promise.all([
    openAreas(staff),
    isFlagEnabled(FLAGS.adminNgenAnalytics, ADMIN_DISTINCT_ID, undefined, undefined, trace),
  ]);
  return on && open.has("analytics");
});
