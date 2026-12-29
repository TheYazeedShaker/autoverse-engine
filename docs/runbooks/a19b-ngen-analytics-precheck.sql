-- Before merging supabase/migrations/20261231170000_ngen_analytics.sql: what it expects of the live
-- project. Read only: run it in the SQL editor. Every row must say ok = true. Counts only, never a name.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'the new function doesn''t exist yet' as check_name, count(*) = 0 as ok,
         coalesce(string_agg(p.oid::regprocedure::text, ', '), 'none') as found
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'public' and p.proname = 'admin_ngen_analytics'
  union all
  -- Line endings don't count: a function pasted into the SQL editor can have Windows ones.
  select 2, 'the four helpers it calls are the repository''s', count(*) = 4, count(*) || ' of 4 match'
    from (values
      ('app_auth.adopted_exposure()', 'bda717eb6b92a9bed410aca0d8a409c0'),
      ('app_auth.can_read(text)', 'e61dfac6c26db461535f13d72858f928'),
      ('app_auth.can_write(text)', 'e87e8a2be08433b9e4f46a67fdc1b674'),
      ('app_auth.require_staff(text,text)', 'bf74750e2eacc0c10a0d6ffcf8ffe2d0')) v(sig, h)
    join pg_proc p on p.oid = to_regprocedure(v.sig) and md5(replace(p.prosrc, E'\r', '')) = v.h
  union all
  -- N-Gen's docs/supabase-setup.sql, section 10. If this says it differs, the shape must be looked at first.
  select 3, 'N-Gen''s function is there, as its setup file has it',
         coalesce(bool_and(md5(replace(p.prosrc, E'\r', '')) = '14796c0cf2b403aad7f080f0ae254700'), false),
         coalesce(max(md5(replace(p.prosrc, E'\r', ''))), 'missing')
    from pg_proc p where p.oid = to_regprocedure('accounts.studio_analytics(integer)')
  union all
  select 4, 'postgres may call it, and no signed-in person may',
         coalesce(bool_and(has_function_privilege('postgres', p.oid, 'EXECUTE') and not has_function_privilege('anon', p.oid, 'EXECUTE')
           and not has_function_privilege('authenticated', p.oid, 'EXECUTE')), false), coalesce(max(p.proacl::text), 'default')
    from pg_proc p where p.oid = to_regprocedure('accounts.studio_analytics(integer)')
  union all
  select 5, 'who reads analytics', string_agg(a.role::text, ',' order by a.role::text) = 'advisor,finance,marketing,ops,read_only,sales,superadmin,tech',
         string_agg(a.role::text, ',' order by a.role::text)
    from app_auth.role_area_access a where a.area = 'analytics' and a.access in ('r', 'rw')
  union all
  select 6, 'who will see cost: whoever may change finance', string_agg(a.role::text, ',' order by a.role::text) = 'finance,superadmin',
         string_agg(a.role::text, ',' order by a.role::text)
    from app_auth.role_area_access a where a.area = 'finance' and a.access = 'rw'
  union all
  select 7, 'who will see names: whoever reads clients', string_agg(a.role::text, ',' order by a.role::text) = 'advisor,finance,marketing,ops,read_only,sales,superadmin',
         string_agg(a.role::text, ',' order by a.role::text)
    from app_auth.role_area_access a where a.area = 'clients' and a.access in ('r', 'rw')
) x order by n;
rollback;

-- For information, on its own: how much 30 days hold, and that the call works. If it takes more than 5
-- seconds, say so before merging: the admin waits at most a few seconds for a read.
begin transaction read only;
select jsonb_array_length(a -> 'groups') as groups, jsonb_array_length(a -> 'failed') as not_finished,
       jsonb_array_length(a -> 'clients') as clients, a ->> 'token_usd' is not null as token_value_is_set
  from accounts.studio_analytics(30) a;
rollback;
