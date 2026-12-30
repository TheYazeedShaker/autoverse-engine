-- Before merging supabase/migrations/20261231350000_test_drive_clicked.sql (the press of "Test Drive"): what it
-- expects of the live project. Read only: run it in the SQL editor. Every row must say ok = true. It returns
-- counts and names of database objects, never a visitor's details.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'the daily roll-up is the repository''s' as check_name, count(*) = 1 as ok, count(*) || ' of 1 match' as found
    from pg_proc p where p.oid = to_regprocedure('analytics.rollup_day(date)') and md5(replace(p.prosrc, E'\r', '')) = '5ea44709f75845d03c3cec5d7da5c1cb'
  union all
  select 2, 'it is postgres''s, and only the server may run it',
         coalesce(bool_and(pg_get_userbyid(p.proowner) = 'postgres' and not has_function_privilege('anon', p.oid, 'EXECUTE')
           and not has_function_privilege('authenticated', p.oid, 'EXECUTE') and has_function_privilege('service_role', p.oid, 'EXECUTE')), false),
         coalesce(string_agg(pg_get_userbyid(p.proowner) || ' ' || p.proacl::text, ', '), 'missing')
    from pg_proc p where p.oid = to_regprocedure('analytics.rollup_day(date)')
  union all
  select 3, 'an event may have the ten kinds the repository knows',
         coalesce(array_agg(k.m[1] order by k.m[1]) = array['build_price_clicked', 'colour_changed', 'daynight_toggled', 'interaction_played', 'interior_opened',
           'opened', 'rotated', 'seen', 'time_spent', 'trim_changed'], false), coalesce(string_agg(k.m[1], ', ' order by k.m[1]), 'missing')
    from pg_constraint c, regexp_matches(pg_get_constraintdef(c.oid), '''([a-z_]+)''', 'g') k(m)
   where c.conrelid = to_regclass('analytics.events') and c.conname = 'events_kind_check'
  union all
  select 4, 'the events'' table is postgres''s, and one plain table', coalesce(bool_and(pg_get_userbyid(r.relowner) = 'postgres' and r.relkind = 'r'), false),
         coalesce(string_agg(pg_get_userbyid(r.relowner) || ' ' || r.relkind::text, ', '), 'missing')
    from pg_class r where r.oid = to_regclass('analytics.events')
  union all
  select 5, 'the adopted tables are closed', count(*) = 0, count(*) || ' findings' from app_auth.adopted_exposure()
  union all
  -- Every row is read once while the list changes, and new events wait for that: well under a second for a million.
  select 6, 'for information: about how many events there are, and their size', true,
         r.reltuples::bigint || ', ' || pg_size_pretty(pg_total_relation_size(r.oid))
    from pg_class r where r.oid = to_regclass('analytics.events')
) x order by n;
rollback;
