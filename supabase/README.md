# Supabase

Migrations are forward-only. **Every brand-scoped table ships its RLS policy in the same migration
that creates it** — see the pattern at the bottom of `20260921151103_rls_hardening.sql` (brand users
read-only; writes via service-role edge functions). The older pattern at the bottom of
`20260617132328_init_tenancy.sql` is superseded and must not be copied.

## Naming — timestamps, always

Name every migration `YYYYMMDDHHMMSS_short_name.sql` (UTC), e.g. `20261002143000_catalog.sql`.
`supabase migration new <short_name>` generates the right name for you.

The Supabase CLI and the GitHub integration match local files to the remote database by that
timestamp prefix. The first migration used to be named `0001_init_tenancy.sql`, while the remote
recorded it as `20260617132328`. That mismatch failed the Supabase check on `main`
(`Remote migration versions not found in local migrations directory`). **Never rename or edit a
migration after it has been applied** — add a new one instead.

Apply locally / to a branch:

    supabase db push           # or: supabase migration up

Rules:

- The `security-review` subagent must approve any migration before merge.
- A migration that adds an object to the adopted schemas (`accounts`, `analytics`, `brochures`,
  `ops`) lists it in `packages/db-baseline/later-objects.json` in the same PR, so the drift check
  expects it (`packages/db-baseline/README.md`).
- Add the mandatory cross-tenant test (a brand cannot read another brand's rows) with each new table.
- Anything an app reads under the user's JWT gets its grant in a migration, by name and as narrow
  as the read: SELECT to `authenticated` on the columns it selects and filters on, and EXECUTE on
  any function it, or a policy it meets, calls as the reader. The local stack's default privileges
  give anon and authenticated every privilege on each new public table; the live project's give
  them nothing. So a missing grant passes every test here and fails live.
  `20261213120000_admin_read_grants.sql` is the pattern; test 0031 shows how a test models the
  live privileges for the tables it reads.
- Never disable RLS to "make it work" — fix the policy.

## The isolation test

`supabase/tests/*.test.sql` hold the mandatory cross-tenant tests. Each is plain SQL: a violation
raises an exception, so the run aborts and exits non-zero.

**CI runs them on every PR and every push to `main`** (the `isolation` job in
`.github/workflows/ci.yml`): `supabase db start` boots a throwaway Postgres with the real Supabase
roles and `auth` schema, applies every migration, then runs each test with `psql -v ON_ERROR_STOP=1`.
A canary step then switches RLS off and requires the test to fail, which proves it can still see a
leak. No hosted database and no secrets are involved.

Run it locally (needs Docker and the Supabase CLI):

    supabase db start
    psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -v ON_ERROR_STOP=1 \
      -f supabase/tests/0001_tenancy_isolation.test.sql

## How to add a write (staff)

Staff writes go through one SECURITY DEFINER RPC per action (D8 pattern C, ADR 0032). No table DML
is ever granted to `anon` or `authenticated`, and no policy lets a browser write. The pattern and
the first RPCs are in `20261215120000_staff_write_pattern.sql`; copy `public.admin_soft_delete`.

1. **One RPC per action**, in `public` (PostgREST calls it at `/rest/v1/rpc/<name>`):
   `language plpgsql volatile security definer set search_path = ''`, every name schema-qualified.
   It takes only the values the action needs, plus `p_trace_id text default null`. Never an actor,
   a role, a brand move, a publish state, or a table or column name.
2. **The helpers, in this order**, before anything else (only a closed-list check of an
   entity argument may come first, since it picks the area):
   - `perform 1 from app_auth.require_staff('<area>', 'w');`: the one access decision (aal2, an
     active staff profile, a role whose area allows it). When the row records who did it, read
     the caller's id from it instead:
     `select s.user_id into v_actor from app_auth.require_staff('<area>', 'w') s;`
   - `perform app_auth.take_staff_write();`: the per-user rate limit
     (`app_auth.staff_write_limit()` a minute; over it raises `PT429`, HTTP 429). It counts
     writes that succeed: a call that fails later rolls its count back;
   - `perform app_auth.audit_context(p_trace_id);`: the trace id A2's audit trigger records next to
     the actor.
3. **Validate the arguments in SQL** with clear messages: `22023` for a bad value (HTTP 400),
   `PT404` for a missing row and `PT409` for a row in the wrong state (PostgREST answers
   `PTxyz` with HTTP xyz; `P0002` or `55000` would be a 500). Lock the row (`for update`), write an
   allow-list of columns with no dynamic SQL, and return the changed row
   (`returning pg_catalog.to_jsonb(x.*)`). A closed list (`case p_entity when ...`) when one RPC
   serves several tables.
4. **The table is audited**: `app_auth.audit_row()` is attached, and `app_auth.audited_tables`
   has its row (area, key columns, the columns recorded by value; never names, emails, phones,
   secrets or free text).
5. **The grant, by name**, for each RPC:
   - `alter function public.<name>(<args>) owner to postgres;`
   - `revoke execute on function public.<name>(<args>) from public, anon, service_role;`
   - `grant execute on function public.<name>(<args>) to authenticated;`

   The function runs as its owner, so it needs no table grant.

6. **The tests to copy** (`supabase/tests/0033_staff_write_pattern.test.sql`): the allowed role
   succeeds and gets the row; a refused role, an aal1 token and `anon` fail with `42501`; the audit
   row has the actor, entity, before, after and trace id; call `limit + 1` raises `PT429`; each bad
   argument is refused; a second apply of the migration changes nothing. Run them with the live
   project's default privileges (PR #108's `supabase/ci/live-default-privileges.sql`).

No DML for browsers: `app_auth.browser_table_dml()` lists every INSERT, UPDATE, DELETE or TRUNCATE
that `anon` or `authenticated` holds on a table in `public`, `accounts`, `ops`, `analytics`,
`brochures` or `catalog`. The A4a migration fails if it returns a row, and test 0033 checks it on
every CI run; a later migration that grants anything ends with the same check (copy its section 9).

Soft delete: `public.brands` and `public.models` have `deleted_at`, `deleted_by` and
`archived_at`. Every read policy hides a soft-deleted row, and a deleted brand can't be live nor a
deleted model published (the checks). `public.admin_recycle_bin(entity)` shows them to staff.
`app_auth.purge_soft_deleted(older_than)` removes them for good, archiving instead any row that
something still points at (leads, invoices, events, consent texts, billing, keys, users, assets,
or a slug-keyed row in the adopted schemas). It is not scheduled: only its owner runs it, from the
SQL editor.

## `app_auth` — never expose it

The RLS helpers (`app_auth.current_brand_id()`, `app_auth.is_autoverse_staff()`,
`app_auth.can_manage_tenancy()`) are `SECURITY DEFINER`. They live in `app_auth` precisely because
the REST API does not expose that schema. **Never add `app_auth` to the API's exposed schemas** in
the Supabase dashboard — that would make them callable at `/rest/v1/rpc/*` again.

## Regenerating the engine's row types

`packages/engine-core/src/database.types.ts` is hand-written today, because
`supabase gen types typescript` needs either Docker or a hosted database carrying these migrations,
and the hosted project is still on the tenancy migration alone. Once the migrations are applied:

    supabase gen types typescript --project-id <ref> --schema public \
      > packages/engine-core/src/database.types.ts

...then reconcile the hand-written aliases at the top of that file. Until then, a column added to a
migration must be added there by hand, or the repositories will be typed against a schema that no
longer exists.
