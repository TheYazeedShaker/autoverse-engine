-- 0059_car_markets.test.sql
-- Migration 20261231200000_car_markets.sql: one configurator can serve more than one market.
-- Proves:
--   1. the first run fills public.car_markets from today's configurators, the main one first, with no audit
--      rows; a later run never brings back a market somebody removed;
--   2. the trigger adds a new configurator's market, follows a changed one, keeps every market that was added
--      by hand, and never fails the write it follows;
--   3. a market can only name a configurator of the same car, in a market of its brand;
--   4. the reads: a configurator that serves two markets is one row with both, never two; a car with a
--      configurator for each market is two rows with one each; an unknown market is an empty list;
--   5. the brochures: a line for each market a car is sold in;
--   6. nobody but the database's owner reads or writes the table; changes are audited; another apply changes nothing.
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
grant execute on all functions in schema test_helpers to anon, authenticated, service_role;

-- ===== fixtures: today's configurators, before the table is there =====
insert into auth.users (id) values ('59000000-0000-0000-0000-0000000000b0');
insert into public.profiles (id, platform_role, active, display_name) values ('59000000-0000-0000-0000-0000000000b0', 'superadmin', true, 'Staff 59');
insert into public.brands (id, slug, name, status) values ('59000000-0000-0000-0000-00000000000a', 'alpha-59', 'Alpha 59', 'live');
insert into public.brand_markets (brand_id, market_code, currency, locale, live) values
  ('59000000-0000-0000-0000-00000000000a', 'QX', 'QXD', 'en-QX', false), ('59000000-0000-0000-0000-00000000000a', 'QY', 'QYD', 'en-QY', false);
insert into public.models (id, brand_id, slug, name_en, name_ar)
select ('59000000-0000-0000-0001-00000000000' || n)::uuid, '59000000-0000-0000-0000-00000000000a', 'car-' || n, 'Car ' || n, 'Car ' || n from generate_series(1, 6) n;

drop trigger configurator_cars_keep_market on public.configurator_cars;
drop table public.car_markets;

-- 1 and 2 are sold in QX and QY from one configurator; 3 has one for each; 4's market isn't known; 5 has two in one market.
insert into public.configurator_cars (id, brand_id, model_id, brand_key, model_key, market_code, is_main, brand_name, model_name)
select ('59000000-0000-0000-0002-0000000000' || v.id)::uuid, '59000000-0000-0000-0000-00000000000a', ('59000000-0000-0000-0001-00000000000' || v.n)::uuid,
       v.brand, v.model, v.market, v.main, 'Alpha 59', v.model
  from (values ('11', 1, 'alpha-59', 'shared-a', 'QX', true), ('21', 2, 'alpha-59', 'shared-b', 'QX', true),
               ('31', 3, 'alpha-59', 'own-a', 'QX', true),    ('32', 3, 'alpha-59-qy', 'own-a', 'QY', false),
               ('41', 4, 'alpha-59', 'unknown', null, true),
               ('51', 5, 'alpha-59-old', 'twice', 'QX', false), ('52', 5, 'alpha-59', 'twice', 'QX', true)) v(id, n, brand, model, market, main);

create function test_helpers.audits() returns bigint language sql stable as $$
  select count(*) from ops.audit_log where entity_type = 'public.car_markets'
$$;
create table test_helpers.audits_before as select test_helpers.audits() as n;

-- ---- 1. the first run, and a later one ----
\ir ../migrations/20261231200000_car_markets.sql
create function test_helpers.markets() returns text language sql stable as $$
  select string_agg(concat_ws(' ', right(k.model_id::text, 1), k.market_code, coalesce(right(k.configurator_car_id::text, 2), '--')), ', '
                    order by k.model_id, k.market_code)
    from public.car_markets k where k.brand_id = '59000000-0000-0000-0000-00000000000a'
$$;
do $$
begin
  if test_helpers.markets() is distinct from '1 QX 11, 2 QX 21, 3 QX 31, 3 QY 32, 5 QX 52' then
    raise exception 'FAIL: the first run: %', test_helpers.markets(); end if;
  if test_helpers.audits() <> (select n from test_helpers.audits_before) then raise exception 'FAIL: the first run wrote audit rows'; end if;
  delete from public.car_markets where configurator_car_id = '59000000-0000-0000-0002-000000000052';
