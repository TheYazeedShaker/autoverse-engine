-- Before merging supabase/migrations/20261231340000_older_leads_export.sql (the older requests' export): what it
-- expects of the live project. Read only: run it in the SQL editor. Every row must say ok = true. It returns
-- roles, counts and names of database objects, never a person's details. Nothing is exported.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'its function isn''t there yet' as check_name, count(*) = 0 as ok,
         coalesce(string_agg(p.oid::regprocedure::text, ', '), 'none') as found
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'admin_export_legacy_leads'
  union all
  select 2, 'the functions it calls are there', count(*) = 6, count(*) || ' of 6'
    from unnest(array['app_auth.require_staff(text,text)', 'app_auth.take_staff_write()', 'app_auth.audit_context(text)',
      'app_auth.lock_lead_access()', 'app_auth.check_lead_access(text[],interval,integer,text)', 'app_auth.adopted_exposure()']) f
   where to_regprocedure(f) is not null
  union all
  select 3, 'ops.leads has the columns it uses', count(*) = 15, count(*) || ' of 15'
    from information_schema.columns c where c.table_schema = 'ops' and c.table_name = 'leads'
     and c.column_name in ('id', 'at', 'brand_id', 'model_id', 'trim', 'colour', 'kind', 'status', 'name', 'phone', 'email', 'city', 'preferred_date', 'source_host', 'notes')
  union all
  select 4, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres' from pg_roles r where r.rolname = 'postgres'
  union all
  select 5, 'who may export: owner and operations', string_agg(a.role::text, ', ' order by a.role::text) = 'ops, superadmin', string_agg(a.role::text, ', ' order by a.role::text)
    from app_auth.role_area_access a where a.area = 'leads' and a.access = 'rw'
  union all
  select 6, 'its statuses are the four this knows', count(*) = 0, coalesce(string_agg(distinct l.status, ', '), 'only those')
    from ops.leads l where l.status not in ('new', 'contacted', 'booked', 'closed')
  union all
  select 7, 'for information: older requests, and exports in the last 24 hours', true,
         (select count(*) from ops.leads) || ' and ' || (select count(*) from ops.audit_log where action = 'lead.export' and at > now() - interval '24 hours')
) x order by n;
rollback;
