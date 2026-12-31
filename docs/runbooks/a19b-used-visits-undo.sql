-- To take supabase/migrations/20261231460000_used_visits.sql back. A live change: only on the owner's yes.
-- Gives analytics.rollup_day its old rule and the kept days their old figures, exactly, from the same raw events.
-- Run the whole file at once in the SQL editor. A day whose raw events are gone (after 400 days) keeps the new figures.
-- A second run changes nothing. Proven by supabase/tests/0086.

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
  if pg_catalog.strpos(v_body, c_more) > 0 then
    execute pg_catalog.replace(v_def, c_was || c_more, c_was);
  end if;
end $$;

do $$
begin
  perform pg_catalog.set_config('lock_timeout', '5s', true);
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
     set used = d.was_used, used_timed_sessions = d.was_timed,
         used_avg_seconds = pg_catalog.round(d.was_seconds / nullif(d.was_timed, 0), 1)
    from days d
   where s.day = d.day and s.brand_id = d.brand_id and s.model_id = d.model_id
     and s.opens = d.opens and s.used = d.now_used and s.used_timed_sessions = d.now_timed
     and s.used_avg_seconds is not distinct from pg_catalog.round(d.now_seconds / nullif(d.now_timed, 0), 1)
     and (d.now_used, d.now_timed) is distinct from (d.was_used, d.was_timed);
end $$;
