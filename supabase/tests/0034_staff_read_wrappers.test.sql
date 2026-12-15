-- 0034_staff_read_wrappers.test.sql
-- Migration 20261216120000_staff_read_wrappers.sql (A5, DB-3: role-checked read wrappers over the
-- analytics and ops RPCs). Runs with either default privileges: CI's local stack's, and the live
-- project's (supabase/ci/live-default-privileges.sql). Reads nothing as anon or authenticated but
-- through the wrappers, so it needs no table grant.
-- Proves:
--   1. each wrapper, for an allowed role at aal2, returns exactly the rows the wrapped function
--      returns (all of them, or one brand's, or one model's), with the same columns and types;
--   2. each wrapper refuses with 42501: a role whose area doesn't allow reading, aal1, a missing
--      aal, a switched-off profile, no profile, a brand user, a non-user token, anon and the
--      service role; and for every one of the ten roles it agrees with A2's role x area table;
--   3. the argument caps: missing, infinite, out-of-bounds and reversed dates, ranges one day over
--      each cap (and exactly at it), an unknown brand, a model without its brand, an unknown model
--      and min_fails outside 1..100 are refused with 22023; and a refused caller gets 42501 before
--      any argument is looked at;
--   4. every new function: owner postgres, SECURITY DEFINER for the wrappers, search_path '',
--      STABLE (IMMUTABLE for the range check), EXECUTE for authenticated only (the checks: nobody),
--      never for anon, service_role or PUBLIC;
--   5. another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;

