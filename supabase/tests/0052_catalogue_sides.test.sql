-- 0052_catalogue_sides.test.sql
-- Migration 20261231130000_catalogue_sides.sql (A12, the second part of the database). Runs with either
-- default privileges.
-- Proves:
--   1. a price that isn't official never reaches the public: not through public.showroom_catalog, and not
--      from the table for a signed-in visitor or a brand's own people. Staff see it;
--   2. a price is official unless somebody says otherwise, and one that isn't always says where and when;
--   3. the cars: an official and an unofficial price are never one "from" price; colours are counted;
--   4. admin_catalogue_sides: who may call it; both sides, each with its own settings, the pictures of each
--      trim and the ambient light; the showroom's markets and nothing else of it; no price and no folder of
--      the settings; the refused arguments;
--   5. the import's snapshot says where a price came from;
--   6. no table is open to a browser role, and another apply changes nothing.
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
  ('00000000-0000-0000-0000-0000000052a0'), ('00000000-0000-0000-0000-0000000052a1'), ('00000000-0000-0000-0000-0000000052c0'), ('00000000-0000-0000-0000-0000000052b0'), ('00000000-0000-0000-0000-0000000052b1'), ('00000000-0000-0000-0000-0000000052b2'), ('00000000-0000-0000-0000-0000000052b3'), ('00000000-0000-0000-0000-0000000052b4'), ('00000000-0000-0000-0000-0000000052b5'), ('00000000-0000-0000-0000-0000000052b6'), ('00000000-0000-0000-0000-0000000052b7'), ('00000000-0000-0000-0000-0000000052b8'), ('00000000-0000-0000-0000-0000000052b9');
insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-0000000052f1', 'brand-52', 'Brand 52', 'draft');
insert into public.models (id, brand_id, slug, name_en, name_ar) values
  ('00000000-0000-0000-0000-0000000052f2', '00000000-0000-0000-0000-0000000052f1', 'model-52', 'Model 52', 'Model 52');
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000052a1', '00000000-0000-0000-0000-0000000052f1', 'brand_admin', null, true, 'Brand Person 52'),
  ('00000000-0000-0000-0000-0000000052c0', null, null, 'superadmin', false, 'Off Person 52'),
  ('00000000-0000-0000-0000-0000000052b0', null, null, 'superadmin', true, 'Staff superadmin 52'),
  ('00000000-0000-0000-0000-0000000052b1', null, null, 'ops', true, 'Staff ops 52'),
  ('00000000-0000-0000-0000-0000000052b2', null, null, 'sales', true, 'Staff sales 52'),
  ('00000000-0000-0000-0000-0000000052b3', null, null, 'finance', true, 'Staff finance 52'),
  ('00000000-0000-0000-0000-0000000052b4', null, null, 'artist', true, 'Staff artist 52'),
  ('00000000-0000-0000-0000-0000000052b5', null, null, 'tech', true, 'Staff tech 52'),
  ('00000000-0000-0000-0000-0000000052b6', null, null, 'advisor', true, 'Staff advisor 52'),
  ('00000000-0000-0000-0000-0000000052b7', null, null, 'marketing', true, 'Staff marketing 52'),
  ('00000000-0000-0000-0000-0000000052b8', null, null, 'hr', true, 'Staff hr 52'),
  ('00000000-0000-0000-0000-0000000052b9', null, null, 'read_only', true, 'Staff read_only 52');

create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into test_helpers.personas values
  ('no profile', '{"sub":"00000000-0000-0000-0000-0000000052a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin', '{"sub":"00000000-0000-0000-0000-0000000052c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin', '{"sub":"00000000-0000-0000-0000-0000000052b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal', '{"sub":"00000000-0000-0000-0000-0000000052b0","role":"authenticated"}', null),
  ('superadmin, anon role', '{"sub":"00000000-0000-0000-0000-0000000052b0","role":"anon","aal":"aal2"}', null),
  ('aal2, no sub', '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims', '{}', null),
  ('brand user', '{"sub":"00000000-0000-0000-0000-0000000052a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin', '{"sub":"00000000-0000-0000-0000-0000000052b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops', '{"sub":"00000000-0000-0000-0000-0000000052b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales', '{"sub":"00000000-0000-0000-0000-0000000052b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance', '{"sub":"00000000-0000-0000-0000-0000000052b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist', '{"sub":"00000000-0000-0000-0000-0000000052b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech', '{"sub":"00000000-0000-0000-0000-0000000052b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor', '{"sub":"00000000-0000-0000-0000-0000000052b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing', '{"sub":"00000000-0000-0000-0000-0000000052b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr', '{"sub":"00000000-0000-0000-0000-0000000052b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only', '{"sub":"00000000-0000-0000-0000-0000000052b9","role":"authenticated","aal":"aal2"}', 'read_only');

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

