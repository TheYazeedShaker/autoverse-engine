-- Before merging supabase/migrations/20261231480000_client_reports.sql (a client's monthly report): what it expects of
-- the live project. Read only: run it in the SQL editor. Every row must say ok = true. It returns roles, counts and
-- names of database objects, never a client, an address or a figure.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'its functions and its tables aren''t there yet' as check_name,
         count(*) = 0 and to_regclass('accounts.client_reports') is null and to_regclass('accounts.report_sends') is null as ok, coalesce(string_agg(p.proname, ', '), 'none') as found
    from pg_proc p where (p.pronamespace = 'public'::regnamespace and p.proname in ('admin_client_reports', 'admin_client_report', 'admin_save_client_report',
           'admin_send_client_report', 'admin_settle_report_send', 'client_report_by_link'))
      or (p.pronamespace = 'app_auth'::regnamespace and p.proname in ('our_own_site', 'report_places', 'report_cars', 'report_ngen', 'report_figures', 'report_month',
           'gets_report', 'report_addresses', 'report_last_send', 'report_history', 'report_not_sent'))
      or (p.pronamespace = 'accounts'::regnamespace and p.proname in ('take_report_send', 'finish_report_send'))
  union all
  select 2, 'the functions it calls are there', count(*) = 10, count(*) || ' of 10'
    from unnest(array['app_auth.require_staff(text,text)', 'app_auth.take_staff_write()', 'app_auth.audit_context(text)', 'app_auth.readable_person_name(uuid)',
      'app_auth.adopted_exposure()', 'app_auth.client_locked(uuid,boolean)', 'app_auth.can_write(text)', 'accounts.entitlements(uuid)', 'accounts.refuse_delete()',
      'accounts.studio_analytics(integer)']) f where to_regprocedure(f) is not null
  union all
  select 3, 'the columns it reads are there', count(*) = 32, count(*) || ' of 32'
    from (values ('analytics.events', array['brand_id', 'model_id', 'session', 'at', 'kind', 'view', 'props', 'referrer_host', 'device', 'country', 'city']),
                 ('ops.leads', array['at', 'brand_id', 'model_id', 'kind']), ('ops.clients', array['brand_id', 'contact_email']),
                 ('accounts.organisation_brands', array['org_id', 'brand_id', 'market']), ('accounts.cars', array['brand_id', 'model_id', 'brand_name', 'model_name', 'model_name_ar', 'live']),
                 ('accounts.organisations', array['id', 'name', 'name_ar', 'kind', 'status', 'billing_email'])) w(rel, cols)
    cross join unnest(w.cols) c join pg_attribute a on a.attrelid = to_regclass(w.rel) and a.attname = c and not a.attisdropped
  union all
  select 4, 'the plans say who gets a report', count(*) filter (where p.value = 'true'::jsonb) > 0, string_agg(p.plan_id || '=' || p.value, ', ' order by p.plan_id)
    from accounts.plan_features p where p.feature_key = 'dashboard.email_report'
  union all
  select 5, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres' from pg_roles r where r.rolname = 'postgres'
  union all
  select 6, 'who may: clients', string_agg(a.role || '=' || a.access, ', ' order by a.role::text) = 'advisor=r, finance=r, marketing=r, ops=rw, read_only=r, sales=rw, superadmin=rw',
         string_agg(a.role || '=' || a.access, ', ' order by a.role::text)
    from app_auth.role_area_access a where a.area = 'clients' and a.access in ('r', 'rw')
  union all
  select 7, 'nothing is exposed today', count(*) = 0, count(*) || ' findings' from app_auth.adopted_exposure()
  union all
  -- Not a reason to wait: a report can be looked at without them, and can't be sent.
  select 8, 'for information: clients whose plan has the report, and of those with an address to send it to', true,
         count(*) || ', ' || count(*) filter (where nullif(btrim(o.billing_email), '') is not null
           or exists (select 1 from accounts.organisation_brands b join ops.clients k on k.brand_id = b.brand_id where b.org_id = o.id and nullif(btrim(k.contact_email), '') is not null))
    from accounts.organisations o where o.kind = 'client' and o.status <> 'ended' and accounts.entitlements(o.id) -> 'features' -> 'dashboard.email_report' = 'true'::jsonb
) x order by n;
rollback;
