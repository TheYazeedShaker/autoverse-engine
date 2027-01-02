# Runbook: the admin's Cars pages, view only (A12, first part)

Every car by brand, one brand, one car with its configurator's setup and interactions, and the links to hand out, to look at. Read on each load, never on a timer. **Cars are still added and changed in the current admin** (D14): "Add a car", "Edit" and "Link a client" open it in a new tab and say so.

## Before switching it on

1. The reads are live: `supabase/migrations/20261231100000_catalogue_reads.sql`, after `docs/runbooks/a12-catalogue-reads-precheck.sql`.
2. In the admin's Vercel project, set `ADMIN_CONFIGURATOR_URL` to the live configurator's address (`https://…`), then redeploy. Without it there are no configurator links, no website code and no buttons into the current admin; everything else works.
3. Switch `admin_cars` on in PostHog (distinct id `admin-portal`). Off, missing or unreachable: `/catalogue` shows "Catalogue arrives in A12." and no car is read.

Unofficial prices are loaded only once these pages are deployed: an older page would show one without its mark.

Until today's cars are imported (`docs/runbooks/catalogue-import.md`) the page says "Today's cars haven't been brought in yet."

## The reads

| Part                                 | Read                                               | Area       |
| ------------------------------------ | -------------------------------------------------- | ---------- |
| Every list and brand                 | `admin_catalogue_cars`                             | catalogue  |
| One car                              | `admin_catalogue_car`, for every tab of that car   | catalogue  |
| Markets and links                    | `admin_catalogue_links`                            | catalogue  |
| Each market's settings, the showroom | `admin_catalogue_sides`                            | catalogue  |
| Brochures, on one car                | `admin_brochures`                                  | brochures  |
| Used and opens, 30 days              | `admin_analytics_period_totals`                    | analytics  |
| Working or not, 7 days               | `admin_ops_uptime`, `admin_ops_failing_streaks(1)` | system     |
| Client                               | `admin_clients`                                    | clients    |
| Pictures protected or not            | today's configurator server, live                  | protection |
| May change cars, clients, protection | `staff_role_for(area, 'w')`                        | any        |

- **Used, health and clients** are asked for only when the person's role reads that area and that page's own flag is on. Otherwise the page leaves them out. When one fails, one line says which.
- **The market in the top bar** filters the cars, counts, prices, figures and links of every catalogue page. A car's markets are those its configurators serve, in `admin_catalogue_links`. If that read fails, every car is shown and the page says so.
- **"Used it"** counts visits that used the configurator, as on Analytics. **"Working"** is the newest check of each configurator.
- **Links onward** go only to areas the person can open whose page is built and switched on, with the brand's id from today's configurator. Analytics gets one link, by the catalogue's own brand or car id; its market is the top bar's.
- **The website code** is letter for letter what the current admin copies. No address is made or changed here.
- **One configurator for several markets** is one configurator everywhere: one link, one health, one protection, named with every market. With one market chosen the car stays in the lists, its visits are in no total, and one line says how many were left out: a visit doesn't say which market it came from.
- **Setup and Interactions** show one market's settings at a time (`&side=QX`), and list what the other market has differently. Where both have the same configurator the page says "The same configurator as QX." Without `admin_catalogue_sides` they show the main market's and say so.
- **"In the showroom"** is only yes or no and which market. No figure of the showroom is shown.
- **Brochures** are asked for on a car's page, only for a role that reads them. They are worked out as on the Brochures page, with the brochure site's own list. When that list can't be read, a car with none says "Not made in the admin", which isn't "no brochure".
- **Prices** are the cars' public ones: everyone who can open the catalogue sees them (owner, 2026-12-29). What clients pay stays under the money rule.
- **The showroom's data is display data** (owner, 2026-12-29), so what came from it isn't shown: option prices, coming soon, the Enhanced link, fuel, and "can't be ordered".
- **The drawn car** stands in for a picture: the frames are protected and are never made public.

## Whether the pictures are protected

Part of these pages (owner, 2026-12-29), for a role that reads the protection area, behind `admin_protection`. Setting it up, its limits and its log events: `docs/runbooks/admin-where-and-protection.md`.

- **A car's page** has a card for each market: protected or not, why not, the key's version, and when the key and the pictures were made. "Protect a car" opens the current admin, only for a role that may change it.
- **The lists** mark a car that isn't protected in a market shown, and "Not protected" is a filter (`?need=unprotected`), which the Overview's line and the old address `/protection` open. **A brand's page** says "n of m", counting configurators: a car in two markets has pictures for each.
- **The page never waits for that server.** The cars are sent first and these parts fill in. Slow: "Checking…". Away, not set up or just started: "Not known", with why, and the filter shows every car.

