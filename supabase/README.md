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
- **A table the signed-in user reads needs a grant by name, by column.** Anything an app reads
  under the user's JWT gets its grant in a migration, by name and as narrow as the read: SELECT to
  `authenticated` on the columns it selects and filters on, and EXECUTE on any function it, or a
  policy it meets, calls as the reader. The local stack's default privileges give anon,
  authenticated and service_role every privilege on each new public table; the live project's
  give them none the Data API uses. So a missing grant passes every test on the local stack and
  fails live.
  `20261213120000_admin_read_grants.sql` is the pattern; test 0031 shows how a test models the
  live privileges for the tables it reads. Three checks catch a missing one: the admin's
  select-list contract test (`apps/admin/lib/grants/grants.contract.test.ts`), the admin's fake
  stack in the browser tests (it refuses an ungranted column as PostgREST does), and the SQL tests
  run with the live default privileges (below). The first two read the columns and functions the
  admin names; only the SQL tests see what a policy calls as the reader, and USAGE on a schema
  other than public. The server is no exception: a table the server reads or writes directly as
  `service_role` (not through a function that runs as its owner) needs its grant to
  `service_role` by name, too, including SELECT on the columns an upsert's conflict target, a
  filter or a returned row uses. No check catches a missing one yet: the two admin checks model
  `authenticated`; the SQL tests' own service_role writes (0003 to 0008) sit behind each test's
  first refusal today (`supabase/ci/live-known-gaps.txt`) and don't run the server's code; and
  `phase-gate` keeps the local defaults (below).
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

### With the live project's default privileges

The live project's default privileges in `public` give anon, authenticated and service_role
nothing by name on a new table, sequence or function, apart from TRUNCATE, REFERENCES, TRIGGER
and MAINTAIN on tables, which the Data API doesn't use (read from the live project, 2026-12-15).
The local stack gives them everything. The `isolation-live` job starts its database the live way (once the owner applies
`docs/ci/live-default-privileges.patch`): it copies `supabase/ci/live-default-privileges.sql` to
`supabase/roles.sql`, which the CLI runs as postgres when it creates the database, just before
the migrations. `supabase/ci/check-live-default-privileges.sql` proves the defaults are exactly
the live ones and reached the migrations, and `supabase/ci/live-like-tests.sh` runs every test
against `supabase/ci/live-known-gaps.txt`: it fails on a failure the list doesn't name (by test
and by table), on a listed test that now passes, and on any CRITICAL finding. The `isolation` job
and its canaries keep the local defaults: they test RLS itself, with no grant layer in front of
it, which is also how a table the live project made before its defaults changed is reached.

The `phase-gate` job keeps the local defaults too, for now. The job worker it runs reads and
updates `event_dlq` and `lead_dlq`, and writes `events`, directly as service_role
(`services/job-worker/supabase-store.ts`), and no migration grants service_role those tables, so
with the live defaults the gate fails on every PR, as the worker's dead-letter replay fails live.
It gets the same copy step in the PR that grants all three. The gate doesn't run
`services/validate-theme`, whose `brand_themes` write needs its own check.

Not yet read from the live project: postgres's default privileges for every schema (namespace 0),
which a schema's defaults can only add to. The CI file assumes there are none, so PUBLIC keeps
Postgres's built-in EXECUTE on a new function (callable by every role until a migration revokes
it), and no such default reaches service_role. The DB-1 baseline's assertion rules out one that
grants anon or authenticated anything, for the roles that own its four schemas.

Locally, on a database created after the copy (`roles.sql` runs only when the database is
created, so stop a running one with `supabase stop --no-backup` first):

    cp supabase/ci/live-default-privileges.sql supabase/roles.sql
    supabase db start
    psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -v ON_ERROR_STOP=1 \
      -f supabase/ci/check-live-default-privileges.sql
    DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres bash supabase/ci/live-like-tests.sh
    rm supabase/roles.sql

Delete `supabase/roles.sql` when you are done, and never run `supabase db diff` while it exists:
its shadow database would get these defaults and yours might not, and the difference would come
out as a GRANT to anon, authenticated and service_role on every table. Never commit it (the owner's patch
git-ignores it) and never pass `--include-roles` to `supabase db push`, which would send it to a
hosted project.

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
