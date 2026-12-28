# Runbook: the admin's Leads page (A9)

`/leads`, for the roles whose leads area reads (owner, operations, sales, marketing). It holds real
people's personal data. Today it shows the **older leads** (`ops.leads`, D22 = B): read-only, masked,
never exported. The **inbox** tab says that new leads aren't shown yet: the database has no masked read
of `public.leads`. Its screens are built and tested but not connected
(`apps/admin/app/leads/inbox/types.ts`).

## The flag

`admin_leads` in PostHog, evaluated on the server for the fixed distinct id `admin-portal`, like
`admin_portal`. Off, missing or unreachable: the page is the shell and "Leads arrives in A9.", and no
lead is read. Switching it off takes effect on the next page load.

## Who sees what

- The page's guard asks the database for the leads area on every request; the read,
  `public.admin_legacy_leads`, checks it again itself.
- The database masks every phone and email, for every role. The admin never holds a full one, and
  refuses a row whose phone or email doesn't look masked: the page then says it couldn't load.
- Names, cities and preferred dates are shown as stored, to all four roles.
- The address bar holds dates, a brand ID and a page number, never anything about a person.

## Log events

One JSON line per event, `service: "admin"`, with the request's `trace_id`. Never a row, a name or a
filter's value.

| Event                | Level         | Meaning                                                                                                                                                                                               |
| -------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `older_leads_read`   | info          | one page was read (`rows`: how many)                                                                                                                                                                  |
| `older_leads_failed` | error or warn | `reason`: `refused` (warn: the role lost the area between the guard and the read), `lookup_failed` with the database's `code`, `shape` (a row wasn't as expected, or wasn't masked), or an error name |

## Alerts to set

| Condition                                    | Threshold     | Who                                                                  |
| -------------------------------------------- | ------------- | -------------------------------------------------------------------- |
| `older_leads_failed` with `reason` `shape`   | any one       | **page** (the read or its masking changed; switch `admin_leads` off) |
| `older_leads_failed` with any other `reason` | > 10 in 5 min | ops (the database is slow or down)                                   |