end $$;
\ir ../migrations/20261231200000_car_markets.sql
do $$
begin
  if test_helpers.markets() is distinct from '1 QX 11, 2 QX 21, 3 QX 31, 3 QY 32' then
    raise exception 'FAIL: a later run brought a removed market back: %', test_helpers.markets(); end if;
  raise notice 'PASS: filled once, the main configurator first, and never again';
end $$;

-- The fact somebody adds: the same configurators serve QY too.
insert into public.car_markets (brand_id, model_id, market_code, configurator_car_id)
select c.brand_id, c.model_id, 'QY', c.id from public.configurator_cars c where c.brand_key = 'alpha-59' and c.model_key in ('shared-a', 'shared-b');

-- ---- 2. the trigger ----
do $$
declare v text;
begin
  -- A new configurator brings its market; one with none brings nothing; a market sold without one takes it.
  insert into public.car_markets (brand_id, model_id, market_code) values ('59000000-0000-0000-0000-00000000000a', '59000000-0000-0000-0001-000000000006', 'QY');
  insert into public.configurator_cars (id, brand_id, model_id, brand_key, model_key, market_code, is_main, brand_name, model_name) values
    ('59000000-0000-0000-0002-000000000061', '59000000-0000-0000-0000-00000000000a', '59000000-0000-0000-0001-000000000006', 'alpha-59', 'new', 'QX', true, 'Alpha 59', 'new'),
    ('59000000-0000-0000-0002-000000000062', '59000000-0000-0000-0000-00000000000a', '59000000-0000-0000-0001-000000000006', 'alpha-59-qy', 'new', 'QY', false, 'Alpha 59', 'new'),
    ('59000000-0000-0000-0002-000000000063', '59000000-0000-0000-0000-00000000000a', '59000000-0000-0000-0001-000000000006', 'alpha-59-old', 'new', null, false, 'Alpha 59', 'new');
  v := test_helpers.markets();
  if v is distinct from '1 QX 11, 1 QY 11, 2 QX 21, 2 QY 21, 3 QX 31, 3 QY 32, 6 QX 61, 6 QY 62' then raise exception 'FAIL: new configurators: %', v; end if;

  -- A save that doesn't change the market changes nothing, and a removed market stays removed.
  delete from public.car_markets where model_id = '59000000-0000-0000-0001-000000000006' and market_code = 'QY';
  update public.configurator_cars set market_code = market_code, brand_name = 'Alpha' where brand_key like 'alpha-59%';
  -- The market becomes known, then another, then unknown.
  update public.configurator_cars set market_code = 'QX' where model_key = 'unknown' and brand_key = 'alpha-59';
  if test_helpers.markets() not like '%4 QX 41%' then raise exception 'FAIL: a market that became known: %', test_helpers.markets(); end if;
  update public.configurator_cars set market_code = 'QY' where model_key = 'unknown' and brand_key = 'alpha-59';
  if test_helpers.markets() not like '%4 QY 41%' or test_helpers.markets() like '%4 QX%' then raise exception 'FAIL: a changed market: %', test_helpers.markets(); end if;
  update public.configurator_cars set market_code = null where model_key = 'unknown' and brand_key = 'alpha-59';
  -- What was added by hand stays, whichever market the configurator itself moves to.
  update public.car_markets set added_by = '59000000-0000-0000-0000-0000000000b0' where model_id = '59000000-0000-0000-0001-000000000002';
  update public.configurator_cars set market_code = null where model_key in ('shared-a', 'shared-b') and brand_key = 'alpha-59';
  if test_helpers.markets() not like '1 QY 11, 2 QX 21, 2 QY 21, 3 %' then raise exception 'FAIL: only the configurator''s own market may go: %', test_helpers.markets(); end if;
  update public.configurator_cars set market_code = 'QX' where model_key in ('shared-a', 'shared-b') and brand_key = 'alpha-59';
  v := test_helpers.markets();
  if v is distinct from '1 QX 11, 1 QY 11, 2 QX 21, 2 QY 21, 3 QX 31, 3 QY 32, 6 QX 61' then raise exception 'FAIL: after the changes: %', v; end if;
  raise notice 'PASS: the trigger follows the configurator and keeps what was added by hand';
end $$;

