# Runbook: the admin's Overview (A6)

The home page of the admin: what needs doing for the person's role, four figures, the most used cars, what changed and the alerts. Read on each load and when someone presses Refresh, never on a timer.

## The flag

`admin_overview` in PostHog, evaluated on the server for the fixed distinct id `admin-portal`, like `admin_portal`. Off, missing or unreachable: the home shows the shell and "Overview arrives in A6.", and none of the reads below is made. Switching it off takes effect on the next page load.

## Your list

Each role has its own lines (`apps/admin/lib/overview/todo.ts`), and each line opens the page that lists what it counts. A role only chooses lines: every read is made as the signed-in person, and only for an area they can open whose own page is switched on. An owner can look at another role's list (`/?as=sales`); that changes the list, never what anyone may read, and the address does nothing for anybody else.

| Line                                       | From                                                                                               | Area         |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------- | ------------ |
| Leads waiting for a first call             | the Leads page's own list (`docs/runbooks/admin-leads.md`)                                         | leads        |
| Configurators not working                  | `admin_ops_failing_streaks`, through the Catalogue                                                 | system       |
| Trials with no end date; ending in 60 days | `admin_clients`                                                                                    | clients      |
| Cars with no client                        | `admin_clients` against the Catalogue                                                              | clients      |
| Cars without a price or an Arabic name     | `admin_catalogue_cars`                                                                             | catalogue    |
| Brochures to finish                        | the Brochures page's own lines (`docs/runbooks/admin-brochures.md`), new versions of live ones too | brochures    |
| Cars with unprotected pictures             | today's configurator server, as the Catalogue reads it                                             | protection   |
| Websites to check                          | the same server's lists and 30 days of opens                                                       | distribution |

**Invoices in draft or late** is for owner and finance, while the Finance page is on. It counts invoices and never shows an amount. Invoices have no market, so it is the same whichever market is chosen, and says so.

**Clients past their plan** is for owner, sales and advisor, from `admin_client_limits`: more cars online, or more N-Gen seats, than the plan and its exceptions allow. One client opens that client's Plan & Billing; more open `/clients?show=over`.

## The figures

They come from the same loaders as the pages they are about, for the market in the top bar.

| Figure                                         | From                                            | Area                 |
| ---------------------------------------------- | ----------------------------------------------- | -------------------- |
| People who used a configurator, most used cars | `admin_analytics_period_totals`, 30 UTC days    | analytics            |
| Configurators working                          | `admin_ops_uptime`, `admin_ops_failing_streaks` | system and catalogue |
| New leads, 30 days                             | new and older leads together                    | leads                |
| Alerts                                         | the unread ones of `admin_ops_alerts`           | system               |

Finance can't open the Catalogue, so it follows the market through `admin_analytics_cars`; if that read isn't there or fails, every market's clients and use are counted and the page says so. A lead or client whose market isn't known always counts.

**Right now** is `admin_analytics_live`: opens in the last hour and in the last 24, hour by hour, and the cars opened most. Everyone who can open Analytics gets it, while that page is on. It is read with the page and by Refresh, never on a timer. It follows the market; "the last visitor on any configurator" doesn't, so a quiet market isn't mistaken for a recording that stopped. A failed read logs `overview_read_failed` with `source` `live`; without the function the panel is hidden.

## What changed and Alerts

| Section      | Read                                                                         | Who sees it                                                             |
| ------------ | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| What changed | `admin_audit_log`, the newest five rows                                      | every role; the database gives each only the rows of the areas it reads |
| Alerts       | `admin_ops_alerts`, the newest five shown, unread counted over the newest 50 | owner, ops, tech                                                        |

An alert with a title and no text has had its text withheld: it holds an amount, a person's details or an error's own words that this role may not see. Client alerts need the clients area, invoice alerts the finance area, and a kind the function doesn't know goes to the owner only (add it to the function in a migration).

Both functions come from `20261228180000_overview_reads.sql`. On a database without them, neither section appears and the rest is unaffected.

## Log events

| Event                    | Level | Meaning                                                                                                                                                                                                                                                        |
| ------------------------ | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `overview_read_failed`   | error | one read failed: `source` says which, `reason` is the database's code, `unreachable`, `shape`, or an error name such as `TimeoutError`. The list or the figure says it couldn't be read. The leads, clients, cars and totals log under their own pages' events |
| `overview_sections_read` | info  | one load of the two sections: `alerts` and `changes` are `ok`, `failed` or `hidden`                                                                                                                                                                            |
| `overview_read_missing`  | warn  | the database has no such function (`source`): the section is hidden. Expected only before the migration is applied                                                                                                                                             |

## Alerts to set

| Condition                                               | Threshold     | Who                                             |
| ------------------------------------------------------- | ------------- | ----------------------------------------------- |
| `overview_read_failed` with `reason` `shape` or `42501` | any one       | **page** (a read's shape or its grants changed) |
| `overview_read_failed`, any other reason                | > 10 in 5 min | ops (the database is slow or down)              |

## The new Overview (`admin_overview_v2`)

A flag of its own, off by default. On, it takes the first one's place whatever `admin_overview` says; off, the first one is as it was. It adds no read to the database and changes nothing.

**Its order:** what is working; the visits, with what needs the person beside them; the figures; our products; the biggest changes and the markets; the clients and what is coming up. `apps/admin/lib/overview/roles.ts` says which of these a role gets. The role only chooses: a part whose area the person can't open isn't there and its read is never asked for.

| Part                                       | From                                                                                                     | Area                            |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------- | ------------------------------- |
| The first line                             | `admin_ops_failing_streaks` and `admin_ops_open_problems`, in the System page's words                    | system                          |
| Visits, biggest changes, by market         | `admin_analytics_car_daily`, once for all of them: 30 days in two halves                                 | analytics                       |
| Needs you                                  | the first Overview's own lines, and three more: prices to confirm, cars with no brochure, N-Gen not used | each line's                     |
| New leads, clients, invoiced, hosting + AI | the loaders of Leads, Clients and Finance, for this month and the last                                   | leads, clients, finance         |
| Our products                               | the Catalogue's, Brochures' and N-Gen's loaders; page visits from PostHog, which never hold the rest up  | catalogue, brochures, analytics |
| Clients, coming up                         | `admin_clients`, `admin_ngen_analytics` (7 days), and invoices' due days for who reads finance           | clients, analytics, finance     |

- **A week is the last 7 full UTC days.** Today is in the 30 days and drawn apart, and in no comparison. The week's number is the Analytics page's for the same dates, which its link opens.
- **Biggest changes** needs 50 visits in one of the two weeks. The largest changes in visits are kept, the ones that grew first.
- **A configurator that serves two markets** has a line of its own in By market. With a market chosen its visits are in no total, and a line says how many.
- **"As of"** is when the page was read. When the last picture check ran isn't in any read.
- What two parts need is asked once for each page (`apps/admin/lib/overview/asks.ts`). Each part loads by itself; one that fails says so in its place and logs under its own page's event.
