-- Before merging supabase/migrations/20261231270000_ngen_sign_in_answers.sql (N-Gen sign-ins marked as fine, and
-- expected countries): what it expects of the live project. Read only: run it in the SQL editor. Every row must
-- say ok = true. It returns roles, counts and names of database objects, never a person's or a client's details.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'its two functions aren''t there yet' as check_name, count(*) = 0 as ok,
         coalesce(string_agg(p.oid::regprocedure::text, ', '), 'none') as found
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('admin_mark_ngen_sign_in_fine', 'admin_set_ngen_countries')
  union all
  select 2, 'the functions it calls are there', count(*) = 5, count(*) || ' of 5'
    from unnest(array['app_auth.require_staff(text,text)', 'app_auth.take_staff_write()', 'app_auth.audit_context(text)',
      'app_auth.readable_person_name(uuid)', 'app_auth.adopted_exposure()']) f
   where to_regprocedure(f) is not null
  union all
  select 3, 'N-Gen''s two tables have the columns it uses', count(*) = 12, count(*) || ' of 12'
    from information_schema.columns c
   where c.table_schema = 'accounts' and (c.table_name, c.column_name) in (('studio_sign_ins', 'id'), ('studio_sign_ins', 'at'), ('studio_sign_ins', 'environment'),
         ('studio_sign_ins', 'email'), ('studio_sign_ins', 'country'), ('studio_sign_ins', 'flag'), ('studio_sign_ins', 'review'), ('studio_sign_ins', 'reviewed_at'),
         ('studio_sign_ins', 'reviewed_by'), ('studio_sign_in_countries', 'org_id'), ('studio_sign_in_countries', 'countries'), ('studio_sign_in_countries', 'updated_by'))
  union all
  select 4, 'neither has a trigger', count(*) = 0, coalesce(string_agg(g.tgrelid::regclass || '.' || g.tgname, ', '), 'none')
    from pg_trigger g where g.tgrelid in (to_regclass('accounts.studio_sign_ins'), to_regclass('accounts.studio_sign_in_countries')) and not g.tgisinternal
  union all
  select 5, 'a client has one row of countries', count(*) = 1, coalesce(string_agg(pg_get_constraintdef(c.oid), ', '), 'none')
    from pg_constraint c where c.conrelid = to_regclass('accounts.studio_sign_in_countries') and c.contype = 'p' and pg_get_constraintdef(c.oid) = 'PRIMARY KEY (org_id)'
  union all
  select 6, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres' from pg_roles r where r.rolname = 'postgres'
  union all
  select 7, 'postgres may change both', bool_and(coalesce(has_table_privilege('postgres', to_regclass(t.rel), t.priv), false)),
         coalesce(string_agg(t.rel || ' ' || t.priv, ', ') filter (where has_table_privilege('postgres', to_regclass(t.rel), t.priv) is not true), 'yes')
    from (values ('accounts.studio_sign_ins', 'UPDATE'), ('accounts.studio_sign_in_countries', 'INSERT'), ('accounts.studio_sign_in_countries', 'UPDATE'),
                 ('accounts.studio_sign_in_countries', 'DELETE'), ('accounts.organisations', 'UPDATE')) t(rel, priv)
  union all
  select 8, 'who may: system', string_agg(a.role || '=' || a.access, ', ' order by a.role::text) = 'ops=rw, superadmin=rw, tech=rw',
         string_agg(a.role || '=' || a.access, ', ' order by a.role::text)
    from app_auth.role_area_access a where a.area = 'system' and a.access in ('r', 'rw')
) x order by n;
rollback;
