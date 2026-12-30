-- Before merging supabase/migrations/20261231280000_costs.sql (typed costs and exchange rates): what it expects of
-- the live project. Read only: run it in the SQL editor. Every row must say ok = true. It returns roles, counts
-- and names of database objects, never an amount or a note.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'its three functions aren''t there yet' as check_name, count(*) = 0 as ok,
         coalesce(string_agg(p.oid::regprocedure::text, ', '), 'none') as found
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('admin_save_cost', 'admin_remove_cost', 'admin_set_fx_rate')
  union all
  select 2, 'the functions it calls are there', count(*) = 5, count(*) || ' of 5'
    from unnest(array['app_auth.require_staff(text,text)', 'app_auth.take_staff_write()', 'app_auth.audit_context(text)',
      'app_auth.readable_person_name(uuid)', 'app_auth.adopted_exposure()']) f
   where to_regprocedure(f) is not null
  union all
  select 3, 'its tables have no trigger but their time of change', count(*) = 0, coalesce(string_agg(g.tgrelid::regclass || '.' || g.tgname, ', '), 'none')
    from pg_trigger g where g.tgrelid in ('accounts.cost_entries'::regclass, 'accounts.fx_rates'::regclass)
     and not g.tgisinternal and g.tgname not in ('cost_entries_set_updated_at', 'fx_rates_set_updated_at')
  union all
  select 4, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres' from pg_roles r where r.rolname = 'postgres'
  union all
  select 5, 'one row for a cost''s id and a month''s rate', count(*) = 2, coalesce(string_agg(c.conrelid::regclass || ' ' || pg_get_constraintdef(c.oid), ', '), 'none')
    from pg_constraint c where c.contype = 'p' and (c.conrelid, pg_get_constraintdef(c.oid)) in (('accounts.cost_entries'::regclass, 'PRIMARY KEY (id)'), ('accounts.fx_rates'::regclass, 'PRIMARY KEY (month)'))
  union all
  select 6, 'who may: finance', string_agg(a.role || '=' || a.access, ', ' order by a.role::text) = 'advisor=r, finance=rw, superadmin=rw',
         string_agg(a.role || '=' || a.access, ', ' order by a.role::text)
    from app_auth.role_area_access a where a.area = 'finance' and a.access in ('r', 'rw')
  union all
  select 7, 'a figure that is read is of a category it is read for', count(*) = 0, coalesce(string_agg(distinct c.category, ', '), 'none')
    from accounts.cost_entries c where c.source = 'auto' and c.category not in ('aws', 'anthropic', 'ai_providers')
  union all
  select 8, 'for information: typed costs, fixed ones among them, and months with a rate', true,
         count(*) || ', ' || count(*) filter (where c.recurring) || ', ' || (select count(*) from accounts.fx_rates)
    from accounts.cost_entries c where c.source = 'manual'
) x order by n;
rollback;