## Where a price came from

`public.trim_prices` says whether a price is official (`is_official`, true unless somebody says otherwise), the page it was seen on and the day (`20261231130000_catalogue_sides.sql`, after `docs/runbooks/a12-catalogue-sides-precheck.sql`). A price that isn't official always has both.

- **The public never gets an unofficial price.** `public.showroom_catalog` leaves it out, and a restrictive policy on the table hides it from everyone but staff, a brand's own people included.
- **`admin_catalogue_cars`** gives an official and an unofficial "from" price as two rows. The pages show the official one alone, or the other with "Not official" beside it. The car's page also says where and when it was seen, and "Price not official" is a filter.
- **The import** never changes a price that has a source, or that it didn't write itself.

## Changing markets

"Markets" on a car's and on a brand's page is the first thing changed here and not in the current admin. It has its own switch, `admin_car_markets`. Off, missing or unreachable: the panel isn't there, nothing of it is read and every change is refused.

**Before switching it on:** `supabase/migrations/20261231220000_car_markets_writes.sql` is live, after `docs/runbooks/a12-car-markets-writes-precheck.sql`; then `admin-mutate` is deployed (`services/admin-mutate/README.md`). Without it, saving says "This isn't switched on yet. Nothing was changed."

- **Who:** owner, operations, artist and tech. Everybody else who reads the Catalogue sees the markets and no button.
- **What stays, and why,** is on each line: the configurator's own market in the current admin, prices, a published brochure; for a brand, whatever belongs to the market. A market that may go has "Remove".
- **The brochure site is asked first.** A brochure it draws from its own files isn't in the database, so nothing there would keep the market. If the site can't answer, the market stays. Its answer can be ten minutes old. An admin with no `ADMIN_SHOWCASE_URL` can't ask, and the question says so.
- **Somebody else changed it first:** the change is refused, nothing is saved, and the page behind shows what is there now.
- **A country that isn't offered** for a brand is added to `apps/admin/app/catalogue/markets/countries.ts`, with its money. A market's money and language can't be changed here.
- **Visitors see no change.** Every change is in Changes, with who made it.
- `market_action_refused` (warn) has the `reason`: `flag_off`, `invalid` or `no_token`. Each change sent is an `admin_mutate_call` line, as for Leads.

## Changing prices and the Arabic name

"Prices" and "Arabic name" on a car's page, in place of the table of prices, behind `admin_car_prices`. Off, missing or unreachable: the table is there as before, nothing more is read and every change is refused.

**Before switching it on:** `20261231490000_car_prices_writes.sql` is live, after `a12-car-prices-writes-precheck.sql`; then `admin-mutate` is deployed. Without the first the table stays; without the second, saving says "This isn't switched on yet. Nothing was changed."

- **Who:** a price, the owner and operations. The Arabic name, whoever changes the Catalogue. Everybody else who reads it sees both and no button.
- **A price** is for one trim in one of the car's markets, in the market's money: an amount with the day it was seen, or "On request". It is the maker's or its distributor's (official), or somebody else's, which needs the link. Nobody has to guess: the form starts with neither chosen.
- **Buyers never get one that isn't official** ("Where a price came from", above). An official price of a published car shows in the showroom within a minute, and leaves it as fast; the form says so. The configurators show no price.
- **Every earlier price** is under its line, with its source, its day and who set it. "Use again" fills the form with it: that is how a wrong price is put right. It starts with the day that price was seen. For a change from before this was recorded, whose price it was and the day have to be given again. The page reads a car's last 200 changes.
- **Somebody else changed it first:** the change is refused, nothing is saved, and the page behind shows what is there now.
- **The import** leaves a price somebody set or removed here. It gives an Arabic name to a new car only; for a car that is there, a person does. A check that was ready when the migration went live says to check again.
- **To stop it:** switch the flag off. To stop it in the database too: `a12-car-prices-writes-undo.sql`, which keeps every price.
- Every change is in Changes. `price_action_refused` (warn) has the `reason`, as for markets.

## Changing Setup and Interactions

The two tabs of a car, as forms, behind `admin_setup_edit`, one car at a time. A car is changed here only once it has a row in `ops.new_admin_cars`; until then its button reads "Edit in today's admin". Off, missing or unreachable: both tabs are as they were, nothing of it is asked and every change is refused.

**Before switching it on,** in this order:

