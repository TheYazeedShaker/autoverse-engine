-- Before merging supabase/migrations/20261231220000_car_markets_writes.sql (a car's and a brand's markets,
-- changed in the admin): what it expects of the live project. Read only: run it in the SQL editor. Every row
-- must say ok = true. It returns counts and names of database objects, never a car's or a brand's name.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'the new functions don''t exist yet' as check_name, count(*) = 0 as ok, count(*)::text as found
    from pg_proc p
   where (p.pronamespace = 'public'::regnamespace and p.proname in ('admin_car_markets', 'admin_brand_markets', 'admin_add_car_market',
            'admin_set_car_market_configurator', 'admin_remove_car_market', 'admin_add_brand_market', 'admin_remove_brand_market'))
      or (p.pronamespace = 'app_auth'::regnamespace and p.proname in ('car_markets_kept', 'brand_markets_kept', 'car_for_markets', 'check_car_market_configurator'))
  union all
  -- Line endings don't count: a function pasted from Windows carries \r.
  select 2, 'the helpers it calls are the repository''s', count(*) = 8, count(*) || ' of 8 match'
    from (values
      ('app_auth.require_staff(text,text)', 'bf74750e2eacc0c10a0d6ffcf8ffe2d0'),
      ('app_auth.take_staff_write()', 'b1c322fbd41f9788c0c520578ef51426'),
      ('app_auth.audit_context(text)', 'a438d61e813cc4479f5f6b7e1e1b5ce5'),
      ('app_auth.audit_row()', '6ab89d0308a1b980ec1e50e513ec3600'),
      ('app_auth.browser_table_dml()', '63ca2d83936a0603b807e4721eab922b'),
      ('app_auth.adopted_exposure()', 'bda717eb6b92a9bed410aca0d8a409c0'),
      ('app_auth.keep_car_market()', '6484c4055f9e3487173f918ce36509d9'),
      ('public.admin_brochures(uuid)', 'd66d4e1c794b34d9263fe18f7d96fb5a')) v(sig, h)
    join pg_proc p on p.oid = to_regprocedure(v.sig) and md5(replace(p.prosrc, E'\r', '')) = v.h
  union all
  select 3, 'the markets table is there, closed, and audited', count(*) = 1, count(*) || ' of 1'
    from pg_class c
    join pg_trigger t on t.tgrelid = c.oid and t.tgname = 'car_markets_audit'
   where c.oid = to_regclass('public.car_markets') and c.relrowsecurity
     and not has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE')
  union all
  select 4, 'only the nine tables it looks at refer to a brand''s market', count(*) filter (where not k.known) = 0 and count(*) filter (where k.known) = 9,
         count(*) filter (where k.known) || ' of 9, and ' || coalesce(string_agg(k.rel, ', ') filter (where not k.known), 'no other')
    from (select distinct r.conrelid::regclass::text as rel,
                 r.conrelid = any (array['public.car_markets', 'public.configurator_cars', 'public.trim_prices', 'public.option_prices', 'public.stock',
                   'public.leads', 'public.consent_texts', 'public.brand_themes', 'public.brand_market_private']::regclass[]) as known
            from pg_constraint r where r.contype = 'f' and r.confrelid = 'public.brand_markets'::regclass) k
  union all
  select 5, 'brand_markets isn''t audited yet, and keeps when it was last changed',
         not exists (select 1 from pg_trigger t where t.tgrelid = 'public.brand_markets'::regclass and t.tgname = 'brand_markets_audit')
           and not exists (select 1 from app_auth.audited_tables a where a.entity_type = 'public.brand_markets')
           and exists (select 1 from pg_trigger t where t.tgrelid = 'public.brand_markets'::regclass and t.tgname = 'brand_markets_set_updated_at' and t.tgenabled <> 'D'),
         'public.brand_markets'
  union all
  select 6, 'every role that reads the catalogue reads brochures', count(*) = 0, count(*) || ' don''t'
    from app_auth.role_area_access c where c.area = 'catalogue' and c.access in ('r', 'rw')
     and not exists (select 1 from app_auth.role_area_access b where b.role = c.role and b.area = 'brochures' and b.access in ('r', 'rw'))
  union all
  select 7, 'the roles that change the catalogue are the four the plan names',
         array_agg(c.role::text order by c.role::text) = array['artist', 'ops', 'superadmin', 'tech'], string_agg(c.role::text, ', ' order by c.role::text)
    from app_auth.role_area_access c where c.area = 'catalogue' and c.access = 'rw'
  union all
  select 8, 'the adopted schemas are closed, and no browser role can write a table',
         not exists (select 1 from app_auth.adopted_exposure()) and not exists (select 1 from app_auth.browser_table_dml()), 'adopted schemas and public'
  union all
  select 9, 'for information: brands'' markets, cars'' markets, and those that serve two', true,
         (select count(*) from public.brand_markets) || ', ' || (select count(*) from public.car_markets) || ' and '
           || (select count(*) from (select 1 from public.car_markets where configurator_car_id is not null group by configurator_car_id having count(*) > 1) x)
) x order by n;
rollback;
