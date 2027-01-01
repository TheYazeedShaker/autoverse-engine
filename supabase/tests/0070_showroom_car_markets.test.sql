-- 0070_showroom_car_markets.test.sql
-- MANDATORY isolation test for migration 20261231300000_showroom_car_markets.sql (ADR 0018). As anon, as the
-- consumer page calls it:
--   1. nothing is visible before this test adds anything: no migration makes a showroom;
--   2. a car sold in one market never shows in the brand's other market: not the car, its trims, prices, pictures
--      or technical data. A car sold in both shows in both. One with no market shows in neither;
--   3. taking a car out of a market takes it off that showroom at once, and only that one;
--   4. a deleted car, a draft car and another brand's car never show, whatever its markets say;
--   5. the first apply gives a published car that shows today, and has no market at all, the live market it
--      shows in: never a market that isn't live, a draft, or a car that has a market already;
--   6. only anon may call it; another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon;

-- ---- 1. nothing is visible yet ----
do $$
declare n int;
begin
  select count(*) into n from public.brand_markets k where public.showroom_catalog(k.subdomain) is not null;
  if n <> 0 then raise exception 'CRITICAL: % showrooms are visible with nothing but the migrations', n; end if;
  raise notice 'PASS: nothing is visible with only the migrations';
end $$;

-- ===== one brand, live in QX and QY, and not live in QZ; another brand, live in QX =====
insert into public.brands (id, slug, name, status) values
  ('70000000-0000-0000-0000-00000000000a', 'alpha-70', 'Alpha 70', 'live'),
  ('70000000-0000-0000-0000-00000000000b', 'beta-70', 'Beta 70', 'live');
insert into public.brand_markets (brand_id, market_code, currency, locale, live, subdomain) values
  ('70000000-0000-0000-0000-00000000000a', 'QX', 'QXD', 'en', true, 'alpha-70-qx'),
  ('70000000-0000-0000-0000-00000000000a', 'QY', 'QYD', 'en', true, 'alpha-70-qy'),
  ('70000000-0000-0000-0000-00000000000a', 'QZ', 'QZD', 'en', false, 'alpha-70-qz'),
  ('70000000-0000-0000-0000-00000000000b', 'QX', 'QXD', 'en', true, 'beta-70-qx');
-- Each car has a trim, a price in every market, a picture and a line of technical data, all with its own name in.
create table test_helpers.cars (n int primary key, slug text, brand text, state public.publish_state, markets text[]);
insert into test_helpers.cars values
  (1, 'only-qx', 'a', 'published', '{QX}'), (2, 'only-qy', 'a', 'published', '{QY}'), (3, 'in-both', 'a', 'published', '{QX,QY}'),
  (4, 'nowhere', 'a', 'published', '{}'), (5, 'a-draft', 'a', 'draft', '{QX,QY}'), (6, 'beta-car', 'b', 'published', '{QX}'),
  (7, 'only-qz', 'a', 'published', '{QZ}');
create function test_helpers.id(kind int, n int) returns uuid language sql immutable as $$
  select ('70000000-0000-0000-000' || kind || '-00000000000' || n)::uuid $$;
create function test_helpers.brand(b text) returns uuid language sql immutable as $$ select ('70000000-0000-0000-0000-00000000000' || b)::uuid $$;
insert into public.models (id, brand_id, slug, name_en, name_ar, publish_state, order_index)
  select test_helpers.id(1, n), test_helpers.brand(brand), slug, slug, slug, state, n from test_helpers.cars;
insert into public.car_markets (brand_id, model_id, market_code)
  select test_helpers.brand(brand), test_helpers.id(1, n), m from test_helpers.cars cross join lateral unnest(markets) m;
insert into public.trims (id, brand_id, model_id, slug, name_en, name_ar, publish_state)
  select test_helpers.id(2, n), test_helpers.brand(brand), test_helpers.id(1, n), slug || '-trim', slug || '-trim', slug || '-trim', 'published' from test_helpers.cars;
insert into public.trim_prices (brand_id, trim_id, market_code, price_amount)
  select k.brand_id, test_helpers.id(2, n), k.market_code, 100 + n from test_helpers.cars c join public.brand_markets k on k.brand_id = test_helpers.brand(c.brand);
insert into public.assets (brand_id, kind, storage_path, public_path, model_id, trim_id, view_key)
  select test_helpers.brand(brand), 'render', 'private/' || slug, 'pub/' || slug || '.png', test_helpers.id(1, n), test_helpers.id(2, n), 'side' from test_helpers.cars;
insert into public.spec_tabs (id, brand_id, model_id, key, title_en, title_ar)
  select test_helpers.id(3, n), test_helpers.brand(brand), test_helpers.id(1, n), 'tab', slug || '-tab', slug || '-tab' from test_helpers.cars;

