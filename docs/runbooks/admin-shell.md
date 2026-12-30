# Runbook: the admin shell (A3b)

The frame around every staff page: the sidebar, the top bar (market, environment, theme, the person's menu)
and the page. `app/(admin)/layout.tsx` draws it once, when somebody arrives or reloads, and it stays while they
move between pages. **It never decides access, and it is no page's guard:** each page calls `requireStaff`
itself, on every request for it, moves inside the app included (see [admin-sign-in.md](admin-sign-in.md);
`lib/routes.test.ts` checks every page file). When a page is asked for by its address, the layout runs that same
page's guard before anything is sent, so a refusal is a real redirect. It is behind the same `admin_portal`
flag as the rest of the admin (off: every route answers 404).

What the frame knows is as old as the last arrival, reload or market change: somebody whose role has changed
can still see an old menu item, and is refused when they press it.

The admin's two themes are drawn with CSS `light-dark()`: Chrome and Edge 123, Firefox 120 and
Safari 17.5 or later. An older browser shows the admin without its theme colours.

## What it reads, per request

All as the signed-in person (their JWT), each call with the guard's 5 s deadline and no retry.

- **The sidebar and the pages' links:** `public.admin_role_matrix()`, one question for all fifteen areas; it
  answers only active staff at aal2. Asked once for each request, however many parts of the page look at it.
  The guard still asks `staff_role_for` about the page's own area, and the database refuses every read by itself.
- **The markets:** `market_code` from `public.brand_markets` (read-only; `brand_markets_staff_read`
  lets active staff at aal2 read every row).
- **The flags:** all of them in one question to PostHog for each request (the proxy asks once more, for
  `admin_portal`).

Within one request the same question is never asked twice (React's `cache`). Nothing is kept past the request or
shared between people.

## While a page is on its way

- A pressed link is marked at once, and a line runs under the top bar. For another page, its name and its shape
  are there at once too; for this page again (a tab, a filter, a period, the market, Refresh), the page stays,
  dimmed, with `aria-busy`.
- The shapes are in `lib/shell/shapes.ts`, one for each area, drawn by the design system's `Skeleton`: the same
  one for a press, for `loading.tsx` and for a page's own parts. A page that changes its layout changes its shape.
- Links inside the shell are `components/link.tsx`, never `next/link` (`lib/routes.test.ts`). A form that opens a
  page has `<FormGoing />` in it.
- The bell's alerts come with each page (`<AlertBell />` in every page file), so they are as new as the page.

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

| Event                     | Level | Means                                                                                                                                                              |
| ------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `shell_nav_lookup_failed` | error | the person's areas couldn't be read (`reason`: the database's code, `shape` or an error name): the sidebar was empty and the page said so in one line.             |
| `staff_access_failed`     | error | the same read failed, once for each request, whoever asked for it.                                                                                                 |
| `shell_markets_failed`    | error | the markets couldn't be read (`reason`: `markets_lookup_failed`, `markets_shape` or an error name). The top bar showed "All markets" with a help tip saying why.   |
| `shell_markets_truncated` | error | the markets read returned the API's cap of 1000 rows (`rows`), so some markets may be missing from the switcher. Time for a distinct-markets read in the database. |
| `market_chosen`           | info  | a person chose a market (`market`: a code or `all`).                                                                                                               |
| `market_choice_refused`   | warn  | the market action refused a choice (`reason`: `not_a_market`, `unknown_market` or `unchecked` when the markets couldn't be read to check it).                      |

## Alerts

Log-based, set up with the other log alerts when the log drain goes live.

| Signal                                                                                       | Threshold     | Who                                                              |
| -------------------------------------------------------------------------------------------- | ------------- | ---------------------------------------------------------------- |
| `shell_nav_lookup_failed` or `shell_markets_failed` with `reason` `shape` or `markets_shape` | any one       | **page** (contract break: A2's or the catalogue's shape changed) |
| `shell_nav_lookup_failed`                                                                    | > 10 in 5 min | ops (staff see no sidebar; the database is slow)                 |
| `shell_markets_failed`                                                                       | > 10 in 5 min | ops (the market switcher is down to All markets)                 |
| `shell_markets_truncated`                                                                    | any one       | ops (`brand_markets` has outgrown one read)                      |
| `market_choice_refused` with `reason` `not_a_market`                                         | > 5 in 1 h    | ops (something posting to the action outside the switcher)       |

## When something fails

Every failure shows less, never more.

- **The sidebar is empty, with "Some areas couldn't be loaded".** The one read of the person's areas failed or
  timed out (see `shell_nav_lookup_failed`). Each page is guarded on its own, so typing an area's address still
  works for someone allowed it. Reloading asks again.
- **The switcher shows "All markets" and won't open.** The markets couldn't be read (see
  `shell_markets_failed`). Pages fall back to All markets; nothing is filtered wrongly.
- **A person's market "forgets" itself.** Expected when the market no longer exists in
  `brand_markets`, after signing out (sign-out deletes it), when someone else signed in on the same
  browser, or after clearing cookies: the choice is per person and per browser. If it happens to
  markets that do exist, look for `shell_markets_truncated`.
- **The whole admin answers 404.** The `admin_portal` flag (see the sign-in runbook).

## Each role's notifications in the bell

Behind `admin_role_notifications`, on top of `admin_top_bar` (both evaluated for `admin-portal`). Off, the bell
has only the system's alerts, for who reads System, and no notification is read.

- **Who is told of what** is the database's choice (`public.admin_notifications`,
  `20261231320000_role_notifications.sql`): sales a new or waiting lead, finance a late invoice, operations a
  client's tokens, marketing a brochure to check, the owner all of them. A lead's never has a name, phone or email.
- **Read with the page, never on a timer.** A notification goes by itself when its cause has.
- **Read is one person's.** Opening one, or "Mark all as read", goes through `admin-mutate`
  (`mark_notifications_read`), so that has to be deployed first; until then the bell says it isn't switched on.
- **The emails** for the two urgent ones are sent by the configurator server's own alert check, not from here.
- Log events: `overview_read_failed` and `overview_read_missing` with `source: "notifications"`,
  `notification_action_refused`, and `admin_mutate_call`. None has a key, a car or a client.
