# Runbook: the admin's System page (A7b)

What is wrong now, how the configurators and their server did, who gets alert emails, and who signs in to N-Gen. For owner, operations and tech. Read on each load, never on a timer. **View only until `admin_system_edit` is on:** changes are then made in the current admin, and the links say so.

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

## The forms: `admin_system_edit`

A flag of its own, off by default. It needs `admin_system` on too, and `admin-mutate` deployed with its actions; if it isn't, a change says "This isn't switched on yet" and nothing happens. Off again, the page is view only and every change is refused. The current admin goes on working beside it: both write the same rows.

| Change                                                                      | Who                     | `admin-mutate` action                                           |
| --------------------------------------------------------------------------- | ----------------------- | --------------------------------------------------------------- |
| Who gets alert emails: add, on or off, about what, remove                   | the owner               | `save_alert_recipient`, `remove_alert_recipient`                |
| Whether a kind of alert sends an email at all                               | owner, operations, tech | `set_alert_kind`                                                |
| Pause all alert emails, until a day or without an end, and turn them on     | owner, operations, tech | `pause_alert_emails`                                            |
| Unusual activity: solved, put away, bring back                              | the owner               | `solve_problem`, `put_away_problems`, `bring_back_problems`     |
| N-Gen: "It's fine"                                                          | owner, operations, tech | `mark_ngen_sign_in_fine`                                        |
| N-Gen: "Sign out", for a client's person who signed in from another country | owner, operations, tech | `sign_out_ngen_person`                                          |
| N-Gen: the countries a client signs in from                                 | owner, operations       | `set_ngen_countries` (tech may too, but isn't told the clients) |

- The server action checks the flag, the person and the request (`app/system/actions.ts`); `admin-mutate` and the database check again and record who did it. An address is never logged or in the history.
- Each change says what was on the screen. If somebody else changed it first, nothing is written and the form says so.
- **"Sign out"** ends every N-Gen session of that person; they can sign in again unless they are taken out of their company. A question somebody has answered already signs nobody out.
- **A pause** counts its last day in UTC, as the configurator server does.
- **An address that is also in the server's own settings** gets every email again when it is removed from the list: switch it off instead. The question before removing says so.
- `system_action_refused` (warn): a change was refused before it left the admin; `reason` is `flag_off`, `invalid` or `no_token`.

## Left out, and why

| In the current admin               | Why                                                                                      |
| ---------------------------------- | ---------------------------------------------------------------------------------------- |
| The test email and "Check now"     | The current admin's server does both, not the database                                   |
| Protected pictures and their check | Part of the Catalogue                                                                    |
| The Frames test                    | It gives out a protected car's key, so it is only a link, for roles that read Protection |

## Log events

| Event                 | Level | Meaning                                                                                                                                                                  |
| --------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `system_read_failed`  | error | `source` is `failing`, `open`, `checks`, `alerts`, `emails`, `sign_ins` or `put_away`; `reason` is the database's code, `shape`, or an error name such as `TimeoutError` |
| `system_read_missing` | warn  | the migration isn't live                                                                                                                                                 |

**Alerts:** any `shape` or `42501` pages someone; more than 10 others in 5 minutes goes to ops.
