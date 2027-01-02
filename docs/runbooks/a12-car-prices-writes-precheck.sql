-- Before merging supabase/migrations/20261231490000_car_prices_writes.sql (a car's prices and its Arabic name,
-- changed in the admin): what it expects of the live project. Read only: run it in the SQL editor. Every row must
-- say ok = true. It returns counts and names of database objects, never a car's or a brand's name, nor a price.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'the new functions don''t exist yet' as check_name, count(*) = 0 as ok, count(*)::text as found
    from pg_proc p
   where (p.pronamespace = 'public'::regnamespace and p.proname in ('admin_car_prices', 'admin_set_trim_price', 'admin_remove_trim_price', 'admin_set_car_arabic_name'))
      or (p.pronamespace = 'app_auth'::regnamespace and p.proname in ('removed_trim_prices', 'may_set_prices', 'require_price_setter', 'trim_for_price'))
  union all
  -- Line endings don't count: a function pasted from Windows carries \r. The first three are replaced.
  select 2, 'the functions it replaces and calls are the repository''s', count(*) = 15, count(*) || ' of 15 match'
    from (values
      ('app_auth.record_price_change()', 'eac7fd9f58212dd2d2860af6369c8acf'),
      ('app_auth.catalogue_snapshot()', 'b327cd23a448e9e8dce2d187c46acac0'),
      ('app_auth.apply_catalogue_plan(jsonb)', '62b526f705cf7e8f411d243c1fb44e25'),
      ('app_auth.require_staff(text,text)', 'bf74750e2eacc0c10a0d6ffcf8ffe2d0'),
      ('app_auth.take_staff_write()', 'b1c322fbd41f9788c0c520578ef51426'),
      ('app_auth.audit_context(text)', 'a438d61e813cc4479f5f6b7e1e1b5ce5'),
      ('app_auth.audit_row()', '6ab89d0308a1b980ec1e50e513ec3600'),
      ('app_auth.can_write(text)', 'e87e8a2be08433b9e4f46a67fdc1b674'),
      ('app_auth.staff_role()', '18b78ce50cd53f45b8a4ce033aae4e27'),
      ('app_auth.car_for_markets(uuid)', '1cdf45c2b4f336e646b9772c11a2ba3a'),
      ('app_auth.person_name(text)', '85e5040f1d138124b627f81295563c9e'),
      ('app_auth.readable_person_name(uuid)', '2448c29a72a643f5d70ba3e2b97d753a'),
      ('app_auth.browser_table_dml()', '63ca2d83936a0603b807e4721eab922b'),
      ('app_auth.adopted_exposure()', 'bda717eb6b92a9bed410aca0d8a409c0'),
      ('app_auth.showroom_answer(uuid,text,jsonb)', '17f40353cbc106e1d4b32fc90e38e912')) v(sig, h)
    join pg_proc p on p.oid = to_regprocedure(v.sig) and md5(replace(p.prosrc, E'\r', '')) = v.h
  union all
  select 3, 'an unofficial price is for staff only: the rule is there, and narrows every other one', count(*) = 1, count(*) || ' of 1'
    from pg_policy p join pg_class c on c.oid = p.polrelid
   where c.oid = 'public.trim_prices'::regclass and c.relrowsecurity and p.polname = 'trim_prices_unofficial_staff_only' and not p.polpermissive
     and p.polcmd = 'r' and p.polroles = array[0::oid]
  union all
  select 4, 'every price change is recorded, and a price keeps when it was last changed', count(*) = 2, count(*) || ' of 2 triggers'
    from pg_trigger t where t.tgrelid = 'public.trim_prices'::regclass and t.tgname in ('trim_prices_price_history', 'trim_prices_set_updated_at') and t.tgenabled <> 'D'
  union all
  select 5, 'the new columns and the audit entry aren''t there yet',
         not exists (select 1 from pg_attribute a where not a.attisdropped and ((a.attrelid = 'public.trim_prices'::regclass and a.attname = 'set_by')
           or (a.attrelid = 'public.price_history'::regclass and a.attname in ('is_official', 'source_url', 'seen_on'))))
           and not exists (select 1 from app_auth.audited_tables a where a.entity_type = 'public.trim_prices'), 'trim_prices, price_history'
  union all
  select 6, 'the owner and operations change the catalogue', count(*) = 2, string_agg(c.role::text, ', ' order by c.role::text)
    from app_auth.role_area_access c where c.area = 'catalogue' and c.access = 'rw' and c.role::text in ('superadmin', 'ops')
  union all
  select 7, 'the adopted schemas are closed, and no browser role can write a table',
         not exists (select 1 from app_auth.adopted_exposure()) and not exists (select 1 from app_auth.browser_table_dml()), 'adopted schemas and public'
  union all
  -- The migration copies where a price is from into that row. Without one, the first change would lose the price.
  select 8, 'every price has its own row of history', count(*) filter (where h.id is null) = 0, count(*) filter (where h.id is null) || ' of ' || count(*) || ' without'
    from public.trim_prices p
    left join lateral (select x.id, x.price_amount, x.on_request from public.price_history x
                        where x.trim_id = p.trim_id and x.market_code = p.market_code order by x.changed_at desc limit 1) h
      on h.price_amount is not distinct from p.price_amount and h.on_request = p.on_request
  union all
  select 9, 'for information: prices, those not official, those in a market their car isn''t in, and cars without an Arabic name', true,
         (select count(*) || ', ' || count(*) filter (where not p.is_official) || ', '
                 || count(*) filter (where not exists (select 1 from public.trims t join public.car_markets k on k.model_id = t.model_id where t.id = p.trim_id and k.market_code = p.market_code))
            from public.trim_prices p)
           || ', ' || (select count(*) filter (where m.name_ar = m.name_en) || ' of ' || count(*) from public.models m where m.deleted_at is null)
) x order by n;
rollback;
