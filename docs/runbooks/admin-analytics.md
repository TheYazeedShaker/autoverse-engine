# Runbook: the admin's Analytics page (A19b)

How the configurators are used, for every brand or one, over a chosen period. Read on each load and on Refresh, never on a timer.

## The flag

`admin_analytics` in PostHog, evaluated on the server for the fixed distinct id `admin-portal`. Off, missing or unreachable: `/analytics` shows the shell and "Analytics arrives in A19b.", and none of the reads below is made.

## The reads

| Part                                         | Read                                                               | Area      | Days  |
| -------------------------------------------- | ------------------------------------------------------------------ | --------- | ----- |
| Figures, models, brands, places, devices     | `admin_analytics_period_totals`, for the period and the one before | analytics | UTC   |
| Day by day, and each brand's line            | `admin_analytics_brand_daily`, page by page (1,000 rows each)      | analytics | UTC   |
| Whether the period before was fully recorded | `admin_analytics_brand_daily`, one row on or before its first day  | analytics | UTC   |
| When they come                               | `admin_analytics_weekday_hour_opens`, at most 93 days              | analytics | Cairo |
| Pictures reachable                           | `admin_ops_uptime`, the last 30 days                               | system    | Cairo |
| Official brand and model names               | `admin_analytics_car_names`                                        | analytics |       |
| Test-drive requests                          | `admin_analytics_lead_counts`, for the period and the one before   | analytics | UTC   |
| Page speed                                   | `admin_ops_traffic`, by hour up to two days, else by day           | system    | UTC   |

The last three come from `20261230120000_analytics_gaps.sql`. A database without them gives the page as it was before: names written from ids, no test-drive figure and no Page speed card, and an `analytics_read_missing` warning for each.

The sums are in `apps/admin/app/analytics/figures.ts`. "—" or "Not recorded" is never 0: `seen` began on 18 November 2026.

**What visitors chose**: colours and trims are in the period totals, so they are shown for whatever is chosen. Interiors are in no daily figure: `admin_analytics_interiors` counts one car's visits, at most 93 days, so they are read only when a car is chosen and the page says why otherwise. A database without it (`20261231210000_view_reads.sql`) shows colours and trims alone.

## Market, brand and car

The top bar's market keeps the cars sold there; the brand or car is in the address:

- `/analytics?brand=<slug>`: the Catalogue's brand, every side of it (`fxa` and its twin in another market);
- `/analytics?car=<id>`: the Catalogue's car, every side of it;
- add `&tab=visits` for the brochures and showroom, `&period=today`, `7d`, `30d`, `month` or `lastmonth`, or `&from=2026-12-01&to=2026-12-10`.

A car the Catalogue doesn't have counts in its brand's market when that brand sells in only one. What can't be split says so beside itself: page speed (the whole server), and, without `admin_our_pages`, everything on the second tab but the lists of pages. Those pages are matched to cars by the names in their addresses. Models and brands are ranked by use, not by opens.

Finance can't open the Catalogue, so it reads each car's market from `admin_analytics_cars` instead, with no links; its Clients page follows the market the same way. One car's days, and those of a brand sold in two markets, come from `admin_analytics_car_daily`. Both are in `20261231120000_analytics_car_markets.sql`; a database without them says that finance's figures cover every market, and that days are kept by brand.

**A configurator that serves two markets** is one row with both in `markets`. Its opens are recorded once, without a market, so they can be shown for the car and for every market together, and never for one of its markets: with a market chosen the car is listed with every market's name, a line says how many visits the totals leave out, and its own page says that its figures are for all of them together. The Overview, Clients and Where it's shown do the same.

## Log events

| Event                    | Level | Meaning                                                                                                                                 |
| ------------------------ | ----- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `analytics_read`         | info  | one load: `days` in the period, and `visits` and `uptime` as `ok`, `failed` or `hidden`                                                 |
| `analytics_read_missing` | warn  | the database has no such function yet: `source` says which                                                                              |
| `analytics_read_failed`  | error | one read failed: `source` says which, `reason` is the database's code, `shape`, `too_many_rows` or an error name such as `TimeoutError` |

## Alerts to set