create function test_helpers.answer(who text, call text) returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform test_helpers.be(who);
  execute call into j;
  perform test_helpers.back();
  return j;
end $$;

-- ===== fixtures =====
insert into public.brands (id, slug, name, status) values
  ('52000000-0000-0000-0000-00000000000a', 'alpha-52', 'Alpha 52', 'live');
insert into public.brand_markets (brand_id, market_code, currency, locale, live, subdomain) values
  ('52000000-0000-0000-0000-00000000000a', 'QX', 'QXD', 'en-QX', true, 'alpha-52'), ('52000000-0000-0000-0000-00000000000a', 'QY', 'QYD', 'en-QY', true, 'alpha-52-qy');
insert into public.models (id, brand_id, slug, name_en, name_ar, publish_state, deleted_at) values
  ('52000000-0000-0000-0001-000000000001', '52000000-0000-0000-0000-00000000000a', 'both', 'Both', 'كلاهما', 'published', null),
  ('52000000-0000-0000-0001-000000000002', '52000000-0000-0000-0000-00000000000a', 'one', 'One', 'واحد', 'draft', null),
  ('52000000-0000-0000-0001-000000000003', '52000000-0000-0000-0000-00000000000a', 'gone', 'Gone', 'محذوفة', 'draft', now());
insert into public.trims (id, brand_id, model_id, slug, name_en, name_ar, publish_state) values
  ('52000000-0000-0000-0002-000000000001', '52000000-0000-0000-0000-00000000000a', '52000000-0000-0000-0001-000000000001', 'base', 'Base', 'أساسية', 'published'),
  ('52000000-0000-0000-0002-000000000002', '52000000-0000-0000-0000-00000000000a', '52000000-0000-0000-0001-000000000001', 'top', 'Top', 'أعلى', 'published');
-- The unofficial one is the lower: a "from" price that mixed the two would show it.
insert into public.trim_prices (brand_id, trim_id, market_code, price_amount) values
  ('52000000-0000-0000-0000-00000000000a', '52000000-0000-0000-0002-000000000001', 'QX', 5200);
insert into public.trim_prices (brand_id, trim_id, market_code, price_amount, is_official, source_url, seen_on) values
  ('52000000-0000-0000-0000-00000000000a', '52000000-0000-0000-0002-000000000002', 'QX', 5199, false, 'https://dealer.example.test/top', '2026-12-29'),
  ('52000000-0000-0000-0000-00000000000a', '52000000-0000-0000-0002-000000000001', 'QY', 5198, false, 'https://dealer.example.test/base', '2026-12-29');
insert into public.vocabulary_registry (id, kind, display_en, display_ar) values ('ext-white-52', 'exterior_color', 'White', 'أبيض');
insert into public.option_assignments (brand_id, model_id, kind, vocabulary_id) values
  ('52000000-0000-0000-0000-00000000000a', '52000000-0000-0000-0001-000000000001', 'exterior_color', 'ext-white-52');
insert into public.configurator_configs (brand_id, model_id, version, document) values
  ('52000000-0000-0000-0000-00000000000a', '52000000-0000-0000-0001-000000000001', 1, '{"ui":{"dragSensitivity":1}}'),
  ('52000000-0000-0000-0000-00000000000a', '52000000-0000-0000-0001-000000000001', 2,
   '{"ui":{"dragSensitivity":8},"paths":{"frames":"secret-folder"},"grades":[{"id":"base","label":"Base","totalFrames":81,"price":"999,999"},{"id":"top","totalFrames":92}],"interiors":[{"id":"ambient_light","sequenceType":"spherical"}]}');
