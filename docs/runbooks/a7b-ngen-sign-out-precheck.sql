-- Before merging supabase/migrations/20261231330000_ngen_sign_out.sql (signing a client's person out of N-Gen):
-- what it expects of the live project. Read only: run it in the SQL editor. Every row must say ok = true. It
-- returns roles, counts and names of database objects, never a person's or a client's details. Nobody is signed out.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'its function isn''t there yet' as check_name, count(*) = 0 as ok,
         coalesce(string_agg(p.oid::regprocedure::text, ', '), 'none') as found
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'admin_sign_out_ngen_person'
  union all
  select 2, 'the functions it calls are there', count(*) = 5, count(*) || ' of 5'
    from unnest(array['app_auth.require_staff(text,text)', 'app_auth.take_staff_write()', 'app_auth.audit_context(text)',
      'app_auth.readable_person_name(uuid)', 'app_auth.adopted_exposure()']) f
   where to_regprocedure(f) is not null
  union all
  select 3, 'N-Gen''s own sign-out is there, and postgres may run it', coalesce(has_function_privilege('postgres', to_regprocedure('accounts.studio_sign_out(uuid)'), 'EXECUTE'), false),
         coalesce(pg_get_function_result(to_regprocedure('accounts.studio_sign_out(uuid)')), 'missing')
  union all
  select 4, 'no browser role may run it', coalesce(not has_function_privilege('anon', to_regprocedure('accounts.studio_sign_out(uuid)'), 'EXECUTE')
         and not has_function_privilege('authenticated', to_regprocedure('accounts.studio_sign_out(uuid)'), 'EXECUTE'), false), 'anon, authenticated'
  union all
  select 5, 'it ends sessions with its owner''s rights', coalesce(bool_and(p.prosecdef and has_table_privilege(p.proowner, to_regclass('auth.sessions'), 'DELETE')), false), coalesce(string_agg(p.proowner::regrole::text, ', '), 'missing')
    from pg_proc p where p.oid = to_regprocedure('accounts.studio_sign_out(uuid)')
  union all
  select 6, 'N-Gen''s table has the columns it uses', count(*) = 11, count(*) || ' of 11'
    from information_schema.columns c
   where c.table_schema = 'accounts' and c.table_name = 'studio_sign_ins'
     and c.column_name in ('id', 'at', 'environment', 'email', 'user_id', 'org_id', 'staff', 'country', 'flag', 'review', 'reviewed_at')
  union all
  select 7, 'it has no trigger, and postgres may change it', coalesce(has_table_privilege('postgres', to_regclass('accounts.studio_sign_ins'), 'UPDATE'), false) and count(g.*) = 0, coalesce(string_agg(g.tgname, ', '), 'none')
    from (values (1)) one(x) left join pg_trigger g on g.tgrelid = to_regclass('accounts.studio_sign_ins') and not g.tgisinternal
  union all
  select 8, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres' from pg_roles r where r.rolname = 'postgres'
  union all
  select 9, 'who may: system', string_agg(a.role || '=' || a.access, ', ' order by a.role::text) = 'ops=rw, superadmin=rw, tech=rw',
         string_agg(a.role || '=' || a.access, ', ' order by a.role::text)
    from app_auth.role_area_access a where a.area = 'system' and a.access in ('r', 'rw')
) x order by n;
rollback;
