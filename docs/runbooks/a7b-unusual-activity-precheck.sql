-- Before merging supabase/migrations/20261231250000_unusual_activity.sql (unusual activity: solved, put away,
-- brought back): what it expects of the live project. Read only: run it in the SQL editor. Every row must say
-- ok = true. It returns roles, counts and names of database objects, never a person's details.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'its four functions aren''t there yet' as check_name, count(*) = 0 as ok,
         coalesce(string_agg(p.oid::regprocedure::text, ', '), 'none') as found
    from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('admin_ops_put_away_problems', 'admin_solve_problem', 'admin_put_away_problems', 'admin_bring_back_problems')
  union all
  select 2, 'the functions it calls are there', count(*) = 6, count(*) || ' of 6'
    from unnest(array['app_auth.require_staff(text,text)', 'app_auth.take_staff_write()', 'app_auth.audit_context(text)',
      'app_auth.can_read(text)', 'app_auth.readable_person_name(uuid)', 'app_auth.adopted_exposure()']) f
   where to_regprocedure(f) is not null
  union all
  select 3, 'its two tables have no trigger', count(*) = 0, coalesce(string_agg(g.tgrelid::regclass || '.' || g.tgname, ', '), 'none')
    from pg_trigger g where g.tgrelid in ('ops.anomalies'::regclass, 'ops.anomaly_dismissals'::regclass) and not g.tgisinternal
  union all
  select 4, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres' from pg_roles r where r.rolname = 'postgres'
  union all
  select 5, 'each is put away once', count(*) = 1, coalesce(string_agg(pg_get_constraintdef(c.oid), ', '), 'none')
    from pg_constraint c where c.conrelid = 'ops.anomaly_dismissals'::regclass and c.contype = 'p' and pg_get_constraintdef(c.oid) = 'PRIMARY KEY (anomaly_id)'
  union all
  select 6, 'who may change it: only the owner', string_agg(a.role::text, ', ') = 'superadmin', coalesce(string_agg(a.role::text, ', '), 'nobody')
    from app_auth.role_area_access a where a.area = 'overview' and a.access = 'rw'
  union all
  select 7, 'for information: open, and of those put away', true,
         count(*) || ' and ' || count(*) filter (where exists (select 1 from ops.anomaly_dismissals d where d.anomaly_id = a.id))
    from ops.anomalies a where a.resolved_at is null
) x order by n;
rollback;
