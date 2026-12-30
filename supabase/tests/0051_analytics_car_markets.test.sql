-- 0051_analytics_car_markets.test.sql
-- Migration 20261231120000_analytics_car_markets.sql (A19b: public.admin_analytics_cars and
-- public.admin_analytics_car_daily). Runs with either default privileges, like 0034: it reads as a Data API
-- role only through the two.
-- Proves:
--   1. each refuses with 42501: aal1, no aal, a switched-off profile, no profile, a brand user, a
--      non-user token, no sub, empty claims, anon and the service role; and each of the ten roles is
--      allowed or refused as the owner's table says (typed here, and compared with A2's table);
--   2. the cars: both sides of one sold in two markets, no deleted car or brand, nothing else about them;
--   3. the days by car: exact, one brand, one car, and adding up to analytics.brand_daily's;
--   4. the caps and bad arguments (22023), after the access check;
--   5. owners, SECURITY DEFINER, search_path, EXECUTE; no table grant; another apply changes nothing.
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
  ('00000000-0000-0000-0000-0000000051a0'), ('00000000-0000-0000-0000-0000000051a1'), ('00000000-0000-0000-0000-0000000051c0'), ('00000000-0000-0000-0000-0000000051b0'), ('00000000-0000-0000-0000-0000000051b1'), ('00000000-0000-0000-0000-0000000051b2'), ('00000000-0000-0000-0000-0000000051b3'), ('00000000-0000-0000-0000-0000000051b4'), ('00000000-0000-0000-0000-0000000051b5'), ('00000000-0000-0000-0000-0000000051b6'), ('00000000-0000-0000-0000-0000000051b7'), ('00000000-0000-0000-0000-0000000051b8'), ('00000000-0000-0000-0000-0000000051b9');
insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-0000000051f1', 'brand-51', 'Brand 51', 'draft');
insert into public.models (id, brand_id, slug, name_en, name_ar) values
  ('00000000-0000-0000-0000-0000000051f2', '00000000-0000-0000-0000-0000000051f1', 'model-51', 'Model 51', 'Model 51');
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000051a1', '00000000-0000-0000-0000-0000000051f1', 'brand_admin', null, true, 'Brand Person 51'),
  ('00000000-0000-0000-0000-0000000051c0', null, null, 'superadmin', false, 'Off Person 51'),
  ('00000000-0000-0000-0000-0000000051b0', null, null, 'superadmin', true, 'Staff superadmin 51'),
  ('00000000-0000-0000-0000-0000000051b1', null, null, 'ops', true, 'Staff ops 51'),
  ('00000000-0000-0000-0000-0000000051b2', null, null, 'sales', true, 'Staff sales 51'),
  ('00000000-0000-0000-0000-0000000051b3', null, null, 'finance', true, 'Staff finance 51'),
  ('00000000-0000-0000-0000-0000000051b4', null, null, 'artist', true, 'Staff artist 51'),
  ('00000000-0000-0000-0000-0000000051b5', null, null, 'tech', true, 'Staff tech 51'),
  ('00000000-0000-0000-0000-0000000051b6', null, null, 'advisor', true, 'Staff advisor 51'),
  ('00000000-0000-0000-0000-0000000051b7', null, null, 'marketing', true, 'Staff marketing 51'),
  ('00000000-0000-0000-0000-0000000051b8', null, null, 'hr', true, 'Staff hr 51'),
  ('00000000-0000-0000-0000-0000000051b9', null, null, 'read_only', true, 'Staff read_only 51');

create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into test_helpers.personas values
  ('no profile', '{"sub":"00000000-0000-0000-0000-0000000051a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin', '{"sub":"00000000-0000-0000-0000-0000000051c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin', '{"sub":"00000000-0000-0000-0000-0000000051b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal', '{"sub":"00000000-0000-0000-0000-0000000051b0","role":"authenticated"}', null),
  ('superadmin, anon role', '{"sub":"00000000-0000-0000-0000-0000000051b0","role":"anon","aal":"aal2"}', null),
  ('aal2, no sub', '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims', '{}', null),
  ('brand user', '{"sub":"00000000-0000-0000-0000-0000000051a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin', '{"sub":"00000000-0000-0000-0000-0000000051b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops', '{"sub":"00000000-0000-0000-0000-0000000051b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales', '{"sub":"00000000-0000-0000-0000-0000000051b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance', '{"sub":"00000000-0000-0000-0000-0000000051b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist', '{"sub":"00000000-0000-0000-0000-0000000051b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech', '{"sub":"00000000-0000-0000-0000-0000000051b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor', '{"sub":"00000000-0000-0000-0000-0000000051b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing', '{"sub":"00000000-0000-0000-0000-0000000051b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr', '{"sub":"00000000-0000-0000-0000-0000000051b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only', '{"sub":"00000000-0000-0000-0000-0000000051b9","role":"authenticated","aal":"aal2"}', 'read_only');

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

-- In a transaction that rolls back, so the days are this test's alone. Every word of a car that its
-- answer must not carry holds "secret".
delete from analytics.daily_model_stats;
insert into public.brands (id, slug, name, status, deleted_at) values
  ('00000000-0000-0000-0000-0000000051d1', 'gone-51', 'Gone 51', 'draft', now());
