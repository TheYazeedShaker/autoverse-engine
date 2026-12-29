-- Before merging A9's leads migration (supabase/migrations/20261229100000_leads_inbox.sql): what it
-- expects of the live project. Read only: run it in the SQL editor. Every row must say ok = true.
-- It returns counts and names of database objects, never a lead's details.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'none of the ten new functions exists yet' as check_name, count(*) = 0 as ok,
         coalesce(string_agg(p.oid::regprocedure::text, ', '), 'none') as found
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where (s.nspname = 'public' and p.proname in ('admin_leads', 'admin_lead', 'admin_reveal_lead_contact',
           'admin_export_leads', 'admin_set_lead_status', 'admin_add_lead_note'))
      or (s.nspname = 'app_auth' and p.proname in ('matching_leads', 'lead_audit', 'check_lead_access', 'lock_lead_access'))
  union all
  select 2, 'the functions it calls are there', count(*) = 9, count(*) || ' of 9'
    from unnest(array['app_auth.require_staff(text,text)', 'app_auth.take_staff_write()', 'app_auth.audit_context(text)',
      'app_auth.can_write(text)', 'app_auth.check_read_range(date,date,integer)', 'app_auth.mask_phone(text)',
      'app_auth.mask_email(text)', 'app_auth.readable_person_name(uuid)', 'app_auth.adopted_exposure()']) f
   where to_regprocedure(f) is not null
  union all
  select 3, 'public.leads has only the updated_at trigger', count(*) filter (where g.tgname <> 'leads_set_updated_at') = 0,
         coalesce(string_agg(g.tgname, ', '), 'none')
    from pg_trigger g where g.tgrelid = 'public.leads'::regclass and not g.tgisinternal
  union all
  select 4, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres'
    from pg_roles r where r.rolname = 'postgres'
  union all
  select 5, 'only owner and ops may change leads; sales and marketing may read',
         string_agg(a.role::text || '=' || a.access, ',' order by a.role::text) = 'marketing=r,ops=rw,sales=r,superadmin=rw',
         string_agg(a.role::text || '=' || a.access, ',' order by a.role::text)
    from app_auth.role_area_access a where a.area = 'leads' and a.access in ('r', 'rw')
  union all
  -- A caller who could make the API roll a call back would get a reveal without its audit row.
  select 6, 'an API caller can''t choose to roll back', count(*) = 0, coalesce(string_agg(c, ', '), 'not set (the default commits)')
    from pg_db_role_setting d cross join unnest(d.setconfig) c
   where c ~* '^pgrst[.]db_tx_end=.*(override|rollback)'
  union all
  select 7, 'for information: leads today, and the most one export holds is 500', true, count(*)::text from public.leads
) x order by n;
rollback;
