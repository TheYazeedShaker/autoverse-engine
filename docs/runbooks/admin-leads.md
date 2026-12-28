# Runbook: the admin's Leads page (A9)

`/leads`, for the roles whose leads area reads (owner, operations, sales, marketing). It holds real
people's personal data. Two tabs:

- **Inbox:** new leads (`public.leads`), through the functions of `20261229100000_leads_inbox.sql`. Owner
  and operations can also reveal a phone or email, export, change a status and add a note, through
  `admin-mutate`. If the database doesn't have the functions, the tab says new leads aren't shown yet.
- **Older leads** (`ops.leads`, D22 = B): read-only, masked, never exported.

## The flag

`admin_leads` in PostHog, evaluated on the server for the fixed distinct id `admin-portal`, like
`admin_portal`. Off, missing or unreachable: the page is the shell and "Leads arrives in A9.", and no
lead is read. Switching it off takes effect on the next page load.

## Who sees what

- The page's guard asks the database for the leads area on every request; the read,
  `public.admin_legacy_leads`, checks it again itself. So do `admin_leads` and `admin_lead`.
- The database masks every phone and email, for every role. The admin never holds a full one, and
  refuses a row whose phone or email doesn't look masked: the page then says it couldn't load.
- Names, cities and preferred dates are shown as stored, to all four roles.
- The address bar holds dates, a brand ID, a type, a status, a lead's id and a page number, never
  anything about a person.
- **Reveal and export:** owner and operations. The full value is only ever the answer to that press, and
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
| `leads_read`             | info                | one page of the inbox was read (`rows`)                                                                                                                                                               |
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
