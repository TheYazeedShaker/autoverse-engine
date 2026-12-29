# staff-admin

Staff account administration (A7a; ADR 0032 items 3 and 14). **Superadmin only.** One POST runs
one action: invite, resend an invite, switch someone off (which also signs them out everywhere),
switch someone on, reset their two-step (TOTP) sign-in, or change their role.

It is the one function that holds the service-role key, and only for the Auth admin calls the
database can't make: sending an invite email and deleting a TOTP factor. Everything else (the
superadmin check, the profile changes, the sign-out, the audit rows) runs in the database, under
the **caller's own JWT**, through the RPCs in `supabase/migrations/20261217090000_staff_admin.sql`
and `20261229110000_staff_accounts.sql` (`change_role`),
so the profile guard and the audit log see the real caller.

## How "superadmin" is verified

"Superadmin" is the `superadmin` value of `public.platform_role` (D7; the owner role). Before
anything else, the function calls `public.staff_admin_caller()` through PostgREST with the
caller's `Authorization` and the publishable key. PostgREST verifies the token; the function runs
`app_auth.require_superadmin()`, which is A4a's `require_staff('access', 'w')` (signed in, `aal2`,
an active staff profile, a role that may change the access area) **and** the role `superadmin`
itself. It returns the caller's id, or raises `42501`.

Until that answers with an id, the function makes no other call: it doesn't validate the action
(a non-superadmin learns nothing), doesn't build the Auth admin client, and never touches the key.
No decision is taken from the token's claims: the function only reads the unverified `role` claim
to refuse a non-user token (anon, service role) before sending it anywhere. Every RPC after the
gate runs `require_superadmin()` again in its own transaction.

## Request

```jsonc
{ "action": "invite", "input": { "email": "...", "role": "ops", "display_name": "optional" }, "trace_id": "optional" }
{ "action": "switch_off", "input": { "user_id": "<uuid>" } }
```

Headers: `Authorization: Bearer <the signed-in user's access token>`, `Content-Type:
application/json`, optionally `X-Trace-Id`. The trace id is the body's, else the header's, else a
new UUID; it goes to every RPC (`p_trace_id`), lands in the audit rows, and comes back in the body
and the `X-Trace-Id` header.

## Actions

| Action        | Input                                                         | What happens, in order                                                                                                                                                                                                                                                                                                         |
| ------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `invite`      | `email`, `role` (one of the ten roles), `display_name` (≤120) | Auth sends the invite (service role), with its link to `STAFF_INVITE_REDIRECT`. Then `staff_admin_invite` gives that user's profile the role, active, for someone who has never signed in and isn't a brand user. Inviting the same pending person again resends and updates the role. An email with a confirmed account: 409. |
| `resend`      | `user_id`                                                     | `staff_admin_apply('resend')` checks a staff role and no sign-in yet, writes the audit row and hands the email to the function (never back to the client); Auth sends the invite again.                                                                                                                                        |
| `switch_off`  | `user_id`                                                     | `staff_admin_apply('switch_off')`, one transaction: `profiles.active = false`, `accounts.staff.active = false` where they have a row (still the source of staff status until A7b), their sessions and refresh tokens deleted. Their access ends at once. No Auth call.                                                         |
| `switch_on`   | `user_id`                                                     | `staff_admin_apply('switch_on')`: both back on, for someone with a staff role. They sign in again.                                                                                                                                                                                                                             |
| `reset_totp`  | `user_id`                                                     | `staff_admin_apply('reset_totp')` checks and writes the audit row; Auth lists their factors and deletes each TOTP one (service role); `staff_admin_apply('sign_out')` deletes their sessions. They enrol again at their next sign-in.                                                                                          |
| `change_role` | `user_id`, `role`                                             | `staff_admin_change_role`, one transaction: the profile's role, and `accounts.staff`'s where they have a row. Applies on their next request; no sign-out and no Auth call. Two owners at once wait for each other, and the second is checked again.                                                                            |

Refused for everyone: acting on your own account (409, here and in the database); switching off
the last active superadmin or changing their role (409, the database); giving someone the role they
already have (409); a brand user or anyone without a staff profile
(404). Superadmins may act on other superadmins and invite one.

**Signing out:** Auth's admin API signs a user out only with that user's own token, and a ban
leaves sessions in place, so `app_auth.revoke_sessions` deletes the rows in `auth.sessions` (their
refresh tokens go with them) and any session-less refresh tokens. An access token already issued
stays valid until it expires (Auth's JWT expiry); after a switch-off it can't pass any staff check,
because every helper checks `active`. After a TOTP reset, an access token issued before it can be
used until it expires, but can't be refreshed.

**What opening an invite does.** Auth's own link confirms the account and signs it in, so
`last_sign_in_at` is set there and then: "pending" means the invite hasn't been opened (by the person,
or by a mail scanner that follows links). From then on `resend` is refused, and isn't needed: the
person asks for a sign-in link on the admin instead. The session Auth makes goes to `/welcome` in the
address, which drops it; Auth ends it when the person's two-step sign-in is first verified.

