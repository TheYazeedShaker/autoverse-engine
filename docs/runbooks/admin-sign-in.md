# Runbook: admin sign-in and the staff guard (A3a)

The admin (`apps/admin`) signs staff in with Supabase Auth and guards every page: active staff, at
aal2 (password, emailed link or Google, then TOTP), with a role that may open the page's area
(A2's `staff_role_for`). ADR 0032 has the design; this page is for running it.

## Switching it on and off

One PostHog flag, `admin_portal`, evaluated server-side for the fixed distinct id `admin-portal`.

- **On:** the flag's release condition at 100%, no other targeting. Takes effect on the next request.
- **Off (the kill path):** the condition at 0%. Every admin route answers 404 at once, sign-in and
  signed-in people included. Nobody is signed out, so switching it back on returns people to where
  they were.
- PostHog unreachable, slow (over 1.5 s) or the key missing also reads as **off**: the admin answers 404. That's deliberate (a flag that can't be read is off), and it is why `flag_eval_failed` has an
  alert below.

### The Google button: `ADMIN_GOOGLE_SIGNIN` (owner step, default off)

"Continue with Google" shows on the sign-in screen only when the admin's server environment has
`ADMIN_GOOGLE_SIGNIN=on`. Any other value, or no value, hides the button and the "or" above it;
"Email me a sign-in link" stays. The admin reads the variable on each request and never asks
Supabase which providers are on, so the variable must follow the project's Google setting by hand.

1. Leave it unset (off) until Google is switched on for the Supabase project (_Hosted Auth settings_
   below), with the admin's `/auth/callback` in the redirect URLs.
2. Then, in the Vercel admin project, set `ADMIN_GOOGLE_SIGNIN` = `on` for Production (and Preview if
   Google is on for the project Preview uses), and redeploy.
3. Check: `/sign-in` shows "Continue with Google"; it signs a staff account in and asks for the code.
4. To take Google away again, switch it off in Supabase and remove the variable (or set `off`), then
   redeploy.

## What it logs

One JSON line per event with `service: "admin"` and the request's `trace_id` (the platform's request
id when there is one). Fields are reason codes, areas and paths only: never a token, an email or a
user id.

| Event                                  | Level       | Means                                                                                                                                                                                                  |
| -------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `staff_guard_refused`                  | info        | a person was refused: `reason` is `signed_out`, `needs_totp`, `not_staff`, `inactive` or `no_access`; `area` is the page's area                                                                        |
| `staff_guard_refused`                  | error       | the guard failed closed: `reason` is `claims_unreachable`, `profile_lookup_failed`, `area_lookup_failed`, `profile_shape`, `area_shape`, `factors_unreachable` or an error name such as `TimeoutError` |
| `proxy_claims_unreachable`             | warn        | the proxy couldn't reach Auth to check a session; the page's own guard decided                                                                                                                         |
| `proxy_session_unreadable`             | warn        | a session cookie that isn't a session (tampered, or from something else); it was cleared                                                                                                               |
| `admin_not_configured`                 | error       | `SUPABASE_URL` or `SUPABASE_ANON_KEY` is missing or refused (a secret key is refused); everyone sees "something went wrong"                                                                            |
| `flag_eval_failed`                     | warn        | `admin_portal` couldn't be read (`reason`: `no_posthog_key`, `timeout` or an error name); the admin answered 404                                                                                       |
| `auth_callback_signed_in`              | info        | an emailed link or Google came back and made a session (aal1; the TOTP step is next)                                                                                                                   |
| `auth_callback_failed`                 | info        | a link or Google sign-in came back and Auth refused it (`code`: e.g. `flow_state_not_found` for a link opened in another browser)                                                                      |
| `auth_callback_refused`                | info        | Auth sent the person back with an error in the URL (`code`: e.g. `otp_expired`)                                                                                                                        |
| `signed_out` / `sign_out_failed`       | info / warn | sign-out; on failure Auth was unreachable, and the cookies were cleared anyway                                                                                                                         |
| `sign_out_refused`                     | warn        | a sign-out was posted from another site or a sibling subdomain                                                                                                                                         |
| `password_set` / `password_set_failed` | info / warn | the set-password form (`code` on failure: `weak_password`, `same_password`, a rate limit, …)                                                                                                           |
| `password_form_invalid`                | warn        | something posted to the set-password action that isn't its form                                                                                                                                        |

