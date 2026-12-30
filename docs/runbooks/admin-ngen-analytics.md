# Runbook: N-Gen's figures in the admin (A19b)

Three places show them: Analytics' **N-Gen** tab (`/analytics?tab=ngen`), a client's **AI Studio** tab, and two lines of the Overview's list. All read `public.admin_ngen_analytics`, on each load, never on a timer. That function passes on the answer of N-Gen's own `accounts.studio_analytics`, which today's Studio analytics page also reads, so the two pages must agree.

## The flag

`admin_ngen_analytics` in PostHog, evaluated on the server for the fixed distinct id `admin-portal`. Off, missing or unreachable: no tab, nothing on a client's page or the Overview, and the figures aren't read. `admin_analytics` must be on too, and `admin_clients` for the client's page.

## Who sees what

| What                                 | Who                                   | Decided by                           |
| ------------------------------------ | ------------------------------------- | ------------------------------------ |
| Tokens, pictures, what didn't finish | every role that reads Analytics       | the database (area analytics)        |
| AI cost, token value, margin         | owner and finance                     | the database: not in the answer else |
| Names of clients and people          | roles that read Clients (so not tech) | the database: not in the answer else |

An answer that holds an amount while it says the reader may not see one is refused whole, and logged.

## How it counts

- Production only, in Cairo days: the last 7, 30 or 90, today included.
- A picture is counted once. Checking and planning are steps: they add cost, not pictures.
- "Will last until" goes by the last 7 days. A trial's tokens never renew.
- Token value is at the cheapest top-up price in the price book. With no price there, value and margin are "—".
- Our own work is never in the clients' figures. "See our own work" shows it alone.
- The market: a picture's is its car's, found by the car's name in the Catalogue; without one car of that name, the client's. What nobody knows is always counted, and the page says how many.
- **Work of several markets** (a car sold in more than one, or a client that works in more than one when the car isn't known): N-Gen doesn't record which market a picture was for. With one market chosen it is in none of the figures, a line says how many pictures and failures were left out, and the car stays in "By car" with its markets' names. All markets counts everything once.
- What didn't finish: the newest 500 over every client. The page says so at 500.
- The Overview's lines use 7 days: tokens gone or gone within 14 days; and at least 10 requests, and 1 in 10, that didn't finish.

## Log events

| Event                    | Level | Meaning                                                                                                                                                         |
| ------------------------ | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `analytics_read_failed`  | error | with `source` `ngen`: `reason` is the database's code, `shape` (not as expected, or an amount that shouldn't be there), or an error name such as `TimeoutError` |
| `analytics_read_missing` | warn  | with `source` `ngen`: the database doesn't have the function yet                                                                                                |

No line carries a name, an id or an amount.

## Alerts to set

| Condition                                                  | Threshold     | Who                                                          |
| ---------------------------------------------------------- | ------------- | ------------------------------------------------------------ |
| `analytics_read_failed`, `source` `ngen`, `reason` `shape` | any one       | **page**: turn the flag off, then compare N-Gen's setup file |
| the same with any other `reason`                           | > 10 in 5 min | ops (the database is slow or down)                           |
