-- Before merging supabase/migrations/20261231320000_role_notifications.sql (each role's notifications in the bell):
-- what it expects of the live project. Read only: run it in the SQL editor. Every row must say ok = true. It
-- returns roles, counts and names of database objects, never a person's or a client's details.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'its table and six functions aren''t there yet' as check_name,
         to_regclass('ops.notification_reads') is null and count(*) = 0 as ok,
         coalesce(to_regclass('ops.notification_reads')::text || ' ', '') || coalesce(string_agg(p.oid::regprocedure::text, ', '), 'none') as found
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace)
     and p.proname in ('admin_notifications', 'admin_mark_notifications_read', 'server_urgent_notices', 'lead_notices', 'token_notices', 'brochure_notices')
  union all
  select 2, 'the functions it calls are there', count(*) = 8, count(*) || ' of 8'
    from unnest(array['app_auth.require_staff(text,text)', 'app_auth.take_staff_write()', 'app_auth.audit_context(text)', 'app_auth.can_read(text)',
      'app_auth.adopted_exposure()', 'app_auth.alert_kinds()', 'accounts.credits_balance(uuid)', 'public.admin_brochures(uuid)']) f
   where to_regprocedure(f) is not null
  union all
  select 3, 'the alert email kinds are the twelve this adds two to', cardinality(app_auth.alert_kinds()) = 12, cardinality(app_auth.alert_kinds()) || ' kinds'
  union all
  select 4, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres' from pg_roles r where r.rolname = 'postgres'
  union all
  select 5, 'every role reads the overview', count(*) = 10, count(*) || ' of 10' from app_auth.role_area_access a where a.area = 'overview' and a.access in ('r', 'rw')
  union all
  select 6, 'each role reads what it is told about', count(*) = 8, count(*) || ' of 8'
    from app_auth.role_area_access a
   where a.access in ('r', 'rw') and (a.role::text, a.area) in (('superadmin', 'leads'), ('sales', 'leads'), ('superadmin', 'finance'), ('finance', 'finance'),
         ('superadmin', 'clients'), ('ops', 'clients'), ('superadmin', 'brochures'), ('marketing', 'brochures'))
  union all
  select 7, 'every client''s tokens can be worked out', count(*) filter (where accounts.credits_balance(o.id) is null) = 0, count(*) || ' clients'
    from accounts.organisations o where o.kind = 'client' and o.status in ('active', 'trial')
  union all
  select 8, 'for information: leads of the last 30 days nobody has called, and invoices past their day', true,
         (select count(*) from public.leads l where l.status = 'new' and l.created_at > now() - interval '30 days')
           + (select count(*) from ops.leads l where l.status = 'new' and l.at > now() - interval '30 days') || ' and '
           || (select count(*) from accounts.invoices i where i.status in ('sent', 'partly_paid', 'overdue') and i.due_date < (now() at time zone 'Africa/Cairo')::date)
) x order by n;
rollback;
