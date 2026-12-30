# 0032 — staff auth, roles and the write path

**Status:** accepted — 2026-11-21 (owner; `docs/merge-map/decisions.md` D6, D7, D8); amended 2026-12-03 (owner, DB-2: the amendment at the end). The owner also accepted the RPC as the boundary the same day.

## Context

With one database (ADR 0027), Nmesis staff already exist in its Supabase Auth, with mandatory TOTP. The role sets disagree:

- the Engine's enum: `superadmin`, `ops`, `content_editor`, `support`, `read_only`;
- the admin spec: superadmin, ops, content, finance, read_only;
- Nmesis: owner, ops, sales, finance and viewer, over ten areas;
- the approved System design shows different labels again.

The Engine's rule is that browsers never write tables, while the admin spec asks for writes under the staff session.

Today's Engine checks staff in two places, and both look only at `profiles.platform_role`:

- the RLS helpers (`app_auth.is_autoverse_staff()`, `can_manage_tenancy()`);
- the edge functions' `services/shared/staff.ts`, used by `validate-theme` and the job worker's manual run.

## Decision

### Who counts as staff

1. **The admin uses the same Supabase Auth**, through SSR cookies: password, emailed link or Google. Staff keep their passwords and TOTP factors.
2. **Staff means: a verified token, at aal2, with an active staff profile.** All three are checked in every place that decides:
   - **The database helpers** (`is_autoverse_staff`, `can_manage_tenancy`, and every new one) require `auth.jwt()->>'aal' = 'aal2'` and `profiles.active`.
     - They return `coalesce(..., false)`, so a missing claim is false, never NULL.
     - A missing `aal` is never treated as aal2.
     - Callers in plpgsql test `if helper() is not true then raise`.
   - **The edge functions:** one shared `requireStaff(jwt, area, action)` replaces `isTenancyManager`.
     - It reads verified claims (`auth.getClaims()` or a JWKS check), requires `aal === "aal2"`, an active profile and the role × area permission, and fails closed.
     - Every privileged function uses it.
   - **The admin app:** every route checks the same three. On the server it never trusts `getSession()`.
   - **Tests.** Staff fixtures carry `"aal": "aal2"`. Every staff policy, RPC and function is tested with an aal1 token, a missing `aal`, empty claims, an inactive profile, no profile, and a brand user.
3. **Switching someone off** sets `profiles.active = false` and revokes their sessions. Because the helpers check `active`, an access token that is still unexpired is refused at once.
4. **A profile is either staff or brand, never both.** A CHECK makes `platform_role` null or `brand_id` null.
5. **No staff profile is created on the Nmesis project before this lands** (DB-1, DB-2).
6. **During the dual-run, `accounts.staff` stays the one source of staff status.**
   - A trigger keeps `profiles` in step with it. **That trigger is a privilege path** (its writes arrive with server trust, past the profile guard), so:
     - it maps only through the fixed table in item 9, and an unknown role gives no staff role and an inactive profile;
     - it lives in `app_auth`, with EXECUTE revoked;
     - the Nmesis admin's own staff rules are checked against the guard's before DB-2 (no self-promotion; owner granted only by an owner).
   - When the System page takes over (A7b), the direction flips and `accounts.staff` becomes a view.
7. **The old emergency login** is not used by the Engine admin. It is retired **before Engine leads land (A8)**, not only at A27: its code path deleted. Its replacement is an owner-only procedure in the Supabase dashboard.

### Roles

8. **`platform_role`** is `superadmin`, `ops`, `finance`, `sales`, `content_editor`, `read_only`. `support` is kept until it is shown unused. _Replaced on 2026-12-03 by ten roles: see the amendment below._
9. **Existing staff** map owner → superadmin, ops → ops, sales → sales, finance → finance, viewer → read_only. _Extended on 2026-12-03: see the amendment._
10. **Permissions are a role × area table**, read by the helpers. _The ten areas became fifteen on 2026-12-03: see the amendment._
    - The areas are the ten in the Nmesis admin's permission table: overview, cars, leads, clients, plans, prices, finance, changes, settings and staff.
    - Every action declares its area, so a route shared by two areas can't widen either. Tested per action.
    - **Reads of personal data and money are area-aware too:** the lead tables and the finance tables use `app_auth.staff_may(area, 'r')`, not `is_autoverse_staff()`. Other reads stay open to every staff role.
    - Brand and market scope, and sign-off roles, come with Pipeline.

### Writes

