# Runbook: the admin's Overview (A6)

The home page of the admin: today's KPI cards. Read on each load and when someone presses Refresh, never on a timer.

## The flag

`admin_overview` in PostHog, evaluated on the server for the fixed distinct id `admin-portal`, like `admin_portal`. Off, missing or unreachable: the home shows the shell and "Overview arrives in A6.", and none of the reads below is made. Switching it off takes effect on the next page load.

## Where the figures come from

| Card                              | Read                                                                 | Area      | Day   |
| --------------------------------- | -------------------------------------------------------------------- | --------- | ----- |
| Opened, Used and Sessions today   | `admin_analytics_period_totals` (the daily rollup, updated by a job) | analytics | UTC   |
| Opened's 7-day average            | `admin_analytics_brand_daily`, over the days that have figures       | analytics | UTC   |
| Leads today and its 7-day average | `admin_legacy_leads`, its row count only (`ops.leads`)               | leads     | Cairo |

`public.leads` is not counted: no function gives the admin that count yet. No figure can be split by market.

## Log events

| Event                  | Level | Meaning                                                                                                                                                                                                        |
| ---------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `overview_read`        | info  | one load: `visits` and `leads` are `ok`, `failed` or `hidden` (the role may not read them), `ms` is how long it took                                                                                           |
| `overview_read_failed` | error | one read failed: `source` says which, `reason` is the database's code, `unreachable`, `shape`, or an error name such as `TimeoutError`. Its card shows "Couldn't be loaded"; a failed average is only left out |

## Alerts to set

| Condition                                               | Threshold     | Who                                             |
| ------------------------------------------------------- | ------------- | ----------------------------------------------- |
| `overview_read_failed` with `reason` `shape` or `42501` | any one       | **page** (a read's shape or its grants changed) |
| `overview_read_failed`, any other reason                | > 10 in 5 min | ops (the database is slow or down)              |

## If the cards say "No figures yet today"

The rollup has no row for today. That is normal for a short while after midnight UTC. Later in the day, check that the hourly rollup job runs.
