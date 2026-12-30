# Runbook: Where it's shown, and protection in the Catalogue, view only (A17, A19)

**Where it's shown** (`/distribution`): the websites that show each car, by website or by car, with opens. **Protection**: whether each car's pictures are protected in each of its markets, with the key's version and dates. It has no page of its own (owner, 2026-12-29): it is in the Catalogue (`docs/runbooks/admin-catalogue.md`), and `/protection` leads there. Read on each load, never on a timer. **Websites are still allowed and blocked, and pictures protected, in the current admin**: the buttons open it in a new tab, only for a role that may change that area.

## Before switching them on

1. The current configurator server has its read-only address (its `docs/new-admin.md`) deployed.
2. Make one new secret of at least 24 random characters. Set it as `ADMIN_SERVER_SECRET` on that server and in the admin's Vercel project (Production), then redeploy both. Every address the new admin asks there uses it; never reuse Studio's (that server refuses a shared one).
3. `ADMIN_CONFIGURATOR_URL` is set (`docs/runbooks/admin-catalogue.md`). `ADMIN_SERVER_HOST` is for the browser tests only; leave it unset.
4. Switch `admin_distribution` and `admin_protection` on in PostHog (distinct id `admin-portal`). Off, missing or unreachable: Where it's shown is the shell with its one line, the Catalogue says nothing of protection, and neither is read. Protection also needs `admin_cars`.

To take the address away: remove the secret on the current server. Where it's shown then says it couldn't read the lists, and the Catalogue says "Not known".

## What each figure comes from

| Figure                                               | Read                                            | Area       |
| ---------------------------------------------------- | ----------------------------------------------- | ---------- |
| Cars, brands, markets                                | `admin_catalogue_cars`, `admin_catalogue_links` | catalogue  |
| Websites and opens, 30 days                          | `admin_analytics_period_totals` (`top_sites`)   | analytics  |
| Allowed, blocked and our own websites, stopped tries | the current server, live (`part=sites`)         | the page's |
| Protected or not, why not, key version, dates        | the current server, live (`part=protection`)    | protection |
| May change it                                        | `staff_role_for(area, 'w')`                     | each one's |

- **No copy is kept.** The lists are files on the current server, and protection depends on its own settings, so a database copy could be wrong. The admin's server asks after its own guard, with a 6 second limit and no retry.
- **What it can't answer isn't shown.** A failure never reads as "nothing blocked" or "not protected".
- **The market in the top bar** filters the cars, websites and opens. The lists and the stopped tries are kept for every brand together, so with a market chosen they are left out and one line says so. A website's own state is true in every market.
- **Opens can be a little low.** The daily figures keep each car's ten busiest websites. "Direct / unknown" and "other" aren't websites: they are one line under the table.
- **Tries** are a total since the first one, not for 30 days, and only the last car asked for is known. They are recorded only while the allowed list is switched on (`EMBED_ALLOWLIST` there).
- **On no list** follows the current server's rule: a listed website covers its subdomains, and blocked wins over allowed.
- **A key is never sent**, wrapped or not, nor a staff name or a note.

## Log events

| Event                      | Level | Meaning                                                                                |
| -------------------------- | ----- | -------------------------------------------------------------------------------------- |
| `live_facts_read`          | info  | the current server answered; `part` is `sites` or `protection`                         |
| `live_facts_failed`        | error | `reason` is `http_<status>`, `shape`, or an error name such as `TimeoutError`          |
| `live_facts_not_connected` | warn  | a setting is missing                                                                   |
| `distribution_read_failed` | error | `source` is `opens` or `area_<area>`; `reason` as in `docs/runbooks/admin-overview.md` |
| `catalogue_read_failed`    |       | the cars or their markets (`docs/runbooks/admin-catalogue.md`)                         |

**Alerts:** `http_401`, `http_503` or `shape` pages someone (the secrets differ, the address is off, or the two sides disagree); more than 10 others in 5 minutes goes to ops. Neither log carries a website, a car or the secret.