11. **No table DML is granted to `authenticated`.**
    - DB-1 removes the existing write paths: `profiles_self_update`, the brands and profiles manager write policies, and their grants.
    - DB-1 restates the write pattern, as `20260921151103_rls_hardening.sql` did.
12. **The RPC is the security boundary.** Staff writes go through one typed SECURITY DEFINER RPC per resource, called under the user's JWT. Each RPC:
    - checks aal2, the active profile, role and area itself;
    - validates its arguments in SQL and rate-limits per `auth.uid()` (`app_auth.take_rate_limit`);
    - writes only an allow-list of columns, with no dynamic SQL built from argument names;
    - takes no actor, role, brand move or publish-state argument. `brand_id` is immutable by trigger, and publishing has its own function;
    - leaves the actor to the audit trigger, which reads `auth.uid()` (ADR 0031). It sets only the trace id, from `X-Trace-Id` validated by ADR 0013's pattern, with `set_config(..., true)`;
    - sets `search_path = ''` and qualifies every name;
    - has EXECUTE revoked from `public` and `anon`, and granted to `authenticated` only.
13. **`admin-mutate`** (A4b) is the admin's typed layer in front of the RPCs: Zod for clear messages, batching, the trace id. **It is not the boundary.** An aal2 staff token that calls an RPC directly gets the same checks.
14. **Privileged work gets its own function:** theme validation, key issuing, publishing, money, frame keys, and staff administration (`staff-admin`).
    - Each uses `requireStaff`, and holds the service role only inside the function.
    - **No anonymous caller can reach the service role** (production plan §3.1): `requireStaff` refuses before any service-role call, as `validate-theme` does today.
    - **`staff-admin` writes `profiles` only through the user-JWT RPC path**, so `guard_profile_privileges` sees the real caller. It uses the service role only for Auth admin calls (invite, sign out, reset a factor, delete).
    - Those calls follow the same rules: only a superadmin may act on a superadmin, and nobody on themselves. Tested with ops refused for each.
15. **The trust model is tightened in DB-1.**
    - `guard_profile_privileges` decides "manager" with `can_manage_tenancy()`, which is aal-aware.
    - `request_trust` treats a session with no role set as `server` only for `postgres` and `supabase_admin`.
16. **Deletes:**
    - Soft for 30 days, then purged by a job.
    - **Anything with leads or invoices is never purged: it is archived.** A purge would cascade into `leads` and `lead_activities`, which are never deleted.

## Alternatives considered

- **Fresh Engine accounts by invite.** Rejected: every staff member re-enrols TOTP for nothing.
- **Staff-write RLS policies with table DML.** Rejected: a staff token could write through PostgREST with no validation or rate limit.
- **`admin-mutate` as the only door**, with RPCs trusting it. Rejected: RPCs are reachable at `/rest/v1/rpc/*`, so the RPC has to defend itself.
- **One service-role function per mutation.** Rejected as the default: too many holders of the service role. It is kept for privileged work only.

## Consequences

- **The admin spec's "writes under the staff session with RLS"** becomes "writes under the staff JWT through RPCs that check themselves" (PR 0.3, D29).
- **Every resource needs its RPCs**, each tested per role, area and token state. Each page's DB PR adds them.
- **Changing the existing helpers** touches every staff policy and `services/shared/staff.ts` at once.
  - **DB-1** brings aal2 into the helpers, `requireStaff`, the write-path removals and the trust fixes, with a full isolation run and the function tests. Until DB-2, the helpers check aal2 only, and `requireStaff` uses today's manager rule (superadmin or ops) and refuses any area check, because the area table doesn't exist yet. DB-2 then adds `active` and the areas to both the helpers and `requireStaff`.
  - **DB-2** adds `profiles.active`, the role × area table and the area-aware reads, then creates the staff profiles.
- **Preview needs TOTP too.** Every Preview staff account needs a factor, and every SQL test fixture that fakes a staff JWT sets `aal`.
- **The RPC as the boundary** is this ADR's reading of D8, accepted by the owner on 2026-11-21. The alternative, a gateway secret (ADR 0013's pattern) that lets only `admin-mutate` call the RPCs, is not used.

## Amendment — 2026-12-03 (owner; DB-2)

The owner's Staff roles and access table (3 Dec 2026) replaces D7's roles and areas. `docs/merge-map/decisions.md` D7 holds the table cell by cell. Built in A2, `20261203120000_db2_staff_identity_and_audit.sql`. Items 8, 9, 10 and 15 change as follows; the rest stands.

