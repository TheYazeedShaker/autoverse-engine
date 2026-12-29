# Runbook: the admin's Overview (A6)

The home page of the admin: today's KPI cards, recent activity and alerts. Read on each load and when someone presses Refresh, never on a timer.

## The flag

`admin_overview` in PostHog, evaluated on the server for the fixed distinct id `admin-portal`, like `admin_portal`. Off, missing or unreachable: the home shows the shell and "Overview arrives in A6.", and none of the reads below is made. Switching it off takes effect on the next page load.

## Where the figures come from

| Card                              | Read                                                                 | Area      | Day   |
| --------------------------------- | -------------------------------------------------------------------- | --------- | ----- |
| Opened, Used and Sessions today   | `admin_analytics_period_totals` (the daily rollup, updated by a job) | analytics | UTC   |
| Used's 7-day average              | `admin_analytics_brand_daily`, over the days that have figures       | analytics | UTC   |
| Leads today and its 7-day average | `admin_legacy_leads`, its row count only (`ops.leads`)               | leads     | Cairo |

`public.leads` is not counted: no function gives the admin that count yet.

**A chosen market** keeps the cars sold there (`admin_catalogue_links`, the catalogue area; code: `apps/admin/lib/cars/`). The averages and the leads are only counted by brand: if a brand's own cars are in two markets, that card says it can't be split. Finance can't open the Catalogue and has `admin_analytics_cars` instead; without it, its figures cover every market and the page says so. Failures of these reads are logged here as `car_markets`, `cars` and `analytics_cars`, for Analytics too.

Brand and car names in the two lists open the Catalogue, for a role that can open it and only while `admin_cars` is on.

## Recent activity and Alerts

| Section         | Read                                                                         | Who sees it                                                             |
| --------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Recent activity | `admin_audit_log`, the newest five rows                                      | every role; the database gives each only the rows of the areas it reads |
| Alerts          | `admin_ops_alerts`, the newest five shown, unread counted over the newest 50 | owner, ops, tech                                                        |

An alert with a title and no text has had its text withheld: it holds an amount, a person's details or an error's own words that this role may not see. Client alerts need the clients area, invoice alerts the finance area, and a kind the function doesn't know goes to the owner only (add it to the function in a migration).

Both functions come from `20261228180000_overview_reads.sql`. On a database without them, neither section appears and the figures are unaffected.

## Log events

| Event                    | Level | Meaning                                                                                                                                                                                                        |
| ------------------------ | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `overview_read`          | info  | one load: `visits` and `leads` are `ok`, `failed` or `hidden` (the role may not read them), `ms` is how long it took                                                                                           |
| `overview_read_failed`   | error | one read failed: `source` says which, `reason` is the database's code, `unreachable`, `shape`, or an error name such as `TimeoutError`. Its card shows "Couldn't be loaded"; a failed average is only left out |
| `overview_sections_read` | info  | one load of the two sections: `alerts` and `changes` are `ok`, `failed` or `hidden`                                                                                                                            |
| `overview_read_missing`  | warn  | the database has no such function (`source`): the section is hidden. Expected only before the migration is applied                                                                                             |

## Alerts to set

| Condition                                               | Threshold     | Who                                             |
| ------------------------------------------------------- | ------------- | ----------------------------------------------- |
| `overview_read_failed` with `reason` `shape` or `42501` | any one       | **page** (a read's shape or its grants changed) |
| `overview_read_failed`, any other reason                | > 10 in 5 min | ops (the database is slow or down)              |

## If the cards say "No figures yet today"

The rollup has no row for today. That is normal for a short while after midnight UTC. Later in the day, check that the hourly rollup job runs.
