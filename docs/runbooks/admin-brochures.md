# Runbook: the admin's Brochures page, view only (A26, first part)

Which cars have a published brochure, one in progress or none, in each market; what is missing in one that isn't finished; its visits; and the way on. Read on each load, never on a timer. **Brochures are still written and published in the current admin** (D14): "Continue", "See the draft" and "Start" open the car's page there in a new tab.

## Before switching it on

1. The read is live: `supabase/migrations/20261231160000_brochures_read.sql`, after `docs/runbooks/a26-brochures-read-precheck.sql`.
2. In the admin's Vercel project, set `ADMIN_SHOWCASE_URL` to the brochure site's address (`https://…`), then redeploy. Without it no brochure can be opened from the page, and the ones the site draws from its own files aren't shown as published; the page says so.
3. `ADMIN_CONFIGURATOR_URL` is already set for the Cars pages. Without it there are no buttons into the current admin.
4. Switch `admin_brochures` on in PostHog (distinct id `admin-portal`). Off, missing or unreachable: `/brochures` shows "Brochures arrives in A26." and nothing is read.

## Where each thing comes from

| Part                             | Read                                                                   | When                                                                       |
| -------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| State, what is missing, the link | `admin_brochures`                                                      | always                                                                     |
| "From the earlier brochure site" | the brochure site's `/data/brochures/open-list.json`, kept ten minutes | `ADMIN_SHOWCASE_URL` is set                                                |
| Names, markets, Catalogue links  | `admin_catalogue_links`, `admin_catalogue_cars`                        | the role reads the Catalogue                                               |
| Visits, 30 days                  | the Analytics page's own answer from PostHog, kept ten minutes         | the role reads Analytics, `admin_analytics` and `admin_page_visits` are on |
| The order of "Not started"       | `admin_analytics_period_totals`                                        | the role reads Analytics, `admin_analytics` is on                          |

- **Published** is a published row in the database, or a page the brochure site draws from its own files. The second can have a new version in progress: the line says both, and it counts in both figures.
- **Still missing** is worked out from what is stored: text, photos, figures, design. The current admin also asks the configurator and the design, so "Nothing found" doesn't mean ready to publish.
- **One line for each car and market.** A brochure saved under another of its brand's ids, or for a market where the configurator doesn't have the car, is on its car's line. One that matches no car has a line without a Catalogue link.
- **Visits** are to the brochure's own address. Nmesis's own visits are counted too, as on Analytics.
- **"Start" and "Continue"** are for roles that may change brochures; the others get "See the draft".

## Log events

| Event                    | Level | Meaning                                                                                                                                    |
| ------------------------ | ----- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `brochures_read_failed`  | error | `source` is `brochures` or `open_list`; `reason` is the database's code, `shape`, `http_<status>`, or an error name such as `TimeoutError` |
| `brochures_read_missing` | warn  | the migration isn't live                                                                                                                   |

**Alerts:** any `shape` or `42501` pages someone; more than 10 others in 5 minutes goes to ops.
