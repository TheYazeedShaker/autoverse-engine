-- Before merging supabase/migrations/20261231420000_staff_names_seen.sql (every active staff member sees their
-- colleagues' names): what it expects of the live project. Read only: run it in the SQL editor. Every row must say
-- ok = true. It returns counts and names of database objects, never a person's name.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'the function it replaces is there, with the rule before this one' as check_name,
         coalesce(bool_and(p.prosrc like '%can_read(''staff'')%' and p.prosrc like '%can_read(''clients'')%' and p.prosrc not like '%staff_role()%'), false) as ok,
         count(*) || ' function' as found
    from pg_proc p where p.oid = to_regprocedure('app_auth.readable_person_name(uuid)')
  union all
  select 2, 'it is called by the reads only: no role may run it', coalesce(bool_and(not has_function_privilege(r, to_regprocedure('app_auth.readable_person_name(uuid)'), 'EXECUTE')), false), 'anon, authenticated, service_role'
    from unnest(array['anon', 'authenticated', 'service_role']) r
  union all
  select 3, 'the checks it calls are there', count(*) = 2, count(*) || ' of 2'
    from unnest(array['app_auth.staff_role()', 'app_auth.can_read(text)']) f where to_regprocedure(f) is not null
  union all
  select 4, 'the profiles'' own policy is the stricter one', count(*) = 1, count(*) || ' of 1'
    from pg_policies p where p.schemaname = 'public' and p.tablename = 'profiles' and p.policyname = 'profiles_self_read' and p.qual like '%can_read(''staff''%'
  union all
  select 5, 'nobody is staff and a client''s person at once', count(*) = 0, count(*)::text
    from public.profiles p where p.platform_role is not null and (p.brand_id is not null or p.brand_role is not null)
  union all
  select 6, 'for information: the reads that will say more names', true, string_agg(p.proname, ', ' order by p.proname)
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosrc like '%readable_person_name%'
) x order by n;
rollback;
