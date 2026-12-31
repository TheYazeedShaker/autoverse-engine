-- Before merging supabase/migrations/20261231470000_showroom_sale_status.sql (the showroom page is told which cars
-- are "Coming soon"): what it expects of the live project. Read only: run it in the SQL editor. Every row must say
-- ok = true. Counts only, never a car's or a brand's name.
--
-- NOT CHECKED HERE, because the database can't know it: #255 (the consumer app) must be merged and live first.
-- Before that, this migration would stop every showroom.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'the showroom''s answer is the repository''s, and not changed yet' as check_name, count(*) = 1 as ok, count(*) || ' of 1 match' as found
    from pg_proc p where p.oid = to_regprocedure('app_auth.showroom_answer(uuid,text,jsonb)') and md5(replace(p.prosrc, E'\r', '')) = '59628f7b06b61912eb3374150fdb60c9'
  union all
  select 2, 'it is postgres''s, and no browser or server role may run it',
         coalesce(bool_and(pg_get_userbyid(p.proowner) = 'postgres' and not has_function_privilege('anon', p.oid, 'EXECUTE')
           and not has_function_privilege('authenticated', p.oid, 'EXECUTE') and not has_function_privilege('service_role', p.oid, 'EXECUTE')), false),
         coalesce(string_agg(pg_get_userbyid(p.proowner) || ' ' || p.proacl::text, ', '), 'missing')
    from pg_proc p where p.oid = to_regprocedure('app_auth.showroom_answer(uuid,text,jsonb)')
  union all
  select 3, 'every car is on sale or coming soon', count(*) filter (where m.sale_status not in ('on_sale', 'coming_soon')) = 0,
         count(*) filter (where m.sale_status = 'coming_soon') || ' coming soon of ' || count(*)
    from public.models m where m.deleted_at is null
  union all
  select 4, 'nothing but the sample brand is visible today', count(*) filter (where b.slug <> 'demo') = 0,
         count(*) || ' live with an address, ' || count(*) filter (where b.slug <> 'demo') || ' not the sample brand'
    from public.brand_markets k join public.brands b on b.id = k.brand_id
   where k.live and b.status = 'live' and k.subdomain is not null
) x order by n;
rollback;