-- It never fails the write it follows, whatever goes wrong.
create function test_helpers.broken() returns trigger language plpgsql as $$ begin raise exception 'broken'; end $$;
create trigger broken_59 before insert on public.car_markets for each row execute function test_helpers.broken();
do $$
begin
  update public.configurator_cars set market_code = 'QX' where model_key = 'unknown' and brand_key = 'alpha-59';
  if (select market_code from public.configurator_cars where model_key = 'unknown' and brand_key = 'alpha-59') is distinct from 'QX' then
    raise exception 'FAIL: the save was lost'; end if;
  if test_helpers.markets() like '%4 Q%' then raise exception 'FAIL: the broken table took a row'; end if;
  raise notice 'PASS: a market that can''t be added is left out, and the save stays';
end $$;
drop trigger broken_59 on public.car_markets;

-- ---- 3. what the table refuses ----
do $$
declare st text;
begin
  st := test_helpers.state($q$insert into public.car_markets (brand_id, model_id, market_code, configurator_car_id) values
    ('59000000-0000-0000-0000-00000000000a', '59000000-0000-0000-0001-000000000004', 'QX', '59000000-0000-0000-0002-000000000011')$q$);
  if st <> '23503' then raise exception 'FAIL: another car''s configurator (%)', st; end if;
  st := test_helpers.state($q$insert into public.car_markets (brand_id, model_id, market_code) values
    ('59000000-0000-0000-0000-00000000000a', '59000000-0000-0000-0001-000000000004', 'QZ')$q$);
  if st <> '23503' then raise exception 'FAIL: a market the brand doesn''t have (%)', st; end if;
  st := test_helpers.state($q$insert into public.car_markets (brand_id, model_id, market_code) values
    ('59000000-0000-0000-0000-00000000000a', '59000000-0000-0000-0001-000000000001', 'QX')$q$);
  if st <> '23505' then raise exception 'FAIL: one market twice (%)', st; end if;
  raise notice 'PASS: only the car''s own configurators, in its brand''s markets, once each';
end $$;

-- ---- 4 and 5. the reads ----
do $$
declare got text; j jsonb;
begin
  perform set_config('request.jwt.claims', '{"sub":"59000000-0000-0000-0000-0000000000b0","role":"authenticated","aal":"aal2"}', true);
  set local role authenticated;
  select string_agg(concat_ws(' ', l.model_key, coalesce(l.market_code, '--'), l.markets::text), ', ' order by l.model_id, l.brand_key) into got
    from public.admin_catalogue_links() l where l.brand_key like 'alpha-59%' and l.model_key not in ('new', 'twice');
  if got is distinct from 'shared-a QX {QX,QY}, shared-b QX {QX,QY}, own-a QX {QX}, own-a QY {QY}, unknown QX {}' then
    raise exception 'FAIL: the links: %', got; end if;
  select string_agg(concat_ws(' ', a.model_key, coalesce(a.market_code, '--'), a.markets::text), ', ' order by a.car_id, a.brand_key) into got
    from public.admin_analytics_cars() a where a.brand_key like 'alpha-59%' and a.model_key not in ('new', 'twice');
  if got is distinct from 'shared-a QX {QX,QY}, shared-b QX {QX,QY}, own-a QX {QX}, own-a QY {QY}, unknown QX {}' then
    raise exception 'FAIL: the figures'' cars: %', got; end if;
  select x -> 'sides' into j from jsonb_array_elements(public.admin_catalogue_sides() -> 'cars') x where x ->> 'model_id' = '59000000-0000-0000-0001-000000000001';
  if jsonb_array_length(j) <> 1 or j #> '{0,markets}' is distinct from '["QX", "QY"]' then raise exception 'FAIL: a shared configurator is not one side: %', j; end if;
  j := public.admin_catalogue_sides('59000000-0000-0000-0001-000000000003') #> '{cars,0,sides}';
  if jsonb_array_length(j) <> 2 or j #> '{0,markets}' is distinct from '["QX"]' or j #> '{1,markets}' is distinct from '["QY"]' then
    raise exception 'FAIL: a configurator for each market: %', j; end if;
  j := public.admin_catalogue_sides('59000000-0000-0000-0001-000000000004') #> '{cars,0,sides}';
  if j #> '{0,markets}' is distinct from '[]' then raise exception 'FAIL: an unknown market: %', j; end if;
  raise notice 'PASS: one row for each configurator, with every market it serves';

  select string_agg(concat_ws(' ', right(b.model_id::text, 1), coalesce(b.market_code, '--'), b.brand_key, b.model_key, b.state), ', ' order by b.model_id, b.market_code) into got
    from public.admin_brochures() b where b.model_id::text like '59000000-%' and b.model_id::text !~ '[56]$';
  if got is distinct from '1 QX alpha-59 shared-a none, 1 QY alpha-59 shared-a none, 2 QX alpha-59 shared-b none, 2 QY alpha-59 shared-b none, '
       || '3 QX alpha-59 own-a none, 3 QY alpha-59-qy own-a none, 4 -- alpha-59 unknown none' then
    raise exception 'FAIL: the brochures: %', got; end if;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  raise notice 'PASS: a brochure line for each market a car is sold in';
