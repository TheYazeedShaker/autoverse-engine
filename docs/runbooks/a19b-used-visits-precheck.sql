-- Before merging supabase/migrations/20261231460000_used_visits.sql (a car that opens on its interior by itself isn't
-- "used"): what it expects of the live project, and what the figures become. Read only: run each of the two
-- queries in the SQL editor. In the first, every row must say ok = true. Counts only, never a visitor's details.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'the daily roll-up is the repository''s' as check_name, count(*) = 1 as ok, count(*) || ' of 1 match' as found
    from pg_proc p where p.oid = to_regprocedure('analytics.rollup_day(date)') and md5(replace(p.prosrc, E'\r', '')) = '6cb082c113e86caa9d45ece7e0b2cfe1'
  union all
  select 2, 'it is postgres''s, and only the server may run it',
         coalesce(bool_and(pg_get_userbyid(p.proowner) = 'postgres' and not has_function_privilege('anon', p.oid, 'EXECUTE')
           and not has_function_privilege('authenticated', p.oid, 'EXECUTE') and has_function_privilege('service_role', p.oid, 'EXECUTE')), false),
         coalesce(string_agg(pg_get_userbyid(p.proowner) || ' ' || p.proacl::text, ', '), 'missing')
    from pg_proc p where p.oid = to_regprocedure('analytics.rollup_day(date)')
  union all
  select 3, 'the days'' table is postgres''s, one plain table without triggers',
         coalesce(bool_and(pg_get_userbyid(r.relowner) = 'postgres' and r.relkind = 'r' and not exists (
           select 1 from pg_trigger t where t.tgrelid = r.oid and not t.tgisinternal)), false),
         coalesce(string_agg(pg_get_userbyid(r.relowner) || ' ' || r.relkind::text, ', '), 'missing')
    from pg_class r where r.oid = to_regclass('analytics.daily_model_stats')
  union all
  select 4, 'the server counts in UTC days', current_setting('TimeZone') = 'UTC', current_setting('TimeZone')
  union all
  select 5, 'the adopted tables are closed', count(*) = 0, count(*) || ' findings' from app_auth.adopted_exposure()
) x order by n;

-- Per month: before, after, and how many rows (a car on a day) would be left alone because they no longer say what
-- their raw events give. Today's and yesterday's can be among those: new visits since the last hourly run.
with e as (
  select (x.at at time zone 'UTC')::date as day, x.brand_id, x.model_id, x.session, x.kind, x.props,
         x.session is not null and x.kind in ('rotated', 'colour_changed', 'trim_changed', 'interior_opened', 'interaction_played',
                                'daynight_toggled', 'build_price_clicked', 'test_drive_clicked') as acted,
         x.kind in ('rotated', 'interior_opened') and x.view is not null and exists (
           select 1 from analytics.events o
            where o.kind = 'opened' and o.brand_id = x.brand_id and o.model_id = x.model_id and o.session = x.session
              and o.at between x.at - interval '2 seconds' and x.at + interval '2 seconds') as by_itself
    from analytics.events x
), visits as (
  select e.day, e.brand_id, e.model_id, e.session,
         pg_catalog.bool_or(e.acted) as was, pg_catalog.bool_or(e.acted and not e.by_itself) as is_now,
         pg_catalog.count(*) filter (where e.kind = 'opened') as opens,
         pg_catalog.bool_or(e.kind = 'time_spent') as timed,
         pg_catalog.sum((e.props ->> 'seconds')::numeric) filter (where e.kind = 'time_spent') as seconds
    from e group by 1, 2, 3, 4
), days as (
  select v.day, v.brand_id, v.model_id, pg_catalog.sum(v.opens) as opens,
         pg_catalog.count(*) filter (where v.was) as was_used,
         pg_catalog.count(*) filter (where v.was and v.timed) as was_timed,
         pg_catalog.sum(v.seconds) filter (where v.was) as was_seconds,
         pg_catalog.count(*) filter (where v.is_now) as now_used,
         pg_catalog.count(*) filter (where v.is_now and v.timed) as now_timed,
         pg_catalog.sum(v.seconds) filter (where v.is_now) as now_seconds
    from visits v group by 1, 2, 3
)
select to_char(s.day, 'YYYY-MM') as month, sum(s.used) as used_today, sum(d.now_used) as used_after,
       round(sum(s.used_avg_seconds * s.used_timed_sessions) / nullif(sum(s.used_timed_sessions), 0)) as seconds_today,
       round(sum(d.now_seconds) / nullif(sum(d.now_timed), 0)) as seconds_after,
       count(*) filter (where s.day < current_date - 1 and not (s.opens = d.opens and s.used = d.was_used and s.used_timed_sessions = d.was_timed
         and s.used_avg_seconds is not distinct from round(d.was_seconds / nullif(d.was_timed, 0), 1))) as older_rows_left_alone,
       count(*) filter (where d.day is null) as rows_without_events
  from analytics.daily_model_stats s
  left join days d on d.day = s.day and d.brand_id = s.brand_id and d.model_id = s.model_id
 group by 1 order by 1;
rollback;