## Alerts

Log-based, set up with the other log alerts when the log drain goes live (as ADR 0016's and ADR
0017's are).

| Signal                                                                       | Threshold      | Who                                                                        |
| ---------------------------------------------------------------------------- | -------------- | -------------------------------------------------------------------------- |
| `staff_guard_refused` at error with `reason` `profile_shape` or `area_shape` | any one        | **page** (contract break: A2's shape changed)                              |
| `staff_guard_refused` at error, any other reason                             | > 10 in 5 min  | **page** (staff can't sign in)                                             |
| `admin_not_configured`                                                       | any one        | **page** (the whole admin is down)                                         |
| `flag_eval_failed` with `service: "admin"`                                   | > 5 in 5 min   | ops (the admin answers 404)                                                |
| `proxy_claims_unreachable`                                                   | > 10 in 5 min  | ops (Auth slow or unreachable)                                             |
| `auth_callback_failed`                                                       | > 10 in 15 min | ops (links or Google failing: check the redirect URLs and email templates) |
| `proxy_session_unreadable` or `sign_out_refused`                             | > 5 in 1 h     | ops (someone tampering)                                                    |
| `password_form_invalid`                                                      | > 5 in 1 h     | ops (something posting outside the form)                                   |
| `password_set_failed` or `sign_out_failed`                                   | > 10 in 1 h    | ops                                                                        |

## When something fails

Every failure ends in a refusal, never a way in.

- **Auth or the database slow or down.** Each call gives up after 5 s and the page shows "something
  went wrong" with a "try again" button. One exception is slower: when Auth is down and a person's
  access token has expired, supabase-js retries the refresh with backoff for up to about 30 s
  before giving up. The person waits, then sees the same page. Nobody is signed out by an outage.
- **PostHog down.** The admin answers 404 (see above). Check PostHog's status. Nothing in the admin
  needs fixing.
- **Links say "expired" for everyone.** Check that the redirect URLs include the admin's
  `/auth/callback**`, and that the Magic link and Reset password templates still use
  `{{ .ConfirmationURL }}`. The admin accepts only the PKCE `?code=` link: a link is used in the
  browser that asked for it.
- **Everyone gets "something went wrong", even with the right password and code.** The log shows
  `staff_guard_refused` with `reason: profile_lookup_failed` (or `area_lookup_failed`) on every
  request, `/sign-in/verify` included. If Supabase's database log shows "permission denied for
  table profiles" (or brand_markets, or for a function), a grant is missing: `authenticated`
  reads those tables only through the column grants in `20261213120000_admin_read_grants.sql`, and
  the live project grants nothing by default. Check that migration applied (the migrations list in
  the dashboard), and never grant more by hand: a new read gets its grant in a migration, with a
  case in `supabase/tests/0031_admin_read_grants.test.sql`.
- **One person is refused.** Their `public.profiles` row decides: `active`, and a platform role.
  A2's trigger keeps that row in step with their `accounts.staff` row, where staff are managed. A2's
  role × area seed decides the areas. Nothing in the admin overrides either.
- **Someone must be locked out now.** Set `active` to false on their `accounts.staff` row (A2's
  trigger copies it to `public.profiles.active`, which the guard reads): their next admin page
  signs them out with a sentence, and every page refuses them. Their session itself lives in
  Supabase Auth: to end it there too, use Auth's own user controls in the dashboard (an owner step).
- **The flag is not a sign-out.** Switching `admin_portal` off hides the whole admin (404), but
  sessions stay valid at Auth and the database until they expire: the database's policies don't read
  the flag. Use it to take the admin away, not to end sessions.

## New staff

An owner invites them on `/staff` (`admin-users.md`). What happens then:

1. The invite email's link goes to Auth, which confirms the account and sends the browser to
   `/welcome` (`staff-admin`'s `STAFF_INVITE_REDIRECT`) with a session after the `#` in the address.
   Auth has no PKCE for invites, so the admin never uses that session: the page drops it unread, in the
   page's first script. An invite that has expired or was opened before lands there too, with an error
   in its place, dropped the same way.
2. `/welcome` has one button, "Email me a sign-in link". That link is made in their own browser (PKCE)
   and goes to `/auth/callback`, then two-step set-up, then `/set-password`.

- **Opening the invite counts as a first sign-in** at Auth. "Invite pending" on `/staff` means it
  hasn't been opened. Someone who opened it and stopped needs no new invite: they go to `/welcome` or
  "Email me a sign-in link".
- **No sign-in email comes.** The page gives the same answer whatever the reason. If the invite was
  never opened (it expired, say) and Auth's sign-ups are off, Auth refuses the link: send the invite
  again from `/staff`. Once an invite has been opened, sign-in links work with sign-ups on or off.
- **Have them finish at once.** Whoever signs in to an account with no factor sets the first one up.
  Setting it up ends the session the invite made. After a two-step reset, re-enrol in person.
- **The email template.** Keep Auth's "Invite user" template on `{{ .ConfirmationURL }}`. A plain link
  to `/welcome` would keep the session out of the address and "pending" true until a real sign-in, but
  the account would stay unconfirmed, and Auth refuses such an account a sign-in link when sign-ups are
  off. The template is also shared by every product on the project.

## Hosted Auth settings this relies on

Owner-managed in the Supabase dashboard (never from code). Check them before switching the flag on
and after any Auth change.

- **URL configuration:** the redirect URLs list has these two for the admin (production:
  `https://nmesis-admin.vercel.app`), and no wildcard that covers hosts other people can deploy to (for
  example a whole `*.vercel.app`):
  - `https://<admin host>/auth/callback**`. The `**` is needed: Auth matches the whole address, and
    the admin's links carry `?next=…` (a new password, an invite, any page someone was sent to). An
    address that doesn't match goes to the project's Site URL instead.
  - `https://<admin host>/welcome`, for invites.
- **Sign-ups:** an open decision (the project is shared). The admin asks Auth not to create users
  from an emailed link, but only Auth's own setting stops sign-ups: a Google sign-in can still make a
  user, whom the guard then signs out as not staff. **Anonymous sign-ins off, manual linking off,
  email confirmation on.**
- **MFA:** TOTP on. Phone MFA is not used.
- **Passwords:** minimum length 12 or more, leaked-password protection on, secure password change on.
  "Require current password when updating" stays off: the set-password form doesn't ask for it, and a new
  person never had one.
  The admin's own 12-character check is a courtesy: Auth's setting is the one that applies.
- **JWT signing:** an asymmetric (ES256) key in use; no custom access-token hook that writes `aal`.
- **Rate limits:** sign-in, email, token verification and MFA verification all limited. Auth's
  CAPTCHA would break these forms (they send no CAPTCHA token), so it stays off until the admin
  supports it.
- **Sessions:** refresh-token reuse detection on.
- **Process:** see _New staff_ above.

## The security headers

Set on every admin page: a script policy with a per-request nonce (`lib/csp.ts`, set by the proxy),
`Strict-Transport-Security`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`,
`Cache-Control: private, no-store`. The session cookies are `Secure` everywhere except a local
address over plain http.

What follows from them:

- **The admin needs a host of its own.** HSTS is sent with `includeSubDomains`, so every name under
  the admin's host must serve HTTPS. Never put the admin on a parent domain that other sites share.
- **The Secure decision reads the Host header.** On Vercel that is the admin's own host. Behind a
  proxy that rewrites Host to a local name, the cookies would lose `Secure`: keep the Host as it is.
- **No violation reports yet.** The script policy has no `report-to`, so a blocked script is
  invisible in the logs. Add it with the log drain, with the alerts above.
- **Paths with a dot skip the proxy** (it skips files such as fonts and icons). No admin route has a
  dot (a test checks), so such a path gets the admin's "not found" page, without the script policy
  and even while the flag is off. That page holds no data and echoes nothing from the request. A
  later change can narrow the proxy's skip list to real asset extensions.
