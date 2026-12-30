-- Before merging supabase/migrations/20261231200000_car_markets.sql (one configurator for more than one
-- market): what it expects of the live project. Read only: run it in the SQL editor. Every row must say
-- ok = true. It returns counts and names of database objects, never a car's name.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'the table and its two functions don''t exist yet' as check_name, x.t + x.f = 0 as ok,
         x.t || ' tables, ' || x.f || ' functions' as found
    from (select (select count(*) from pg_class c where c.oid = to_regclass('public.car_markets')) as t,
                 (select count(*) from pg_proc p where p.pronamespace = 'app_auth'::regnamespace
                     and p.proname in ('keep_car_market', 'configurator_markets')) as f) x
  union all
  -- It replaces these four whole, so a version changed by hand would be lost. Line endings don't count.
  select 2, 'the four functions it replaces are the repository''s', count(*) = 4, count(*) || ' of 4 match'
    from (values
      ('public.admin_catalogue_links(uuid)', '9a76fa438010dd6d4204a949cce4460e'),
      ('public.admin_analytics_cars()', '78c2eaf8ab7b4e81d39bf1fff3245f67'),
      ('public.admin_catalogue_sides(uuid)', '10b8d16e535ef475ca5a339802d25e4c'),
      ('public.admin_brochures(uuid)', '915ce34d10bd9b0842da486de32ca6c7')) v(sig, h)
    join pg_proc p on p.oid = to_regprocedure(v.sig) and md5(replace(p.prosrc, E'\r', '')) = v.h
  union all
  select 3, 'the helpers it calls are the repository''s', count(*) = 4, count(*) || ' of 4 match'
    from (values
      ('app_auth.require_staff(text,text)', 'bf74750e2eacc0c10a0d6ffcf8ffe2d0'),
      ('app_auth.audit_row()', '6ab89d0308a1b980ec1e50e513ec3600'),
      ('app_auth.browser_table_dml()', '63ca2d83936a0603b807e4721eab922b'),
      ('app_auth.adopted_exposure()', 'bda717eb6b92a9bed410aca0d8a409c0')) v(sig, h)
    join pg_proc p on p.oid = to_regprocedure(v.sig) and md5(replace(p.prosrc, E'\r', '')) = v.h
  union all
  select 4, 'nothing else in the database uses the two functions it makes again', count(*) = 0, count(*) || ' do'
    from pg_depend d
   where d.refclassid = 'pg_proc'::regclass and d.deptype = 'n'
     and d.refobjid in (to_regprocedure('public.admin_catalogue_links(uuid)'), to_regprocedure('public.admin_analytics_cars()'))
  union all
  select 5, 'a car and its brand, and a brand and its market, can be referred to', count(*) = 2, count(*) || ' of 2 keys'
    from pg_constraint k
   where k.contype in ('p', 'u')
     and ((k.conrelid = 'public.models'::regclass and pg_get_constraintdef(k.oid) like '%(id, brand_id)')
       or (k.conrelid = 'public.brand_markets'::regclass and pg_get_constraintdef(k.oid) like '%(brand_id, market_code)'))
  union all
  select 6, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres'
    from pg_roles r where r.rolname = 'postgres'
  union all
  -- If not 0: only the main one keeps the market, and the other one's shows as not known. Say so before merging.
  select 7, 'no car has two configurators in one market', count(*) = 0, count(*) || ' do'
    from (select 1 from public.configurator_cars c where c.market_code is not null group by c.model_id, c.market_code having count(*) > 1) x
  union all
  select 8, 'for information: configurators now, and those whose market isn''t known', true,
         count(*) || ' and ' || count(*) filter (where c.market_code is null) from public.configurator_cars c
) x order by n;
rollback;
