-- Before merging the reads the new admin's pages still miss (supabase/migrations/20261231210000_view_reads.sql):
-- what they expect of the live project. Read only: run it in the SQL editor. Every row must say ok = true.
-- It returns counts, sizes and names of database objects, never a client, a person or an amount.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'none of the five functions exists yet' as check_name, count(*) = 0 as ok, count(*)::text as found
    from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('admin_analytics_interiors', 'admin_analytics_live', 'admin_finance_aws_budget', 'admin_client_support_access', 'admin_client_limits')
  union all
  -- Line endings don't count: a function pasted from Windows carries \r.
  select 2, 'the helpers they call are the repository''s', count(*) = 6, count(*) || ' of 6 match'
    from (values
      ('app_auth.require_staff(text,text)', 'bf74750e2eacc0c10a0d6ffcf8ffe2d0'),
      ('app_auth.check_read_range(date,date,integer)', '4475d603fe550852c04474f4438e6e50'),
      ('app_auth.check_car_filter(text,text)', '1aee7879634d3557c752dc9e45def049'),
      ('accounts.entitlements(uuid)', 'db0b5b5d22d15f25b6857178e9c2d6df'),
      ('app_auth.browser_table_dml()', '63ca2d83936a0603b807e4721eab922b'),
      ('app_auth.adopted_exposure()', 'bda717eb6b92a9bed410aca0d8a409c0')) v(sig, h)
    join pg_proc p on p.oid = to_regprocedure(v.sig) and md5(replace(p.prosrc, E'\r', '')) = v.h
  union all
  select 3, 'the columns they read are there', count(*) = 18, count(*) || ' of 18'
    from (values ('analytics.events', array['at', 'brand_id', 'model_id', 'kind', 'props']),
      ('ops.settings', array['key', 'value', 'updated_at']),
      ('accounts.organisations', array['id', 'kind']),
      ('accounts.organisation_brands', array['org_id', 'brand_id']),
      ('accounts.cars', array['brand_id', 'model_id', 'live']),
      ('accounts.members', array['org_id', 'user_id', 'status'])) v(t, cols)
    cross join lateral unnest(v.cols) col
    join pg_attribute a on a.attrelid = to_regclass(v.t) and a.attname = col and not a.attisdropped
  union all
  select 4, 'the two indexes that keep the visitor reads small', count(*) >= 2, string_agg(i.indexrelid::regclass::text, ', ')
    from pg_index i
   where i.indrelid = to_regclass('analytics.events') and i.indisvalid and i.indpred is null
     and pg_get_indexdef(i.indexrelid) ~ ' USING btree \((at|brand_id, model_id, at)\)$'
  union all
  select 5, 'N-Gen''s support answer is there, for the server only', count(*) = 1 and bool_and(p.prorettype = 'jsonb'::regtype and not p.proretset
           and has_function_privilege('postgres', p.oid, 'EXECUTE') and not has_function_privilege('anon', p.oid, 'EXECUTE')
           and not has_function_privilege('authenticated', p.oid, 'EXECUTE')), count(*) || ' function'
    from pg_proc p where p.oid = to_regprocedure('accounts.studio_support_access(uuid, uuid)')
  union all
  select 6, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres'
    from pg_roles r where r.rolname = 'postgres'
  union all
  select 7, 'only owner, finance and advisor read finance', coalesce(string_agg(a.role::text, ',' order by a.role::text), '') = 'advisor,finance,superadmin',
         string_agg(a.role::text, ',' order by a.role::text)
    from app_auth.role_area_access a where a.area = 'finance' and a.access in ('r', 'rw')
  union all
  select 8, 'the adopted tables are closed, and no browser role can write a table',
         not exists (select 1 from app_auth.adopted_exposure()) and not exists (select 1 from app_auth.browser_table_dml()), 'adopted schemas and public'
  union all
  select 9, 'for information: visits kept (about), and those of the last 24 hours, which is all the live read opens', true,
         (select c.reltuples::bigint from pg_class c where c.oid = to_regclass('analytics.events')) || ' and '
           || (select count(*) from analytics.events e where e.at >= now() - interval '24 hours')
  union all
  select 10, 'for information: when Amazon''s budget was last kept, and whether it has one', true,
         coalesce((select (s.updated_at at time zone 'UTC')::date || ', ' || coalesce(s.value -> 'budget' ->> 'available', 'no budget') from ops.settings s where s.key = 'cost_explorer'), 'never')
) x order by n;
rollback;
