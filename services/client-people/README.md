# client-people

Invites a client's person to the AI Studio, or writes to them again (A16). Everything else about a client
is `admin-mutate`'s, because it sends no email: a role and a removal too.

It is not the boundary. Under the caller's own token it calls `public.client_people_invite` or
`public.client_people_resend` (`supabase/migrations/20261231380000_clients_edit.sql`), which let in only
staff who may change clients (the owner, operations and sales) at aal2, check the client, the person and
the plan's seats, save, and write the history. Only after that is the email sent, by Supabase Auth with the
service role, which is used for nothing else.

## Request

```jsonc
{ "action": "invite", "input": { "organisation_id": "<uuid>", "email": "a@b.example", "role": "owner | creator | viewer" } }
{ "action": "resend", "input": { "organisation_id": "<uuid>", "user_id": "<uuid>" } }
```

`trace_id` is optional. The answer is `{ action, data: { user_id, sent }, trace_id }`, where `sent` is
`invitation` or `sign_in_link`, or `{ error, trace_id }` with a sentence for the person.

| The address                          | What happens                                                                |
| ------------------------------------ | --------------------------------------------------------------------------- |
| has no account                       | Auth's invitation, which makes the account; then they are put on the client |
| has one that was never used          | they are put on the client; the invitation goes out again                   |
| has one that works                   | they are put on the client; a sign-in link goes out                         |
| is on the client already, or no seat | nothing is saved or sent                                                    |

The two halves can't be one transaction. If only one was done, the answer says which, and doing it again is
safe. Nothing is retried by itself; each call waits at most 10 seconds.

## Logs

`client_people_request` for each request and `client_people_step` for each call: trace id, action, the
client's and the person's ids, outcome, status, code, time. Never an address, a token or the key. Alert on
level `error` and on `client_people_misconfigured`.

## Deploy (the owner)

After the migration. `SUPABASE_*` are the platform's own; `ADMIN_ORIGINS` is set already for the other staff
functions.

1. Auth, URL configuration: `https://<the AI Studio's host>/auth/callback` is an allowed redirect URL (its own
   sign-in links use it). Without it the link opens the project's Site URL. The "Invite user" and "Magic link"
   templates keep `{{ .ConfirmationURL }}`.
2. `supabase secrets set NGEN_INVITE_REDIRECT=https://<the AI Studio's host>/auth/callback`
3. `supabase functions deploy client-people`
4. Invite one address of ours that is new and one that has an account, and open both links.

Both emails are asked for by a server, so neither link has a PKCE code: Auth sends the browser on with the
session after the `#`, and the AI Studio's page hands it to its own server, which has Auth verify it.
