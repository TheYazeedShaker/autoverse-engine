-- live-default-privileges.sql
-- CI only: gives the local stack's public schema the live project's default privileges, before
-- any migration runs. CI copies this file to supabase/roles.sql, which the Supabase CLI runs on a
-- fresh database just before the migrations, on the same connection ("Seeding globals from
-- roles.sql..." in the job log). supabase/roles.sql is git-ignored: this file is never applied to a
-- hosted project (`supabase db push` sends roles.sql only with --include-roles, and nothing here
-- uses that). Never make it a migration.
--
-- Why: the local stack's default privileges give anon, authenticated and service_role every
-- privilege on each table, sequence and function postgres creates in public. The live project's
-- do not (Supabase changelog 45329; "Securing your API", default privileges for new tables and
-- functions). So on the live project a role reaches a new public table only through a grant a
-- migration makes by name, while here everything passed. With this file, a missing grant fails in
-- CI as it fails live.
--
-- What it sets is what the owner read from the live project (read-only, 2026-12-15:
-- pg_default_acl for postgres in public), exactly, for anon, authenticated and service_role:
--   tables     TRUNCATE, REFERENCES, TRIGGER, MAINTAIN (no SELECT, INSERT, UPDATE or DELETE)
--   sequences  nothing
--   functions  nothing
--   (the read had rows for tables only, so types get nothing too)
-- So it revokes everything, then grants back the four the live project keeps. What it leaves:
--   - postgres's defaults for every schema (namespace 0), which a schema's can only add to. It
--     assumes there are none, live or here, so PUBLIC keeps Postgres's built-in EXECUTE on new
--     functions: a function is callable until a migration revokes it from PUBLIC, and then only
--     through a grant by name. Not yet read from live (supabase/README.md);
--   - supabase_admin's default privileges, which no project can change (they reach only objects
--     supabase_admin creates; the migrations run as postgres).
-- MAINTAIN needs Postgres 17 (supabase/config.toml major_version; the live project's too).
-- supabase/ci/check-live-default-privileges.sql checks the result after the migrations.

alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;

alter default privileges for role postgres in schema public
  grant truncate, references, trigger, maintain on tables to anon, authenticated, service_role;

alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated, service_role;

alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated, service_role;

alter default privileges for role postgres in schema public
  revoke all on types from anon, authenticated, service_role;
