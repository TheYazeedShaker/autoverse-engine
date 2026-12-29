# Runbook: the Users page (A7b, first PR)

`/staff` is the approved design's "Users": the staff list, its actions, and what each role can see.
`/access` shows the same role table. Code: `apps/admin/app/staff/`.

## The flag

PostHog `admin_users`, evaluated on the server for the fixed distinct id `admin-portal`, like
`admin_portal`. Default off. Off, or PostHog unreachable: both pages show their one "arrives in" line,
and every action is refused before anything else runs. The kill path is switching it off: it applies
from the next request, to a page already open too.

## Who can do what

- **An owner** (superadmin): invite, resend, reset two-step sign-in, change a role, switch off, switch on.
- **HR**: reads the list and the role table. No actions: `staff-admin` serves owners only.
- **Everyone else**: the "no access" page.

Nobody can act on their own account, and the last active owner can't be switched off. The page doesn't
offer it, and `staff-admin` and the database refuse it.

## How an action runs

The server action `runStaffAction`: the flag → the staff guard for changing the access area (`aal2`,
active, role) → Zod → `POST /functions/v1/staff-admin` with the person's own access token and the
public key, 30 s, never retried. The admin holds no service-role key. The function writes the audit row
(`services/staff-admin/README.md`).

The page says "done" only when the function's answer says so. A timeout, a lost connection or an answer
of another shape is "couldn't confirm": the list is read again and the dialog offers no second try.

## Until staff-admin is deployed

For an owner, the page asks the function whether it is there (a `GET`, which it refuses with 405 before
doing anything; 3 s). A missing function, or one without its settings, gives one sentence, a disabled
Invite button and no row actions. The list still reads. To deploy it:
`services/staff-admin/README.md`, "Deploy (the owner)".

## Logs

Never an email, a name, a user id or a token.

| Event                     | Level             | Meaning                                                                                       |
| ------------------------- | ----------------- | --------------------------------------------------------------------------------------------- |
| `staff_admin_call`        | info, warn, error | One action: `action`, `outcome`, `status`, `ms`. `audit_trace_id` is the audit row's trace id |
| `staff_action_refused`    | warn              | Refused in the admin: `flag_off` or `invalid`                                                 |
| `overview_read_failed`    | error             | `source` `staff_list`, `staff_accounts` or `role_matrix`: that part says so, the rest stays   |
| `overview_read_missing`   | warn              | `source` `staff_accounts` or `role_matrix`: the database doesn't have the function yet        |
| `staff_admin_not_ready`   | warn              | The function is missing (404) or has no settings (503)                                        |
| `staff_admin_unreachable` | warn              | The check got no answer in 3 s; the actions are still offered                                 |

Alert, with the other log alerts once the log drain is live: `staff_admin_call` at `error`, or
`overview_read_failed` with `source` `staff_list`.

## The database's part

`20261229110000_staff_accounts.sql`: `admin_staff_accounts` (email, last active, invite status),
`admin_role_matrix` and `staff_admin_change_role`. On a database without it the page is as it was before:
no emails, no last activity, no role change (and it says so), "Resend invite" offered to everyone who
is on, and the role table from the copy in `role-access-data.ts`.

"Invite pending" means the invite hasn't been opened: Auth counts opening it as the first sign-in, also
when the person stops there. `STAFF_INVITE_REDIRECT` must be the admin's `/welcome` page: what a new
person goes through, and what to do when they get stuck, is in `admin-sign-in.md`, "New staff".

"Last active" is the last sign-in, or a later refresh of a session they still have, in any Nmesis
product they use with that account.

## Not on the page yet

Scope and sign-offs: with Pipeline (D7, D11).
