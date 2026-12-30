import "server-only";
import { z } from "zod";
import type { Logger } from "../../../lib/log";
import { keptRead } from "../web/cached";
import { moment, runQuery, type WebConfig } from "../web/posthog";
import type { Window } from "../web/window";
import { PAGE_GROUPS } from "./model";

// Our own pages from PostHog: eight fixed queries, two at a time, with only the period's moments varying,
// and five of them again for one brand, market or car of the brochures or the showroom.
//
// WHICH PAGES. Told by the label each sends with its events, never by an address: the showcase and the website
// send `site`, the profile and the pricing page `page`, the pitch `deck`. An event without one is not ours.
// Left out: a page opened on a developer's machine, on a preview, or to test the tracking.
//
// NEVER READ: the `recipient` a link to the pitch or the profile can carry, a person's properties, or an
// address with what follows its path.

const GROUP = `multiIf(
      properties.site = 'website', 'website',
      properties.site = 'showcase' AND properties.page_type = 'brochure', 'brochures',
      properties.site = 'showcase', 'showroom',
      properties.page = 'company-profile', 'profile',
      properties.page = 'rate-card', 'pricing',
      isNotNull(properties.deck), 'pitch',
      '')`;

/** Seconds. A tab left open for days counts as half an hour, not as days of reading. */
const LONGEST_STAY = 1800;

/**
 * What the brochures' and the showroom's pages say about their brand and market, for owners.ts: "<brand> <market>
 * <page type>". The brand is the address's own id, or the label of a page about a car: elsewhere that label can
 * be left over from the page before. Anything but plain letters and digits is left out: anyone can send an event.
 */
const clean = (text: string, shape: string) =>
  `if(match(${text}, '^[${shape}]+$') AND length(${text}) <= 80, ${text}, '')`;
const TAG = `if(grp IN ('brochures', 'showroom'), concat(${clean("owner", "a-z0-9_-")}, ' ', ${clean("sold", "A-Z")}, ' ', ${clean("kind", "a-z0-9_-")}), '')`;
const SENT_TAG = /^[a-z0-9_-]{0,80} [A-Z]{0,80} [a-z0-9_-]{0,80}$/;
/** An address that may go into a query; another one is nobody's page. */
export const PLAIN_PAGE = /^\/[a-z0-9_./-]{0,200}$/i;

/** One brand, market or car of a group: the tags it has, and for a car its pages. */
export interface Part {
  group: "brochures" | "showroom";
  tags: string[];
  pages: string[] | null;
}
/** The part as a condition. Only plain tags and addresses get in; anything else stops the read. */
function within({ group, tags, pages }: Part): string {
  if (!["brochures", "showroom"].includes(group)) throw new Error("not a group with parts");
  const list = (values: string[], shape: RegExp) => {
    if (values.length === 0 || !values.every((v) => shape.test(v))) throw new Error("not a part");
    return values.map((v) => `'${v}'`).join(", ");
  };
  return `
    AND grp = '${group}'
    AND tag IN (${list(tags, SENT_TAG)})${pages ? `\n    AND page IN (${list(pages, PLAIN_PAGE)})` : ""}`;
}

