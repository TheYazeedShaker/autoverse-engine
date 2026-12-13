-- live-default-privileges.sql
-- CI only: gives the local stack's public schema the live project's default privileges, before
-- any migration runs. CI copies this file to supabase/roles.sql, which the Supabase CLI runs on a
-- fresh database just before the migrations, on the same connection ("Seeding globals from
-- roles.sql..." in the job log). supabase/roles.sql is git-ignored: this file is never applied to a
-- hosted project (`supabase db push` sends roles.sql only with --include-roles, and nothing here
-- uses that). Never make it a migration.
--
-- Why: the local stack's default privileges give anon and authenticated every privilege on each
-- table, sequence and function postgres creates in public. The live project's do not: Supabase
-- revoked those defaults ("Securing your API", Default privileges for new tables and functions;
-- changelog 45329, applied to existing projects on 2026-10-30). So on the live project anon and
-- authenticated reach a new public table only through a grant a migration makes by name, while
-- here everything passed. With this file, a missing grant fails in CI as it fails live.
--
-- What it revokes is what the docs say the live setting revokes, for the role that runs the
-- migrations (postgres), in public, from anon and authenticated:
--   tables     SELECT, INSERT, UPDATE, DELETE
--   sequences  USAGE, SELECT
--   functions  EXECUTE
-- What it leaves, as live leaves it:
--   - service_role keeps every default privilege the local stack gives it;
--   - PUBLIC keeps Postgres's global default EXECUTE on new functions (a schema-scoped default
--     can't remove it, live or here), so a function is callable until a migration revokes it from
--     PUBLIC, and then only through a grant by name;
--   - supabase_admin's default privileges, which no project can change (they reach only objects
--     supabase_admin creates; the migrations run as postgres);
--   - TRUNCATE, REFERENCES, TRIGGER and MAINTAIN on new tables, which the live setting doesn't
--     revoke. The Data API uses none of them.
-- supabase/ci/check-live-default-privileges.sql checks the result after the migrations.

alter default privileges for role postgres in schema public
  revoke select, insert, update, delete on tables from anon, authenticated;

alter default privileges for role postgres in schema public
  revoke usage, select on sequences from anon, authenticated;

alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated;
