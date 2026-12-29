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

The sums are in `apps/admin/app/analytics/figures.ts`. "—" or "Not recorded" is never 0: `seen` began on 18 November 2026.

## Log events

| Event                   | Level | Meaning                                                                                                                                 |
| ----------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `analytics_read`        | info  | one load: `days` in the period, and `visits` and `uptime` as `ok`, `failed` or `hidden`                                                 |
| `analytics_read_failed` | error | one read failed: `source` says which, `reason` is the database's code, `shape`, `too_many_rows` or an error name such as `TimeoutError` |

## Alerts to set

| Condition                                                | Threshold     | Who                                             |
| -------------------------------------------------------- | ------------- | ----------------------------------------------- |
| `analytics_read_failed` with `reason` `shape` or `42501` | any one       | **page** (a read's shape or its grants changed) |
| `analytics_read_failed`, any other reason                | > 10 in 5 min | ops (the database is slow or down)              |

If only the hours fail on a long period, with `TimeoutError`, the raw events took longer than the 5-second limit: a shorter period works.