-- The SQLSTATE of a statement, '' if it succeeded.
create function test_helpers.state(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return '';
exception when others then
  return sqlstate;
end $$;

-- ===== fixtures, seeded by the database owner (the server) =====
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000034a0'),  -- signed in, no profile
  ('00000000-0000-0000-0000-0000000034a1'),  -- brand user
  ('00000000-0000-0000-0000-0000000034b0'), ('00000000-0000-0000-0000-0000000034b1'),
  ('00000000-0000-0000-0000-0000000034b2'), ('00000000-0000-0000-0000-0000000034b3'),
  ('00000000-0000-0000-0000-0000000034b4'), ('00000000-0000-0000-0000-0000000034b5'),
  ('00000000-0000-0000-0000-0000000034b6'), ('00000000-0000-0000-0000-0000000034b7'),
  ('00000000-0000-0000-0000-0000000034b8'), ('00000000-0000-0000-0000-0000000034b9'),
  ('00000000-0000-0000-0000-0000000034c0');  -- superadmin, switched off

insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-0000000034f1', 'brand-34-user', 'Brand 34 user', 'draft');

insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000034a1', '00000000-0000-0000-0000-0000000034f1', 'brand_admin', null, true, null),
  ('00000000-0000-0000-0000-0000000034b0', null, null, 'superadmin', true,  null),
  ('00000000-0000-0000-0000-0000000034b1', null, null, 'ops',        true,  null),
  ('00000000-0000-0000-0000-0000000034b2', null, null, 'sales',      true,  null),
  ('00000000-0000-0000-0000-0000000034b3', null, null, 'finance',    true,  null),
  ('00000000-0000-0000-0000-0000000034b4', null, null, 'artist',     true,  null),
  ('00000000-0000-0000-0000-0000000034b5', null, null, 'tech',       true,  null),
  ('00000000-0000-0000-0000-0000000034b6', null, null, 'advisor',    true,  null),
  ('00000000-0000-0000-0000-0000000034b7', null, null, 'marketing',  true,  null),
  ('00000000-0000-0000-0000-0000000034b8', null, null, 'hr',         true,  null),
  ('00000000-0000-0000-0000-0000000034b9', null, null, 'read_only',  true,  null),
  ('00000000-0000-0000-0000-0000000034c0', null, null, 'superadmin', false, null);

-- Two brands of the adopted catalogue (by their text ids), two models of the first.
insert into accounts.cars (brand_id, model_id) values
  ('brand-34-a', 'model-34-a1'), ('brand-34-a', 'model-34-a2'), ('brand-34-b', 'model-34-b1');

-- Daily rollups in November 2026 for all three models, and one row a year earlier.
insert into analytics.daily_model_stats (day, brand_id, model_id, opens, sessions, avg_seconds, rotations,
                                         interior_opens, colours, trims, devices, top_sites, countries, cities,
                                         seen, used, used_avg_seconds, used_timed_sessions) values
  ('2026-11-02', 'brand-34-a', 'model-34-a1', 10, 8, 30.0, 5, 1, '{"red": 3}', '{"base": 2}', '{"phone": 6}', '{"site-a.test": 4}', '{"EG": 8}', '{"Cairo": 5}', 9, 3, 40.0, 2),
  ('2026-11-03', 'brand-34-a', 'model-34-a1', 20, 15, 20.0, 9, 2, '{"red": 1, "blue": 2}', '{}', '{"desktop": 4}', '{}', '{"EG": 3}', '{}', null, 1, null, 0),
  ('2026-11-03', 'brand-34-a', 'model-34-a2', 7, 6, null, 1, 0, null, null, null, null, null, null, 4, 0, null, 0),
  ('2026-11-04', 'brand-34-b', 'model-34-b1', 5, 5, 12.5, 2, 1, '{"white": 1}', null, null, null, '{"AE": 5}', null, 5, 2, 10.0, 2),
  ('2025-11-04', 'brand-34-b', 'model-34-b1', 99, 99, 1.0, 9, 9, null, null, null, null, null, null, 9, 9, null, 0);

-- Raw events (local time is Africa/Cairo in the wrapped functions).
insert into analytics.events (at, brand_id, model_id, kind, session) values
  ('2026-11-02 10:15:00+02', 'brand-34-a', 'model-34-a1', 'opened', 's1'),
  ('2026-11-02 10:45:00+02', 'brand-34-a', 'model-34-a1', 'opened', 's2'),
  ('2026-11-03 18:00:00+02', 'brand-34-a', 'model-34-a2', 'opened', 's3'),
  ('2026-11-04 09:00:00+02', 'brand-34-b', 'model-34-b1', 'opened', 's4'),
  ('2026-11-04 09:05:00+02', 'brand-34-b', 'model-34-b1', 'rotated', 's4');

-- Picture checks: dated ones for uptime, and recent ones for failing streaks (last 7 days).
insert into ops.health_checks (at, brand_id, model_id, ok, ms) values
  ('2026-11-02 12:00:00+02', 'brand-34-a', 'model-34-a1', true,  100),
  ('2026-11-02 13:00:00+02', 'brand-34-a', 'model-34-a1', false, 900),
  ('2026-11-03 12:00:00+02', 'brand-34-b', 'model-34-b1', true,  120),
  (now() - interval '3 hours', 'brand-34-a', 'model-34-a2', false, 900),
  (now() - interval '2 hours', 'brand-34-a', 'model-34-a2', false, 900),
  (now() - interval '1 hour',  'brand-34-a', 'model-34-a2', false, 900),
  (now() - interval '3 hours', 'brand-34-b', 'model-34-b1', true,  100),
  (now() - interval '2 hours', 'brand-34-b', 'model-34-b1', false, 900),
  (now() - interval '1 hour',  'brand-34-b', 'model-34-b1', false, 900);

-- Personas: claims, and the role each should hold (null: not staff).
create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into test_helpers.personas (who, claims, role) values
  ('no profile',              '{"sub":"00000000-0000-0000-0000-0000000034a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin', '{"sub":"00000000-0000-0000-0000-0000000034c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin',         '{"sub":"00000000-0000-0000-0000-0000000034b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal',      '{"sub":"00000000-0000-0000-0000-0000000034b0","role":"authenticated"}', null),
  ('superadmin, anon role',   '{"sub":"00000000-0000-0000-0000-0000000034b0","role":"anon","aal":"aal2"}', null),
  ('aal2, no sub',            '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims',            '{}', null),
  ('brand user',              '{"sub":"00000000-0000-0000-0000-0000000034a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin',              '{"sub":"00000000-0000-0000-0000-0000000034b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops',                     '{"sub":"00000000-0000-0000-0000-0000000034b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales',                   '{"sub":"00000000-0000-0000-0000-0000000034b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance',                 '{"sub":"00000000-0000-0000-0000-0000000034b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist',                  '{"sub":"00000000-0000-0000-0000-0000000034b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech',                    '{"sub":"00000000-0000-0000-0000-0000000034b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor',                 '{"sub":"00000000-0000-0000-0000-0000000034b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing',               '{"sub":"00000000-0000-0000-0000-0000000034b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr',                      '{"sub":"00000000-0000-0000-0000-0000000034b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only',               '{"sub":"00000000-0000-0000-0000-0000000034b9","role":"authenticated","aal":"aal2"}', 'read_only');

-- The wrappers: each one's area, a call with sane arguments, and the same call to the wrapped
-- function (as postgres, the reference), plus the brand-filtered pair.
create table test_helpers.wrappers (name text primary key, area text not null, call text not null, ref text not null,
                                    call_brand text not null, ref_brand text not null);
insert into test_helpers.wrappers values
  ('admin_analytics_brand_daily', 'analytics',
   $q$select * from public.admin_analytics_brand_daily('2026-11-01', '2026-11-30')$q$,
   $q$select * from analytics.brand_daily('2026-11-01', '2026-11-30')$q$,
   $q$select * from public.admin_analytics_brand_daily('2026-11-01', '2026-11-30', 'brand-34-a')$q$,
   $q$select * from analytics.brand_daily('2026-11-01', '2026-11-30') where brand_id = 'brand-34-a'$q$),
  ('admin_analytics_period_totals', 'analytics',
   $q$select * from public.admin_analytics_period_totals('2026-11-01', '2026-11-30')$q$,
   $q$select * from analytics.period_totals('2026-11-01', '2026-11-30')$q$,
   $q$select * from public.admin_analytics_period_totals('2026-11-01', '2026-11-30', 'brand-34-b')$q$,
   $q$select * from analytics.period_totals('2026-11-01', '2026-11-30') where brand_id = 'brand-34-b'$q$),
  ('admin_analytics_hourly_opens', 'analytics',
   $q$select * from public.admin_analytics_hourly_opens('2026-11-01', '2026-11-30')$q$,
   $q$select * from analytics.hourly_opens('2026-11-01', '2026-11-30')$q$,
   $q$select * from public.admin_analytics_hourly_opens('2026-11-01', '2026-11-30', 'brand-34-a')$q$,
   $q$select * from analytics.hourly_opens('2026-11-01', '2026-11-30') where brand_id = 'brand-34-a'$q$),
  ('admin_analytics_weekday_hour_opens', 'analytics',
   $q$select * from public.admin_analytics_weekday_hour_opens('2026-11-01', '2026-11-30')$q$,
   $q$select * from analytics.weekday_hour_opens('2026-11-01', '2026-11-30')$q$,
   $q$select * from public.admin_analytics_weekday_hour_opens('2026-11-01', '2026-11-30', 'brand-34-a', 'model-34-a1')$q$,
   $q$select * from analytics.weekday_hour_opens('2026-11-01', '2026-11-30', 'brand-34-a', 'model-34-a1')$q$),
  ('admin_ops_uptime', 'system',
   $q$select * from public.admin_ops_uptime('2026-11-01', '2026-11-30')$q$,
   $q$select * from ops.uptime_between('2026-11-01', '2026-11-30')$q$,
   $q$select * from public.admin_ops_uptime('2026-11-01', '2026-11-30', 'brand-34-a')$q$,
   $q$select * from ops.uptime_between('2026-11-01', '2026-11-30') where brand_id = 'brand-34-a'$q$),
  ('admin_ops_failing_streaks', 'system',
   $q$select * from public.admin_ops_failing_streaks(3)$q$,
   $q$select * from ops.failing_streaks(3)$q$,
   $q$select * from public.admin_ops_failing_streaks(2, 'brand-34-b')$q$,
   $q$select * from ops.failing_streaks(2) where brand_id = 'brand-34-b'$q$);

-- The rows a query returns, as one sorted text, so two queries can be compared.
create function test_helpers.rows(q text) returns text language plpgsql as $$
declare v text;
begin
  execute format('select coalesce(string_agg(r::text, E''\n'' order by r::text), '''') from (%s) r', q) into v;
  return v;
end $$;
create function test_helpers.nrows(q text) returns bigint language plpgsql as $$
declare v bigint;
begin
  execute format('select count(*) from (%s) r', q) into v;
  return v;
end $$;

-- Become a persona (claims and the authenticated role), or anon, or the service role.
create function test_helpers.be(p_who text) returns void language plpgsql as $$
begin
  if p_who = 'anon' then
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute 'set local role anon';
  elsif p_who = 'service_role' then
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    execute 'set local role service_role';
  else
    perform set_config('request.jwt.claims', (select claims from test_helpers.personas where who = p_who), true);
    execute 'set local role authenticated';
  end if;
end $$;
create function test_helpers.back() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;
grant select on test_helpers.personas, test_helpers.wrappers to anon, authenticated, service_role;
grant execute on all functions in schema test_helpers to anon, authenticated, service_role;

-- ---- 1. an allowed role gets exactly the wrapped function's rows ----
do $$
declare w record; ref text; ref_b text; got text; n bigint; nb bigint; who text;
begin
  for w in select * from test_helpers.wrappers order by name loop
    ref := test_helpers.rows(w.ref);
    ref_b := test_helpers.rows(w.ref_brand);
    n := test_helpers.nrows(w.ref);
    nb := test_helpers.nrows(w.ref_brand);
    if n = 0 or nb = 0 then
      raise exception 'FAIL: the fixtures give % no rows (% all, % filtered): the test would be blind', w.name, n, nb;
    end if;
    if nb >= n and w.name <> 'admin_ops_failing_streaks' then
      raise exception 'FAIL: the brand filter of % has nothing to filter out (% of %)', w.name, nb, n;
    end if;
    who := case w.area when 'analytics' then 'read_only' else 'tech' end;
    perform test_helpers.be(who);
    got := test_helpers.rows(w.call);
    if got is distinct from ref then
      raise exception 'FAIL: % as % returned%  %, want%  %', w.name, who, E'\n', got, E'\n', ref;
    end if;
    got := test_helpers.rows(w.call_brand);
    if got is distinct from ref_b then
      raise exception 'FAIL: % filtered, as % returned%  %, want%  %', w.name, who, E'\n', got, E'\n', ref_b;
    end if;
    perform test_helpers.back();
  end loop;
  raise notice 'PASS: each wrapper returns exactly what it wraps, all rows and one brand''s (one model''s for the heat map)';
end $$;

-- The same columns, names and types, in the same order, as the wrapped function.
do $$
declare bad text;
begin
  with pairs (w, f) as (values
    ('public.admin_analytics_brand_daily(date,date,text)',             'analytics.brand_daily(date,date)'),
    ('public.admin_analytics_period_totals(date,date,text)',           'analytics.period_totals(date,date)'),
    ('public.admin_analytics_hourly_opens(date,date,text)',            'analytics.hourly_opens(date,date)'),
    ('public.admin_analytics_weekday_hour_opens(date,date,text,text)', 'analytics.weekday_hour_opens(date,date,text,text)'),
    ('public.admin_ops_uptime(date,date,text)',                        'ops.uptime_between(date,date)'),
    ('public.admin_ops_failing_streaks(integer,text)',                 'ops.failing_streaks(integer)'))
  select string_agg(w, ', ') into bad from pairs
   where pg_get_function_result(w::regprocedure) is distinct from pg_get_function_result(f::regprocedure);
  if bad is not null then raise exception 'FAIL: not the wrapped function''s columns: %', bad; end if;
  raise notice 'PASS: each wrapper returns the wrapped function''s columns, names and types';
end $$;

-- ---- 2. refusals: 42501 for every caller who may not read the area ----
do $$
declare w record; p record; st text;
begin
  for w in select * from test_helpers.wrappers order by name loop
    for p in select who from test_helpers.personas where role is null
             union all select 'anon' union all select 'service_role' loop
      perform test_helpers.be(p.who);
      st := test_helpers.state(w.call);
      perform test_helpers.back();
      if st <> '42501' then
        raise exception 'CRITICAL: % let % read (state %)', w.name, p.who, coalesce(nullif(st, ''), 'ok');
      end if;
    end loop;
  end loop;
  raise notice 'PASS: every wrapper refuses aal1, no aal, a switched-off profile, no profile, a brand user, a non-user token, no sub, empty claims, anon and the service role (42501)';
end $$;

-- Every role against A2's table: allowed exactly where its area reads.
do $$
declare w record; p record; st text; want boolean; n int := 0;
begin
  for w in select * from test_helpers.wrappers order by name loop
    for p in select * from test_helpers.personas where role is not null loop
      select x.access in ('r', 'rw') into want from app_auth.role_area_access x
       where x.role::text = p.role and x.area = w.area;
      perform test_helpers.be(p.who);
      st := test_helpers.state(w.call);
      perform test_helpers.back();
      if want and st <> '' then
        raise exception 'FAIL: % refused % (state %)', w.name, p.who, st;
      elsif not want and st <> '42501' then
        raise exception 'CRITICAL: % let % read the % area (state %)', w.name, p.who, w.area, coalesce(nullif(st, ''), 'ok');
      end if;
      n := n + 1;
    end loop;
  end loop;
  -- Typed from the owner's table, so the loop above can't agree with a wrong table.
  perform test_helpers.be('artist');
  if test_helpers.state('select * from public.admin_analytics_brand_daily(''2026-11-01'', ''2026-11-02'')') <> '42501' then
    raise exception 'CRITICAL: an artist read analytics';
  end if;
  perform test_helpers.be('hr');
  if test_helpers.state('select * from public.admin_analytics_period_totals(''2026-11-01'', ''2026-11-02'')') <> '42501' then
    raise exception 'CRITICAL: hr read analytics';
  end if;
  perform test_helpers.be('sales');
  if test_helpers.state('select * from public.admin_ops_uptime(''2026-11-01'', ''2026-11-02'')') <> '42501' then
    raise exception 'CRITICAL: sales read monitoring';
  end if;
  perform test_helpers.be('finance');
  if test_helpers.state('select * from public.admin_ops_failing_streaks(3)') <> '42501' then
    raise exception 'CRITICAL: finance read monitoring';
  end if;
  perform test_helpers.be('ops');
  if test_helpers.state('select * from public.admin_ops_failing_streaks(3)') <> '' then
    raise exception 'FAIL: ops was refused monitoring';
  end if;
  perform test_helpers.back();
  raise notice 'PASS: % role x wrapper cells agree with the role x area table (analytics: not artist or hr; system: owner, ops, tech)', n;
end $$;

-- ---- 3. argument caps: 22023, and 42501 first for a refused caller ----
do $$
declare s text; st text; n int := 0;
begin
  perform test_helpers.be('superadmin');
  foreach s in array array[
    -- dates
    $q$select * from public.admin_analytics_brand_daily(null, '2026-11-30')$q$,
    $q$select * from public.admin_analytics_brand_daily('2026-11-01', null)$q$,
    $q$select * from public.admin_analytics_brand_daily('-infinity', '2026-11-30')$q$,
    $q$select * from public.admin_analytics_brand_daily('2026-11-01', 'infinity')$q$,
    $q$select * from public.admin_analytics_brand_daily('1999-12-31', '2000-01-01')$q$,
    $q$select * from public.admin_analytics_hourly_opens('2100-12-31', '2101-01-01')$q$,
    $q$select * from public.admin_analytics_brand_daily('2026-11-30', '2026-11-01')$q$,
    -- one day over each cap: 400, 400, 93, 93, 120
    $q$select * from public.admin_analytics_brand_daily('2025-01-01', '2026-02-05')$q$,
    $q$select * from public.admin_analytics_period_totals('2025-01-01', '2026-02-05')$q$,
    $q$select * from public.admin_analytics_hourly_opens('2026-01-01', '2026-04-04')$q$,
    $q$select * from public.admin_analytics_weekday_hour_opens('2026-01-01', '2026-04-04')$q$,
    $q$select * from public.admin_ops_uptime('2026-01-01', '2026-05-01')$q$,
    -- brand and model
    $q$select * from public.admin_analytics_brand_daily('2026-11-01', '2026-11-30', 'brand-34-none')$q$,
    $q$select * from public.admin_analytics_period_totals('2026-11-01', '2026-11-30', '')$q$,
    $q$select * from public.admin_analytics_hourly_opens('2026-11-01', '2026-11-30', repeat('x', 201))$q$,
    $q$select * from public.admin_analytics_weekday_hour_opens('2026-11-01', '2026-11-30', null, 'model-34-a1')$q$,
    $q$select * from public.admin_analytics_weekday_hour_opens('2026-11-01', '2026-11-30', 'brand-34-b', 'model-34-a1')$q$,
    $q$select * from public.admin_analytics_weekday_hour_opens('2026-11-01', '2026-11-30', 'brand-34-a', 'model-34-none')$q$,
    $q$select * from public.admin_ops_uptime('2026-11-01', '2026-11-30', 'brand-34-none')$q$,
    $q$select * from public.admin_ops_failing_streaks(3, 'brand-34-none')$q$,
    $q$select * from public.admin_analytics_brand_daily('2026-11-01', '2026-11-30', 'brand-34-a'' or ''1''=''1')$q$,
    -- min_fails
    $q$select * from public.admin_ops_failing_streaks(0)$q$,
    $q$select * from public.admin_ops_failing_streaks(101)$q$,
    $q$select * from public.admin_ops_failing_streaks(-1)$q$,
    $q$select * from public.admin_ops_failing_streaks(null)$q$] loop
    st := test_helpers.state(s);
    if st <> '22023' then raise exception 'FAIL: % is not refused as a bad argument (state %)', s, coalesce(nullif(st, ''), 'ok'); end if;
    n := n + 1;
  end loop;
  -- Exactly at each cap is fine.
  foreach s in array array[
    $q$select * from public.admin_analytics_brand_daily('2025-01-01', '2026-02-04')$q$,
    $q$select * from public.admin_analytics_period_totals('2025-01-01', '2026-02-04')$q$,
    $q$select * from public.admin_analytics_hourly_opens('2026-01-01', '2026-04-03')$q$,
    $q$select * from public.admin_analytics_weekday_hour_opens('2026-01-01', '2026-04-03')$q$,
    $q$select * from public.admin_ops_uptime('2026-01-01', '2026-04-30')$q$,
    $q$select * from public.admin_ops_failing_streaks(1)$q$,
    $q$select * from public.admin_ops_failing_streaks(100)$q$,
    $q$select * from public.admin_analytics_brand_daily('2026-11-03', '2026-11-03')$q$] loop
    st := test_helpers.state(s);
    if st <> '' then raise exception 'FAIL: % is refused at its cap (state %)', s, st; end if;
  end loop;
  -- A refused caller learns nothing from the arguments: 42501 even when they are bad.
  perform test_helpers.be('hr');
  st := test_helpers.state($q$select * from public.admin_analytics_brand_daily('2026-11-30', '2026-11-01', 'brand-34-none')$q$);
  if st <> '42501' then raise exception 'CRITICAL: a refused caller got % before 42501', st; end if;
  perform test_helpers.be('anon');
  st := test_helpers.state($q$select * from public.admin_ops_failing_streaks(0)$q$);
  if st <> '42501' then raise exception 'CRITICAL: anon got % (want 42501)', coalesce(nullif(st, ''), 'ok'); end if;
  perform test_helpers.back();
  raise notice 'PASS: % bad arguments refused with 22023, each cap allowed exactly, and a refused caller gets 42501 first', n;
end $$;

-- ---- 4. the new functions: owner, SECURITY DEFINER, volatility, search_path, EXECUTE ----
do $$
declare f record; bad text := ''; line text := '';
begin
  for f in
    select p.oid::regprocedure::text as sig, pg_get_userbyid(p.proowner) as owner, p.prosecdef, p.provolatile,
           coalesce(array_to_string(p.proconfig, ','), '') as config,
           coalesce((select string_agg(r, ',' order by r) from unnest(array['anon', 'authenticated', 'service_role']) r
                      where has_function_privilege(r, p.oid, 'EXECUTE')), '') as callers,
           exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                    where a.grantee = 0 and a.privilege_type = 'EXECUTE') as public_exec,
           v.want_definer, v.want_volatile, v.want_callers
      from (values
        ('app_auth.check_read_range(date,date,integer)',                   false, 'i', ''),
        ('app_auth.check_car_filter(text,text)',                           false, 's', ''),
        ('public.admin_analytics_brand_daily(date,date,text)',             true,  's', 'authenticated'),
        ('public.admin_analytics_period_totals(date,date,text)',           true,  's', 'authenticated'),
        ('public.admin_analytics_hourly_opens(date,date,text)',            true,  's', 'authenticated'),
        ('public.admin_analytics_weekday_hour_opens(date,date,text,text)', true,  's', 'authenticated'),
        ('public.admin_ops_uptime(date,date,text)',                        true,  's', 'authenticated'),
        ('public.admin_ops_failing_streaks(integer,text)',                 true,  's', 'authenticated')
      ) v(sig, want_definer, want_volatile, want_callers)
      join pg_proc p on p.oid = v.sig::regprocedure
  loop
    if f.owner <> 'postgres' then bad := bad || f.sig || ' owner ' || f.owner || '; '; end if;
    if f.prosecdef is distinct from f.want_definer then bad := bad || f.sig || ' security definer ' || f.prosecdef || '; '; end if;
    if f.provolatile::text <> f.want_volatile then bad := bad || f.sig || ' volatility ' || f.provolatile || '; '; end if;
    if f.config <> 'search_path=""' then bad := bad || f.sig || ' config ' || f.config || '; '; end if;
    if f.callers <> f.want_callers then bad := bad || f.sig || ' EXECUTE for ' || coalesce(nullif(f.callers, ''), 'nobody') || '; '; end if;
    if f.public_exec then bad := bad || f.sig || ' EXECUTE for PUBLIC; '; end if;
    line := line || format(E'\n  %-62s owner %s, security definer %s, EXECUTE: %s', f.sig, f.owner, f.prosecdef,
                           coalesce(nullif(f.callers, ''), 'owner only'));
  end loop;
  if bad <> '' then raise exception 'CRITICAL: %', bad; end if;
  -- The adopted schemas stay closed (DB-1's assert).
  if exists (select 1 from app_auth.adopted_exposure()) then
    raise exception 'CRITICAL: the adopted schemas are exposed';
  end if;
  raise notice 'PASS: every new function as the migration says:%', line;
end $$;

-- ---- 5. another apply changes nothing ----
create table test_helpers.fp (k text primary key, v text);
create function test_helpers.fingerprint() returns text language sql stable as $$
  select md5(string_agg(x, E'\n' order by x)) from (
    select p.oid::regprocedure::text || ' ' || md5(p.prosrc) || ' ' || p.prosecdef || ' ' || p.provolatile::text
           || ' ' || coalesce(array_to_string(p.proconfig, ','), '') || ' ' || coalesce(p.proacl::text, '')
           || ' ' || pg_get_userbyid(p.proowner) || ' ' || pg_get_function_result(p.oid) as x
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts')
    union all
    select 'acl ' || c.oid::regclass || ' ' || coalesce(c.relacl::text, '') || ' ' || c.relrowsecurity
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts') and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
    union all
    select 'policy ' || polrelid::regclass || ' ' || polname
      from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts')
  ) s
$$;
insert into test_helpers.fp select 'catalogue', test_helpers.fingerprint();

\ir ../migrations/20261216120000_staff_read_wrappers.sql

do $$
begin
  if (select v from test_helpers.fp where k = 'catalogue') is distinct from test_helpers.fingerprint() then
    raise exception 'FAIL: another apply changed functions, grants or policies';
  end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing (functions, grants, policies in public, app_auth and the adopted schemas)';
end $$;

rollback;
