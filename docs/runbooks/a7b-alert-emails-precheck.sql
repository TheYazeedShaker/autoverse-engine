-- Before merging supabase/migrations/20261231260000_alert_emails.sql (who gets alert emails, about what, and the
-- pause): what it expects of the live project. Read only: run it in the SQL editor. Every row must say
-- ok = true. It returns roles, counts, kinds and names of database objects, never an address.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'its five functions aren''t there yet' as check_name, count(*) = 0 as ok,
         coalesce(string_agg(p.oid::regprocedure::text, ', '), 'none') as found
    from pg_proc p
   where (p.pronamespace = 'public'::regnamespace and p.proname in ('admin_save_alert_recipient', 'admin_remove_alert_recipient', 'admin_set_alert_kind', 'admin_pause_alert_emails'))
      or (p.pronamespace = 'app_auth'::regnamespace and p.proname = 'alert_kinds')
  union all
  select 2, 'the functions it calls are there', count(*) = 6, count(*) || ' of 6'
    from unnest(array['app_auth.require_staff(text,text)', 'app_auth.take_staff_write()', 'app_auth.audit_context(text)',
      'app_auth.can_read(text)', 'app_auth.readable_person_name(uuid)', 'app_auth.adopted_exposure()']) f
   where to_regprocedure(f) is not null
  union all
  select 3, 'its tables have no trigger but the setting''s time of change', count(*) = 0, coalesce(string_agg(g.tgrelid::regclass || '.' || g.tgname, ', '), 'none')
    from pg_trigger g where g.tgrelid in ('ops.alert_recipients'::regclass, 'ops.settings'::regclass, 'ops.alert_email_pause'::regclass)
     and not g.tgisinternal and g.tgname <> 'settings_set_updated_at'
  union all
  select 4, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres' from pg_roles r where r.rolname = 'postgres'
  union all
  select 5, 'one row for an address, a setting and the pause', count(*) = 3, string_agg(c.conrelid::regclass || ' ' || pg_get_constraintdef(c.oid), ', ')
    from pg_constraint c where c.contype = 'p' and (c.conrelid, pg_get_constraintdef(c.oid)) in (('ops.alert_recipients'::regclass, 'PRIMARY KEY (address)'),
      ('ops.settings'::regclass, 'PRIMARY KEY (key)'), ('ops.alert_email_pause'::regclass, 'PRIMARY KEY (only_row)'))
  union all
  select 6, 'who may: system, and who sees addresses', string_agg(a.area || ' ' || a.role || '=' || a.access, ', ' order by a.area, a.role::text)
           = 'staff hr=rw, staff superadmin=rw, system ops=rw, system superadmin=rw, system tech=rw',
         string_agg(a.area || ' ' || a.role || '=' || a.access, ', ' order by a.area, a.role::text)
    from app_auth.role_area_access a where a.area in ('staff', 'system') and a.access in ('r', 'rw')
  union all
  select 7, 'no address has a kind this doesn''t know', count(*) = 0, coalesce(string_agg(distinct k.k, ', '), 'none')
    from ops.alert_recipients r, jsonb_array_elements_text(case when jsonb_typeof(r.kinds) = 'array' then r.kinds else '[]'::jsonb end) k(k)
   where k.k not in ('pictures_down', 'pictures_up', 'protected_frames_down', 'unusual', 'budget_80', 'budget_100', 'contract_soon', 'contract_ended',
                     'trial_soon', 'trial_ended', 'invoice_overdue', 'invoice_past_due')
  union all
  select 8, 'for information: addresses, and those switched on', true, count(*) || ' and ' || count(*) filter (where r.enabled) from ops.alert_recipients r
) x order by n;
rollback;
