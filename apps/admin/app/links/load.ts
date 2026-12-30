import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { requestCars } from "../../lib/cars/car-map";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { openAreas } from "../../lib/shell/open-areas";
import { readOurPages } from "../analytics/pages/posthog";
import { parseAnalyticsQuery, pagesHref } from "../analytics/query";
import { windowOf } from "../analytics/web/window";
import { loadBrochures } from "../brochures/load";
import { linksCopy as copy } from "./copy";
import type { OwnLinks, StaffLink, Visits } from "./model";
import { readStaffLinks, type LinksAnswer } from "./read";

// What the Links page reads: the list, then, without holding the list up, the brochures and configurators that
// have pages of their own, and the visits from Analytics' own answer.

const toLink = (l: LinksAnswer["links"][number]): StaffLink => ({
  id: l.id,
  group: l.group,
  name: l.name,
  purpose: l.purpose,
  audience: l.audience,
  languages: l.languages,
  url: l.url,
  access: l.access,
  offline: l.offline,
  hidden: l.hidden,
  roles: l.roles,
  countedAs: l.counted_as,
  updatedAt: l.updated_at,
  check: l.check_ok === null || !l.checked_at ? null : { ok: l.check_ok, at: l.checked_at },
});

export async function loadLinks(): Promise<
  { canChange: boolean; links: StaffLink[] } | "missing" | "failed"
> {
  const read = await readStaffLinks(await serverClient(), await requestLogger());
  return typeof read === "string"
    ? read
    : { canChange: read.can_change, links: read.links.map(toLink) };
}

/** Only for a person who can open those pages, and only counted, never listed again here. */
export async function loadOwn(staff: StaffMember): Promise<OwnLinks[]> {
  const open = await openAreas(staff);
  const [brochures, cars] = await Promise.all([
    open.has("brochures") ? loadBrochures(staff, { figures: false }) : null,
    open.has("catalogue") ? requestCars(staff) : null,
  ]);
  const own: OwnLinks[] = [];
  const live =
    brochures && typeof brochures !== "string"
      ? brochures.lines.filter((l) => l.state === "published").length
      : 0;
  if (live > 0)
    own.push({
      group: "send",
      label: copy.own.brochures(live),
      note: copy.own.brochuresNote,
      href: "/brochures",
      go: copy.own.openBrochures,
    });
  const sides = cars?.map.state === "ok" ? cars.map.sides.length : 0;
  if (sides > 0)
    own.push({
      group: "demos",
      label: copy.own.configurators(sides),
      note: copy.own.configuratorsNote,
      href: "/catalogue",
      go: copy.own.openCatalogue,
    });
  return own;
}

/** The last 30 days' visits by what counts them; null for a person who can't open Analytics, or without it. */
export async function loadVisits(staff: StaffMember): Promise<Visits | null> {
  const isOn = (flag: string) => isFlagEnabled(flag, ADMIN_DISTINCT_ID);
  const [open, visits, ours] = await Promise.all([
    openAreas(staff),
    isOn(FLAGS.adminPageVisits),
    isOn(FLAGS.adminOurPages),
  ]);
  if (!open.has("analytics") || !visits || !ours) return null;
  const query = parseAnalyticsQuery({}, new Date());
  const answer = await readOurPages(windowOf(query), await requestLogger());
  if (answer === null || answer === "not_connected") return null;
  const counted = new Set<string>(answer.rows.our_pages_since.map(([group]) => group));
  const now = new Map(
    answer.rows.our_pages_totals.flatMap((r) => (r[1] === "now" ? [[r[0], r[2]] as const] : [])),
  );
  return Object.fromEntries(
    // A group's or a page's own count; one that nothing has ever counted is left out, never 0.
    [...new Set([...counted, "pitch intro", "pitch investor"])].flatMap((scope) => {
      const group = scope.split(" ")[0]!;
      if (!counted.has(group)) return [];
      return [[scope, { count: now.get(scope) ?? 0, href: pagesHref(query, {}, group) }]];
    }),
  );
}