const events = (from: string, w: Window, names: string, part?: Part) => `
  SELECT
    event,
    timestamp,
    properties.$session_id AS session,
    person_id AS person,
    if(timestamp >= ${moment(w.from)}, 'now', 'before') AS period,
    ${GROUP} AS grp,
    if(grp = 'pitch', ifNull(properties.deck, ''), ifNull(properties.$pathname, '')) AS page,
    ifNull(properties.brochure_slug, '-') AS slug,
    lower(multiIf(
      startsWith(page, '/brands/'), splitByChar('/', page)[3],
      endsWith(page, concat('/', slug)), ifNull(properties.brand, ''),
      '')) AS owner,
    upper(ifNull(properties.market, '')) AS sold,
    if(owner = '', lower(ifNull(properties.page_type, '')), '') AS kind,
    ${TAG} AS tag,
    properties.model AS model,
    if(toFloat(properties.$prev_pageview_duration) > ${LONGEST_STAY}, ${LONGEST_STAY}, toFloat(properties.$prev_pageview_duration)) AS seconds,
    ifNull(properties.$device_type, '') AS device,
    ifNull(properties.$geoip_country_code, '') AS country,
    ifNull(properties.$browser_language, '') AS language,
    ifNull(properties.$referring_domain, '') AS referrer,
    ifNull(properties.utm_campaign, '') AS campaign,
    ifNull(coalesce(properties.section, properties.page_title), '') AS section,
    ifNull(toInt(properties.page_number), 0) AS place,
    ifNull(toInt(properties.pages_total), 0) AS pages,
    ifNull(coalesce(properties.cta, properties.label, properties.$el_text), '') AS label,
    ifNull(coalesce(properties.href, properties.$external_click_url), '') AS href
  FROM events
  WHERE timestamp >= ${from}
    AND timestamp < ${moment(w.until)}
    AND event IN (${names})
    AND grp != ''
    AND NOT (ifNull(properties.$host, '') LIKE 'localhost%' OR ifNull(properties.$host, '') LIKE '127.%')
    AND NOT (grp NOT IN ('brochures', 'showroom') AND ifNull(properties.$host, '') LIKE '%.vercel.app')
    AND NOT (ifNull(properties.$current_url, '') LIKE '%ph_debug=%')${part ? within(part) : ""}`;
const both = (w: Window, names: string, part?: Part) => events(moment(w.before), w, names, part);
const visitsWith = (event: string) => `count(DISTINCT if(event = '${event}', session, NULL))`;

