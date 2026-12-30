# Runbook: the admin's Leads page (A9)

`/leads`, for the roles whose leads area reads (owner, operations, sales, marketing). It holds real
people's personal data. New and older leads are one list, newest first, with who waits for a first call
at the top. It is made of two reads:

- **New leads** (`public.leads`), through the functions of `20261229100000_leads_inbox.sql`. Each opens
  its own page, where all four can reveal a phone or email, and the owner and operations can change a
  status and add a note, through `admin-mutate`. Those two can also export. If the database doesn't have the
  functions, the page says new leads aren't shown yet and lists the older ones.
- **Older leads** (`ops.leads`, D22 = B): they stay where they are, and are masked. Behind
  `admin_older_leads` each opens its own page, through the functions of `20261231240000_daily_work.sql`:
  all four roles can reveal a phone or email, counted with the new leads' reveals; the owner and operations
  can change its status and add a note, and read what else the visitor wrote. If somebody else changed the
  status first, nothing is saved and the page says so. Off, they are rows to read.

**How much is read.** The last 400 days, or the dates chosen, up to 500 new and 600 older leads, on the
server; one page of 50 goes to the browser. Past that the page says only the newest are listed and
counted. If that line becomes usual, the list needs one database read of both.

**Market, brand, car.** A new lead carries its market; an older one takes its car's, from the Catalogue.
A lead whose market isn't known is always listed and says so. A new lead carries names, not ids, so it
is linked to a brand or car only when exactly one has that name. For new leads the export can't follow a brand or
a car, so it isn't offered for a list that has any; older requests are exported by their numbers, so it is. The two old tabs' addresses still work.

## The flag

`admin_leads` in PostHog, evaluated on the server for the fixed distinct id `admin-portal`, like
`admin_portal`. Off, missing or unreachable: the page is the shell and "Leads arrives in A9.", and no
lead is read. Switching it off takes effect on the next page load.

`admin_older_leads` is the older requests' own switch, on top of it. **On the day it goes on, the status menu
on Leads in the current admin has to stop** (`POST /api/admin/leads/status`), or two people could undo each
other. It needs the migration live and `admin-mutate` deployed first. Off again: the status menu there comes
back, and nothing saved is lost, because both write the same row.

## Who sees what

- The page's guard asks the database for the leads area on every request; the read,
  `public.admin_legacy_leads`, checks it again itself. So do `admin_leads` and `admin_lead`.
- The database masks every phone and email, for every role. The admin never holds a full one, and
  refuses a row whose phone or email doesn't look masked: the page then says it couldn't load.
- Names, cities and preferred dates are shown as stored, to all four roles.
- The address bar holds dates, a brand, a car, a type, a status, a lead's id and a page number, never
  anything about a person.
- **Reveal:** all four roles (sales and marketing since `20261231230000_lead_reveal_readers.sql`; until it
  is live they have no button). **Export:** owner and operations, one file with what the
  list shows, new and older (the older ones only while `admin_older_leads` is on). Before it, the page says how many people
  at most, how many kept no record of consent, and that it is recorded; the file says "Not recorded (older form)" beside each
  of those (D22, the owner's yes of 2026-12-30). A list with both kinds uses two of the day's five exports and leaves two
  audit entries; if only one is left, the file has the older ones and the page says the new ones aren't in it. The full value is only ever the answer to that press, and
  the database writes one audit entry with it (Changes, area Leads). For each person: 30 reveals an hour
  and 100 in 24 hours; 5 exports in 24 hours, 500 leads each. Over a cap, the page shows the
  database's sentence. The caps are in the migration, so changing one is a database PR.
- A note's words show only to owner and operations; sales and marketing see that there is one.

## Log events

One JSON line per event, `service: "admin"`, with the request's `trace_id`. Never a row, a name or a
filter's value.

| Event                    | Level               | Meaning                                                                                                                                                                                               |
| ------------------------ | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `older_leads_read`       | info                | one page was read (`rows`: how many)                                                                                                                                                                  |
| `older_leads_failed`     | error or warn       | `reason`: `refused` (warn: the role lost the area between the guard and the read), `lookup_failed` with the database's `code`, `shape` (a row wasn't as expected, or wasn't masked), or an error name |
| `leads_read`             | info                | one page of the new leads was read (`rows`)                                                                                                                                                           |
| `leads_read_failed`      | error or warn       | `read`: `list` or `lead`. `reason`: `missing` (warn: the database hasn't the function), `refused`, `not_found`, `failed` with the `code`, `shape`, or an error name                                   |
| `lead_action_refused`    | warn                | the admin itself refused an action (`reason`: `flag_off`, `invalid`, `no_token`)                                                                                                                      |
| `lead_action_unreadable` | error               | admin-mutate's answer wasn't what the action gives; the act was recorded                                                                                                                              |
| `admin_mutate_call`      | info, warn or error | one call to admin-mutate: `action`, `outcome`, `status`, `ms`, and `audit_trace_id`, the audit entry's trace id. Error means unconfirmed: it may have been saved                                      |

## Alerts to set

| Condition                                                                                        | Threshold     | Who                                                                  |
| ------------------------------------------------------------------------------------------------ | ------------- | -------------------------------------------------------------------- |
| `older_leads_failed` with `reason` `shape`                                                       | any one       | **page** (the read or its masking changed; switch `admin_leads` off) |
| `leads_read_failed` with `reason` `shape`, or `lead_action_unreadable`                           | any one       | **page** (as above)                                                  |
| `leads_read_failed` with any other `reason` than `not_found`; `admin_mutate_call` at level error | > 10 in 5 min | ops (the database or the function is slow or down)                   |
| `older_leads_failed` with any other `reason`                                                     | > 10 in 5 min | ops (the database is slow or down)                                   |

## If a change says "This isn't switched on yet"

`admin-mutate` isn't deployed, or has no `ADMIN_ORIGINS`. Reading isn't affected. Deploy it: the two
commands are in `services/admin-mutate/README.md`.
