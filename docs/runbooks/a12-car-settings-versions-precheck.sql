-- Before merging supabase/migrations/20261231370000_car_settings_versions.sql (the versions of a car's Setup and
-- Interactions): what it expects of the live project. Read only: run it in the SQL editor. Every row must say
-- ok = true. It returns roles, counts and names of database objects, never a car or a setting.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'its table and functions aren''t there yet' as check_name,
         to_regclass('public.car_settings_versions') is null and count(*) = 0 as ok,
         coalesce(string_agg(p.oid::regprocedure::text, ', '), 'none') as found
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace)
     and p.proname in ('admin_save_car_settings', 'admin_mark_car_settings_live', 'admin_car_settings_versions',
                       'car_settings_sections_ok', 'configurator_for_settings')
  union all
  select 2, 'the functions it calls are there', count(*) = 6, count(*) || ' of 6'
    from unnest(array['app_auth.require_staff(text,text)', 'app_auth.take_staff_write()', 'app_auth.audit_context(text)',
      'app_auth.audit_row()', 'app_auth.readable_person_name(uuid)', 'app_auth.adopted_exposure()']) f
   where to_regprocedure(f) is not null
  union all
  select 3, 'who may change the Catalogue', coalesce(string_agg(a.role::text, ',' order by a.role::text), '') = 'artist,ops,superadmin,tech',
         coalesce(string_agg(a.role::text, ',' order by a.role::text), 'nobody')
    from app_auth.role_area_access a where a.area = 'catalogue' and a.access = 'rw'
  union all
  select 4, 'each configurator is there once, by its two ids', count(*) = count(distinct (c.brand_key, c.model_key)), count(*)::text
    from public.configurator_cars c
  union all
  select 5, 'nothing is exposed today', count(*) = 0, count(*) || ' findings' from app_auth.adopted_exposure()
) x order by n;
rollback;
