-- Before merging supabase/migrations/20261231130000_catalogue_sides.sql (A12, the second part of the
-- database): what it expects of the live project. Read only: run it in the SQL editor. Every row must say
-- ok = true. It returns counts and names of database objects, never a car's name or a price.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'the new function and the three new columns don''t exist yet' as check_name, x.f + x.c = 0 as ok,
         x.f || ' functions, ' || x.c || ' columns' as found
    from (select (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'admin_catalogue_sides') as f,
                 (select count(*) from pg_attribute a where a.attrelid = 'public.trim_prices'::regclass and not a.attisdropped
                     and a.attname in ('is_official', 'source_url', 'seen_on')) as c) x
  union all
  -- It replaces these four whole, so a version changed by hand would be lost. Line endings don't count.
  select 2, 'the four functions it replaces are the repository''s', count(*) = 4, count(*) || ' of 4 match'
    from (values
      ('public.showroom_catalog(text)', '28bc64df142c8d27ebcd447914574479'),
      ('public.admin_catalogue_cars()', 'e49049935c7640be9c892fccc96fbe04'),
      ('public.admin_catalogue_car(uuid)', '1d9d7fcb90ace2668b164e50d430d6da'),
      ('app_auth.catalogue_snapshot()', '2aff2ce31cbb1682a137b0503bceda7d')) v(sig, h)
    join pg_proc p on p.oid = to_regprocedure(v.sig) and md5(replace(p.prosrc, E'\r', '')) = v.h
  union all
  select 3, 'the helpers it calls are the repository''s', count(*) = 3, count(*) || ' of 3 match'
    from (values
      ('app_auth.require_staff(text,text)', 'bf74750e2eacc0c10a0d6ffcf8ffe2d0'),
      ('app_auth.is_autoverse_staff()', '02ef88077991e56afd1452a20ca6e6be'),
      ('app_auth.browser_table_dml()', '63ca2d83936a0603b807e4721eab922b')) v(sig, h)
    join pg_proc p on p.oid = to_regprocedure(v.sig) and md5(replace(p.prosrc, E'\r', '')) = v.h
  union all
  select 4, 'the tables it reads are there, with row-level security on', count(*) = 3, count(*) || ' of 3'
    from unnest(array['public.configurator_cars', 'public.trim_prices', 'brochures.model_ids']) t
    join pg_class c on c.oid = to_regclass(t) and c.relrowsecurity
  union all
  select 5, 'the showroom''s tables have the columns it reads', count(*) = 7, count(*) || ' of 7'
    from (values ('models', 'id'), ('models', 'brand'), ('models', 'status'), ('prices', 'model_id'), ('prices', 'market_code'),
                 ('stock', 'model_id'), ('stock', 'market_code')) v(t, c)
    join pg_attribute a on a.attrelid = to_regclass('catalog.' || v.t) and a.attname = v.c and not a.attisdropped
  union all
  select 6, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres'
    from pg_roles r where r.rolname = 'postgres'
  union all
  select 7, 'for information: trim prices now, all of them official after the merge', true, count(*)::text from public.trim_prices
) x order by n;
rollback;
