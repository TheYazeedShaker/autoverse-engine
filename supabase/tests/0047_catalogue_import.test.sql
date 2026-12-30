-- 0047_catalogue_import.test.sql
-- The catalogue import (A11, packages/catalogue-import) against every migration, with a made-up
-- fixture. supabase/tests/fixtures/catalogue_import.sql applies the plan it makes for that fixture;
-- the package's own test fails when the file is out of date. Runs with either default privileges.
-- Proves:
--   1. the rows fit every constraint, foreign key and trigger;
--   2. nothing it adds is published or live, and the public showroom read answers exactly what it
--      answered before, for a live brand and for an imported brand that is later switched on;
--   3. anon, a signed-in user with no brand, and a user of another brand see none of it;
--   4. every key of today's data resolves to one Engine row, and a second write of it is refused.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated;

-- Rows of a table the current role can see: 0 when the grant layer refuses it.
create function test_helpers.visible(tbl text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute format('select count(*) from %s', tbl) into n;
  return n;
exception when insufficient_privilege then
  return 0;
end $$;

-- ===== a live showroom that is there before the import =====
insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-000000460001', 'already-live', 'Already Live', 'live');
insert into public.brand_markets (brand_id, market_code, currency, locale, subdomain, live) values
  ('00000000-0000-0000-0000-000000460001', 'ZZ', 'ZZD', 'en-ZZ', 'already-live', true);
insert into public.models (id, brand_id, slug, name_en, name_ar, publish_state) values
  ('00000000-0000-0000-0000-000000460002', '00000000-0000-0000-0000-000000460001', 'one', 'One', 'واحد', 'published');
insert into public.car_markets (brand_id, model_id, market_code) values
  ('00000000-0000-0000-0000-000000460001', '00000000-0000-0000-0000-000000460002', 'ZZ');
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000046a0'), ('00000000-0000-0000-0000-0000000046a1');
insert into public.profiles (id, brand_id, brand_role) values
  ('00000000-0000-0000-0000-0000000046a1', '00000000-0000-0000-0000-000000460001', 'brand_admin');

create temp table was as select public.showroom_catalog('already-live') as doc;
do $$ begin
  if (select doc from was) is null then raise exception 'FAIL: the live showroom fixture does not answer'; end if;
end $$;

-- ===== the import =====
\ir fixtures/catalogue_import.sql

-- ===== 1 and 2. fits, and is invisible to the public =====
do $$
declare v jsonb;
begin
  if (select count(*) from public.models m join public.brands b on b.id = m.brand_id where b.slug in ('lumora', 'kestrane')) <> 6 then
    raise exception 'FAIL: the fixture''s six cars were not imported';
  end if;
  if exists (select 1 from public.brands where slug in ('lumora', 'kestrane') and status <> 'draft')
     or exists (select 1 from public.models where publish_state <> 'draft' and slug <> 'one')
     or exists (select 1 from public.trims where publish_state <> 'draft')
     or exists (select 1 from public.brand_markets where live and subdomain is distinct from 'already-live') then
    raise exception 'CRITICAL: the import published something';
  end if;
  if public.showroom_catalog('already-live') is distinct from (select doc from was) then
    raise exception 'CRITICAL: the import changed a live showroom';
  end if;
  -- Even with the brand and its market switched on, no imported car shows until it is published.
  update public.brands set status = 'live' where slug = 'lumora';
  update public.brand_markets bm set live = true, subdomain = 'lumora' from public.brands b
   where b.id = bm.brand_id and b.slug = 'lumora' and bm.market_code = 'ZZ';
  v := public.showroom_catalog('lumora');
  if v is null or v -> 'models' <> '[]'::jsonb or v -> 'trims' <> '[]'::jsonb or v -> 'prices' <> '[]'::jsonb then
    raise exception 'CRITICAL: a draft car shows on the public showroom: %', v;
  end if;
  raise notice 'PASS: the import fits the schema, publishes nothing and changes no showroom';
end $$;

-- ===== 3. who can see it =====
create function test_helpers.assert_hidden(who text, own_models bigint) returns void language plpgsql as $$
declare t text;
begin
  if test_helpers.visible('public.models') > own_models then
    raise exception 'CRITICAL: % sees an imported car', who;
  end if;
  foreach t in array array['public.trims', 'public.trim_prices', 'public.option_assignments', 'public.option_prices',
                           'public.configurator_configs', 'public.legacy_ids', 'public.price_history', 'public.configurator_cars'] loop
    if test_helpers.visible(t) > 0 then
      raise exception 'CRITICAL: % sees imported rows of %', who, t;
    end if;
  end loop;
end $$;
grant execute on all functions in schema test_helpers to anon, authenticated;

set local role anon;
select test_helpers.assert_hidden('anon', 0);
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000046a0","role":"authenticated","aal":"aal1"}', true);
set local role authenticated;
select test_helpers.assert_hidden('a signed-in user with no brand', 1);
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000046a1","role":"authenticated","aal":"aal1"}', true);
set local role authenticated;
select test_helpers.assert_hidden('a user of another brand', 1);
reset role;
select set_config('request.jwt.claims', '', true);
do $$ begin raise notice 'PASS: anon, a signed-in user and another brand see no imported row'; end $$;

-- ===== 4. the crosswalk =====
do $$
declare refused boolean := false;
begin
  if (select count(*) from public.legacy_ids where system = 'nmesis' and kind = 'model') <> 6
     or (select count(*) from public.legacy_ids where system = 'nmesis' and kind = 'cdn_prefix') <> 7 then
    raise exception 'FAIL: every car needs one model key, and a frames key for each side';
  end if;
  if not exists (
    select 1 from public.legacy_ids c
      join public.option_assignments o on o.model_id = c.model_id and o.vocabulary_id = c.vocabulary_id
     where c.system = 'nmesis' and c.kind = 'colour' and c.legacy_key = 'Pearl_White') then
    raise exception 'FAIL: today''s colour id does not resolve to its option';
  end if;
  begin
    insert into public.legacy_ids (system, kind, legacy_key, brand_id, model_id)
    select system, kind, legacy_key, brand_id, model_id from public.legacy_ids where kind = 'model' limit 1;
  exception when unique_violation then refused := true;
  end;
  if not refused then raise exception 'FAIL: a second row for the same key was accepted'; end if;
  raise notice 'PASS: every key resolves to one row';
end $$;

rollback;
