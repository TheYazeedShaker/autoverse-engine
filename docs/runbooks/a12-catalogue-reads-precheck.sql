-- Before merging A12's reads (supabase/migrations/20261231100000_catalogue_reads.sql): what it expects of
-- the live project. Read only: run it in the SQL editor. Every row must say ok = true.
-- It returns counts and names of database objects, never a car's name or a price.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'none of the three new functions exists yet' as check_name, count(*) = 0 as ok,
         coalesce(string_agg(p.oid::regprocedure::text, ', '), 'none') as found
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where (s.nspname = 'public' and p.proname in ('admin_catalogue_cars', 'admin_catalogue_car'))
      or (s.nspname = 'app_auth' and p.proname = 'catalogue_car_record')
  union all
  -- Line endings don't count: a function pasted from Windows carries \r.
  select 2, 'the helpers it calls are the repository''s', count(*) = 4, count(*) || ' of 4 match'
    from (values
      ('app_auth.require_staff(text,text)', 'bf74750e2eacc0c10a0d6ffcf8ffe2d0'),
      ('app_auth.staff_may(text,text)', 'c8d1d4b343c7d4eb97fef4659b62e9e2'),
      ('app_auth.can_see_money()', '1ad20ef6d552bd10c30135941dff799d'),
      ('app_auth.browser_table_dml()', '63ca2d83936a0603b807e4721eab922b')) v(sig, h)
    join pg_proc p on p.oid = to_regprocedure(v.sig) and md5(replace(p.prosrc, E'\r', '')) = v.h
  union all
  select 3, 'the fourteen tables it reads are there, with row-level security on', count(*) = 14, count(*) || ' of 14'
    from unnest(array['brands', 'brand_markets', 'models', 'trims', 'trim_prices', 'vocabulary_registry', 'option_assignments',
           'option_prices', 'spec_tabs', 'spec_groups', 'spec_rows', 'assets', 'configurator_configs', 'legacy_ids']) t
    join pg_class c on c.oid = to_regclass('public.' || t) and c.relrowsecurity
  union all
  select 4, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres'
    from pg_roles r where r.rolname = 'postgres'
  union all
  select 5, 'who reads the catalogue', coalesce(string_agg(a.role::text, ',' order by a.role::text), '')
           = 'advisor,artist,marketing,ops,read_only,sales,superadmin,tech', string_agg(a.role::text, ',' order by a.role::text)
    from app_auth.role_area_access a where a.area = 'catalogue' and a.access in ('r', 'rw')
  union all
  select 6, 'no browser role can write a table', count(*) = 0, count(*) || ' can' from app_auth.browser_table_dml()
  union all
  select 7, 'for information: cars in the tables now', true, count(*)::text from public.models
) x order by n;
rollback;