## Audit

Every action writes one `ops.audit_log` row through `app_auth.staff_admin_audit`: action
`staff_admin.<action>` (and `staff_admin.sign_out` after a TOTP reset), actor and `actor_id` =
`auth.uid()` from the verified token (never an argument), entity `auth.users` and the person's id,
area `access` (superadmin-only on read), the trace id, and in `after` only the role, on/off and
counts. `change_role` puts the old role in `before` and the new one in `after`. Never an email or a
name. Profile and `accounts.staff` changes are also recorded by A2's
audit trigger, with the same actor and trace id. The row for `resend` and `reset_totp` is written
before the Auth call: it records the request; whether Auth then did it is in this function's log
under the same trace id, and a failure answers with an error.

## Answers

| Cause                                                                   | HTTP | Body                                                         |
| ----------------------------------------------------------------------- | ---- | ------------------------------------------------------------ |
| success                                                                 | 200  | `{ action, data, trace_id }` (ids, role, on/off, counts)     |
| no or malformed bearer token; a non-user token; `PGRST301/302/303`      | 401  | `{ error, trace_id }`                                        |
| not a superadmin, below aal2, switched off (`42501`)                    | 403  | the database's sentence                                      |
| Zod failure (only after the gate)                                       | 400  | `{ error, fields: [{ path, message }], trace_id }`           |
| your own account; last superadmin; already signed in; email has account | 409  | a clear sentence                                             |
| no such staff member (`PT404`) or no such user in Auth                  | 404  | a clear sentence                                             |
| `PT429` (60 writes a minute) or Auth's email limit                      | 429  | the sentence, `Retry-After: 60`                              |
| the database or Auth unreachable, or Auth failed                        | 502  | a generic sentence; Auth's own text is never passed on       |
| a call timed out (10 s)                                                 | 504  | "may or may not have …: check before trying again"           |
| anything else                                                           | 500  | a generic sentence and the trace id                          |
| another browser origin                                                  | 403  | no CORS headers                                              |
| a missing or invalid setting                                            | 503  | "Not configured." (the log names the setting, not its value) |

No call is retried. If an invite's email went out but the role was not saved, the answer says so;
inviting again resends to the same pending account and saves the role. A TOTP reset that stops
partway says to run it again (each step is safe to repeat).

## Logs and alerts

`staff_admin_request` per request (`trace_id`, `action`, the person's `user_id`, `outcome`,
`status`, `ms`) and `staff_admin_step` per call (`step`: the RPC name or `auth_invite`,
`auth_list_factors`, `auth_delete_factor`; `outcome`, `status`, the database's SQLSTATE or Auth's
error code, `ms`). Never a token, the key, an email or a name. Levels: `info` for success, `warn`
for 4xx, `error` for 5xx.

Alerts (set up with the other log alerts when the log drain goes live): any `staff_admin_step` or
`staff_admin_request` at level `error`, and `staff_admin_misconfigured`, page; more than 5
`staff_admin_request` with status 403 in 10 minutes is a warning (someone who isn't a superadmin
is trying).

## Deploy (the owner)

Needs the migrations `20261217090000_staff_admin.sql` and `20261229110000_staff_accounts.sql` (without
the second, `change_role` answers 500 and changes nothing; the rest works). Env (Supabase → Edge Functions → Secrets; values never in the repo):

- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`: provided by the platform.
- `ADMIN_ORIGINS`: the admin's exact origin(s), comma-separated. No wildcard.
- `STAFF_INVITE_REDIRECT`: the admin's `/welcome` page, a full `https://` URL on one of those
  origins. Never `/set-password`: an invite signs nobody in to the admin, so that page would send
  them to a sign-in screen they have no password for. Also add it to Auth's allowed redirect URLs,
  exactly, with the callback's (`docs/runbooks/admin-sign-in.md`, "Hosted Auth settings"): Auth sends
  an address that isn't on the list to the project's Site URL instead.

The production admin:

```sh
supabase secrets set ADMIN_ORIGINS=https://nmesis-admin.vercel.app STAFF_INVITE_REDIRECT=https://nmesis-admin.vercel.app/welcome
supabase functions deploy staff-admin
```

`supabase/config.toml` sets `verify_jwt = false` for it: a browser preflight carries no token, and
the function's first call has PostgREST verify the caller's token. The admin's Users page
(`/staff`, A7b) calls it from the admin's server.
