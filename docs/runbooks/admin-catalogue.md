# Runbook: the admin's Cars pages, view only (A12, first part)

Every car, and one car's names, figures, trims, options, specs, pictures and configurator settings, to look at. Read on each load, never on a timer. **Cars are still added and changed in the current admin** (D14); the pages say so.

## Before switching it on

1. The reads are live: `supabase/migrations/20261231100000_catalogue_reads.sql`, after `docs/runbooks/a12-catalogue-reads-precheck.sql`.
2. In the admin's Vercel project, set `ADMIN_CONFIGURATOR_URL` to the live configurator's address (`https://…`), then redeploy. Without it there is no "Open the configurator" link, and everything else works.
3. Switch `admin_cars` on in PostHog (distinct id `admin-portal`). Off, missing or unreachable: `/catalogue` shows "Catalogue arrives in A12." and no car is read.

Until today's cars are imported (`docs/runbooks/catalogue-import.md`) the page says "Today's cars haven't been brought in yet."

## The reads

| Part    | Read                                             | Area      |
| ------- | ------------------------------------------------ | --------- |
| List    | `admin_catalogue_cars`                           | catalogue |
| One car | `admin_catalogue_car`, for every tab of that car | catalogue |
| Links   | `admin_catalogue_links`; without it, no links    | catalogue |

- **Prices** are the cars' public ones: everyone who can open the catalogue sees them (owner, 2026-12-29). What clients pay stays under the money rule.
- **The top bar's market** decides which price the list shows. One car shows every market.
- **"Open the configurator"** is built from `admin_catalogue_links`: the names a car has in today's configurator, as its server does. A car sold in two markets has a link for each. A car renamed there gets a new address, and the link follows only when the cars are copied again.

## Left out, and why

| In the design or the plan                                                                 | Why                                                                       |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| New model, drag to reorder, every field's editing, Unpublish, Add trim, tab, group or row | The current admin is the only writer until the switch-over (D14)          |
| Preview draft                                                                             | No Engine page draws a draft yet                                          |
| Audit trail                                                                               | `/changes` can't be opened for one car                                    |
| Spec sheet import                                                                         | No tables for the file, what was read from it, or accepting and rejecting |
| Render coverage ("6 of 8 views"), Request renders, minimum size                           | Nothing says which views or sizes are expected                            |
| Picture previews, alt text, who uploaded                                                  | Not recorded; the read doesn't return a file's address                    |
| Page content, banner video                                                                | Belong to the brochure and showroom pages; nothing is imported for them   |
| Views in the light configurator                                                           | Not recorded                                                              |
| Base trim mark, Arabic badge                                                              | Not recorded                                                              |
| Hotspots, fonts and icons, a live preview of the frames                                   | Shown by the configurator itself; open it from the page                   |

## Log events

| Event                   | Level | Meaning                                                                                                                      |
| ----------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------- |
| `catalogue_read`        | info  | the list loaded, with how many `cars`                                                                                        |
| `catalogue_read_failed` | error | `read` is `cars` or `car`; `reason` is `failed` with the database's `code`, `shape`, or an error name such as `TimeoutError` |
| `catalogue_read_failed` | warn  | `reason` is `missing` (the migration isn't live), `refused` or `not_found`                                                   |

**Alerts:** any `shape`, `missing` or `refused` pages someone; more than 10 others in 5 minutes goes to ops.
