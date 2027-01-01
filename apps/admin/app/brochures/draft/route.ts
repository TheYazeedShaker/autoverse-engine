import { NextResponse, type NextRequest } from "next/server";
import { requireStaff } from "../../../lib/auth/guard";
import { requestLogger } from "../../../lib/auth/server";
import { brochurePagesOn } from "../../../lib/brochures/offline";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { liveConfig } from "../../../lib/live/read";
import { STAFF_ROUTES } from "../../../lib/routes";
import { draftLink } from "../one/server";
import { brochureHref, parseBrochure } from "../query";

// Opens a brochure's draft: a private link made for this press, which works for 15 minutes. It goes straight to the
// person's browser and is written down nowhere.

export async function GET(request: NextRequest) {
  await requireStaff(STAFF_ROUTES.brochuresDraft);
  const ids = parseBrochure(request.nextUrl.searchParams.get("brochure"));
  const on =
    (await isFlagEnabled(FLAGS.adminBrochures, ADMIN_DISTINCT_ID)) && (await brochurePagesOn());
  const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
  if (!on || !ids) return new Response(null, { status: 404, headers });
  const link = await draftLink(liveConfig(), ids, await requestLogger());
  return new NextResponse(null, {
    status: 303,
    headers: { ...headers, Location: link ?? `${brochureHref(ids)}&draft=none` },
  });
}