insert into public.brand_markets (brand_id, market_code, currency, locale, rtl, live)
  select '00000000-0000-0000-0000-0000000051f1', m, 'USD', 'en', false, false from unnest(array['QX', 'QY']) m
   where not exists (select 1 from public.brand_markets k where k.brand_id = '00000000-0000-0000-0000-0000000051f1' and k.market_code = m);
insert into public.models (id, brand_id, slug, name_en, name_ar, deleted_at) values
  ('00000000-0000-0000-0000-0000000051d2', '00000000-0000-0000-0000-0000000051f1', 'old-51', 'Old 51', 'Old 51', now()),
  ('00000000-0000-0000-0000-0000000051d3', '00000000-0000-0000-0000-0000000051d1', 'orphan-51', 'Orphan 51', 'Orphan 51', null);
insert into public.configurator_cars (brand_id, model_id, brand_key, model_key, market_code, is_main, brand_name, model_name, frames_url, document) values
  ('00000000-0000-0000-0000-0000000051f1', '00000000-0000-0000-0000-0000000051f2', 'fx51',   'one', 'QX', true,  'secret brand', 'secret model', 'https://secret-51.test', null),
  ('00000000-0000-0000-0000-0000000051f1', '00000000-0000-0000-0000-0000000051f2', 'fx51-y', 'one', 'QY', false, 'secret brand', 'secret model', 'https://secret-51.test', '{"secret":1}'),
  ('00000000-0000-0000-0000-0000000051f1', '00000000-0000-0000-0000-0000000051d2', 'fx51',   'old', null, true,  'secret brand', 'secret model', null, null),
  ('00000000-0000-0000-0000-0000000051d1', '00000000-0000-0000-0000-0000000051d3', 'fx51-g', 'orphan', null, true, 'secret brand', 'secret model', null, null);
insert into accounts.cars (brand_id, model_id, brand_name, model_name) values
  ('fx51', 'one', 'Fixture 51', 'One'), ('fx51', 'two', 'Fixture 51', 'Two'), ('fx51-y', 'one', 'Fixture 51 Y', 'One');
insert into analytics.daily_model_stats (day, brand_id, model_id, opens, sessions, seen, used) values
  ('2025-06-09', 'fx51',   'one', 999, 999, 999, 999),
  ('2025-06-10', 'fx51',   'one', 100, 90, 50, 10),
  ('2025-06-10', 'fx51',   'two', 40, 30, null, null),   -- seen and used not recorded
  ('2025-06-11', 'fx51',   'one', null, null, 0, 1),
  ('2025-06-11', 'fx51-y', 'one', 7, 6, 5, 4),
  ('2025-06-12', 'fx51',   'one', 999, 999, 999, 999);

-- ---- 1. who may call ----
do $$
declare call text; p record; st text; want boolean; n int := 0;
  allowed constant text[] := array['superadmin', 'ops', 'sales', 'finance', 'tech', 'advisor', 'marketing', 'read_only'];
begin
  foreach call in array array['select * from public.admin_analytics_cars()',
                              'select * from public.admin_analytics_car_daily(''2025-06-10'', ''2025-06-11'')'] loop
    for p in select who, role from test_helpers.personas union all values ('anon', null), ('service_role', null) loop
      want := coalesce(p.role = any (allowed), false);
      if p.role is not null and want is distinct from (select x.access in ('r', 'rw') from app_auth.role_area_access x
                                                        where x.role::text = p.role and x.area = 'analytics') then
        raise exception 'FAIL: the owner''s table for % is not the one this test types', p.role;
      end if;
      perform test_helpers.be(p.who);
      st := test_helpers.state(call);
      perform test_helpers.back();
      if want and st <> '' then raise exception 'FAIL: % refused % (state %)', call, p.who, st; end if;
      if not want and st <> '42501' then
        raise exception 'CRITICAL: % let % read (state %)', call, p.who, coalesce(nullif(st, ''), 'ok');
      end if;
      n := n + 1;
    end loop;
  end loop;
  if n <> 40 then raise exception 'FAIL: % calls tried, want 40', n; end if;
  raise notice 'PASS: % callers allowed or refused as the owner''s table says', n;
end $$;

-- ---- 2. the cars ----
do $$
declare got text;
begin
  perform test_helpers.be('finance');
  select string_agg(c::text, ' ' order by c.brand_key, c.model_key) into got from public.admin_analytics_cars() c where c.brand_key like 'fx51%';
  if got is distinct from '(fx51,one,QX,00000000-0000-0000-0000-0000000051f2,"Model 51",brand-51,"Brand 51",{QX}) '
         || '(fx51-y,one,QY,00000000-0000-0000-0000-0000000051f2,"Model 51",brand-51,"Brand 51",{QY})' then
    raise exception 'FAIL: the cars: %', got; end if;
  if exists (select 1 from public.admin_analytics_cars() c where c::text ~* 'secret') then
    raise exception 'CRITICAL: more about a car than its market and names'; end if;
  perform test_helpers.back();
  raise notice 'PASS: finance reads each side''s market, no deleted car, and nothing more';
