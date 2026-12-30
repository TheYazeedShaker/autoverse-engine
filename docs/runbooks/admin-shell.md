# Runbook: the admin shell (A3b)

The frame every staff page renders after its own guard (`requireStaff`, see
[admin-sign-in.md](admin-sign-in.md)) has let the person in: the sidebar, the top bar (market,
environment, theme, the person's menu) and the page. The shell never decides access: the sidebar
shows what the database says the person may read, and each page still guards itself. It is behind
the same `admin_portal` flag as the rest of the admin (off: every route answers 404).

The admin's two themes are drawn with CSS `light-dark()`: Chrome and Edge 123, Firefox 120 and
Safari 17.5 or later. An older browser shows the admin without its theme colours.

## What it reads, per request

All as the signed-in person (their JWT), each call with the guard's 5 s deadline and no retry.

- **The sidebar:** `public.staff_role_for(area, 'r')` once per area, fifteen in parallel. An area shows
  only when the answer is the person's own role. A2's role × area table decides, as it does for the
  guard.
- **The markets:** `market_code` from `public.brand_markets` (read-only; `brand_markets_staff_read`
  lets active staff at aal2 read every row). Company-wide pages (Finance, Changes, System, Staff,
  Access) don't read them: they show "All markets" as text.

## The search and the alert bell

Behind the flag `admin_top_bar` (distinct id `admin-portal`), on every page. Off, neither is there and nothing is read for them.

- **Search**, for everyone: the button, or "/" when nothing else is being typed in. On a phone it is the first thing in the menu. It finds the pages in the person's own menu and, for a role that can open the Catalogue, its brands and cars. Those are read once, when the search is first opened on a page. What is typed never leaves the browser.
- **Alerts**, for owner, operations and tech (the area system): `admin_ops_alerts`, read once with each page and never on a timer. The Overview uses the same read. The panel has the newest five. They are marked as read in the current admin.
- On a phone the environment's label is short ("Prod"), to make room for the bell.

If they misbehave, switch `admin_top_bar` off: the rest of the bar stays. A failed read of the alerts logs `overview_read_failed` with `source` `alerts`; the panel then says so and the page is unaffected.

## What it keeps in the browser

Preferences, never permissions. Each is read on the server so the first paint is already right.

| Cookie          | Value                                  | Notes                                                                                                                                                                                                                                                       |
| --------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `admin_market`  | `<user id>.<all or a two-letter code>` | Written by the `chooseMarket` server action (full staff guard first), httpOnly, Secure on https, SameSite Lax, a year. Read back only for the same user id and only for a market the database returns; anything else is "All markets". Deleted at sign-out. |
| `admin_theme`   | `light` or `dark`                      | Written by the theme toggle. Unset: the device's theme.                                                                                                                                                                                                     |
| `admin_sidebar` | `collapsed` or `open`                  | Written by the sidebar's Collapse button (desktop only).                                                                                                                                                                                                    |

For now every staff role may choose any market, or All markets (D32). Per-person market limits need
a database change and are an open decision.

## What it logs

One JSON line per event with `service: "admin"` and the request's `trace_id`. Reason codes, counts
and market codes only: never a token, an email or a user id.

| Event                     | Level | Means                                                                                                                                                                                                         |
| ------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shell_nav_lookup_failed` | error | some sidebar lookups failed: `failed` is how many of the fifteen, `reason` the first one's (`area_lookup_failed`, `area_shape`, `TimeoutError`, …). Those areas were hidden and the page said so in one line. |
| `shell_markets_failed`    | error | the markets couldn't be read (`reason`: `markets_lookup_failed`, `markets_shape` or an error name). The top bar showed "All markets" with a help tip saying why.                                              |
| `shell_markets_truncated` | error | the markets read returned the API's cap of 1000 rows (`rows`), so some markets may be missing from the switcher. Time for a distinct-markets read in the database.                                            |
| `market_chosen`           | info  | a person chose a market (`market`: a code or `all`).                                                                                                                                                          |
| `market_choice_refused`   | warn  | the market action refused a choice (`reason`: `not_a_market`, `unknown_market` or `unchecked` when the markets couldn't be read to check it).                                                                 |

## Alerts

Log-based, set up with the other log alerts when the log drain goes live.

| Signal                                                                                            | Threshold     | Who                                                              |
| ------------------------------------------------------------------------------------------------- | ------------- | ---------------------------------------------------------------- |
| `shell_nav_lookup_failed` or `shell_markets_failed` with `reason` `area_shape` or `markets_shape` | any one       | **page** (contract break: A2's or the catalogue's shape changed) |
| `shell_nav_lookup_failed`                                                                         | > 10 in 5 min | ops (staff see a partial sidebar; the database is slow)          |
| `shell_markets_failed`                                                                            | > 10 in 5 min | ops (the market switcher is down to All markets)                 |
| `shell_markets_truncated`                                                                         | any one       | ops (`brand_markets` has outgrown one read)                      |
| `market_choice_refused` with `reason` `not_a_market`                                              | > 5 in 1 h    | ops (something posting to the action outside the switcher)       |

## When something fails

Every failure shows less, never more.

- **Some areas are missing from the sidebar, with "Some areas couldn't be loaded".** The lookups
  failed or timed out (see `shell_nav_lookup_failed`). The pages themselves are unaffected: each is
  guarded on its own, so typing an area's address still works for someone allowed it. Reloading
  asks again.
- **The switcher shows "All markets" and won't open.** The markets couldn't be read (see
  `shell_markets_failed`). Pages fall back to All markets; nothing is filtered wrongly.
- **A person's market "forgets" itself.** Expected when the market no longer exists in
  `brand_markets`, after signing out (sign-out deletes it), when someone else signed in on the same
  browser, or after clearing cookies: the choice is per person and per browser. If it happens to
  markets that do exist, look for `shell_markets_truncated`.
- **The whole admin answers 404.** The `admin_portal` flag (see the sign-in runbook).
