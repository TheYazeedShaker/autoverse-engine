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
