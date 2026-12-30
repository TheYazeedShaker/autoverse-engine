import "server-only";
import { z } from "zod";
import type { Logger } from "../../../lib/log";
import type { Window } from "./window";

// Page visits from PostHog's query API (POST /api/projects/<id>/query/), on the server only. The key is a
// personal API key that can only run queries (Query Read); it is read from the server's settings at request
// time and is never in a page, a log or an error. Four fixed queries: the only thing that varies is three
// moments in time, made by window.ts and checked again here. Each has a deadline and no retry.
//
// PostHog runs three queries at a time for a whole project, so these go two by two.
//
// The page types and events are the showcase's (its docs/analytics-events.md). Which page an event is from
// is its address, never its brand label: on a page without a brand that label can be left over from an
// earlier brochure. A model's name is taken only from an event whose slug is the one in its address.

export interface WebConfig {
  host: string;
  project: string;
  key: string;
}

/** Null until both settings are there: the page then says it isn't connected yet. */
export function webConfig(env: NodeJS.ProcessEnv = process.env): WebConfig | null {
  const key = env.POSTHOG_QUERY_API_KEY;
  const project = env.POSTHOG_QUERY_PROJECT_ID;
  const host = env.POSTHOG_QUERY_HOST || "https://eu.posthog.com";
  // A project key (phc_) is public and can't run queries: set here by mistake, it is no connection.
  if (!key?.startsWith("phx_") || !project || !/^\d+$/.test(project)) return null;
  // The key only ever travels over https, except to the tests' own machine.
  if (!/^(https:\/\/[a-z0-9.-]+|http:\/\/(127\.0\.0\.1|localhost)(:\d+)?)$/.test(host)) return null;
  return { host, project, key };
}

const TIMEOUT_MS = 8_000;

/** A moment for a query: only ever a whole hour, so nothing else can get in. */
export const moment = (iso: string) => {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:00:00\.000Z$/.test(iso)) throw new Error("not an hour");
  return `toDateTime('${iso.slice(0, 19).replace("T", " ")}', 'UTC')`;
};

/** Every event of these pages in the two periods; pages opened to test the tracking are left out. */
const events = (w: Window, names: string) => `
  SELECT
    event,
    properties.$session_id AS session,
    person_id AS person,
    if(timestamp >= ${moment(w.from)}, 'now', 'before') AS period,
    if(properties.page_type = 'brochure', 'brochure', 'showroom') AS kind,
    ifNull(properties.$pathname, '') AS path,
    ifNull(properties.brochure_slug, '-') AS slug,
    properties.model AS model,
    properties.section AS section,
    ifNull(properties.cta, '') AS cta,
    ifNull(properties.href, '') AS href,
    ifNull(properties.$device_type, '') AS device,
    ifNull(properties.$geoip_country_code, '') AS country
  FROM events
  WHERE timestamp >= ${moment(w.before)}
    AND timestamp < ${moment(w.until)}
    AND event IN (${names})
    AND properties.site = 'showcase'
    AND NOT (ifNull(properties.$current_url, '') LIKE '%ph_debug=%')`;

/** Different visits with an event: a visit is PostHog's session. */
const visitsWith = (event: string) => `count(DISTINCT if(event = '${event}', session, NULL))`;

