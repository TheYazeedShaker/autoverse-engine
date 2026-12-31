-- 20261231460000_used_visits.sql
-- A car that opens on its interior by itself isn't "used" (A19b).
--
--   analytics.rollup_day(date)      a change of view within two seconds of an opening no longer makes a visit "used"
--   analytics.daily_model_stats     used, used_timed_sessions and used_avg_seconds of the kept days, counted again
--
-- WHY. Some websites show a car straight on its interior, or on a feature. The configurator changes to that view as
-- it opens and says so, and the roll-up took it for something a visitor did. About half of all "used" visits were
-- such openings, and for a client whose pages do it, four in five.
--
-- TWO SECONDS. The events themselves show the gap: the change that comes with the opening is there within half a
-- second (on either side: the two are sent apart), almost nothing follows until two seconds, and people begin
-- after that. Choosing an interior by name isn't a change of view (it has no view) and always counts.
--
-- WHAT CHANGES. Three figures of a day, no other: opened, seen, sessions, time of all visits, colours, trims, places
-- and websites stay. The days are not counted again with rollup_day, on purpose: that would write 0 for "seen" on
-- the days before it was recorded (18 November 2026), where "not recorded" is the truth.
--   A day is changed only where it still says exactly what today's rule gives from its raw events, so a day whose
-- events are gone, or that somebody changed, is left as it is, and a second run changes nothing. Today and yesterday
-- are written by the server's own hourly run anyway.
--
-- THE FUNCTION is not written out again: the one that is there gets one condition more, and only if it is the one the
-- repository knows, by its fingerprint. Anything else stops the whole file. Its owner, grants and search_path stay.
--
-- Safe to run twice (supabase/tests/0086). To take it back: docs/runbooks/a19b-used-visits-undo.sql, which gives the
-- old rule and the old figures back exactly, from the same raw events (kept 400 days).

-- =================================================================================================
-- 0. Settings for this file. The hourly roll-up waits while the days are counted again; readers don't.
-- =================================================================================================
select pg_catalog.set_config('uv.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('uv.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '5s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The rule, for every day counted from now on.
-- =================================================================================================
do $$
declare
  c_known constant text := '6cb082c113e86caa9d45ece7e0b2cfe1';
  c_was   constant text := $t$    select distinct brand_id, model_id, session
      from day_events
     where session is not null
       and kind in (
         'rotated',
         'colour_changed',
         'trim_changed',
         'interior_opened',
         'interaction_played',
         'daynight_toggled',
         'build_price_clicked',
         'test_drive_clicked'
       )
$t$;
  c_more  constant text := $t$       -- A page that shows a car straight on its interior or on a feature changes the view by itself as it
       -- opens. Nobody did that, so a change of view within two seconds of an opening isn't one.
       and not (
         kind in ('rotated', 'interior_opened')
         and view is not null
         and exists (
           select 1
             from analytics.events o
            where o.kind = 'opened'
              and o.brand_id = day_events.brand_id
              and o.model_id = day_events.model_id
              and o.session = day_events.session
              and o.at between day_events.at - interval '2 seconds' and day_events.at + interval '2 seconds'
         )
       )
$t$;
  v_fn    pg_catalog.regprocedure := pg_catalog.to_regprocedure('analytics.rollup_day(date)');
  v_body  text;
  v_def   text;
begin
  -- Line endings don't count: a function pasted from Windows carries \r.
  select pg_catalog.replace(p.prosrc, E'\r', '') into v_body from pg_catalog.pg_proc p where p.oid = v_fn;
  if v_body is null then
    raise exception 'used visits: there is no analytics.rollup_day(date)';
  end if;
  if pg_catalog.md5(pg_catalog.replace(v_body, c_was || c_more, c_was)) <> c_known then
    raise exception 'used visits: analytics.rollup_day(date) isn''t the one the repository knows';
  end if;
  v_def := pg_catalog.replace(pg_catalog.pg_get_functiondef(v_fn), E'\r', '');
  if pg_catalog.strpos(v_body, c_more) = 0 then
    execute pg_catalog.replace(v_def, c_was, c_was || c_more);
  end if;
end $$;

-- =================================================================================================
-- 2. The kept days, by the same rule. Only a day that still holds what the old rule gives is changed.
-- =================================================================================================
do $$
begin
  -- The hourly run writes these rows too: it waits a moment, so the two never cross.
  lock table analytics.daily_model_stats in share row exclusive mode;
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
  update analytics.daily_model_stats s
     set used = d.now_used, used_timed_sessions = d.now_timed,
         used_avg_seconds = pg_catalog.round(d.now_seconds / nullif(d.now_timed, 0), 1)
    from days d
   where s.day = d.day and s.brand_id = d.brand_id and s.model_id = d.model_id
     and s.opens = d.opens and s.used = d.was_used and s.used_timed_sessions = d.was_timed
     and s.used_avg_seconds is not distinct from pg_catalog.round(d.was_seconds / nullif(d.was_timed, 0), 1)
     and (d.was_used, d.was_timed) is distinct from (d.now_used, d.now_timed);
end $$;

-- =================================================================================================
-- 3. Check it is as this file says, or nothing of it is kept.
-- =================================================================================================
do $$
declare
  v_bad text := '';
begin
  if not exists (select 1 from pg_catalog.pg_proc p
                  where p.oid = 'analytics.rollup_day(date)'::pg_catalog.regprocedure
                    and pg_catalog.strpos(p.prosrc, 'interval ''2 seconds''') > 0
                    and not p.prosecdef and pg_catalog.array_to_string(p.proconfig, ',') = 'search_path=""') then
    v_bad := v_bad || 'rollup_day hasn''t the rule, or has other settings; ';
  end if;
  if pg_catalog.has_function_privilege('anon', 'analytics.rollup_day(date)', 'EXECUTE')
     or pg_catalog.has_function_privilege('authenticated', 'analytics.rollup_day(date)', 'EXECUTE')
     or not pg_catalog.has_function_privilege('service_role', 'analytics.rollup_day(date)', 'EXECUTE') then
    v_bad := v_bad || 'rollup_day has another EXECUTE; ';
  end if;
  -- DB-1's assert still holds.
  select v_bad || coalesce(string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; '), '')
    into v_bad from app_auth.adopted_exposure();
  if v_bad <> '' then
    raise exception 'used visits: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 4. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('uv.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('uv.lock_timeout'), false);