- **Roles (item 8).** `platform_role` is ten roles: `superadmin`, `ops`, `sales`, `finance`, `artist`, `tech`, `advisor`, `marketing`, `hr`, `read_only`. Both `content_editor` and `support` are dropped from the enum. `content_editor` is not used (owner). `support` was shown unused: no profile holds it, and nothing used it but the role type and tests. The migration refuses to run if any profile holds either.
- **Mapping (item 9).** owner → superadmin and viewer → read_only. The other eight (ops, sales, finance, artist, tech, advisor, marketing, hr) map to themselves. `accounts.staff_role_check` is widened to those ten Nmesis ids. That and the two triggers below (the sync and the audit trigger) are the only changes to `accounts.staff`.
- **Areas (item 10).** The ten areas become fifteen: overview, catalogue, brochures, distribution ("Where it's shown"), protection, leads, analytics, clients, plans, prices, finance, changes, system, staff, access.
  - `app_auth.role_area_access` holds the table: role, area, and `rw`, `r` or `none`. A deferred check refuses any commit that leaves a role without an answer for an area.
  - The plain-word labels and role descriptions are in `app_auth.staff_areas` and `app_auth.staff_roles`. `app_auth.role_matrix()` returns all of them to any active aal2 staff member.
- **Helpers.** Each checks aal2 and `active`:
  - the base: `staff_role()` and `staff_may(area, 'r' | 'w')`;
  - `can_read(area)`, `can_write(area)` and `can_see_money()`;
  - `is_autoverse_staff()` and `can_manage_tenancy()` are rebuilt on them. `can_manage_tenancy()` is now `can_write('clients')`: superadmin, ops or sales.
- **`requireStaff(jwt, area, access)`** (item 2).
  - `access` is `r` or `w`. The function asks `public.staff_role_for(area, access)` as the user, and fails closed.
  - The job worker's "run now" asks for system, write. `validate-theme` asks for clients, write.
- **Area-aware reads (item 10).**
  - The Engine's `leads`, `lead_activities` and `lead_dlq` are read under `can_write('leads')` (rule 3 below).
  - Its `invoices` and `subscriptions` are read under `can_read('finance')`.
  - `brand_market_private` (lead-routing addresses and webhook URLs) is read under `can_write('leads')`, like the raw lead rows.
  - `profiles`: everyone reads their own row. Staff and bare profiles are read under `can_read('staff')`, and brand users' profiles under `can_read('clients')`. Before this, every staff role read every profile.
- **The guard (item 15).** `guard_profile_privileges` no longer decides by "manager". It applies rule 4 below:
  - a role grant, an invite or a delete needs the access area;
  - a record edit or switching someone on or off needs the staff area for staff, or the clients area for brand users;
  - only a superadmin touches a superadmin's profile;
  - nobody changes their own role or switches themself off.
- **A refused write raises (owner, 2026-12-03).** It never changes 0 rows in silence.
  - RLS hides every profile a caller can't read, so an UPDATE or DELETE that matches only hidden rows would change nothing and raise nothing: the guard never sees those rows.
  - A row a caller can't read is one they may not write. So, under a user's JWT, a profile UPDATE or DELETE that lets no row through the guard now raises "not allowed". This covers a statement sent directly and one in an RPC's body.
  - A statement that names a role column (`platform_role`, `brand_id`, `brand_role`) also raises unless the caller has the access area, even when it reaches a row it could change.
  - Statement triggers do this, with the guard: `profiles_write_begin`, `profiles_role_write_check` and `profiles_write_end`.
  - A row the guard does see still raises its own, more precise message first.
  - Where RLS hides the row, the message is word for word the one for a missing row, so it doesn't show that a hidden profile exists.
  - Writes the checks skip:
    - both checks skip the server's and sign-up's;
    - the 0-row check also skips a write made by another trigger, such as the SET NULL action on `profiles.brand_id` when a brand is deleted. RLS doesn't apply there, so the guard sees every row it touches. The role check skips such a write only until the guard lets one of its rows through.
  - It reports refusals. RLS and the guard are still what protect the rows.
  - What it doesn't catch. Each needs arbitrary SQL with table DML, which PostgREST can't send and production doesn't grant, and each only hides the caller's own refusal:
    - a record edit or switch-off that reaches both a row the caller may change and a hidden one: the hidden one is skipped. A role change or a delete can't get through this way: a role write needs the access area, and a delete is refused on every visible row and raises when it reaches none;
    - one query that writes `profiles` from two places, such as a writable CTE: they share one mark;
    - a write made by another trigger.
  - **For the future profile RPCs.** An RPC that runs as the table owner bypasses RLS, so the guard sees rows the caller can't read and answers with its specific messages, while a missing id gets the generic one. Each profile RPC therefore:
    - checks `can_read` for its target first and raises the same generic message for an unreadable id and a missing one;
    - writes `profiles` once per statement;
    - names a role column only in the superadmin's role RPC: for anyone else, naming one at all (even unchanged, or in `ON CONFLICT DO UPDATE`) raises;
    - doesn't rely on an UPDATE or DELETE that may reach no row: under a user's JWT that now raises.
