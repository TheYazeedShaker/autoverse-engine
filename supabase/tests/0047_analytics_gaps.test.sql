-- 0047_analytics_gaps.test.sql
-- Migration 20261230120000_analytics_gaps.sql (A19b: public.admin_analytics_car_names,
-- public.admin_analytics_lead_counts and public.admin_ops_traffic). Runs with either default privileges,
-- like 0034: it reads as a Data API role only through the three.
-- Proves:
--   1. each refuses with 42501: aal1, no aal, a switched-off profile, no profile, a brand user, a
--      non-user token, no sub, empty claims, anon and the service role; and each of the ten roles is
--      allowed or refused as the owner's table says (typed here, and compared with A2's table);
--   2. the names, live or not, an empty one null;
--   3. the counts per car and kind, in UTC days, with nothing a person gave in any answer;
--   4. the traffic per hour up to two days and per day after, weighted, with what wasn't recorded null;
--   5. the caps and bad arguments (22023), after the access check;
--   6. owners, SECURITY DEFINER, search_path, EXECUTE; no table grant; another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;

create function test_helpers.state(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return '';
exception when others then
  return sqlstate;
end $$;

-- ===== fixtures =====
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000047a0'), ('00000000-0000-0000-0000-0000000047a1'), ('00000000-0000-0000-0000-0000000047c0'), ('00000000-0000-0000-0000-0000000047b0'), ('00000000-0000-0000-0000-0000000047b1'), ('00000000-0000-0000-0000-0000000047b2'), ('00000000-0000-0000-0000-0000000047b3'), ('00000000-0000-0000-0000-0000000047b4'), ('00000000-0000-0000-0000-0000000047b5'), ('00000000-0000-0000-0000-0000000047b6'), ('00000000-0000-0000-0000-0000000047b7'), ('00000000-0000-0000-0000-0000000047b8'), ('00000000-0000-0000-0000-0000000047b9');
insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-0000000047f1', 'brand-47', 'Brand 47', 'draft');
insert into public.models (id, brand_id, slug, name_en, name_ar) values
  ('00000000-0000-0000-0000-0000000047f2', '00000000-0000-0000-0000-0000000047f1', 'model-47', 'Model 47', 'Model 47');
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000047a1', '00000000-0000-0000-0000-0000000047f1', 'brand_admin', null, true, 'Brand Person 47'),
  ('00000000-0000-0000-0000-0000000047c0', null, null, 'superadmin', false, 'Off Person 47'),
  ('00000000-0000-0000-0000-0000000047b0', null, null, 'superadmin', true, 'Staff superadmin 47'),
  ('00000000-0000-0000-0000-0000000047b1', null, null, 'ops', true, 'Staff ops 47'),
  ('00000000-0000-0000-0000-0000000047b2', null, null, 'sales', true, 'Staff sales 47'),
  ('00000000-0000-0000-0000-0000000047b3', null, null, 'finance', true, 'Staff finance 47'),
  ('00000000-0000-0000-0000-0000000047b4', null, null, 'artist', true, 'Staff artist 47'),
  ('00000000-0000-0000-0000-0000000047b5', null, null, 'tech', true, 'Staff tech 47'),
  ('00000000-0000-0000-0000-0000000047b6', null, null, 'advisor', true, 'Staff advisor 47'),
  ('00000000-0000-0000-0000-0000000047b7', null, null, 'marketing', true, 'Staff marketing 47'),
  ('00000000-0000-0000-0000-0000000047b8', null, null, 'hr', true, 'Staff hr 47'),
  ('00000000-0000-0000-0000-0000000047b9', null, null, 'read_only', true, 'Staff read_only 47');

create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into test_helpers.personas values
  ('no profile', '{"sub":"00000000-0000-0000-0000-0000000047a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin', '{"sub":"00000000-0000-0000-0000-0000000047c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin', '{"sub":"00000000-0000-0000-0000-0000000047b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal', '{"sub":"00000000-0000-0000-0000-0000000047b0","role":"authenticated"}', null),
  ('superadmin, anon role', '{"sub":"00000000-0000-0000-0000-0000000047b0","role":"anon","aal":"aal2"}', null),
  ('aal2, no sub', '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims', '{}', null),
  ('brand user', '{"sub":"00000000-0000-0000-0000-0000000047a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin', '{"sub":"00000000-0000-0000-0000-0000000047b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops', '{"sub":"00000000-0000-0000-0000-0000000047b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales', '{"sub":"00000000-0000-0000-0000-0000000047b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance', '{"sub":"00000000-0000-0000-0000-0000000047b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist', '{"sub":"00000000-0000-0000-0000-0000000047b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech', '{"sub":"00000000-0000-0000-0000-0000000047b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor', '{"sub":"00000000-0000-0000-0000-0000000047b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing', '{"sub":"00000000-0000-0000-0000-0000000047b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr', '{"sub":"00000000-0000-0000-0000-0000000047b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only', '{"sub":"00000000-0000-0000-0000-0000000047b9","role":"authenticated","aal":"aal2"}', 'read_only');

create function test_helpers.be(p_who text) returns void language plpgsql as $$
begin
  if p_who in ('anon', 'service_role') then
    perform set_config('request.jwt.claims', format('{"role":"%s"}', p_who), true);
    execute format('set local role %I', p_who);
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
grant select on test_helpers.personas to anon, authenticated, service_role;
grant execute on all functions in schema test_helpers to anon, authenticated, service_role;

-- In a transaction that rolls back, so the tables are this test's alone.
delete from ops.leads;
delete from ops.traffic_hourly;
insert into accounts.cars (brand_id, model_id, brand_name, model_name, model_name_ar, configurator_url, live) values
  ('fx47-a', 'one', 'Fixture A', 'Model One', 'واحد', 'https://secret-47.test', true),
  ('fx47-a', 'two', 'Fixture A', ' ', null, null, false);
insert into ops.leads (at, brand_id, model_id, kind, name, phone, email, city, preferred_date, "trim", colour, source_host, notes)
select v.at::timestamptz, v.brand, v.model, v.kind, 'Person Fortyseven', '+201000000047', 'p@secret-47.test', 'City47', 'Date47',
       'Trim47', 'Colour47', 'host-47.test', 'Note47'
  from (values
    ('2025-06-09 23:59:59+00', 'fx47-a', 'one', 'test_drive'),     -- the day before
    ('2025-06-10 00:00:00+00', 'fx47-a', 'one', 'test_drive'),
    ('2025-06-11 23:59:59+00', 'fx47-a', 'one', 'test_drive'),
    ('2025-06-10 12:00:00+00', 'fx47-a', 'one', 'build_price'),
    ('2025-06-10 12:00:00+00', 'fx47-gone', 'old', 'test_drive'),  -- a car no longer in the list
    ('2025-06-12 00:00:00+00', 'fx47-a', 'two', 'test_drive')      -- the day after
  ) v(at, brand, model, kind);
insert into ops.traffic_hourly (hour, requests, problems, opens, median_ms, slow_ms) values
  ('2025-06-09 23:00+00', 999, 9, 9, 999, 999),
  ('2025-06-10 00:00+00', 100, 1, 10, 100, 400),
  ('2025-06-10 05:00+00', 300, 2, 20, 201, 300),
  ('2025-06-10 06:00+00', 0, 0, 0, 5000, null),       -- nobody came: its speed carries no weight
  ('2025-06-10 07:00+00', 50, 0, 5, null, null),      -- no speed: its requests don't dilute the others'
  ('2025-06-11 23:00+00', 7, 0, 1, null, null),
  ('2025-06-13 10:00+00', null, null, null, null, null),
  ('2025-06-14 00:00+00', 999, 9, 9, 999, 999);

-- ---- 1. who may call ----
do $$
declare c record; p record; st text; want boolean; n int := 0;
begin
  for c in select * from (values
    ('analytics', 'select * from public.admin_analytics_car_names()',
     array['superadmin', 'ops', 'sales', 'finance', 'tech', 'advisor', 'marketing', 'read_only']),
    ('analytics', 'select * from public.admin_analytics_lead_counts(''2025-06-10'', ''2025-06-11'')',
     array['superadmin', 'ops', 'sales', 'finance', 'tech', 'advisor', 'marketing', 'read_only']),
    ('system', 'select * from public.admin_ops_traffic(''2025-06-10'', ''2025-06-11'')',
     array['superadmin', 'ops', 'tech'])) v(area, call, allowed) loop
    for p in select who, role from test_helpers.personas union all values ('anon', null), ('service_role', null) loop
      want := coalesce(p.role = any (c.allowed), false);
      if p.role is not null and want is distinct from (select x.access in ('r', 'rw') from app_auth.role_area_access x
                                                        where x.role::text = p.role and x.area = c.area) then
        raise exception 'FAIL: the owner''s table for % and % is not the one this test types', p.role, c.area;
      end if;
      perform test_helpers.be(p.who);
      st := test_helpers.state(c.call);
      perform test_helpers.back();
      if want and st <> '' then raise exception 'FAIL: % refused % (state %)', c.call, p.who, st; end if;
      if not want and st <> '42501' then
        raise exception 'CRITICAL: % let % read (state %)', c.call, p.who, coalesce(nullif(st, ''), 'ok');
      end if;
      n := n + 1;
    end loop;
  end loop;
  if n <> 60 then raise exception 'FAIL: % calls tried, want 60', n; end if;
  raise notice 'PASS: % callers allowed or refused as the owner''s table says', n;
end $$;

-- ---- 2 and 3. names and counts ----
do $$
declare got text;
begin
  perform test_helpers.be('read_only');
  select string_agg(n::text, ' ' order by n.model_id) into got from public.admin_analytics_car_names() n where n.brand_id = 'fx47-a';
  if got is distinct from '(fx47-a,one,"Fixture A","Model One",واحد) (fx47-a,two,"Fixture A",,)' then
    raise exception 'FAIL: the names: %', got; end if;
  select string_agg(concat_ws('/', l.source, l.brand_id, l.model_id, l.kind, l.requests), ' ' order by l.brand_id, l.model_id, l.kind)
    into got from public.admin_analytics_lead_counts('2025-06-10', '2025-06-11') l;
  if got is distinct from 'legacy-configurator/fx47-a/one/build_price/1 legacy-configurator/fx47-a/one/test_drive/2 '
         || 'legacy-configurator/fx47-gone/old/test_drive/1' then raise exception 'FAIL: the counts: %', got; end if;
  select string_agg(concat_ws('/', l.brand_id, l.kind, l.requests), ' ' order by l.kind)
    into got from public.admin_analytics_lead_counts('2025-06-10', '2025-06-11', 'fx47-a') l;
  if got is distinct from 'fx47-a/build_price/1 fx47-a/test_drive/2' then raise exception 'FAIL: one brand: %', got; end if;
  if exists (select 1 from public.admin_analytics_lead_counts('2025-01-01', '2025-01-02')) then raise exception 'FAIL: an empty period'; end if;
  got := concat((select string_agg(l::text, ' ') from public.admin_analytics_lead_counts('2025-06-01', '2025-06-30') l),
                (select string_agg(n::text, ' ') from public.admin_analytics_car_names() n));
  if got ~* 'Fortyseven|0000047|@|secret|City47|Date47|Trim47|Colour47|host-47|Note47' then
    raise exception 'CRITICAL: a person''s details in an answer: %', got; end if;
  perform test_helpers.back();
  raise notice 'PASS: the names and the counts are exact, in UTC days, with nothing about who asked';
end $$;

-- ---- 4. traffic ----
do $$
declare got text; tz text;
begin
  perform test_helpers.be('tech');
  foreach tz in array array['UTC', 'Africa/Cairo'] loop   -- the answer doesn't follow the session's zone
    perform set_config('timezone', tz, true);
    select string_agg(concat_ws(',', to_char(t.at at time zone 'UTC', 'MM-DD HH24'), t.requests, t.problems, t.opens,
                      coalesce(t.median_ms::text, '-'), coalesce(t.slow_ms::text, '-')), ' ' order by t.at)
      into got from public.admin_ops_traffic('2025-06-10', '2025-06-11') t;
    if got is distinct from '06-10 00,100,1,10,100,400 06-10 05,300,2,20,201,300 06-10 06,0,0,0,5000,- 06-10 07,50,0,5,-,- 06-11 23,7,0,1,-,-' then
      raise exception 'FAIL: by hour (%): %', tz, got; end if;
    -- 10 June: (100*100 + 300*201) / 400 = 175.75. The 12th has no row; the 13th was there and empty.
    select string_agg(concat_ws(',', to_char(t.at at time zone 'UTC', 'MM-DD HH24'), coalesce(t.requests::text, '-'),
                      coalesce(t.median_ms::text, '-'), coalesce(t.slow_ms::text, '-')), ' ' order by t.at)
      into got from public.admin_ops_traffic('2025-06-10', '2025-06-13') t;
    if got is distinct from '06-10 00,450,176,400 06-11 00,7,-,- 06-13 00,-,-,-' then
      raise exception 'FAIL: by day (%): %', tz, got; end if;
  end loop;
  perform test_helpers.back();
  raise notice 'PASS: traffic by hour and by day, weighted, with what wasn''t recorded left out or null';
end $$;

-- ---- 5. arguments ----
do $$
declare s text; st text;
begin
  perform test_helpers.be('superadmin');
  foreach s in array array[
    'admin_analytics_lead_counts(null, ''2025-06-10'')', 'admin_analytics_lead_counts(''2025-06-11'', ''2025-06-10'')',
    'admin_analytics_lead_counts(''2024-01-01'', ''2025-02-04'')', 'admin_analytics_lead_counts(''-infinity'', ''2025-06-10'')',
    'admin_analytics_lead_counts(''2025-06-10'', ''2025-06-10'', ''nobody-47'')',
    'admin_analytics_lead_counts(''2025-06-10'', ''2025-06-10'', '''')',
    'admin_ops_traffic(''2025-06-10'', null)', 'admin_ops_traffic(''2025-06-11'', ''2025-06-10'')',
    'admin_ops_traffic(''2024-01-01'', ''2025-02-04'')'] loop
    st := test_helpers.state('select * from public.' || s);
    if st <> '22023' then raise exception 'FAIL: % is not refused as a bad argument (state %)', s, coalesce(nullif(st, ''), 'ok'); end if;
  end loop;
  -- Exactly 400 days.
  foreach s in array array['admin_analytics_lead_counts(''2024-01-01'', ''2025-02-03'')',
                           'admin_ops_traffic(''2024-01-01'', ''2025-02-03'')'] loop
    st := test_helpers.state('select * from public.' || s);
    if st <> '' then raise exception 'FAIL: % is refused (state %)', s, st; end if;
  end loop;
  perform test_helpers.be('aal1 superadmin');
  if test_helpers.state('select * from public.admin_analytics_lead_counts(null, null)') <> '42501'
     or test_helpers.state('select * from public.admin_ops_traffic(null, null)') <> '42501' then
    raise exception 'CRITICAL: a refused caller''s arguments were looked at first'; end if;
  perform test_helpers.back();
  raise notice 'PASS: 400 days and no more; bad arguments refused, access first';
end $$;

-- ---- 6. owners, SECURITY DEFINER, search_path, EXECUTE; the tables stay closed ----
do $$
declare bad text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into bad
    from unnest(array['public.admin_analytics_car_names()', 'public.admin_analytics_lead_counts(date,date,text)',
                      'public.admin_ops_traffic(date,date)']) v(sig)
    join pg_proc p on p.oid = v.sig::regprocedure
   where pg_get_userbyid(p.proowner) <> 'postgres' or not p.prosecdef or p.provolatile <> 's'
      or coalesce(array_to_string(p.proconfig, ','), '') <> 'search_path=""'
      or not has_function_privilege('authenticated', p.oid, 'EXECUTE')
      or has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('service_role', p.oid, 'EXECUTE');
  if bad is not null then raise exception 'CRITICAL: not as the migration says: %', bad; end if;
  if has_table_privilege('authenticated', 'ops.leads', 'SELECT') or has_table_privilege('authenticated', 'ops.traffic_hourly', 'SELECT')
     or has_table_privilege('authenticated', 'accounts.cars', 'SELECT') or exists (select 1 from app_auth.adopted_exposure()) then
    raise exception 'CRITICAL: a table is open to the signed-in role';
  end if;
  raise notice 'PASS: owners, EXECUTE and search_path as the migration says; the tables stay closed';
end $$;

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

\ir ../migrations/20261230120000_analytics_gaps.sql

do $$
begin
  if (select v from test_helpers.fp where k = 'catalogue') is distinct from test_helpers.fingerprint() then
    raise exception 'FAIL: another apply changed functions, grants or policies';
  end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