insert into public.configurator_cars (brand_id, model_id, brand_key, model_key, market_code, is_main, brand_name, model_name, frames_url, document) values
  ('52000000-0000-0000-0000-00000000000a', '52000000-0000-0000-0001-000000000001', 'alpha-52', 'both-1', 'QX', true, 'Alpha 52', 'Both', 'https://f.example.test/a/', null),
  ('52000000-0000-0000-0000-00000000000a', '52000000-0000-0000-0001-000000000001', 'alpha-52-qy', 'both-1', 'QY', false, 'Alpha 52 qy', 'Both_1', 'https://f.example.test/b/',
   '{"ui":{"dragSensitivity":21},"grades":"odd","interiors":[{"id":"ambient_light"}]}'),
  ('52000000-0000-0000-0000-00000000000a', '52000000-0000-0000-0001-000000000002', 'alpha-52', 'one-1', 'QX', true, 'Alpha 52', 'One', null, null),
  ('52000000-0000-0000-0000-00000000000a', '52000000-0000-0000-0001-000000000003', 'alpha-52', 'gone-1', 'QX', true, 'Alpha 52', 'Gone', null, null);

-- ---- 1. never to the public ----
do $$
declare doc jsonb; n int;
begin
  perform test_helpers.be('anon');
  doc := public.showroom_catalog('alpha-52');
  if doc -> 'prices' is distinct from '[{"trim_id": "52000000-0000-0000-0002-000000000001", "on_request": false, "price_amount": 5200.00}]' then
    raise exception 'CRITICAL: the public showroom''s prices: %', doc -> 'prices'; end if;
  if (public.showroom_catalog('alpha-52-qy') -> 'prices') is distinct from '[]' then raise exception 'CRITICAL: a market with only an unofficial price shows it'; end if;
  if doc::text ~ 'dealer|is_official|source_url|seen_on' then raise exception 'CRITICAL: the public sees where a price came from'; end if;
  perform test_helpers.back();
  -- The table itself: a visitor who signed in, and the brand's own people. The live project may not even
  -- let them read the table; the policy has to hold where it does, as in CI's other mode.
  grant select on public.trim_prices, public.trims, public.models, public.brand_markets to authenticated;
  update public.profiles set brand_id = '52000000-0000-0000-0000-00000000000a' where id = '00000000-0000-0000-0000-0000000052a1';
  perform test_helpers.be('no profile');
  select count(*) into n from public.trim_prices where not is_official;
  if n <> 0 then raise exception 'CRITICAL: a signed-in visitor sees % unofficial prices', n; end if;
  select count(*) into n from public.trim_prices where brand_id = '52000000-0000-0000-0000-00000000000a';
  if n <> 1 then raise exception 'FAIL: a signed-in visitor sees % official prices, not 1', n; end if;
  perform test_helpers.back();
  perform test_helpers.be('brand user');
  select count(*) into n from public.trim_prices where not is_official;
  if n <> 0 then raise exception 'CRITICAL: a brand sees % unofficial prices', n; end if;
  select count(*) into n from public.trim_prices;
  if n <> 1 then raise exception 'FAIL: a brand sees % of its official prices, not 1', n; end if;
  perform test_helpers.back();
  perform test_helpers.be('ops');
  select count(*) into n from public.trim_prices where brand_id = '52000000-0000-0000-0000-00000000000a';
  perform test_helpers.back();
  if n <> 3 then raise exception 'FAIL: staff see % prices, not 3', n; end if;
  raise notice 'PASS: a price that isn''t official is for staff only';
end $$;

-- ---- 2. the rule on the table ----
do $$
declare bad record;
begin
  if exists (select 1 from public.trim_prices where price_amount = 5200 and (not is_official or source_url is not null or seen_on is not null)) then
    raise exception 'FAIL: a price is not official by default'; end if;
  for bad in select * from (values
      ('is_official = false'), ($q$is_official = false, source_url = 'https://x.test'$q$), ($q$is_official = false, seen_on = '2026-12-29'$q$),
      ($q$source_url = 'http://x.test'$q$), ($q$source_url = 'javascript:alert(1)'$q$), ($q$source_url = 'https://x.test/"><b'$q$)) v(set_) loop
    if test_helpers.state(format('update public.trim_prices set %s where price_amount = 5200', bad.set_)) <> '23514' then
      raise exception 'FAIL: the table took %', bad.set_; end if;
  end loop;
  raise notice 'PASS: official by default; one that isn''t says where and when';
end $$;