end $$;

-- ---- 3. the days ----
do $$
declare got text; bad int; v_all jsonb;
begin
  perform test_helpers.be('finance');
  select jsonb_agg(to_jsonb(d)) into v_all from public.admin_analytics_car_daily('2025-06-09', '2025-06-12') d;
  select string_agg(concat_ws('/', d.brand_id, d.model_id, to_char(d.day, 'DD'), d.opens, d.sessions, coalesce(d.seen::text, '-'), d.used), ' ')
    into got from public.admin_analytics_car_daily('2025-06-10', '2025-06-11') d;
  if got is distinct from 'fx51/one/10/100/90/50/10 fx51/one/11/0/0/0/1 fx51/two/10/40/30/-/0 fx51-y/one/11/7/6/5/4'
     and got is distinct from 'fx51-y/one/11/7/6/5/4 fx51/one/10/100/90/50/10 fx51/one/11/0/0/0/1 fx51/two/10/40/30/-/0' then
    raise exception 'FAIL: the days: %', got; end if;  -- the two orders are the two collations' own
  if (select count(*) from public.admin_analytics_car_daily('2025-06-10', '2025-06-11', 'fx51')) <> 3
     or (select count(*) from public.admin_analytics_car_daily('2025-06-10', '2025-06-11', 'fx51', 'two')) <> 1 then
    raise exception 'FAIL: one brand or one car'; end if;
  perform test_helpers.back();
  -- The function's own answer, added up by brand, against the brands' read (which has null for no opens).
  select count(*) into bad from (
    select b.brand_id, b.day, coalesce(b.opens, 0), coalesce(b.sessions, 0), b.seen, b.used
      from analytics.brand_daily('2025-06-09', '2025-06-12') b
    except
    select d.brand_id, d.day, sum(d.opens)::bigint, sum(d.sessions)::bigint, sum(d.seen)::bigint, sum(d.used)::bigint
      from jsonb_populate_recordset(null::analytics.daily_model_stats, v_all) d group by d.brand_id, d.day) x;
  if bad <> 0 then raise exception 'FAIL: the days don''t add up to the brand''s'; end if;
  raise notice 'PASS: the days are exact, for all, one brand or one car';
end $$;

-- ---- 4. arguments ----
do $$
declare s text; st text;
begin
  perform test_helpers.be('superadmin');
  foreach s in array array['(null, ''2025-06-10'')', '(''2025-06-11'', ''2025-06-10'')', '(''2024-01-01'', ''2025-02-04'')',
                           '(''2025-06-10'', ''2025-06-10'', ''nobody-51'')', '(''2025-06-10'', ''2025-06-10'', null, ''one'')',
                           '(''2025-06-10'', ''2025-06-10'', ''fx51'', ''nothing'')'] loop
    st := test_helpers.state('select * from public.admin_analytics_car_daily' || s);
    if st <> '22023' then raise exception 'FAIL: % is not refused as a bad argument (state %)', s, coalesce(nullif(st, ''), 'ok'); end if;
  end loop;
  st := test_helpers.state('select * from public.admin_analytics_car_daily(''2024-01-01'', ''2025-02-03'')');
  if st <> '' then raise exception 'FAIL: exactly 400 days is refused (state %)', st; end if;
  perform test_helpers.be('aal1 superadmin');
  if test_helpers.state('select * from public.admin_analytics_car_daily(null, null)') <> '42501' then
    raise exception 'CRITICAL: a refused caller''s arguments were looked at first'; end if;
  perform test_helpers.back();
  raise notice 'PASS: 400 days and no more; bad arguments refused, access first';
end $$;

-- ---- 5. owners, SECURITY DEFINER, search_path, EXECUTE; the tables stay closed ----
do $$
declare bad text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into bad
    from unnest(array['public.admin_analytics_cars()', 'public.admin_analytics_car_daily(date,date,text,text)']) v(sig)
    join pg_proc p on p.oid = v.sig::regprocedure
   where pg_get_userbyid(p.proowner) <> 'postgres' or not p.prosecdef or p.provolatile <> 's'
      or coalesce(array_to_string(p.proconfig, ','), '') <> 'search_path=""'
      or not has_function_privilege('authenticated', p.oid, 'EXECUTE')
      or has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('service_role', p.oid, 'EXECUTE');
  if bad is not null then raise exception 'CRITICAL: not as the migration says: %', bad; end if;
  if has_table_privilege('authenticated', 'public.configurator_cars', 'SELECT')
     or has_table_privilege('authenticated', 'analytics.daily_model_stats', 'SELECT') or exists (select 1 from app_auth.adopted_exposure()) then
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

-- The later version gives another column, so it goes first.
drop function public.admin_analytics_cars();
\ir ../migrations/20261231120000_analytics_car_markets.sql
-- A later version replaces what this file makes, so it follows, as it does on the live project.
\ir ../migrations/20261231200000_car_markets.sql

do $$
begin
  if (select v from test_helpers.fp where k = 'catalogue') is distinct from test_helpers.fingerprint() then
    raise exception 'FAIL: another apply changed functions, grants or policies';
  end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