export const QUERIES = {
  admin_page_visits: (w: Window) => `
SELECT
  arrayJoin([kind, concat(kind, ' ', path)]) AS scope,
  period,
  ${visitsWith("$pageview")} AS visits,
  count(DISTINCT if(event = '$pageview', person, NULL)) AS visitors,
  ${visitsWith("configurator_opened")} AS configurator,
  ${visitsWith("gallery_used")} AS gallery,
  ${visitsWith("cta_clicked")} AS buttons,
  max(if(endsWith(path, concat('/', slug)), model, NULL)) AS model
FROM (${events(w, "'$pageview', 'configurator_opened', 'gallery_used', 'cta_clicked'")})
GROUP BY scope, period
ORDER BY visits DESC
LIMIT 2000`,
  admin_page_sections: (w: Window) => `
SELECT kind, section, period, count(DISTINCT session) AS visits
FROM (${events(w, "'section_viewed'")})
WHERE section IS NOT NULL
GROUP BY kind, section, period
ORDER BY visits DESC
LIMIT 1000`,
  admin_page_buttons: (w: Window) => `
SELECT kind, cta, href, period, count() AS clicks
FROM (${events(w, "'cta_clicked'")})
GROUP BY kind, cta, href, period
ORDER BY clicks DESC
LIMIT 1000`,
  admin_page_audience: (w: Window) => `
SELECT arrayJoin([concat('device ', device), concat('country ', country)]) AS what,
  count(DISTINCT session) AS visits
FROM (${events(w, "'$pageview'")})
WHERE period = 'now'
GROUP BY what
ORDER BY visits DESC
LIMIT 500`,
};
type QueryName = keyof typeof QUERIES;

const count = z.number().int().nonnegative();
const kind = z.enum(["brochure", "showroom"]);
const period = z.enum(["now", "before"]);
const text = z.string();
const Rows = {
  admin_page_visits: z.array(
    z.tuple([text, period, count, count, count, count, count, text.nullable()]),
  ),
  admin_page_sections: z.array(z.tuple([kind, text, period, count])),
  admin_page_buttons: z.array(z.tuple([kind, text, text, period, count])),
  admin_page_audience: z.array(z.tuple([text, count])),
};
export type WebRows = { [K in QueryName]: z.infer<(typeof Rows)[K]> };

export class WebReadError extends Error {
  constructor(
    readonly source: string,
    readonly reason: string,
    /** How long PostHog asked to be left alone, in seconds. */
    readonly retryAfter: number | null = null,
  ) {
    super(`page visits: ${source} failed: ${reason}`);
    this.name = "WebReadError";
  }
}

/** One fixed query's rows, checked against their shape. */
export async function runQuery<T>(
  config: WebConfig,
  name: string,
  query: string,
  shape: z.ZodType<T>,
): Promise<T> {
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(`${config.host}/api/projects/${config.project}/query/`, {
      method: "POST",
      headers: { authorization: `Bearer ${config.key}`, "content-type": "application/json" },
      body: JSON.stringify({ name, query: { kind: "HogQLQuery", query } }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    body = response.ok ? await response.json() : null;
  } catch (err) {
    throw new WebReadError(name, err instanceof Error ? err.name : "unknown");
  }
  if (!response.ok) {
    const after = Number(response.headers.get("retry-after"));
    throw new WebReadError(name, `http_${response.status}`, after > 0 ? after : null);
  }
  const results = z.object({ results: z.unknown() }).safeParse(body).data?.results;
  const rows = shape.safeParse(results);
  if (!rows.success) throw new WebReadError(name, "shape");
  return rows.data;
}

const run = <K extends QueryName>(config: WebConfig, name: K, window: Window) =>
  runQuery(config, name, QUERIES[name](window), Rows[name] as unknown as z.ZodType<WebRows[K]>);

/** All four answers, or the first failure: never a half page. */
export async function readWebRows(config: WebConfig, window: Window): Promise<WebRows> {
  const [admin_page_visits, admin_page_sections] = await Promise.all([
    run(config, "admin_page_visits", window),
    run(config, "admin_page_sections", window),
  ]);
  const [admin_page_buttons, admin_page_audience] = await Promise.all([
    run(config, "admin_page_buttons", window),
    run(config, "admin_page_audience", window),
  ]);
  return { admin_page_visits, admin_page_sections, admin_page_buttons, admin_page_audience };
}

export function logWebFailure(log: Logger, err: unknown): void {
  const known = err instanceof WebReadError;
  log("error", "web_visits_read_failed", {
    source: known ? err.source : "cache",
    reason: known ? err.reason : err instanceof Error ? err.name : "unknown",
  });
}