-- ---- 3. the cars, and one car ----
do $$
declare c jsonb;
begin
  select x into c from jsonb_array_elements(test_helpers.answer('sales', 'select public.admin_catalogue_cars()') -> 'cars') x where x ->> 'slug' = 'both';
  if c -> 'prices_from' is distinct from '[{"amount": 5200.00, "currency": "QXD", "is_official": true, "market_code": "QX"}, {"amount": 5199.00, "currency": "QXD", "is_official": false, "market_code": "QX"}, {"amount": 5198.00, "currency": "QYD", "is_official": false, "market_code": "QY"}]' then
    raise exception 'CRITICAL: the two kinds of price are mixed, or unmarked: %', c -> 'prices_from'; end if;
  if c ->> 'colours' is distinct from '1' or c ->> 'interiors' is distinct from '0' then raise exception 'FAIL: the counts: %', c; end if;
  c := test_helpers.answer('sales', $q$select public.admin_catalogue_car('52000000-0000-0000-0001-000000000001')$q$);
  if (select count(*) from jsonb_array_elements(c -> 'trims') t, jsonb_array_elements(t -> 'prices') p
       where p ? 'is_official' and (p ->> 'is_official')::boolean = (p ->> 'source_url' is null) and (p ->> 'source_url' is null) = (p ->> 'seen_on' is null)) <> 3 then
    raise exception 'FAIL: one car''s prices don''t say where they came from: %', c -> 'trims'; end if;
  raise notice 'PASS: official and unofficial prices are apart, and marked';
end $$;

