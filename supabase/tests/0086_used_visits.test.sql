-- 0086_used_visits.test.sql
-- Migration 20261231460000_used_visits.sql (a car that opens on its interior by itself isn't "used").
-- Proves:
--   1. a visit whose only act is the change of view that comes with an opening isn't used; two seconds is the edge, on
--      both sides, and across midnight; a real act, an interior chosen by name and a visit without an opening are;
--   2. the time of used visits is that of the visits that are left, and every other figure is what it was;
--   3. the kept days: one that still says what the old rule gives gets the new figures, the same as the roll-up's;
--      "seen" that was never recorded stays so; a day somebody changed, or without its events, is left alone;
--   4. the roll-up stays the server's; another apply changes nothing;
--   5. the undo gives the old rule and the old figures back exactly, twice too, and the migration applies again.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
set local timezone = 'UTC';

create function test_helpers.day(p_model text, p_day date default '2031-02-02') returns analytics.daily_model_stats language sql as
$$ select s from analytics.daily_model_stats s where s.day = p_day and s.brand_id = 'brand86' and s.model_id = p_model $$;

-- ---- the visits ----
-- Of model "car", on one day. By today's rule used: b to l without h. By the new one: d, e, f, g, i, j, k.
insert into analytics.events (at, brand_id, model_id, kind, session, view, props) values
  -- a: only opened
  ('2031-02-02 10:00:00+00', 'brand86', 'car', 'opened', 'a', 'exterior', null),
  ('2031-02-02 10:01:00+00', 'brand86', 'car', 'time_spent', 'a', null, '{"seconds": 500}'),
  -- b: opens on the interior by itself, the view a moment before the opening; c: on a feature, a moment after
  ('2031-02-02 10:00:00.1+00', 'brand86', 'car', 'opened', 'b', 'Interior', null),
  ('2031-02-02 10:00:00+00', 'brand86', 'car', 'interior_opened', 'b', 'interior', null),
  ('2031-02-02 10:01:00+00', 'brand86', 'car', 'time_spent', 'b', null, '{"seconds": 200}'),
  ('2031-02-02 10:00:00+00', 'brand86', 'car', 'opened', 'c', 'Interaction', null),
  ('2031-02-02 10:00:02+00', 'brand86', 'car', 'rotated', 'c', 'interaction', null),
  -- d: just past the two seconds
  ('2031-02-02 10:00:00+00', 'brand86', 'car', 'opened', 'd', 'exterior', null),
  ('2031-02-02 10:00:02.001+00', 'brand86', 'car', 'rotated', 'd', 'interaction', null),
  -- e: opens on the interior by itself, and then somebody picks a colour
  ('2031-02-02 10:00:00+00', 'brand86', 'car', 'opened', 'e', 'Interior', null),
  ('2031-02-02 10:00:00+00', 'brand86', 'car', 'interior_opened', 'e', 'interior', null),
  ('2031-02-02 10:00:30+00', 'brand86', 'car', 'colour_changed', 'e', null, '{"colour": "red"}'),
  ('2031-02-02 10:01:00+00', 'brand86', 'car', 'time_spent', 'e', null, '{"seconds": 40}'),
  -- f: a colour at once is an act; g: so is an interior chosen by name, which has no view
  ('2031-02-02 10:00:00+00', 'brand86', 'car', 'opened', 'f', 'exterior', null),
  ('2031-02-02 10:00:01+00', 'brand86', 'car', 'colour_changed', 'f', null, '{"colour": "red"}'),
  ('2031-02-02 10:00:00+00', 'brand86', 'car', 'opened', 'g', 'exterior', null),
  ('2031-02-02 10:00:01+00', 'brand86', 'car', 'interior_opened', 'g', null, '{"interior": "white"}'),
  -- i: the opening isn't known (another day, or another visit id after a pause)
  ('2031-02-02 10:00:00+00', 'brand86', 'car', 'interior_opened', 'i', 'interior', null),
  -- j: opens by itself twice, and goes inside by hand between
  ('2031-02-02 10:00:00+00', 'brand86', 'car', 'opened', 'j', 'Interior', null),
  ('2031-02-02 10:00:00+00', 'brand86', 'car', 'interior_opened', 'j', 'interior', null),
  ('2031-02-02 10:05:00+00', 'brand86', 'car', 'interior_opened', 'j', 'interior', null),
  ('2031-02-02 10:10:00+00', 'brand86', 'car', 'opened', 'j', 'Interior', null),
  ('2031-02-02 10:10:00+00', 'brand86', 'car', 'interior_opened', 'j', 'interior', null),
  ('2031-02-02 10:11:00+00', 'brand86', 'car', 'time_spent', 'j', null, '{"seconds": 60}'),
  -- k: the opening at that moment is another car's, another brand's or another visit's
  ('2031-02-02 09:00:00+00', 'brand86', 'car', 'opened', 'k', 'exterior', null),
  ('2031-02-02 10:00:00+00', 'brand86', 'car', 'interior_opened', 'k', 'interior', null),
  ('2031-02-02 10:00:00+00', 'brand86', 'other', 'opened', 'k', 'exterior', null),
  ('2031-02-02 10:00:00+00', 'brand86b', 'car', 'opened', 'k', 'exterior', null),
  -- l: the view on this day, the opening a moment before midnight
  ('2031-02-01 23:59:59.5+00', 'brand86', 'car', 'opened', 'l', 'Interior', null),
  ('2031-02-02 00:00:00.5+00', 'brand86', 'car', 'interior_opened', 'l', 'interior', null),
  -- an act without a visit can't be counted
  ('2031-02-02 10:00:00+00', 'brand86', 'car', 'colour_changed', null, null, null),
  -- a car nobody but its own page touched, and one with no "used" at all
  ('2031-02-02 10:00:00+00', 'brand86', 'by-itself', 'opened', 'a', 'Interior', null),
  ('2031-02-02 10:00:00+00', 'brand86', 'by-itself', 'interior_opened', 'a', 'interior', null),
  ('2031-02-02 10:01:00+00', 'brand86', 'by-itself', 'time_spent', 'a', null, '{"seconds": 30}'),
  ('2031-02-02 10:00:00+00', 'brand86', 'quiet', 'opened', 'a', 'exterior', null);
-- The same visits for a day somebody changed by hand, and for one from before "seen" was recorded.
insert into analytics.events (at, brand_id, model_id, kind, session, view, props)
select at + interval '10 days', brand_id, model_id, kind, session, view, props from analytics.events where brand_id = 'brand86' and at < '2031-02-03';
insert into analytics.events (at, brand_id, model_id, kind, session, view, props)
select at + interval '20 days', brand_id, model_id, kind, session, view, props from analytics.events where brand_id = 'brand86' and at < '2031-02-03';

-- ---- 1 and 2. a day counted from now on ----
set local role service_role;
select analytics.rollup_day('2031-02-02');
reset role;

do $$
declare s analytics.daily_model_stats := test_helpers.day('car');
begin
  if s.used is distinct from 7 then raise exception 'FAIL: used is %, not 7', s.used; end if;
  if (s.used_timed_sessions, s.used_avg_seconds) is distinct from (2, 50.0) then
    raise exception 'FAIL: used visits'' time is % over %', s.used_avg_seconds, s.used_timed_sessions; end if;
  -- Everything else as before: 10 openings, 12 visits, all visits' time, and the changes of view themselves.
  if (s.opens, s.sessions, s.seen, s.avg_seconds, s.rotations, s.interior_opens) is distinct from (10, 11, 0, 200.0, 2, 9) then
    raise exception 'FAIL: another figure changed: %', to_jsonb(s); end if;
  if s.colours is distinct from '{"red": 2}'::jsonb then raise exception 'FAIL: the colours changed: %', s.colours; end if;
  s := test_helpers.day('by-itself');
  if (s.used, s.used_timed_sessions, s.used_avg_seconds, s.avg_seconds) is distinct from (0, 0, null::numeric, 30.0) then
    raise exception 'FAIL: a page that opened by itself is used: %', to_jsonb(s); end if;
  raise notice 'PASS: what opens by itself isn''t used, what somebody does is';
end $$;

-- ---- 3. the kept days ----
-- The undo first: the days are then counted by the old rule, as on the live project before the migration.
create view test_helpers.rollup_is as
  select p.oid::regprocedure::text as k, md5(replace(pg_get_functiondef(p.oid), E'\r', '')) || coalesce(p.proacl::text, '') || p.proowner as v
    from pg_proc p where p.pronamespace = 'analytics'::regnamespace and p.prokind = 'f';
create table test_helpers.rollup_new as select * from test_helpers.rollup_is;
create table test_helpers.day_new as select * from analytics.daily_model_stats where brand_id = 'brand86';

\ir ../../docs/runbooks/a19b-used-visits-undo.sql

do $$
declare s analytics.daily_model_stats := test_helpers.day('car');
begin
  if (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p where p.oid = 'analytics.rollup_day(date)'::regprocedure) <> '6cb082c113e86caa9d45ece7e0b2cfe1' then
    raise exception 'FAIL: the undo didn''t give the old roll-up back'; end if;
  if (s.used, s.used_timed_sessions, s.used_avg_seconds) is distinct from (10, 3, 100.0) then
    raise exception 'FAIL: the undo didn''t give the old figures back: %', to_jsonb(s); end if;
  raise notice 'PASS: the undo gives the old rule and figures back';
end $$;

-- The other days, by the old rule: 12 and 22 February. On the 12th somebody changed one figure; on the 22nd "seen"
-- wasn't recorded; and there is a day without its events.
set local role service_role;
select analytics.rollup_day('2031-02-12'), analytics.rollup_day('2031-02-22');
reset role;
update analytics.daily_model_stats set used = 99 where day = '2031-02-12' and brand_id = 'brand86' and model_id = 'car';
update analytics.daily_model_stats set seen = null where day = '2031-02-22' and brand_id = 'brand86';
insert into analytics.daily_model_stats (day, brand_id, model_id, opens, sessions, used, used_timed_sessions, used_avg_seconds)
values ('2030-01-01', 'brand86', 'car', 9, 9, 5, 1, 12.0);
create table test_helpers.day_old as select * from analytics.daily_model_stats where brand_id = 'brand86';

\ir ../migrations/20261231460000_used_visits.sql

do $$
declare
  s analytics.daily_model_stats;
  v_bad text;
begin
  if exists (select * from test_helpers.rollup_new except select * from test_helpers.rollup_is) then
    raise exception 'FAIL: the roll-up isn''t what the migration made the first time'; end if;
  -- The day the roll-up counted by the new rule at the start: the same figures, to the last one.
  if exists (select * from test_helpers.day_new except select * from analytics.daily_model_stats) then
    raise exception 'FAIL: a kept day isn''t what the roll-up makes of it'; end if;
  s := test_helpers.day('car', '2031-02-22');
  if (s.used, s.used_timed_sessions, s.used_avg_seconds) is distinct from (7, 2, 50.0) or s.seen is not null then
    raise exception 'FAIL: the day before "seen" was recorded: %', to_jsonb(s); end if;
  s := test_helpers.day('car', '2031-02-12');
  if (s.used, s.used_timed_sessions) is distinct from (99, 3) then raise exception 'FAIL: a day somebody changed was counted again: %', to_jsonb(s); end if;
  s := test_helpers.day('car', '2030-01-01');
  if (s.used, s.used_timed_sessions, s.used_avg_seconds) is distinct from (5, 1, 12.0) then raise exception 'FAIL: a day without its events changed: %', to_jsonb(s); end if;
  -- No other figure of any day.
  select string_agg(o.day || ' ' || o.model_id, ', ') into v_bad
    from test_helpers.day_old o left join analytics.daily_model_stats n using (day, brand_id, model_id)
   where to_jsonb(o) - array['used', 'used_timed_sessions', 'used_avg_seconds'] is distinct from
         to_jsonb(n) - array['used', 'used_timed_sessions', 'used_avg_seconds'];
  if v_bad is not null then raise exception 'FAIL: another figure changed: %', v_bad; end if;
  raise notice 'PASS: the kept days say what the roll-up would, and nothing else changed';
end $$;

-- ---- 4. the roll-up's rights, and another apply ----
create table test_helpers.day_after as select * from analytics.daily_model_stats where brand_id = 'brand86';
do $$
begin
  if has_function_privilege('anon', 'analytics.rollup_day(date)', 'EXECUTE')
     or has_function_privilege('authenticated', 'analytics.rollup_day(date)', 'EXECUTE')
     or not has_function_privilege('service_role', 'analytics.rollup_day(date)', 'EXECUTE') then
    raise exception 'CRITICAL: the roll-up has other rights'; end if;
end $$;

\ir ../migrations/20261231460000_used_visits.sql

do $$
begin
  if exists (select * from test_helpers.rollup_new except select * from test_helpers.rollup_is)
     or exists (select * from test_helpers.day_after except select * from analytics.daily_model_stats) then
    raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing, and the roll-up is still the server''s';
end $$;

-- ---- 5. the undo, twice ----
\ir ../../docs/runbooks/a19b-used-visits-undo.sql
\ir ../../docs/runbooks/a19b-used-visits-undo.sql
do $$
begin
  if exists (select * from test_helpers.day_old except select * from analytics.daily_model_stats) then
    raise exception 'FAIL: the undo didn''t give every old figure back'; end if;
  raise notice 'PASS: the undo gives every day back as it was';
end $$;

rollback;
