-- 0076_test_drive_clicked.test.sql
-- Migration 20261231360000_test_drive_clicked.sql (the press of "Test Drive" on a configurator).
-- Proves:
--   1. an event may have the new kind and each of the ten there were; any other is still refused (23514);
--   2. a visit with only that press is "used", once however often it was pressed, and its time counts in the used
--      visits' average; a visit that only opened the page isn't; every other figure of the day is what it was;
--   3. the roll-up stays the server's: its owner, grants and settings are what they were;
--   4. another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;

-- ---- 1. the kinds ----
do $$
declare k text;
begin
  foreach k in array array['opened', 'seen', 'rotated', 'colour_changed', 'trim_changed', 'interior_opened', 'interaction_played',
                           'daynight_toggled', 'time_spent', 'build_price_clicked', 'test_drive_clicked'] loop
    insert into analytics.events (at, brand_id, model_id, kind, session) values ('2031-01-01 10:00+00', 'brand76', 'kinds', k, 's');
  end loop;
  foreach k in array array['test_drive', 'intent_test_drive', 'TEST_DRIVE_CLICKED', ''] loop
    begin
      insert into analytics.events (at, brand_id, model_id, kind) values ('2031-01-01 10:00+00', 'brand76', 'kinds', k);
      raise exception 'FAIL: the kind % was kept', k using errcode = 'P0001';
    exception when check_violation then null;
    end;
  end loop;
  raise notice 'PASS: the eleven kinds are kept, any other is refused';
end $$;

-- ---- 2. what is counted ----
-- One day. "a" opened the page and pressed Test Drive three times, and stayed 40 seconds; "b" only opened it and
-- stayed 100; "c" asked for a price; a press without a visit is kept and can't be counted.
insert into analytics.events (at, brand_id, model_id, kind, session, props) values
  ('2031-01-02 10:00+00', 'brand76', 'car', 'opened', 'a', null),
  ('2031-01-02 10:01+00', 'brand76', 'car', 'test_drive_clicked', 'a', null),
  ('2031-01-02 10:02+00', 'brand76', 'car', 'test_drive_clicked', 'a', null),
  ('2031-01-02 10:03+00', 'brand76', 'car', 'test_drive_clicked', 'a', null),
  ('2031-01-02 10:04+00', 'brand76', 'car', 'time_spent', 'a', '{"seconds": 40}'),
  ('2031-01-02 11:00+00', 'brand76', 'car', 'opened', 'b', null),
  ('2031-01-02 11:01+00', 'brand76', 'car', 'time_spent', 'b', '{"seconds": 100}'),
  ('2031-01-02 12:00+00', 'brand76', 'car', 'opened', 'c', null),
  ('2031-01-02 12:01+00', 'brand76', 'car', 'build_price_clicked', 'c', null),
  ('2031-01-02 13:00+00', 'brand76', 'car', 'test_drive_clicked', null, null);

set local role service_role;
select analytics.rollup_day('2031-01-02');
reset role;

do $$
declare s analytics.daily_model_stats;
begin
  select * into s from analytics.daily_model_stats where day = '2031-01-02' and brand_id = 'brand76' and model_id = 'car';
  if s.used is distinct from 2 then raise exception 'FAIL: used is %, not 2', s.used; end if;
  if s.used_timed_sessions is distinct from 1 or s.used_avg_seconds is distinct from 40.0 then
    raise exception 'FAIL: used visits'' time is % over %', s.used_avg_seconds, s.used_timed_sessions; end if;
  if (s.opens, s.sessions, s.seen, s.avg_seconds, s.rotations, s.interior_opens) is distinct from (3, 3, 0, 70.0, 0, 0) then
    raise exception 'FAIL: another figure changed: %', to_jsonb(s); end if;
  raise notice 'PASS: a visit with the press is used, once, and nothing else changes';
end $$;

-- ---- 3 and 4. the roll-up's rights, and another apply ----
-- 20261231460000_used_visits.sql gave the roll-up one condition more. This migration knows it without, so that one
-- is taken back first, inside this test.
\ir ../../docs/runbooks/a19b-used-visits-undo.sql
create view test_helpers.now_is as
  select p.oid::regprocedure::text as k, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') || p.proowner as v
    from pg_proc p where p.pronamespace = 'analytics'::regnamespace and p.prokind = 'f'
  union all
  select c.conname, pg_get_constraintdef(c.oid) || c.oid from pg_constraint c where c.conrelid = 'analytics.events'::regclass;
create table test_helpers.was as select * from test_helpers.now_is;

do $$
begin
  if has_function_privilege('anon', 'analytics.rollup_day(date)', 'EXECUTE')
     or has_function_privilege('authenticated', 'analytics.rollup_day(date)', 'EXECUTE')
     or not has_function_privilege('service_role', 'analytics.rollup_day(date)', 'EXECUTE') then
    raise exception 'CRITICAL: the roll-up has other rights'; end if;
end $$;

\ir ../migrations/20261231360000_test_drive_clicked.sql

do $$
begin
  if exists (select * from test_helpers.was except select * from test_helpers.now_is) or exists (select * from test_helpers.now_is except select * from test_helpers.was) then
    raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing, and the roll-up is still the server''s';
end $$;

rollback;
