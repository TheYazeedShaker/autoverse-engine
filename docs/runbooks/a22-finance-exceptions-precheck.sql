-- Before merging the Finance page's exceptions read (supabase/migrations/20261231180000_finance_exceptions.sql):
-- what it expects of the live project. Read only: run it in the SQL editor. Every row must say ok = true.
-- It returns counts and names of database objects, never a client's name or an amount.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'admin_finance_exceptions doesn''t exist yet' as check_name, count(*) = 0 as ok, count(*)::text as found
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'admin_finance_exceptions'
  union all
  -- Line endings don't count: a function pasted from Windows carries \r.
  select 2, 'the helpers it calls are the repository''s', count(*) = 3, count(*) || ' of 3 match'
    from (values
      ('app_auth.require_staff(text,text)', 'bf74750e2eacc0c10a0d6ffcf8ffe2d0'),
      ('app_auth.browser_table_dml()', '63ca2d83936a0603b807e4721eab922b'),
      ('app_auth.adopted_exposure()', 'bda717eb6b92a9bed410aca0d8a409c0')) v(sig, h)
    join pg_proc p on p.oid = to_regprocedure(v.sig) and md5(replace(p.prosrc, E'\r', '')) = v.h
  union all
  select 3, 'the columns it reads are there', count(*) = 11, count(*) || ' of 11'
    from (values ('accounts.overrides', array['org_id', 'feature_key', 'value', 'reason', 'expires_on']),
      ('accounts.organisations', array['id', 'name', 'kind']),
      ('accounts.features', array['key', 'label', 'kind'])) v(t, cols)
    cross join lateral unnest(v.cols) col
    join pg_attribute a on a.attrelid = to_regclass(v.t) and a.attname = col and not a.attisdropped
  union all
  select 4, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres'
    from pg_roles r where r.rolname = 'postgres'
  union all
  select 5, 'who reads finance', coalesce(string_agg(a.role::text, ',' order by a.role::text), '') = 'advisor,finance,superadmin',
         string_agg(a.role::text, ',' order by a.role::text)
    from app_auth.role_area_access a where a.area = 'finance' and a.access in ('r', 'rw')
  union all
  select 6, 'the accounts tables are closed, and no browser role can write a table',
         not exists (select 1 from app_auth.adopted_exposure()) and not exists (select 1 from app_auth.browser_table_dml()), 'adopted schemas and public'
  union all
  select 7, 'for information: exceptions that end within 60 days, and all of them', true,
         count(*) filter (where v.expires_on between (now() at time zone 'Africa/Cairo')::date and (now() at time zone 'Africa/Cairo')::date + 60)
         || ' of ' || count(*)
    from accounts.overrides v
) x order by n;
rollback;
