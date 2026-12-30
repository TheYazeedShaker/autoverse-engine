-- Before merging supabase/migrations/20261231233000_settings_switch.sql: what it expects of the live project.
-- Read only: run it in the SQL editor. Every row must say ok = true. It returns counts and names of database
-- objects, never a client or a person.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'no table called ops.new_admin_cars yet' as check_name, to_regclass('ops.new_admin_cars') is null as ok,
         coalesce(to_regclass('ops.new_admin_cars')::text, 'none') as found
  union all
  -- Line endings don't count: a function pasted from Windows carries \r.
  select 2, 'the change log''s trigger is the repository''s', count(*) = 1, count(*) || ' of 1 match'
    from pg_proc p where p.oid = to_regprocedure('app_auth.audit_row()') and md5(replace(p.prosrc, E'\r', '')) = '6ab89d0308a1b980ec1e50e513ec3600'
  union all
  select 3, 'the recycle bin''s purge check is there', to_regprocedure('app_auth.slug_rows_elsewhere(text,text)') is not null, 'one function'
  union all
  select 4, 'the server may use the ops schema', has_schema_privilege('service_role', 'ops', 'USAGE'), 'role service_role'
  union all
  select 5, 'the adopted tables are closed', count(*) = 0, count(*) || ' findings' from app_auth.adopted_exposure()
  union all
  select 6, 'every car''s ids fit the switch', count(*) = 0, count(*) || ' don''t'
    from public.configurator_cars c where c.brand_key !~ '^[A-Za-z0-9_-]{1,64}$' or c.model_key !~ '^[A-Za-z0-9_-]{1,64}$'
) x order by n;
rollback;
