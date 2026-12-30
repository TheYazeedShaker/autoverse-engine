-- Before merging supabase/migrations/20261231240000_daily_work.sql (the older requests, and alerts marked as
-- read): what it expects of the live project. Read only: run it in the SQL editor. Every row must say
-- ok = true. It returns roles, counts and names of database objects, never a person's details.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'its table and five functions aren''t there yet' as check_name,
         to_regclass('ops.lead_activities') is null and count(*) = 0 as ok,
         coalesce(to_regclass('ops.lead_activities')::text || ' ', '') || coalesce(string_agg(p.oid::regprocedure::text, ', '), 'none') as found
    from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('admin_legacy_lead', 'admin_reveal_legacy_lead_contact', 'admin_set_legacy_lead_status', 'admin_add_legacy_lead_note', 'admin_mark_alerts_read')
  union all
  select 2, 'the functions it calls are there', count(*) = 11, count(*) || ' of 11'
    from unnest(array['app_auth.require_staff(text,text)', 'app_auth.take_staff_write()', 'app_auth.audit_context(text)', 'app_auth.can_write(text)',
      'app_auth.mask_phone(text)', 'app_auth.mask_email(text)', 'app_auth.readable_person_name(uuid)', 'app_auth.lock_lead_access()',
      'app_auth.check_lead_access(text[],interval,integer,text)', 'app_auth.adopted_exposure()', 'public.admin_ops_alerts(integer)']) f
   where to_regprocedure(f) is not null
  union all
  select 3, 'ops.leads and ops.alerts have no trigger', count(*) = 0, coalesce(string_agg(g.tgrelid::regclass || '.' || g.tgname, ', '), 'none')
    from pg_trigger g where g.tgrelid in ('ops.leads'::regclass, 'ops.alerts'::regclass) and not g.tgisinternal
  union all
  select 4, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres' from pg_roles r where r.rolname = 'postgres'
  union all
  select 5, 'an older request''s id is its primary key', count(*) = 1, coalesce(string_agg(pg_get_constraintdef(c.oid), ', '), 'none')
    from pg_constraint c where c.conrelid = 'ops.leads'::regclass and c.contype = 'p' and pg_get_constraintdef(c.oid) = 'PRIMARY KEY (id)'
  union all
  select 6, 'its statuses are the four this knows', count(*) = 0, coalesce(string_agg(distinct l.status, ', '), 'only those')
    from ops.leads l where l.status not in ('new', 'contacted', 'booked', 'closed')
  union all
  select 7, 'who may: leads and system', string_agg(a.area || ' ' || a.role || '=' || a.access, ', ' order by a.area, a.role::text)
           = 'leads marketing=r, leads ops=rw, leads sales=r, leads superadmin=rw, system ops=rw, system superadmin=rw, system tech=rw',
         string_agg(a.area || ' ' || a.role || '=' || a.access, ', ' order by a.area, a.role::text)
    from app_auth.role_area_access a where a.area in ('leads', 'system') and a.access in ('r', 'rw')
  union all
  select 8, 'for information: older requests, and alerts nobody has read', true,
         (select count(*) from ops.leads) || ' and ' || (select count(*) from ops.alerts where read_at is null)
) x order by n;
rollback;