- **The trigger (item 6)** is `app_auth.sync_staff_profile()` on `accounts.staff`.
  - A new staff row gives the profile its mapped role and on/off value. After that, only what changed is copied over: a role change sets the role, an on/off change sets `active`. An edit of a name never undoes a switch-off or a role change made on the profile.
  - A deleted staff row, or a moved `user_id`, switches the old profile off and takes its role.
  - **Owner is granted, restored, moved or removed only by an owner, in the SQL editor.** The service role cannot do it. That key is the Nmesis admin's and every edge function's, and the database cannot tell who is behind it. The service role can still switch an owner off, delete their staff row, and change every other role. This is the database's backstop for item 6's check of the Nmesis admin's own staff rules, which the separate NMESIS PR makes.
  - The profiles for today's staff are created once by `docs/runbooks/a2-staff-profiles.sql`, which the owner runs after merge.
- **The change log (ADR 0031, D9).**
  - `ops.audit_log` gains `actor_id`, `entity_type`, `entity_id`, `before`, `after`, `trace_id` and `area`, all nullable.
  - It is append-only for every role, the service role included.
  - Only `app_auth.audit_row()`, running as the database owner, fills the new columns. Any other insert (the Nmesis admin's, through the service role) keeps its own columns, and its new ones are cleared, so it reads as a row with no area: superadmin-only.
  - `app_auth.audit_row()` writes it from `profiles`, `accounts.staff` and `app_auth.role_area_access`, each with a per-table allow-list of columns. Any other changed column is named, never copied.
  - Staff read it through `app_auth.read_audit_log()`, never by table access.

**The owner's rules on top of the table, recorded as decisions:**

1. **Money by field.** Amounts go only to superadmin, finance and advisor, the roles that can read finance or prices. This holds everywhere, exports and the change log included. `app_auth.can_see_money()` is the one test, and every later RPC or view that returns an amount calls it and returns null otherwise.
2. **Change log by area.** A staff member reads only the rows whose area they can read. Rows with no area (from before this) are superadmin-only. Amounts in `before` and `after`, and the old free-form `details`, are blanked unless `can_see_money()`.
3. **Leads.** Sales and marketing read leads masked, and every reveal and export is logged. Both come with the leads RPCs (A8/A9). Until then the raw rows are readable only by the roles that can change leads (superadmin, ops). (Built in A9, 2026-12-28, `20261229100000_leads_inbox.sql`: phones and emails masked for every role, a reveal and an export for superadmin and ops only, each one row in the audit log and capped for each person: 30 reveals an hour and 100 in 24 hours; 5 exports in 24 hours, 500 leads each. Owner, 2026-12-30: sales and marketing reveal too, with the same row and caps, `20261231220000_lead_reveal_readers.sql`; the export, status and notes stay with superadmin and ops.)
4. **Staff vs access.** HR (the staff area) edits a person's record and switches people on or off. Only a superadmin (the access area) grants or changes a role, or creates a profile for someone else. Nobody raises their own role.
5. **Owners: keep to 1–2.** A practice, not a database check.
6. **Two-step sign-in for all staff.** Item 2 already requires it (aal2).

**Not changed by DB-2, to do before any SELECT grant or page that needs it:**

- the adopted tables' staff-read policies (still `is_autoverse_staff()`, pinned by test 0027), including `ops.audit_log`'s, which stays inert while `authenticated` holds no SELECT on it;
- change-log rows for brand users' profiles are filed under the staff area, not clients;
- `active` on a brand user's profile is not yet checked by `current_brand_id()`;
- `app_auth` is not exposed by PostgREST, so the System page (A7b) adds a thin public wrapper for `role_matrix()` and `read_audit_log()` (`read_audit_log()`'s was built in A6, 2026-12-28: `public.admin_audit_log`, `20261228180000_overview_reads.sql`; `role_matrix()`'s in A7b: `public.admin_role_matrix`, `20261229110000_staff_accounts.sql`, with the role change and the staff accounts read);
- markets and scopes on roles (Pipeline).