export const PAGE_QUERIES = {
  /** Each group, each of its pages, and all of them: counted by themselves, since one visit can be in several. */
  our_pages_totals: (w: Window, part?: Part) => `
SELECT
  arrayJoin(['all', grp, concat(grp, ' ', page)]) AS scope,
  period,
  ${visitsWith("$pageview")} AS visits,
  count(DISTINCT if(event = '$pageview', person, NULL)) AS visitors,
  ${visitsWith("configurator_opened")} AS configurator,
  ${visitsWith("gallery_used")} AS gallery,
  ${visitsWith("cta_clicked")} AS buttons,
  max(if(endsWith(page, concat('/', slug)), model, NULL)) AS model,
  countIf(event = '$pageview') AS openings,
  countIf(event = '$pageleave' AND isNotNull(seconds)) AS measured,
  round(quantileIf(0.5)(ifNull(seconds, 0), event = '$pageleave' AND isNotNull(seconds)), 1) AS middle,
  toString(toTimeZone(maxIf(timestamp, event = '$pageview'), 'UTC')) AS last
FROM (${both(w, "'$pageview', '$pageleave', 'configurator_opened', 'gallery_used', 'cta_clicked'", part)})
GROUP BY scope, period
ORDER BY visits DESC
LIMIT 5000`,
  our_pages_days: (w: Window, part?: Part) => `
SELECT arrayJoin(['all', grp]) AS scope,
  toString(toDate(toTimeZone(timestamp, 'Africa/Cairo'))) AS day,
  count(DISTINCT session) AS visits
FROM (${both(w, "'$pageview'", part)})
GROUP BY scope, day
ORDER BY day
LIMIT 10000`,
  /** Each visit once, by what its first page said. */
  our_pages_audience: (w: Window, part?: Part) => `
SELECT scope,
  arrayJoin([concat('device ', first_device), concat('country ', first_country), concat('language ', first_language),
    concat('from ', first_referrer), concat('campaign ', first_campaign)]) AS what,
  count() AS visits
FROM (
  SELECT scope, session,
    argMin(device, timestamp) AS first_device,
    argMin(country, timestamp) AS first_country,
    argMin(language, timestamp) AS first_language,
    argMin(referrer, timestamp) AS first_referrer,
    argMin(campaign, timestamp) AS first_campaign
  FROM (
    SELECT arrayJoin(['all', grp]) AS scope, session, timestamp, device, country, language, referrer, campaign
    FROM (${both(w, "'$pageview'", part)})
    WHERE period = 'now' AND isNotNull(session)
  )
  GROUP BY scope, session
)
GROUP BY scope, what
ORDER BY visits DESC
LIMIT 5000`,
  our_pages_sections: (w: Window, part?: Part) => `
SELECT grp, section, min(place) AS first_place, count(DISTINCT session) AS visits
FROM (${both(w, "'section_viewed', 'profile_page_viewed'", part)})
WHERE period = 'now' AND section != ''
GROUP BY grp, section
ORDER BY visits DESC
LIMIT 1000`,
  /** On the pitch and the pricing page only the presses that lead out: the rest is moving between slides. */
  our_pages_buttons: (w: Window, part?: Part) => `
SELECT grp, if(event = 'profile_downloaded', 'Download', label) AS button, href, period, count() AS clicks
FROM (${both(w, "'cta_clicked', 'profile_link_clicked', 'profile_downloaded', '$autocapture'", part)})
WHERE event != '$autocapture' OR (grp IN ('pitch', 'pricing') AND href != '')
GROUP BY grp, button, href, period
ORDER BY clicks DESC
LIMIT 2000`,
  our_pages_problems: (w: Window) => `
SELECT grp, page, countIf(event = '$dead_click') AS dead, countIf(event = '$rageclick') AS repeated
FROM (${both(w, "'$dead_click', '$rageclick'")})
WHERE period = 'now'
GROUP BY grp, page
ORDER BY dead + repeated DESC
LIMIT 200`,
  /** What the brochures' and the showroom's pages say about themselves, with the visits that say it. */
  our_pages_tags: (w: Window) => `
SELECT grp, tag, ${visitsWith("$pageview")} AS visits
FROM (${both(w, "'$pageview', '$pageleave', 'configurator_opened', 'gallery_used', 'cta_clicked', 'section_viewed'")})
WHERE tag != ''
GROUP BY grp, tag
ORDER BY visits DESC
LIMIT 1000`,
  /** The first day of each group in the last 400: before it there is no figure, never a 0. */
  our_pages_since: (w: Window) => `
SELECT grp, toString(toDate(toTimeZone(min(timestamp), 'Africa/Cairo'))) AS since
FROM (${events(`${moment(w.until)} - INTERVAL 400 DAY`, w, "'$pageview'")})
GROUP BY grp
LIMIT 20`,
};
export type PageQuery = keyof typeof PAGE_QUERIES;

const count = z.number().int().nonnegative();
const text = z.string();
const group = z.enum(PAGE_GROUPS);
const period = z.enum(["now", "before"]);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Rows = {
  our_pages_totals: z.array(
    z.tuple([
      text,
      period,
      count,
      count,
      count,
      count,
      count,
      text.nullable(),
      count,
      count,
      // No value at all has no middle.
      z.number().nonnegative().nullable(),
      text,
    ]),
  ),
  our_pages_days: z.array(z.tuple([text, day, count])),
  our_pages_audience: z.array(z.tuple([text, text, count])),
  our_pages_sections: z.array(z.tuple([group, text, count, count])),
  our_pages_buttons: z.array(z.tuple([group, text, text, period, count])),
  our_pages_problems: z.array(z.tuple([group, text, count, count])),
  our_pages_tags: z.array(z.tuple([z.enum(["brochures", "showroom"]), text, count])),
  our_pages_since: z.array(z.tuple([group, day])),
};
export type PageRows = { [K in PageQuery]: z.infer<(typeof Rows)[K]> };

