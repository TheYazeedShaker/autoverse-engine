-- Before merging supabase/migrations/20261231300000_showroom_car_markets.sql (the public showroom shows a car only
-- in the markets it is sold in): what it expects of the live project. Read only: run it in the SQL editor. Every
-- row must say ok = true. It returns counts and names of database objects, never a car's or a brand's name.
-- Row 4 is the one that matters most: nothing but the sample brand is visible to anybody today.
begin transaction read only;
select check_name, ok, found from (
  -- Line endings don't count: a function pasted from Windows carries \r.
  select 1 as n, 'the showroom''s read is the repository''s, and doesn''t look at markets yet' as check_name, count(*) = 1 as ok, count(*) || ' of 1' as found
    from pg_proc p where p.oid = to_regprocedure('public.showroom_catalog(text)') and md5(replace(p.prosrc, E'\r', '')) = 'e4ae987629ab5a0550dd6d1339797e55'
  union all
  select 2, 'only anon may call it',
         has_function_privilege('anon', 'public.showroom_catalog(text)', 'EXECUTE') and not has_function_privilege('authenticated', 'public.showroom_catalog(text)', 'EXECUTE')
           and not has_function_privilege('service_role', 'public.showroom_catalog(text)', 'EXECUTE'), 'public.showroom_catalog'
  union all
  select 3, 'a car has each market once', count(*) = 1, count(*) || ' of 1'
    from pg_constraint k where k.conrelid = to_regclass('public.car_markets') and k.conname = 'car_markets_key' and k.contype = 'u'
  union all
  select 4, 'nothing but the sample brand is visible today', count(*) filter (where b.slug <> 'demo') = 0,
         count(*) || ' live with an address, ' || count(*) filter (where b.slug <> 'demo') || ' not the sample brand'
    from public.brand_markets k join public.brands b on b.id = k.brand_id
   where k.live and b.status = 'live' and k.subdomain is not null
  union all
  select 5, 'every car that gets a market here is the sample brand''s', count(*) filter (where b.slug <> 'demo') = 0, count(*) || ' cars get one'
    from public.models m join public.brands b on b.id = m.brand_id and b.status = 'live'
    join public.brand_markets k on k.brand_id = m.brand_id and k.live and k.subdomain is not null
   where m.publish_state = 'published' and m.deleted_at is null and not exists (select 1 from public.car_markets x where x.model_id = m.id)
  union all
  select 6, 'for information: published cars, all cars, and cars with a market', true,
         (select count(*) from public.models where publish_state = 'published') || ', ' || (select count(*) from public.models) || ', ' || (select count(distinct model_id) from public.car_markets)
) x order by n;
rollback;