-- ---- 4. the sides ----
do $$
declare p record; st text; want boolean; j jsonb; c jsonb; one text := $q$select public.admin_catalogue_sides('52000000-0000-0000-0001-000000000001')$q$;
begin
  for p in select who, role from test_helpers.personas union all values ('anon', null), ('service_role', null) loop
    want := coalesce(p.role in ('superadmin', 'ops', 'sales', 'artist', 'tech', 'advisor', 'marketing', 'read_only'), false);
    perform test_helpers.be(p.who);
    st := test_helpers.state(one);
    perform test_helpers.back();
    if want <> (st = '') or (not want and st <> '42501') then raise exception 'CRITICAL: % and the sides (state %)', p.who, coalesce(nullif(st, ''), 'ok'); end if;
  end loop;

  j := test_helpers.answer('read_only', 'select public.admin_catalogue_sides()');
  if (select string_agg(x ->> 'model_id', ',') from jsonb_array_elements(j -> 'cars') x where x ->> 'model_id' like '52%')
     is distinct from '52000000-0000-0000-0001-000000000001,52000000-0000-0000-0001-000000000002' then
    raise exception 'FAIL: the cars of the list: %', j; end if;
  if j::text ~ 'settings' then raise exception 'FAIL: the list carries every car''s settings'; end if;
  select x into c from jsonb_array_elements(j -> 'cars') x where x ->> 'model_id' = '52000000-0000-0000-0001-000000000001';
  if c -> 'sides' is distinct from '[{"is_main": true, "markets": ["QX"], "brand_key": "alpha-52", "model_key": "both-1", "frames_url": "https://f.example.test/a/", "market_code": "QX"}, {"is_main": false, "markets": ["QY"], "brand_key": "alpha-52-qy", "model_key": "both-1", "frames_url": "https://f.example.test/b/", "market_code": "QY"}]' then
    raise exception 'FAIL: the two sides: %', c; end if;
  if to_regclass('catalog.models') is null and c -> 'showroom' is distinct from 'null' then raise exception 'FAIL: a showroom that isn''t there'; end if;

  c := test_helpers.answer('read_only', one) #> '{cars,0}';
  if c #> '{sides,0,settings,document}' is distinct from '{"ui": {"dragSensitivity": 8}}' or c #> '{sides,1,settings,document}' is distinct from '{"ui": {"dragSensitivity": 21}}'
     or c #> '{sides,0,settings,turns}' is distinct from '[{"trim": "Base", "pictures": 81}, {"trim": "top", "pictures": 92}]'
     or c #>> '{sides,0,settings,ambient}' is distinct from 'spherical'
     or c #> '{sides,1,settings,turns}' is distinct from '[]' or c #>> '{sides,1,settings,ambient}' is distinct from 'frames' then
    raise exception 'FAIL: each side''s own settings: %', c; end if;
  if c::text ~ '999,999|secret' then raise exception 'CRITICAL: a hidden price or a folder of the settings is in the answer'; end if;
  if (test_helpers.answer('ops', $q$select public.admin_catalogue_sides('52000000-0000-0000-0001-000000000002')$q$) #> '{cars,0,sides,0,settings}') is distinct from 'null' then
    raise exception 'FAIL: a side without settings'; end if;

  for p in select * from (values ('gen_random_uuid()'), ($q$'52000000-0000-0000-0001-000000000003'$q$)) v(arg) loop
    perform test_helpers.be('ops');
    st := test_helpers.state(format('select public.admin_catalogue_sides(%s)', p.arg));
    perform test_helpers.back();
    if st <> 'PT404' then raise exception 'FAIL: % gave %', p.arg, st; end if;
    perform test_helpers.be('hr');
    st := test_helpers.state(format('select public.admin_catalogue_sides(%s)', p.arg));
    perform test_helpers.back();
    if st <> '42501' then raise exception 'CRITICAL: the argument is checked before the caller (%)', st; end if;
  end loop;
  raise notice 'PASS: both sides, each with its own settings, for the roles that read the catalogue';
end $$;

-- The showroom's schema isn't in this repository: a made-up one, only when there is none.
do $$
declare c jsonb;
begin
  if to_regclass('catalog.models') is not null then raise notice 'SKIP: this database has a showroom'; return; end if;
  create schema catalog;
  create table catalog.models (id text, brand text, status text);
  create table catalog.prices (model_id text, market_code text, amount numeric);
  create table catalog.stock (model_id text, market_code text);
  insert into catalog.models values ('both-long', 'alpha-52', 'on_sale'), ('one-1', 'alpha-52', 'hidden');
  insert into catalog.prices values ('both-long', 'QY', 424242), ('one-1', 'QX', 1);
  insert into catalog.stock values ('both-long', 'QY');
  insert into brochures.model_ids (admin_model_id, brand_id, brochure_model_id, brochure_brand_id, catalog_model_id) values
    ('both-1', 'alpha-52', 'both-long', 'alpha-52-qy', 'both-long');
  c := test_helpers.answer('sales', 'select public.admin_catalogue_sides()') -> 'cars';
  if (select x -> 'showroom' from jsonb_array_elements(c) x where x ->> 'model_id' = '52000000-0000-0000-0001-000000000001') is distinct from '["QY"]'
     or (select x -> 'showroom' from jsonb_array_elements(c) x where x ->> 'model_id' = '52000000-0000-0000-0001-000000000002') is distinct from '[]' then
    raise exception 'FAIL: which markets'' showroom has the car: %', c; end if;
  if c::text ~ '424242' then raise exception 'CRITICAL: a figure of the showroom''s display data is in the answer'; end if;
  drop schema catalog cascade;
  raise notice 'PASS: the showroom: yes or no, and where, and nothing else of it';
end $$;

-- ---- 5. the import's snapshot ----
do $$
begin
  if not exists (select 1 from jsonb_array_elements(app_auth.catalogue_snapshot() -> 'trimPrices') p
                  where p ->> 'source_url' = 'https://dealer.example.test/top' and p ->> 'is_official' = 'false') then
    raise exception 'FAIL: the import can''t tell where a price came from'; end if;
  raise notice 'PASS: the import''s snapshot says where a price came from';
end $$;

-- ---- 6. closed, and another apply ----
do $$
begin
  if exists (select 1 from app_auth.browser_table_dml()) then raise exception 'CRITICAL: a table is open to a browser role'; end if;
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
    select 'policy ' || polrelid::regclass || ' ' || polname || ' ' || polpermissive || ' ' || coalesce(pg_get_expr(polqual, polrelid), '')
      from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts')
  ) s
$$;
insert into test_helpers.fp select 'sides', test_helpers.fingerprint();

\ir ../migrations/20261231130000_catalogue_sides.sql
-- A later version replaces what this file makes, so it follows, as it does on the live project.
\ir ../migrations/20261231200000_car_markets.sql
\ir ../migrations/20261231300000_showroom_car_markets.sql
\ir ../migrations/20261231310000_showroom_publish.sql
\ir ../migrations/20261231470000_showroom_sale_status.sql
\ir ../migrations/20261231490000_car_prices_writes.sql

do $$
begin
  if (select v from test_helpers.fp where k = 'sides') is distinct from test_helpers.fingerprint() then
    raise exception 'FAIL: another apply changed functions, grants or policies';
  end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
