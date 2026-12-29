-- Before merging supabase/migrations/20261230120000_analytics_gaps.sql: what it expects of the live
-- project. Read only: run it in the SQL editor. Every row must say ok = true. It returns counts and names
-- of database objects, never anything a person gave.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'none of the three new functions exists yet' as check_name, count(*) = 0 as ok,
         coalesce(string_agg(p.oid::regprocedure::text, ', '), 'none') as found
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'public' and p.proname in ('admin_analytics_car_names', 'admin_analytics_lead_counts', 'admin_ops_traffic')
  union all
  -- Line endings don't count: a function pasted into the SQL editor can have Windows ones.
  select 2, 'the four helpers it calls are the repository''s', count(*) = 4,
         count(*) || ' of 4 match' || coalesce('; not: ' || string_agg(v.sig, ', ') filter (where p.oid is null), '')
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
  select 4, 'the fifteen columns it reads have the types it expects', count(*) = 15, count(*) || ' of 15'
    from (values
      ('accounts.cars', 'text', array['brand_id', 'model_id', 'brand_name', 'model_name', 'model_name_ar']),
      ('ops.leads', 'text', array['brand_id', 'model_id', 'kind']),
      ('ops.leads', 'timestamp with time zone', array['at']),
      ('ops.traffic_hourly', 'timestamp with time zone', array['hour']),
      ('ops.traffic_hourly', 'integer', array['requests', 'problems', 'opens', 'median_ms', 'slow_ms'])) v(rel, typ, cols)
    join pg_attribute a on a.attrelid = to_regclass(v.rel) and a.attname = any (v.cols) and not a.attisdropped
     and format_type(a.atttypid, null) = v.typ
  union all
  select 5, 'who reads ' || w.area, string_agg(a.role::text, ',' order by a.role::text) = w.roles, string_agg(a.role::text, ',' order by a.role::text)
    from (values ('analytics', 'advisor,finance,marketing,ops,read_only,sales,superadmin,tech'), ('system', 'ops,superadmin,tech')) w(area, roles)
    left join app_auth.role_area_access a on a.area = w.area and a.access in ('r', 'rw')
   group by w.area, w.roles
  union all
  select 6, 'for information: cars, and how many have no brand or model name', true,
         count(*) || ', ' || count(*) filter (where coalesce(btrim(c.brand_name), '') = '' or coalesce(btrim(c.model_name), '') = '')
    from accounts.cars c
  union all
  select 7, 'for information: requests in the last 30 UTC days, test drive and price', true,
         count(*) filter (where l.kind = 'test_drive') || ', ' || count(*) filter (where l.kind = 'build_price')
    from ops.leads l where l.at >= ((now() at time zone 'UTC')::date - 29)::timestamp at time zone 'UTC'
  union all
  select 8, 'for information: the first hour of traffic, and hours with no speed', true,
         coalesce(to_char(min(t.hour) at time zone 'UTC', 'YYYY-MM-DD HH24:MI'), 'none') || ', ' || count(*) filter (where t.median_ms is null)
    from ops.traffic_hourly t
) x order by n, check_name;
rollback;
