import "server-only";
import { z } from "zod";
import { keptRead } from "../web/cached";
import { moment, runQuery, type WebConfig } from "../web/posthog";
import type { Window } from "../web/window";
import { PAGE_GROUPS } from "./model";

// Our own pages from PostHog: seven fixed queries, two at a time, with only the period's moments varying.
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

const events = (from: string, w: Window, names: string) => `
  SELECT
    event,
    timestamp,
    properties.$session_id AS session,
    person_id AS person,
    if(timestamp >= ${moment(w.from)}, 'now', 'before') AS period,
    ${GROUP} AS grp,
    if(grp = 'pitch', ifNull(properties.deck, ''), ifNull(properties.$pathname, '')) AS page,
    ifNull(properties.brochure_slug, '-') AS slug,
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
    AND NOT (ifNull(properties.$current_url, '') LIKE '%ph_debug=%')`;
const both = (w: Window, names: string) => events(moment(w.before), w, names);
const visitsWith = (event: string) => `count(DISTINCT if(event = '${event}', session, NULL))`;

export const PAGE_QUERIES = {
  /** Each group, each of its pages, and all of them: counted by themselves, since one visit can be in several. */
  our_pages_totals: (w: Window) => `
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
FROM (${both(w, "'$pageview', '$pageleave', 'configurator_opened', 'gallery_used', 'cta_clicked'")})
GROUP BY scope, period
ORDER BY visits DESC
LIMIT 5000`,
  our_pages_days: (w: Window) => `
SELECT arrayJoin(['all', grp]) AS scope,
  toString(toDate(toTimeZone(timestamp, 'Africa/Cairo'))) AS day,
  count(DISTINCT session) AS visits
FROM (${both(w, "'$pageview'")})
GROUP BY scope, day
ORDER BY day
LIMIT 10000`,
  /** Each visit once, by what its first page said. */
  our_pages_audience: (w: Window) => `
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
    FROM (${both(w, "'$pageview'")})
    WHERE period = 'now' AND isNotNull(session)
  )
  GROUP BY scope, session
)
GROUP BY scope, what
ORDER BY visits DESC
LIMIT 5000`,
  our_pages_sections: (w: Window) => `
SELECT grp, section, min(place) AS first_place, count(DISTINCT session) AS visits
FROM (${both(w, "'section_viewed', 'profile_page_viewed'")})
WHERE period = 'now' AND section != ''
GROUP BY grp, section
ORDER BY visits DESC
LIMIT 1000`,
  /** On the pitch and the pricing page only the presses that lead out: the rest is moving between slides. */
  our_pages_buttons: (w: Window) => `
SELECT grp, if(event = 'profile_downloaded', 'Download', label) AS button, href, period, count() AS clicks
FROM (${both(w, "'cta_clicked', 'profile_link_clicked', 'profile_downloaded', '$autocapture'")})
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
  our_pages_since: z.array(z.tuple([group, day])),
};
export type PageRows = { [K in PageQuery]: z.infer<(typeof Rows)[K]> };

/** All seven answers, or the first failure: never a half page. */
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
  return {
    our_pages_totals,
    our_pages_days,
    our_pages_audience,
    our_pages_sections,
    our_pages_buttons,
    our_pages_problems,
    our_pages_since: await run("our_pages_since"),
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

export const readOurPages = keptRead("admin-our-pages-1", readPageRows);
