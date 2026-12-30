-- Before merging supabase/migrations/20261231290000_staff_links.sql (the links for the admin's Links page): what
-- it expects of the live project. Read only: run it in the SQL editor. Every row must say ok = true. It returns
-- roles and names of database objects.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'its two tables and four functions aren''t there yet' as check_name,
         to_regclass('public.staff_links') is null and to_regclass('public.staff_link_checks') is null and count(*) = 0 as ok,
         coalesce(string_agg(p.oid::regprocedure::text, ', '), 'none') as found
    from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('admin_staff_links', 'admin_save_staff_link', 'admin_hide_staff_link', 'admin_staff_links_checked')
  union all
  select 2, 'the functions it calls are there', count(*) = 5, count(*) || ' of 5'
    from unnest(array['app_auth.require_staff(text,text)', 'app_auth.take_staff_write()', 'app_auth.audit_context(text)', 'app_auth.can_write(text)', 'app_auth.audit_row()']) f
   where to_regprocedure(f) is not null
  union all
  select 3, 'the brochures area is changed by owner, ops and marketing', coalesce(string_agg(a.role::text, ',' order by a.role::text), '') = 'marketing,ops,superadmin',
         coalesce(string_agg(a.role::text, ',' order by a.role::text), 'nobody')
    from app_auth.role_area_access a where a.area = 'brochures' and a.access = 'rw'
  union all
  select 4, 'all ten roles read the overview', count(*) = 10, count(*) || ' of 10'
    from app_auth.role_area_access a where a.area = 'overview' and a.access in ('r', 'rw')
) x order by n;
rollback;