/** All eight answers, or the first failure: never a half page. */
export async function readPageRows(config: WebConfig, w: Window): Promise<PageRows> {
  const run = <K extends PageQuery>(name: K) =>
    runQuery(config, name, PAGE_QUERIES[name](w), Rows[name] as unknown as z.ZodType<PageRows[K]>);
  const [our_pages_totals, our_pages_days] = await Promise.all([
    run("our_pages_totals"),
    run("our_pages_days"),
  ]);
  const [our_pages_audience, our_pages_sections] = await Promise.all([
    run("our_pages_audience"),
    run("our_pages_sections"),
  ]);
  const [our_pages_buttons, our_pages_problems] = await Promise.all([
    run("our_pages_buttons"),
    run("our_pages_problems"),
  ]);
  const [our_pages_tags, our_pages_since] = await Promise.all([
    run("our_pages_tags"),
    run("our_pages_since"),
  ]);
  return {
    our_pages_totals,
    our_pages_days,
    our_pages_audience,
    our_pages_sections,
    our_pages_buttons,
    our_pages_problems,
    our_pages_tags,
    our_pages_since,
  };
}

export type PartRows = Pick<
  PageRows,
  | "our_pages_totals"
  | "our_pages_days"
  | "our_pages_audience"
  | "our_pages_sections"
  | "our_pages_buttons"
>;

/** The same figures for one brand, market or car, each visit counted once. */
export async function readPartRows(config: WebConfig, w: Window, part: Part): Promise<PartRows> {
  const run = <K extends keyof PartRows>(name: K) =>
    runQuery(
      config,
      name,
      PAGE_QUERIES[name](w, part),
      Rows[name] as unknown as z.ZodType<PageRows[K]>,
    );
  const [our_pages_totals, our_pages_days] = await Promise.all([
    run("our_pages_totals"),
    run("our_pages_days"),
  ]);
  const [our_pages_audience, our_pages_sections] = await Promise.all([
    run("our_pages_audience"),
    run("our_pages_sections"),
  ]);
  const our_pages_buttons = await run("our_pages_buttons");
  return {
    our_pages_totals,
    our_pages_days,
    our_pages_audience,
    our_pages_sections,
    our_pages_buttons,
  };
}

const LATEST_SHOWN = 10;
/**
 * The newest visits to the pitch and to the profile: when, from which country, on what, how long and how far.
 * No visitor, no visit's id and no recipient comes back. Asked only for a person who reads leads.
 */
export const latestQuery = (w: Window) => `
SELECT grp, argMin(page, timestamp) AS first, toString(toTimeZone(min(timestamp), 'UTC')) AS at,
  argMin(country, timestamp) AS place_from, argMin(device, timestamp) AS made_on,
  countIf(event = '$pageleave' AND isNotNull(seconds)) AS measured,
  round(sumIf(ifNull(seconds, 0), event = '$pageleave'), 1) AS stayed,
  max(place) AS furthest, max(pages) AS pages_of
FROM (${both(w, "'$pageview', '$pageleave', 'profile_page_viewed'")})
WHERE period = 'now' AND grp IN ('pitch', 'profile') AND isNotNull(session)
GROUP BY grp, session
HAVING countIf(event = '$pageview') > 0
ORDER BY at DESC
LIMIT ${LATEST_SHOWN} BY grp`;
const LatestRows = z.array(
  z.tuple([
    z.enum(["pitch", "profile"]),
    text,
    text,
    text,
    text,
    count,
    z.number().nonnegative(),
    count,
    count,
  ]),
);
export type LatestRows = z.infer<typeof LatestRows>;

export const readLatestVisits = keptRead("admin-our-pages-latest-1", (config, w) =>
  runQuery(config, "our_pages_latest", latestQuery(w), LatestRows),
);

export const readOurPages = keptRead("admin-our-pages-2", readPageRows);

const keptPart = keptRead("admin-our-pages-part-1", (config, w, part) =>
  readPartRows(config, w, JSON.parse(part) as Part),
);
export const readPart = (w: Window, log: Logger, { group, tags, pages }: Part) =>
  keptPart(
    w,
    log,
    JSON.stringify({ group, tags: [...tags].sort(), pages: pages && [...pages].sort() }),
  );
