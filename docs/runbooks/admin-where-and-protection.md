# Runbook: Where it's shown, and protection in the Catalogue (A17, A19)

**Where it's shown** (`/distribution`): the websites that show each car, by website or by car, with opens. **Protection**: whether each car's pictures are protected in each of its markets, with the key's version and dates. It has no page of its own (owner, 2026-12-29): it is in the Catalogue (`docs/runbooks/admin-catalogue.md`), and `/protection` leads there. Read on each load, never on a timer. **Pictures are still protected in the current admin**, and so are websites allowed and blocked while `admin_distribution_edit` is off: the buttons open it in a new tab, only for a role that may change that area.

## Before switching them on

1. The current configurator server has its read-only address (its `docs/new-admin.md`) deployed.
2. Make one new secret of at least 24 random characters. Set it as `ADMIN_SERVER_SECRET` on that server and in the admin's Vercel project (Production), then redeploy both. Every address the new admin asks there uses it; never reuse Studio's (that server refuses a shared one).
3. `ADMIN_CONFIGURATOR_URL` is set (`docs/runbooks/admin-catalogue.md`). `ADMIN_SERVER_HOST` is for the browser tests only; leave it unset.
4. Switch `admin_distribution` and `admin_protection` on in PostHog (distinct id `admin-portal`). Off, missing or unreachable: Where it's shown is the shell with its one line, the Catalogue says nothing of protection, and neither is read. Protection also needs `admin_cars`.

To take the address away: remove the secret on the current server. Where it's shown then says it couldn't read the lists, and the Catalogue says "Not known".

## Allowing and blocking a website here

Behind `admin_distribution_edit` (distinct id `admin-portal`), on top of `admin_distribution`. Off, missing or unreachable: the button opens the current admin as before, and a request sent anyway is refused. Owner, operations and tech, as the database's role table has it; everybody else sees the page without buttons.

**In this order:**

1. The current configurator server has `POST /api/internal/site-lists` (its `docs/new-admin.md`) deployed, with `NEW_ADMIN_WEBSITES=1`. Without either, a button answers "This isn't switched on yet." and nothing is changed.
2. Switch `admin_distribution_edit` on.
3. Try it with a website of ours that shows no car: allow it, block it, unblock it, stop allowing it.

- **No copy and no migration.** The two lists stay that server's own files, and it stays the only one that writes them. So the current admin's page keeps working, and both show the same.
- **A change reaches visitors at once**, for every brand and market. A blocked website is turned away also when somebody follows a link from it.
- **Nobody saves over somebody else:** a change says how that website stood on the page, and is refused if it stands differently by now.
- **Our own addresses can't be blocked**, nor a name that covers one: that would shut the configurators out of N-Gen.
- **A name that covers an allowed website can't be blocked** (blocking client.example would take cars.client.example along): stop allowing that one first.
- **The question's opens** are of everything the change covers, in every market, in the last 30 days.
- **After a start that couldn't read the lists**, the configurator server saves nothing until it is restarted, so the real lists are never written over.
- **An allowed website that is blocked** stays on the allowed list, so unblocking puts it back as it was.
- **Who did it** is in Changes, by the name on their profile. Somebody without a name yet is "Staff" and the start of their id.

To go back, switch the flag off; what was changed stays.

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

| Event                      | Level | Meaning                                                                                         |
| -------------------------- | ----- | ----------------------------------------------------------------------------------------------- |
| `live_facts_read`          | info  | the current server answered; `part` is `sites` or `protection`                                  |
| `live_facts_failed`        | error | `reason` is `http_<status>`, `shape`, or an error name such as `TimeoutError`                   |
| `live_facts_not_connected` | warn  | a setting is missing                                                                            |
| `website_change`           | info  | a website was changed; `outcome` is `done`. As warn: the code it was refused with, or `unknown` |
| `website_action_refused`   | warn  | a change stopped before it was sent; `reason` says at which check                               |
| `distribution_read_failed` | error | `source` is `opens` or `area_<area>`; `reason` as in `docs/runbooks/admin-overview.md`          |
| `catalogue_read_failed`    |       | the cars or their markets (`docs/runbooks/admin-catalogue.md`)                                  |

**Alerts:** `http_401`, `http_503` or `shape` pages someone (the secrets differ, the address is off, or the two sides disagree); more than 10 others in 5 minutes goes to ops. No log carries a website, a car, a person or the secret.