-- What anon gets: the cars, and any car's name anywhere in the whole answer.
create function test_helpers.seen(sub text, out cars text, out named text) language plpgsql as $$
declare doc jsonb;
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
  doc := public.showroom_catalog(sub);
  reset role;
  select string_agg(m ->> 'slug', ',' order by m ->> 'slug') into cars from jsonb_array_elements(doc -> 'models') m;
  select string_agg(c.slug, ',' order by c.slug) into named from test_helpers.cars c where doc::text like '%' || c.slug || '%'
      or doc::text like '%' || test_helpers.id(1, c.n) || '%' or doc::text like '%' || test_helpers.id(2, c.n) || '%';
end $$;
create function test_helpers.want(what text, sub text, wanted text) returns void language plpgsql as $$
declare s record;
begin
  s := test_helpers.seen(sub);
  if s.cars is distinct from wanted or s.named is distinct from wanted then
    raise exception 'CRITICAL: %: % shows [%] and names [%], want [%]', what, sub, s.cars, s.named, wanted; end if;
end $$;

-- ---- 2, 4. each market shows its own cars only ----
do $$
begin
  perform test_helpers.want('each market its own', 'alpha-70-qx', 'in-both,only-qx');
  perform test_helpers.want('each market its own', 'alpha-70-qy', 'in-both,only-qy');
  perform test_helpers.want('another brand', 'beta-70-qx', 'beta-car');
  if public.showroom_catalog('alpha-70-qz') is not null then raise exception 'CRITICAL: a market that isn''t live answers'; end if;
  raise notice 'PASS: a car shows only in the markets it is sold in';
end $$;

-- ---- 3, 4. a change of market, and a deleted car ----
do $$
begin
  delete from public.car_markets where model_id = test_helpers.id(1, 3) and market_code = 'QX';
  perform test_helpers.want('taken out of one market', 'alpha-70-qx', 'only-qx');
  perform test_helpers.want('taken out of one market', 'alpha-70-qy', 'in-both,only-qy');
  update public.models set publish_state = 'draft', deleted_at = now() where id = test_helpers.id(1, 1);
  perform test_helpers.want('deleted', 'alpha-70-qx', null);
  update public.models set publish_state = 'draft', deleted_at = null where id = test_helpers.id(1, 1);
  update public.models set publish_state = 'published' where id = test_helpers.id(1, 1);
  raise notice 'PASS: a change of market or a delete shows at once';
end $$;

-- ---- 5, 6. the first apply, and another ----
create function test_helpers.markets() returns text language sql stable as $$
  select string_agg(c.slug || ' ' || k.market_code, ', ' order by c.n, k.market_code)
    from public.car_markets k join test_helpers.cars c on test_helpers.id(1, c.n) = k.model_id $$;
create function test_helpers.fingerprint() returns text language sql stable as $$
  select md5(string_agg(x, E'\n' order by x)) from (
    select p.oid::regprocedure::text || md5(p.prosrc) || p.prosecdef || p.provolatile::text || coalesce(p.proacl::text, '')
           || coalesce(array_to_string(p.proconfig, ','), '') || pg_get_userbyid(p.proowner) as x
      from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace)
    union all
    select c.oid::regclass || coalesce(c.relacl::text, '') || c.relrowsecurity from pg_class c
     where c.relnamespace in ('public'::regnamespace, 'app_auth'::regnamespace) and c.relkind in ('r', 'v')) s $$;
create table test_helpers.fp as select test_helpers.fingerprint() as f, test_helpers.markets() as m;

\ir ../migrations/20261231300000_showroom_car_markets.sql
-- A later version replaces what this file makes, so it follows, as it does on the live project.
\ir ../migrations/20261231310000_showroom_publish.sql
\ir ../migrations/20261231470000_showroom_sale_status.sql

do $$
begin
  if exists (select 1 from test_helpers.fp where f is distinct from test_helpers.fingerprint() or m is distinct from test_helpers.markets()) then
    raise exception 'FAIL: another apply changed something: %', test_helpers.markets(); end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

-- As before the first apply: the read that doesn't look at markets.
\ir ../migrations/20261231130000_catalogue_sides.sql
\ir ../migrations/20261231200000_car_markets.sql
\ir ../migrations/20261231300000_showroom_car_markets.sql
\ir ../migrations/20261231310000_showroom_publish.sql
\ir ../migrations/20261231470000_showroom_sale_status.sql
\ir ../migrations/20261231490000_car_prices_writes.sql

do $$
begin
  if test_helpers.markets() is distinct from
     'only-qx QX, only-qy QY, in-both QY, nowhere QX, nowhere QY, a-draft QX, a-draft QY, beta-car QX, only-qz QZ' then
    raise exception 'CRITICAL: the first apply gave: %', test_helpers.markets(); end if;
  if exists (select 1 from test_helpers.fp where f is distinct from test_helpers.fingerprint()) then
    raise exception 'FAIL: the functions or grants aren''t the same after a first apply'; end if;
  if has_function_privilege('authenticated', 'public.showroom_catalog(text)', 'EXECUTE')
     or has_function_privilege('service_role', 'public.showroom_catalog(text)', 'EXECUTE')
     or not has_function_privilege('anon', 'public.showroom_catalog(text)', 'EXECUTE') then
    raise exception 'CRITICAL: who may call showroom_catalog'; end if;
  raise notice 'PASS: only a published car with no market gets the live markets it shows in today';
end $$;

rollback;
