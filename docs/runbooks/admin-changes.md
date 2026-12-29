# Runbook: the audit trail (A7b)

`/changes` is the approved System design's "Audit trail" as a page: who changed what, newest first,
fifty at a time. Read only. Code: `apps/admin/app/changes/`; the words are shared with the Overview's
Recent activity (`apps/admin/lib/overview/words.ts`).

- **The flag:** PostHog `admin_changes`, evaluated on the server for the fixed distinct id
  `admin-portal`. Default off. Off or unreachable: the shell with its one line, and the log isn't read.
- **What it reads:** `public.admin_audit_log` (`20261228180000_overview_reads.sql`), as the signed-in
  person. Every staff role may open the page; the database gives each one the rows of the areas it can
  read, blanks amounts, and gives the owner alone the older Nmesis rows. For `staff-admin`'s rows the
  person's name comes from `profiles`, under its own policy.
- **The filters** are in the address: two dates (Cairo days, at most 400), an area, a row number.
  Nothing about a person. The default is the last 90 days.
- **Two rows for one action:** `staff-admin` records what was asked for, and the database's trigger
  records each row that changed.
- **Logs:** `overview_read_failed` and `overview_read_missing` with `source` `audit_trail` or
  `audit_trail_names`. Never a row, a name or a filter.
- **Not here yet:** "Export log" (an export must itself be recorded, which needs a database function),
  and a filter by person (the function takes one; the address would carry their id).