| Condition                                                | Threshold     | Who                                             |
| -------------------------------------------------------- | ------------- | ----------------------------------------------- |
| `analytics_read_failed` with `reason` `shape` or `42501` | any one       | **page** (a read's shape or its grants changed) |
| `analytics_read_failed`, any other reason                | > 10 in 5 min | ops (the database is slow or down)              |

If only the hours fail on a long period, with `TimeoutError`, the raw events took longer than the 5-second limit: a shorter period works.

## Our pages: the second tab, with `admin_our_pages`

With this flag on as well as `admin_page_visits`, the second tab is all our own pages: the website, the company profile, the pitch, pricing, the brochures and the showroom, each with the same cards (`&pages=profile` and so on; without it, all of them, or the brochures when the address names a car or a brand). Off, the tab is as the next section describes. Code: `apps/admin/app/analytics/pages/`. It uses the same key, the same ten minutes, and the same pause after a failure. Once it has replaced the old tab for good, delete that one's page and its four queries' own use; the Brochures page still reads them.

- **Which pages:** told by the label each page sends (`site`, `page` or `deck`), never by an address. A page without one isn't counted. Developers' machines, previews and `?ph_debug=1` are left out.
- **Not counted yet** means that no visit was ever received in 400 days. It is never shown as 0. Each group says since when it is counted, and a period that began before that is not compared.
- **A visit to two groups** counts once in All, so the groups can add up to more.
- **Time on a page** is the middle value of PostHog's own page duration, only from pages that were left properly. The card says how many that is.
- **Latest visits** (pitch and profile): the newest ten, for people whose role reads leads. For anyone else the query isn't made. It holds a time, a country, a device, how long and how far; never a name. The `recipient` a link can carry is never read, here or in any other query.
- **Clicks that did nothing** are recorded only by the pitch and the pricing page.

- **Brand and market** (brochures and showroom): `&brand=…&market=…` in the address, `market` a code, `all` or `none` (not recorded). Without it the top bar's market is the start. Every figure, day and list follows, and so does a car's link. A visit to two brands counts once in each and once in all.
  - Whose page it is comes from what the page sent: the brand id in a brochure's address, the `brand` label on a page about a car, or the showroom's `page_type` (`<brand>_showcase`) on its other pages. A `market` label wins; else the market is the brochure's own, or the end of the brand id. A plain brand has "Market not recorded", even if the Catalogue sells it in one market. Code: `pages/owners.ts`.
  - The choices are those with visits in the period or the one before, or with a published brochure.

Eight fixed queries, two at a time, five more for a chosen brand, market or car, and one more for the latest visits. Failures are logged as `web_visits_read_failed`, with the query's name in `source`.

## Brochures and showroom: the second tab

Visits to the showcase's pages, read from PostHog on the server. Code: `apps/admin/app/analytics/web/`. Its own flag, `admin_page_visits` (same distinct id, default off): off, the page has no tabs and PostHog isn't asked. It also needs `admin_analytics`.

### Connect it

1. In PostHog, account settings, "Personal API keys": create a key with the one scope **Query Read** (`query:read`), limited to the showcase's project if the form offers it. It is shown once.
2. In the admin's Vercel project, Production, marked sensitive: `POSTHOG_QUERY_API_KEY` (starts `phx_`) and `POSTHOG_QUERY_PROJECT_ID` (the project's number). `POSTHOG_QUERY_HOST` is only for a project outside the EU cloud. Redeploy.
3. Switch `admin_page_visits` on. Without a valid key and number the tab says "Page visits aren't connected yet."

To disconnect: switch the flag off, and delete the key in PostHog.

### What is read

Four fixed queries, two at a time, 8 seconds each, no retry. Only the period's dates vary. An answer is kept ten minutes and shared by everyone, and Refresh doesn't shorten that. After a failure PostHog is left alone for a minute on that server, or for as long as it asked, up to an hour. PostHog's limits are 240 queries a minute, 2,400 an hour and three at once for the project.

- Days are **Cairo** days. The recording began on 9 December 2026: earlier days are "Not recorded".
- A visit is one PostHog session with a page view; a visitor is one browser. A page type's totals are counted by themselves, so its pages can add up to more.
- A page is named from its address. The brand label isn't read: on showroom pages it can be left over from an earlier brochure. A model's label is used only when it matches the address.
- Visits opened with `?ph_debug=1` are left out. Nmesis's own visits are not, and the page says so.
- A phone number, an email address or what follows a link's path is never shown.

`web_visits_read_failed` (error): `source` is the query, `reason` is `http_401` (the key), `http_403` (its scope or project), `http_429` (over a limit), `shape`, or an error name such as `TimeoutError`. Alert on any `http_401`, `http_403` or `shape`.
