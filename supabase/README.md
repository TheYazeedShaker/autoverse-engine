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

postgres has no default privileges for every schema (namespace 0) on the live project (read
2026-12-15), and the CI file assumes none locally. So PUBLIC keeps Postgres's built-in EXECUTE on
a new function (callable by every role until a migration revokes it), and no such default
reaches service_role.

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
   - **Somebody else saved this first.** A change to something a person was looking at takes what they
     saw (`p_expected_…`: the old value, or the row's `updated_at`), compares it once the row is
     locked, and raises `PT409` when it isn't so any more. Copy `public.admin_remove_car_market`
     (a value) or `public.admin_remove_brand_market` (`updated_at`, sent back exactly as the read
     gave it).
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

## How to add a read (staff)

Staff read the adopted schemas (`analytics`, `ops`, and later `accounts`) only through a public
wrapper per function, never by a table grant. The pattern is
`20261216120000_staff_read_wrappers.sql`; copy `public.admin_ops_uptime`.

1. `language plpgsql stable security definer set search_path = ''`, every name schema-qualified,
   owner postgres. No dynamic SQL from input.
2. First `perform 1 from app_auth.require_staff('<area>', 'r');`, then the arguments (22023):
   `app_auth.check_read_range(p_from, p_to, <max days>)` for a date range and
   `app_auth.check_car_filter(p_brand, p_model)` for an optional brand (and model) filter.
3. Return the wrapped function's columns exactly (`returns table (...)` as it declares them). An
   amount is returned only when `app_auth.can_see_money()`, else null (D7 rule 1).
4. `revoke execute ... from public, anon, service_role; grant execute ... to authenticated;` by
   name, at the top level of the migration (the admin's grants parser reads only those).
5. Tests to copy (`supabase/tests/0034_staff_read_wrappers.test.sql`): an allowed role at aal2
   gets exactly the wrapped function's rows; a refused role, aal1, anon, the service role and a
   brand user get 42501; every cap is refused one day over and allowed at it; a second apply
   changes nothing.

**A read that more roles use than may see its amounts** (the pattern is `public.admin_client` in
`20261230100000_commercial_reads.sql`, tests in `0045_commercial_reads.test.sql`): each amount is null
unless `app_auth.can_see_money()`, any free text goes through `app_auth.text_without_money`, and
`money_withheld` says so once. Amounts stay `numeric` in their stored currency, one row or field per
currency, never converted. The test puts one marker figure in every amount and looks for it in every
answer.

**A read that returns personal data** (leads; the pattern is `public.admin_legacy_leads` in
`20261216180000_leads_expand.sql`, tests in `0035_leads_expand.test.sql`): the same steps, plus

- the area is `leads`, so the table decides who reads (owner, ops, sales, marketing);
- phone and email go out only through `app_auth.mask_phone` and `app_auth.mask_email`, for every
  role; free text that may hold a number (staff notes) is not returned, only whether there is
  any. A raw value is never in a read: the reveal is its own audited RPC (A9, D7 rule 3);
- paged: `p_limit` 1 to 200 and `p_offset` 0 to 10000, refused outside with 22023, newest first,
  with `total_count`;
- the test checks the masks exactly and that no output row contains any fixture's raw phone,
  digits, email, local part or notes.

Rows with no consent record (D22) are labelled in every row: `source` names where they came from
(`legacy-configurator`) and `consent_recorded` is false.

## The crosswalk and `brand_uuid` on adopted tables

`public.legacy_ids` (A10, `20261216220000_catalogue_expand.sql`) maps each Nmesis and showcase
key (brand, model, trim, colour, interior, CDN prefix) to Engine ids (D25). Staff read it through
`public.admin_catalogue_crosswalk(brand, model)`; A11's job writes it.

An adopted table gets its Engine brand as a **nullable** `brand_uuid` (ADR 0027 point 5): no
default, and a foreign key to `public.brands` (`on delete restrict`) added `NOT VALID` and never
validated in the same migration, so no existing row is read, checked or changed and the live
writers (which name their columns) are untouched. Add its foreign-key constraint to
`packages/db-baseline/later-objects.json`. No index there until the backfill has run (build it
`concurrently`), and no brand-read policy until the backfill is verified. A test that pins such a
table's columns (as 0032 does for `accounts.organisation_brands`) lists the new column.

New Engine tables with no browser path (the crosswalk, `configurator_configs`, `embed_hosts`,
`option_prices`, `price_history`, `stock`) are closed to everyone but their owner:
`revoke all on table ... from public, anon, authenticated, service_role;` by name, RLS on and no
policy. Staff read them through RPCs; a server job that writes one brings its own grant.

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
