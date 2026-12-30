-- Before merging the System page's reads (supabase/migrations/20261231190000_system_reads.sql): what they
-- expect of the live project. Read only: run it in the SQL editor. Every row must say ok = true.
-- It returns counts and names of database objects, never an address or a person.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'none of the four functions exists yet' as check_name, count(*) = 0 as ok, count(*)::text as found
    from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('admin_ops_open_problems', 'admin_ops_uptime_daily', 'admin_ops_alert_settings', 'admin_ngen_sign_ins')
  union all
  -- Line endings don't count: a function pasted from Windows carries \r.
  select 2, 'the helpers they call are the repository''s', count(*) = 4, count(*) || ' of 4 match'
    from (values
      ('app_auth.require_staff(text,text)', 'bf74750e2eacc0c10a0d6ffcf8ffe2d0'),
      ('app_auth.can_read(text)', 'e61dfac6c26db461535f13d72858f928'),
      ('app_auth.browser_table_dml()', '63ca2d83936a0603b807e4721eab922b'),
      ('app_auth.adopted_exposure()', 'bda717eb6b92a9bed410aca0d8a409c0')) v(sig, h)
    join pg_proc p on p.oid = to_regprocedure(v.sig) and md5(replace(p.prosrc, E'\r', '')) = v.h
  union all
  select 3, 'the nine tables they read are there, with row-level security on', count(*) = 9, count(*) || ' of 9'
    from unnest(array['ops.anomalies', 'ops.anomaly_dismissals', 'ops.health_checks', 'ops.settings', 'ops.alert_recipients', 'ops.alert_email_pause',
           'accounts.organisations', 'accounts.studio_sign_ins', 'accounts.studio_sign_in_countries']) t
    join pg_class c on c.oid = to_regclass(t) and c.relrowsecurity
  union all
  select 4, 'the columns they read are there', count(*) = 42, count(*) || ' of 42'
    from (values ('ops.anomalies', array['id', 'at', 'kind', 'brand_id', 'model_id', 'resolved_at']),
      ('ops.anomaly_dismissals', array['anomaly_id']),
      ('ops.health_checks', array['at', 'brand_id', 'model_id', 'ok']),
      ('ops.settings', array['key', 'value']),
      ('ops.alert_recipients', array['address', 'enabled', 'kinds', 'unsubscribed_at']),
      ('ops.alert_email_pause', array['paused', 'until']),
      ('accounts.organisations', array['id', 'name', 'kind', 'status']),
      ('accounts.studio_sign_ins', array['id', 'at', 'environment', 'kind', 'method', 'user_id', 'email', 'org_id', 'staff',
        'country', 'city', 'device', 'flag', 'review', 'reviewed_at', 'reviewed_by', 'source']),
      ('accounts.studio_sign_in_countries', array['org_id', 'countries'])) v(t, cols)
    cross join lateral unnest(v.cols) col
    join pg_attribute a on a.attrelid = to_regclass(v.t) and a.attname = col and not a.attisdropped
  union all
  select 5, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres'
    from pg_roles r where r.rolname = 'postgres'
  union all
  select 6, 'only owner, operations and tech read System, and only the owner of them reads Staff',
         string_agg(x.role::text, ',' order by x.role::text) filter (where x.area = 'system') = 'ops,superadmin,tech'
           and count(*) filter (where x.area = 'staff' and x.role::text in ('ops', 'tech')) = 0,
         string_agg(x.role::text, ', ' order by x.role::text) filter (where x.area = 'system')
    from app_auth.role_area_access x where x.access in ('r', 'rw')
  union all
  select 7, 'the adopted tables are closed, and no browser role can write a table',
         not exists (select 1 from app_auth.adopted_exposure()) and not exists (select 1 from app_auth.browser_table_dml()), 'adopted schemas and public'
  union all
  select 8, 'the alert email pause is one row', count(*) <= 1, count(*)::text from ops.alert_email_pause
  union all
  select 9, 'for information: open problems, and the last 14 days'' checks', true,
         (select count(*) from ops.anomalies where resolved_at is null) || ' and '
           || (select count(*) from ops.health_checks where at >= now() - interval '14 days')
) x order by n;
rollback;