1. `20261231370000_car_settings_versions.sql` is live, after `a12-car-settings-versions-precheck.sql`; then `admin-mutate` is deployed.
2. The configurator server has `POST /api/internal/car-settings` and `/save` (its `docs/new-admin.md`), with `NEW_ADMIN_SETTINGS_SWITCH` and `NEW_ADMIN_SETTINGS_SAVE` on.
3. The flag, then one car's row.

- **Who:** owner, operations, artist and tech. Everybody else who reads the Catalogue sees the live settings and no button.
- **What is live is the configurator server's file.** The form opens it, and the server alone writes it. The database keeps the versions.
- **A save** reads the file again, puts the changed values into it, keeps the result as a version, sends only the sections that differ, and marks the version live. If the file changed since the page was opened, nothing is saved.
- **"Saved but not live yet"**: the version is kept and the server didn't take it. "Try again" sends that version. Nothing is sent twice by itself.
- **No answer:** the file is read once more. If it says what was sent, it is live; otherwise the page says nobody knows.
- **"Put back"** makes an earlier version live again, as a new one. What was live before the first save here is version 1.
- **"Its film is missing"**: the server says which folders have a film, and the configurator leaves out a button without one. When the server can't tell, nothing is said.
- **The price switch is locked.** The configurators don't show a price yet, so `ui.showPrice` can only go off. The configurator server refuses it too, for both admins.
- **Not here:** the trims' own number of pictures, the ambient light's type, and adding or removing an interaction. Today's admin has the first two.

| Event                          | Level               | Meaning                                                                                                                  |
| ------------------------------ | ------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `car_settings_read`            | info / warn         | the live file was asked for: `result` is `ok`, `off`, `no_car` or `failed`, with a `reason`. Never which car             |
| `car_settings_sent`            | info / warn / error | a version was sent: `live`, `lost` (error: look at the car), or the server's own code (`changed`, `plan`, `not_saved` …) |
| `car_settings_refused`         | warn                | `flag_off`, `invalid` or `no_token`                                                                                      |
| `car_settings_versions_unread` | warn                | the versions couldn't be read; no save is offered                                                                        |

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

| Event                   | Level | Meaning                                                                                                                                                                              |
| ----------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `catalogue_read`        | info  | the list loaded, with how many `cars`                                                                                                                                                |
| `catalogue_read_failed` | error | `read` is `cars`, `car`, `links`, `sides`, or a `source` of `uptime` or `failing`; `reason` is `failed` with the database's `code`, `shape`, or an error name such as `TimeoutError` |
| `catalogue_read_failed` | warn  | `reason` is `missing` (the migration isn't live), `refused` or `not_found`                                                                                                           |

**Alerts:** any `shape`, `missing` or `refused` pages someone; more than 10 others in 5 minutes goes to ops.

## Deleting, and "Recently deleted" (`admin_recycle_bin`)

A flag of its own (distinct id `admin-portal`), off by default, on top of `admin_cars`. Off, missing or unreachable: neither is there, nothing of them is read, and a request sent anyway is refused.

- **Where:** "Delete" is the last panel on a car's and on a brand's page. "Recently deleted" is the Catalogue's fourth part (`/catalogue?view=deleted`), for every market at once.
- **Who:** the database's own rule (`app_auth.soft_delete_area`). Cars go by the catalogue area, brands by the clients area.

| Role               | Deleted cars             | Deleted brands           |
| ------------------ | ------------------------ | ------------------------ |
| Owner, operations  | delete and restore       | delete and restore       |
| Artist, tech       | delete and restore       | not shown                |
| Sales              | look                     | delete and restore       |
| Advisor, marketing | look                     | look                     |
| Read only          | look                     | look                     |
| Finance, HR        | can't open the Catalogue | can't open the Catalogue |

- **What deleting does:** the car or brand leaves this admin's lists. Its configurator and brochures stay online, and the current admin keeps it. The import from the current admin doesn't bring it back; only Restore does.
- **What stays:** a published car and a live brand are refused by the database. A brand takes all its cars with it, in every market, and brings them back.
- **For good:** nothing is removed by itself. `app_auth.purge_soft_deleted()` exists and nothing runs it, so the page says "kept at least until".
- **Not the current admin's own list:** what is deleted there is in its own "recently deleted".
- **Left out:** the brand of a deleted car. The read gives only its id.

`bin_action_refused` (warn): a request stopped before it was sent; `reason` says at which check. A failed read is `catalogue_read_failed` with `source` `bin_model` or `bin_brand`.
