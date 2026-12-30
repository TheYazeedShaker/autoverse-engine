-- Before merging supabase/migrations/20261231410000_staff_names.sql (a staff member's own name): what it expects
-- of the live project. Read only: run it in the SQL editor. Every row must say ok = true. It returns counts, roles
-- and names of database objects, never a person's name or email.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'its functions aren''t there yet' as check_name, count(*) = 0 as ok,
         coalesce(string_agg(p.oid::regprocedure::text, ', '), 'none') as found
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace)
     and p.proname in ('person_name', 'admin_own_profile', 'admin_set_own_name', 'admin_set_staff_name')
  union all
  select 2, 'the functions it calls are there', count(*) = 4, count(*) || ' of 4'
    from unnest(array['app_auth.require_staff(text,text)', 'app_auth.take_staff_write()', 'app_auth.audit_context(text)', 'app_auth.adopted_exposure()']) f
   where to_regprocedure(f) is not null
  union all
  select 3, 'all ten roles read the overview', count(*) = 10, count(*) || ' of 10'
    from app_auth.role_area_access a where a.area = 'overview' and a.access in ('r', 'rw')
  union all
  select 4, 'who may change Staff', coalesce(string_agg(a.role::text, ',' order by a.role::text), '') = 'hr,superadmin',
         coalesce(string_agg(a.role::text, ',' order by a.role::text), 'nobody')
    from app_auth.role_area_access a where a.area = 'staff' and a.access = 'rw'
  union all
  select 5, 'the change log keeps a name''s change, not the name', count(*) = 1, count(*) || ' of 1'
    from app_auth.audited_tables a where a.entity_type = 'public.profiles' and not ('display_name' = any (a.value_columns))
  union all
  select 6, 'no name is blank', count(*) = 0, count(*) || ' blank'
    from public.profiles p where p.platform_role is not null and btrim(p.display_name) = ''
  union all
  select 7, 'for information: active staff, and how many have no name', true, count(*) || ', ' || count(*) filter (where p.display_name is null) || ' without'
    from public.profiles p where p.platform_role is not null and p.active
  union all
  select 8, 'for information: of those without, how many the current admin has a name for, by the same sign-in account', true, count(*)::text
    from public.profiles p join accounts.staff a on a.user_id = p.id
   where p.platform_role is not null and p.active and p.display_name is null
     and btrim(a.name) <> '' and a.name <> left(p.id::text, 8)
) x order by n;
rollback;
