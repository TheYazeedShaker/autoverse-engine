-- Before merging supabase/migrations/20261231120000_analytics_car_markets.sql: what it expects of the live
-- project. Read only: run it in the SQL editor. Every row must say ok = true. Counts only, never a name.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'neither new function exists yet' as check_name, count(*) = 0 as ok,
         coalesce(string_agg(p.oid::regprocedure::text, ', '), 'none') as found
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'public' and p.proname in ('admin_analytics_cars', 'admin_analytics_car_daily')
  union all
  -- Line endings don't count: a function pasted into the SQL editor can have Windows ones.
  select 2, 'the four helpers it calls are the repository''s', count(*) = 4, count(*) || ' of 4 match'
    from (values
      ('app_auth.adopted_exposure()', 'bda717eb6b92a9bed410aca0d8a409c0'),
      ('app_auth.check_car_filter(text,text)', '1aee7879634d3557c752dc9e45def049'),
      ('app_auth.check_read_range(date,date,integer)', '4475d603fe550852c04474f4438e6e50'),
      ('app_auth.require_staff(text,text)', 'bf74750e2eacc0c10a0d6ffcf8ffe2d0')) v(sig, h)
    join pg_proc p on p.oid = to_regprocedure(v.sig) and md5(replace(p.prosrc, E'\r', '')) = v.h
  union all
  select 3, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres'
    from pg_roles r where r.rolname = 'postgres'
  union all
  select 4, 'the cars'' table and the daily figures are there',
         to_regclass('public.configurator_cars') is not null and to_regclass('analytics.daily_model_stats') is not null, 'two tables'
  union all
  select 5, 'who reads analytics', string_agg(a.role::text, ',' order by a.role::text) = 'advisor,finance,marketing,ops,read_only,sales,superadmin,tech',
         string_agg(a.role::text, ',' order by a.role::text)
    from app_auth.role_area_access a where a.area = 'analytics' and a.access in ('r', 'rw')
  union all
  select 6, 'for information: cars, and how many have no market', true, count(*) || ', ' || count(*) filter (where c.market_code is null)
    from public.configurator_cars c
  union all
  -- With figures but not in the cars' table, a car follows its brand's market, or none.
  select 7, 'for information: cars used in the last 30 days that aren''t in that table', true, count(*)::text
    from (select distinct s.brand_id, s.model_id from analytics.daily_model_stats s where s.day > current_date - 30 and s.used > 0
          except select c.brand_key, c.model_key from public.configurator_cars c) x
  union all
  select 8, 'for information: configurator brands whose cars are in more than one market', true, count(*)::text
    from (select c.brand_key from public.configurator_cars c group by c.brand_key having count(distinct coalesce(c.market_code, '-')) > 1) x
) x order by n;
rollback;
