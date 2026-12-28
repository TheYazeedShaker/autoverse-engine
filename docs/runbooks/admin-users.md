# Runbook: the Users page (A7b, first PR)

`/staff` is the approved design's "Users": the staff list, its actions, and what each role can see.
`/access` shows the same role table. Code: `apps/admin/app/staff/`.

## The flag

PostHog `admin_users`, evaluated on the server for the fixed distinct id `admin-portal`, like
`admin_portal`. Default off. Off, or PostHog unreachable: both pages show their one "arrives in" line,
and every action is refused before anything else runs. The kill path is switching it off: it applies
from the next request, to a page already open too.

## Who can do what

- **An owner** (superadmin): invite, resend, reset two-step sign-in, switch off, switch on.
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
| `staff_list_failed`       | error             | The list couldn't be read: the page says so                                                   |
| `staff_admin_not_ready`   | warn              | The function is missing (404) or has no settings (503)                                        |
| `staff_admin_unreachable` | warn              | The check got no answer in 3 s; the actions are still offered                                 |

Alert, with the other log alerts once the log drain is live: `staff_admin_call` at `error`, or
`staff_list_failed`.

## Not on the page yet, and what each needs

Each needs a database PR first (`CLAUDE.md` rule C).

- **Last active, invite status and email:** a public read function over `auth.users` for the staff area.
  Until then "Resend invite" is offered for everyone who is on, and refused for anyone who has signed in.
- **Changing a role:** a role RPC with the last-owner check, and a `change_role` action in `staff-admin`.
- **The live role table:** a public wrapper for `app_auth.role_matrix()`. Until then
  `role-access-data.ts` is a copy; its test compares it with the migration, cell for cell.
- **Scope and sign-offs:** with Pipeline (D7, D11).
