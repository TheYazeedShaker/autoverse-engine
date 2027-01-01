import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { brochureSite } from "../../lib/brochures/open-list";
import { brochurePagesOn, readOpenNow } from "../../lib/brochures/offline";
import { readBrochures } from "../../lib/brochures/read";
import { listPictures } from "../../lib/car-pictures/store";
import { requestCars } from "../../lib/cars/car-map";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import type { Logger } from "../../lib/log";
import { mayRead } from "../../lib/overview/read";
import { openAreas } from "../../lib/shell/open-areas";
import { parseAnalyticsQuery } from "../analytics/query";
import { readTotals } from "../analytics/read";
import { readWebVisits } from "../analytics/web/cached";
import { pagesOf } from "../analytics/web/figures";
import { RECORDED_FROM, windowOf } from "../analytics/web/window";
import { configuratorOrigin } from "../catalogue/configurator";
import type { Line } from "./line";
import { linesOf } from "./model";

// Everything the page reads, together. The brochures are the page. The names and the market come from the
// Catalogue, the brochures of the earlier site from the site's own list, and visits and use from Analytics,
// only for a person who may open it. When one of those is missing the page has a gap, and a line says which.

export type Gap = "list" | "noSite" | "visits" | "visitsNotConnected" | "visitsSince" | "names";

export interface Page {
  lines: Line[];
  market: string | null;
  /** The cars nobody has started are in the order of their use. */
  byUse: boolean;
  hasVisits: boolean;
  gaps: Gap[];
}

/** The last 30 days' brochure visits, from the Analytics page's own answer: PostHog isn't asked twice. */
async function readVisits(log: Logger, now: Date) {
  const query = parseAnalyticsQuery({}, now);
  const answer = await readWebVisits(windowOf(query), log);
  if (answer === null || answer === "not_connected") return answer;
  const { pages } = pagesOf("brochure", answer.rows.admin_page_visits, false);
  return {
    byAddress: new Map(pages.map((p) => [p.path, p.visits])),
    partly: query.from < RECORDED_FROM,
  };
}

/**
 * `figures: false`: the lines alone, without asking for visits or use. `pictures`: with the cars' own.
 * `everywhere`: every market, not only the one in the top bar.
 */
export async function loadBrochures(
  staff: StaffMember,
  {
    figures = true,
    pictures = false,
    everywhere = false,
  }: { figures?: boolean; pictures?: boolean; everywhere?: boolean } = {},
): Promise<Page | "missing" | "failed"> {
  const [supabase, log, now] = [await serverClient(), await requestLogger(), new Date()];
  const { from, to } = parseAnalyticsQuery({}, now);
  const analytics = openAreas(staff).then(async (open) => {
    if (!figures || !open.has("analytics")) return { visits: undefined, totals: null };
    const [visits, totals] = await Promise.all([
      isFlagEnabled(FLAGS.adminPageVisits, ADMIN_DISTINCT_ID).then((on) =>
        on ? readVisits(log, now) : undefined,
      ),
      readTotals(supabase, log, "brochures_usage", from, to),
    ]);
    return { visits, totals };
  });
  const [rows, open, { map, market, linked }, { visits, totals }, editor, pages, small] =
    await Promise.all([
      readBrochures(supabase, log),
      readOpenNow(supabase, log),
      requestCars(staff),
      analytics,
      mayRead(supabase, staff, "brochures", log, "w"),
      brochurePagesOn(),
      pictures
        ? isFlagEnabled(FLAGS.adminCarPictures, ADMIN_DISTINCT_ID).then((on) =>
            on ? listPictures(supabase, log) : null,
          )
        : null,
    ]);
  if (rows === "missing") return "missing";
  if (rows === null) return "failed";

  const known = visits && visits !== "not_connected" ? visits : null;
  const lines = linesOf({
    rows,
    open: open === "not_connected" ? [] : (open ?? []),
    cars: map.state === "ok" ? map.cars : [],
    sides: map.state === "ok" ? map.sides : [],
    linked,
    market: everywhere ? null : market,
    pages,
    site: brochureSite(),
    admin: configuratorOrigin(),
    editor: editor === true,
    visits: known?.byAddress ?? null,
    pictures: small,
    used: totals && new Map(totals.map((t) => [`${t.brand_id}/${t.model_id}`, t.used])),
  });
  const gaps: Gap[] = [];
  if (open === null) gaps.push("list");
  if (open === "not_connected") gaps.push("noSite");
  if (map.state !== "ok" && rows.length > 0) gaps.push("names");
  if (visits === null) gaps.push("visits");
  if (visits === "not_connected") gaps.push("visitsNotConnected");
  if (known?.partly) gaps.push("visitsSince");
  return { lines, market, byUse: Boolean(totals?.length), hasVisits: known !== null, gaps };
}
