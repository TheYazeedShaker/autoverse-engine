# Runbook: the admin's Brochures page (A26)

Which cars have a published brochure, one in progress or none, in each market; what is missing in one that isn't finished; its visits; and the way on. Read on each load, never on a timer. **Brochures are still written in the current admin** (D14), and published there too until `admin_brochure_publish` is on ("One brochure's page" below): "Continue", "See the draft" and "Start" open the car's page there in a new tab.

## Before switching it on

1. The read is live: `supabase/migrations/20261231160000_brochures_read.sql`, after `docs/runbooks/a26-brochures-read-precheck.sql`.
2. In the admin's Vercel project, set `ADMIN_SHOWCASE_URL` to the brochure site's address (`https://…`), then redeploy. Without it no brochure can be opened from the page, and the ones the site draws from its own files aren't shown as published; the page says so.
3. `ADMIN_CONFIGURATOR_URL` is already set for the Cars pages. Without it there are no buttons into the current admin.
4. Switch `admin_brochures` on in PostHog (distinct id `admin-portal`). Off, missing or unreachable: `/brochures` shows "Brochures arrives in A26." and nothing is read.

## The page by what to do

Behind `admin_brochures_v2` (distinct id `admin-portal`), on top of `admin_brochures`. Off, missing or unreachable: the table of before. Both are made of the same lines, so the counts are the same, and `?state=` and `?brand=` mean the same in both.

- **Finish these:** started and not live yet, a new version of a live one included. What misses least comes first. "Ready to check" means nothing is missing in the database; the current admin checks the rest.
- **Published**, and **Taken down** when there is one, a line for each car and market.
- **Start next:** at most four cars nobody started, the most used first. The full list is under "By brand".
- **By brand:** every line once, by its state. A live one with a new version counts as published there, and under "To finish" too, so the numbers at the top can add up to more than "All".
- **Pictures** are the Catalogue's small ones (`admin_car_pictures`), or the drawn car. This page makes none; the Catalogue does.

To go back, switch `admin_brochures_v2` off.

## One brochure's page: publish and take back

Behind `admin_brochure_publish` (distinct id `admin-portal`), on top of `admin_brochures`. Off, missing or unreachable: no "Details", no page, and every change is refused. The list still reads which ones are offline, so that it never calls one of those published. Its address is `/brochures?brochure=<brand>.<market>.<model>`, with the current admin's brand id.

- **What everybody sees now:** published, the brochure site's own earlier page, offline, or nothing.
- **See the draft:** a private link made for each press, for 15 minutes. It is never logged or kept.
- **Before it goes out / What it says about buying:** from the configurator server, as the page would go out now. The words that turn on "Coming soon", the button and the prices come from today's catalogue, not from the brochure, so read them before publishing.
- **Publish, Put this back, Take it offline, Back to the earlier page:** the owner and operations. Marketing and the others see the page without them.
- **The client's agreement** is asked once for each client and country: who, which day, where it is kept. Only the owner and operations see it again.
- **What was looked at is what goes out.** If the draft or a price changed since the page was opened, nothing is published and the page says so.

**Who does what:** the database keeps the request and the history (`20261231500000_brochure_publish.sql`); the configurator server makes the page and hands it back in one step; taking down needs only the database. An unfinished publish counts as not done after five minutes, and taking the brochure down stops it.

**To switch it on**, each step with the owner's yes, in this order:

1. The migration is live, after `a26-brochure-publish-precheck.sql`, and `admin-mutate` is deployed.
2. The brochure site knows "offline" (its `feat/brochure-take-offline`).
3. The configurator server has its three addresses (its `docs/new-admin.md`) and the brochure site's preview secret. Without the secret there is no "See the draft".
4. `admin_brochure_publish` on: the page is there, without Publish, and says that publishing is still done in the current admin.
5. `BROCHURES_IN_NEW_ADMIN=on` on the configurator server: Publish shows here and stops there. Turn it off again and it is the other way round.

**If a page must go now:** "Take it offline" works even while the configurator server is down. The brochure site follows within a minute.

## Where each thing comes from

| Part                             | Read                                                                   | When                                                                       |
| -------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| State, what is missing, the link | `admin_brochures`                                                      | always                                                                     |
| "From the earlier brochure site" | the brochure site's `/data/brochures/open-list.json`, kept ten minutes | `ADMIN_SHOWCASE_URL` is set                                                |
| Names, markets, Catalogue links  | `admin_catalogue_links`, `admin_catalogue_cars`                        | the role reads the Catalogue                                               |
| Visits, 30 days                  | the Analytics page's own answer from PostHog, kept ten minutes         | the role reads Analytics, `admin_analytics` and `admin_page_visits` are on |
| One brochure's page and history  | `admin_brochure`, `admin_brochures_offline`                            | `admin_brochure_publish` is on                                             |
| Its draft, and what it says      | the configurator server's `/api/internal/brochure`                     | the same, and `ADMIN_SERVER_SECRET` is set                                 |
| The order of "Not started"       | `admin_analytics_period_totals`                                        | the role reads Analytics, `admin_analytics` is on                          |

- **Published** is a published row in the database, or a page the brochure site draws from its own files. The second can have a new version in progress: the line says both, and it counts in both figures.
- **Still missing** is worked out from what is stored: text, photos, figures, design. The current admin also asks the configurator and the design, so "Nothing found" doesn't mean ready to publish.
- **One line for each car and market.** A brochure saved under another of its brand's ids, or for a market where the configurator doesn't have the car, is on its car's line. One that matches no car has a line without a Catalogue link.
- **Visits** are to the brochure's own address. Nmesis's own visits are counted too, as on Analytics.
- **"Start" and "Continue"** are for roles that may change brochures; the others get "See the draft".

## Log events

| Event                                                 | Level       | Meaning                                                                                                                                    |
| ----------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `brochures_read_failed`                               | error       | `source` is `brochures` or `open_list`; `reason` is the database's code, `shape`, `http_<status>`, or an error name such as `TimeoutError` |
| `brochure_draft_failed`, `brochure_draft_link_failed` | warn, error | the configurator server didn't say how the page would go out, or gave no link; `reason` is its code                                        |
| `brochure_publish`                                    | info, error | `outcome` is `published`, `refused`, `not_started` or `unknown`; `code` says why                                                           |
| `brochure_action_refused`                             | warn        | a change was refused before it was sent: `flag_off`, `invalid` or `no_token`                                                               |
| `commercial_read_failed`                              | warn, error | `read` is `admin_brochure` or `admin_brochures_offline`                                                                                    |
| `brochures_read_missing`                              | warn        | the migration isn't live                                                                                                                   |

**Alerts:** any `shape` or `42501` pages someone; more than 10 others in 5 minutes goes to ops.
