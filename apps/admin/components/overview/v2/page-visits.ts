import { pagesOf, type Kind } from "../../../app/analytics/web/figures";
import { pageCars } from "../../../app/analytics/web/page-cars";
import { parseAnalyticsQuery } from "../../../app/analytics/query";
import { dayWords } from "../../../app/analytics/words";
import type { StaffMember } from "../../../lib/auth/decide";
import { askPageVisits } from "../../../lib/overview/asks";
import { placesOf } from "./parts";

export const PAGES_HREF: Record<Kind, string> = {
  brochure: "/analytics?period=30d&tab=visits&pages=brochures",
  showroom: "/analytics?period=30d&tab=visits&pages=showroom",
};

export interface Visited {
  visits: number;
  /** The first day counted, in words, while that is inside the 30 days. */
  since: string | null;
}

/**
 * The last 30 days' visits to the brochures or the showroom, as Analytics' second tab counts them. With a
 * market chosen, those of its cars' pages. "off": not shown, or never counted; null: couldn't be read.
 */
export async function pageVisits(staff: StaffMember, kind: Kind): Promise<Visited | "off" | null> {
  const [answer, { scope, sides, directory, market }] = await Promise.all([
    askPageVisits(),
    placesOf(staff),
  ]);
  if (answer === "off" || answer === null) return answer;
  const first = answer.since[kind];
  if (!first) return "off";
  const { now, pages } = pagesOf(kind, answer.rows, false);
  const about = pageCars(sides, scope, directory);
  return {
    visits:
      market === null
        ? now.visits
        : pages.reduce((n, p) => n + (about(kind, p.path).inScope ? p.visits : 0), 0),
    since: first > parseAnalyticsQuery({}, new Date()).from ? dayWords(first) : null,
  };
}
