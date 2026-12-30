# Runbook: the admin's System page, view only (A7b)

What is wrong now, how the configurators and their server did, who gets alert emails, and who signs in to N-Gen. For owner, operations and tech. Read on each load, never on a timer. **Every change is still made in the current admin** (D14): the links open it in a new tab and say so.

## Before switching it on

1. The reads are live: `supabase/migrations/20261231190000_system_reads.sql`, after `docs/runbooks/a7b-system-reads-precheck.sql`.
2. `ADMIN_CONFIGURATOR_URL` is already set for the Cars pages. Without it there are no links into the current admin.
3. Switch `admin_system` on in PostHog (distinct id `admin-portal`). Off, missing or unreachable: `/system` shows "System arrives in A7b." and nothing is read.

## Where each thing comes from

| Part                            | Read                                                                          |
| ------------------------------- | ----------------------------------------------------------------------------- |
| Not working now                 | `admin_ops_failing_streaks(1)`: the newest check failed, as on the Cars pages |
| Since when, and what is unusual | `admin_ops_open_problems`                                                     |
| Checks by day                   | `admin_ops_uptime_daily(14)`, Cairo days                                      |
| Slow pages                      | `admin_ops_traffic`, 7 days; only on the Configurators tab                    |
| Latest alerts, unread           | `admin_ops_alerts(50)`                                                        |
| Alert emails and the pause      | `admin_ops_alert_settings`                                                    |
| N-Gen access                    | `admin_ngen_sign_ins(7)`                                                      |
| Names and links of cars         | `admin_catalogue_links`, `admin_catalogue_cars`                               |

- **Addresses and cities** are only for a role that reads Staff (the owner). **Client names** only for one that reads Clients (not tech). The database leaves them out; the page has nothing to hide.
- **"Slow pages"** is the whole server: speed isn't recorded for each page.
- **The order of the checks:** what is down, then what failed a check (the most first), then the rest. Ten a page, five on a phone. A configurator with no check in 14 days says "Not checked".
- **An address in the server's own settings** can also get alert emails. The database doesn't have it, so the page says one may exist.
- **"Nothing is wrong"** is said only when everything could be read.
- **Speed:** the checks by day took 85 ms over 157,000 checks and 133 ms over 1.35 million (39 configurators, a local Postgres 17).

## Left out, and why

| In the current admin                                                                             | Why                                                                                      |
| ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| Changing who gets emails, the pause, the test email, "It's fine", "Sign out", expected countries | The current admin is the only writer until the switch-over (D14)                         |
| Protected pictures and their check                                                               | Part of the Catalogue                                                                    |
| The Frames test                                                                                  | It gives out a protected car's key, so it is only a link, for roles that read Protection |

## Log events

| Event                 | Level | Meaning                                                                                                                                                      |
| --------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `system_read_failed`  | error | `source` is `failing`, `open`, `checks`, `alerts`, `emails` or `sign_ins`; `reason` is the database's code, `shape`, or an error name such as `TimeoutError` |
| `system_read_missing` | warn  | the migration isn't live                                                                                                                                     |

**Alerts:** any `shape` or `42501` pages someone; more than 10 others in 5 minutes goes to ops.
