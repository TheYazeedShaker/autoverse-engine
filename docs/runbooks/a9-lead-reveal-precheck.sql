-- Before merging supabase/migrations/20261231230000_lead_reveal_readers.sql (sales and marketing may show a
-- lead's phone or email): what it expects of the live project. Read only: run it in the SQL editor. Every
-- row must say ok = true. It returns roles, counts and names of database objects, never a person's details.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'the two functions are there, as A9 made them' as check_name,
         count(*) = 2 and bool_and(p.prosecdef and pg_get_userbyid(p.proowner) = 'postgres') as ok,
         coalesce(string_agg(p.oid::regprocedure::text, ', '), 'none') as found
    from pg_proc p
   where p.oid in (to_regprocedure('public.admin_reveal_lead_contact(uuid,text,text)'), to_regprocedure('public.admin_lead(uuid)'))
  union all
  select 2, 'today the reveal asks for write', coalesce(bool_and(strpos(p.prosrc, 'require_staff(''leads'', ''w'')') > 0), false), count(*) || ' function'
    from pg_proc p where p.oid = to_regprocedure('public.admin_reveal_lead_contact(uuid,text,text)')
  union all
  select 3, 'the reveal counts, locks and records', coalesce(bool_and(p.prosrc ~ 'lock_lead_access' and p.prosrc ~ 'check_lead_access' and p.prosrc ~ 'lead_audit'), false), count(*) || ' function'
    from pg_proc p where p.oid = to_regprocedure('public.admin_reveal_lead_contact(uuid,text,text)')
  union all
  select 4, 'only owner, ops, sales and marketing read leads, so nobody else gets the reveal',
         coalesce(string_agg(a.role::text || '=' || a.access, ',' order by a.role::text), '') = 'marketing=r,ops=rw,sales=r,superadmin=rw',
         coalesce(string_agg(a.role::text || '=' || a.access, ',' order by a.role::text), 'nobody')
    from app_auth.role_area_access a where a.area = 'leads' and a.access in ('r', 'rw')
  union all
  -- A caller who could make the API roll a call back would get a reveal without its audit row.
  select 5, 'an API caller can''t choose to roll back', count(*) = 0, coalesce(string_agg(c, ', '), 'not set (the default commits)')
    from pg_db_role_setting d cross join unnest(d.setconfig) c
   where c ~* '^pgrst[.]db_tx_end=.*(override|rollback)'
  union all
  select 6, 'for information: the active people who get the button', true,
         coalesce(string_agg(x.role || ': ' || x.n, ', ' order by x.role), 'none')
    from (select p.platform_role::text as role, count(*) as n from public.profiles p
           where p.active and p.platform_role::text in ('sales', 'marketing') group by 1) x
) x order by n;
rollback;