end $$;

-- A market sold without a configurator has its own line, and a shared car's brochure counts in its market only.
insert into public.car_markets (brand_id, model_id, market_code) values ('59000000-0000-0000-0000-00000000000a', '59000000-0000-0000-0001-000000000004', 'QY');
insert into brochures.model_copy (brand_id, model_id, market, copy) values ('alpha-59', 'shared-a', 'QY', '{"name":"Shared"}');
do $$
declare got text;
begin
  perform set_config('request.jwt.claims', '{"sub":"59000000-0000-0000-0000-0000000000b0","role":"authenticated","aal":"aal2"}', true);
  set local role authenticated;
  select string_agg(concat_ws(' ', right(b.model_id::text, 1), coalesce(b.market_code, '--'), b.state), ', ' order by b.model_id, b.market_code) into got
    from public.admin_brochures() b where b.model_id in ('59000000-0000-0000-0001-000000000001', '59000000-0000-0000-0001-000000000004');
  reset role;
  perform set_config('request.jwt.claims', '', true);
  if got is distinct from '1 QX none, 1 QY in_progress, 4 QY none' then raise exception 'FAIL: the brochures by market: %', got; end if;
  raise notice 'PASS: a shared car''s brochure is in the market it was made for';
end $$;

-- ---- 6. closed, audited, and another apply changes nothing ----
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    execute format('set local role %I', r);
    if test_helpers.state('select 1 from public.car_markets') <> '42501' or test_helpers.state('delete from public.car_markets') <> '42501'
       or test_helpers.state('select app_auth.configurator_markets(gen_random_uuid())') <> '42501' then
      raise exception 'CRITICAL: % reaches the markets directly', r; end if;
    reset role;
  end loop;
  if test_helpers.audits() <= (select n from test_helpers.audits_before) then raise exception 'FAIL: a change wasn''t audited'; end if;
  raise notice 'PASS: read through the functions only, and every change is audited';
end $$;

create table test_helpers.fp (k text primary key, v text);
create function test_helpers.fingerprint() returns text language sql stable as $$
  select md5(string_agg(x, E'\n' order by x)) from (
    select p.oid::regprocedure::text || ' ' || md5(p.prosrc) || ' ' || p.prosecdef || ' ' || p.provolatile::text
           || ' ' || coalesce(array_to_string(p.proconfig, ','), '') || ' ' || coalesce(p.proacl::text, '')
           || ' ' || pg_get_userbyid(p.proowner) || ' ' || pg_get_function_result(p.oid) as x
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts', 'brochures')
    union all
    select 'acl ' || c.oid::regclass || ' ' || coalesce(c.relacl::text, '') || ' ' || c.relrowsecurity
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts', 'brochures') and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
    union all
    select 'policy ' || polrelid::regclass || ' ' || polname
      from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts', 'brochures')
  ) s
$$;
insert into test_helpers.fp values ('functions', test_helpers.fingerprint()), ('rows', test_helpers.markets());

\ir ../migrations/20261231200000_car_markets.sql

do $$
begin
  if (select v from test_helpers.fp where k = 'functions') is distinct from test_helpers.fingerprint() then
    raise exception 'FAIL: another apply changed functions, grants or policies'; end if;
  if (select v from test_helpers.fp where k = 'rows') is distinct from test_helpers.markets() then
    raise exception 'FAIL: another apply changed the markets'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
