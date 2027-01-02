-- 0050_catalogue_import_runs.test.sql
-- Migration 20261231110000_catalogue_import.sql (A11, the one-button import, part 1). Runs with either
-- default privileges, like 0049.
-- Proves:
--   1. who may call: the owner's three only a superadmin at aal2, with 42501 for the other nine roles,
--      aal1, no aal, a switched-off profile, no profile, a brand user, a non-user token, anon and the
--      service role; the worker's two only the service role;
--   2. the two tables are closed, and the helpers nobody can call;
--   3. a check: one at a time, one job, a job that ended without an answer, a second store changes nothing;
--   4. an approval writes exactly the stored plan, as drafts, whatever the plan says; one car in two
--      markets keeps both sides; approving again changes nothing; it is in the change log;
--   5. refused, with nothing written: another plan's name, a replaced check, cars that changed since,
--      a table it never writes, a change to a published or deleted car, a row that isn't there;
--   6. one brand with two identities in today's configurator: a car's links carry each side's own names,
--      for the roles that read the catalogue only; and the public showroom answers as before;
--   7. the snapshot reads the showroom's tables when they are there, and never a booking or a frame key;
--   8. another apply changes nothing.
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
  ('00000000-0000-0000-0000-0000000050a0'), ('00000000-0000-0000-0000-0000000050a1'), ('00000000-0000-0000-0000-0000000050c0'), ('00000000-0000-0000-0000-0000000050b0'), ('00000000-0000-0000-0000-0000000050b1'), ('00000000-0000-0000-0000-0000000050b2'), ('00000000-0000-0000-0000-0000000050b3'), ('00000000-0000-0000-0000-0000000050b4'), ('00000000-0000-0000-0000-0000000050b5'), ('00000000-0000-0000-0000-0000000050b6'), ('00000000-0000-0000-0000-0000000050b7'), ('00000000-0000-0000-0000-0000000050b8'), ('00000000-0000-0000-0000-0000000050b9');
insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-0000000050f1', 'brand-50', 'Brand 50', 'draft');
insert into public.models (id, brand_id, slug, name_en, name_ar) values
  ('00000000-0000-0000-0000-0000000050f2', '00000000-0000-0000-0000-0000000050f1', 'model-50', 'Model 50', 'Model 50');
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000050a1', '00000000-0000-0000-0000-0000000050f1', 'brand_admin', null, true, 'Brand Person 50'),
  ('00000000-0000-0000-0000-0000000050c0', null, null, 'superadmin', false, 'Off Person 50'),
  ('00000000-0000-0000-0000-0000000050b0', null, null, 'superadmin', true, 'Staff superadmin 50'),
  ('00000000-0000-0000-0000-0000000050b1', null, null, 'ops', true, 'Staff ops 50'),
  ('00000000-0000-0000-0000-0000000050b2', null, null, 'sales', true, 'Staff sales 50'),
  ('00000000-0000-0000-0000-0000000050b3', null, null, 'finance', true, 'Staff finance 50'),
  ('00000000-0000-0000-0000-0000000050b4', null, null, 'artist', true, 'Staff artist 50'),
  ('00000000-0000-0000-0000-0000000050b5', null, null, 'tech', true, 'Staff tech 50'),
  ('00000000-0000-0000-0000-0000000050b6', null, null, 'advisor', true, 'Staff advisor 50'),
  ('00000000-0000-0000-0000-0000000050b7', null, null, 'marketing', true, 'Staff marketing 50'),
  ('00000000-0000-0000-0000-0000000050b8', null, null, 'hr', true, 'Staff hr 50'),
  ('00000000-0000-0000-0000-0000000050b9', null, null, 'read_only', true, 'Staff read_only 50');

create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into test_helpers.personas values
  ('no profile', '{"sub":"00000000-0000-0000-0000-0000000050a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin', '{"sub":"00000000-0000-0000-0000-0000000050c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin', '{"sub":"00000000-0000-0000-0000-0000000050b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal', '{"sub":"00000000-0000-0000-0000-0000000050b0","role":"authenticated"}', null),
  ('superadmin, anon role', '{"sub":"00000000-0000-0000-0000-0000000050b0","role":"anon","aal":"aal2"}', null),
  ('aal2, no sub', '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims', '{}', null),
  ('brand user', '{"sub":"00000000-0000-0000-0000-0000000050a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin', '{"sub":"00000000-0000-0000-0000-0000000050b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops', '{"sub":"00000000-0000-0000-0000-0000000050b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales', '{"sub":"00000000-0000-0000-0000-0000000050b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance', '{"sub":"00000000-0000-0000-0000-0000000050b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist', '{"sub":"00000000-0000-0000-0000-0000000050b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech', '{"sub":"00000000-0000-0000-0000-0000000050b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor', '{"sub":"00000000-0000-0000-0000-0000000050b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing', '{"sub":"00000000-0000-0000-0000-0000000050b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr', '{"sub":"00000000-0000-0000-0000-0000000050b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only', '{"sub":"00000000-0000-0000-0000-0000000050b9","role":"authenticated","aal":"aal2"}', 'read_only');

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
create function test_helpers.refused(who text, call text) returns text language plpgsql as $$
declare st text;
begin
  perform test_helpers.be(who);
  st := test_helpers.state(call);
  perform test_helpers.back();
  return st;
end $$;
-- Every row the import may touch, and what the public sees.
create function test_helpers.cars_now() returns text language plpgsql as $$
declare t text; h text; everything text := '';
begin
  foreach t in array array['public.brands', 'public.brand_markets', 'public.models', 'public.trims', 'public.trim_prices', 'public.vocabulary_registry',
    'public.option_assignments', 'public.option_prices', 'public.configurator_configs', 'public.configurator_cars', 'public.legacy_ids'] loop
    execute format('select md5(string_agg(x::text, chr(10) order by x::text)) from %s x', t) into h;
    everything := everything || t || '=' || coalesce(h, 'empty') || chr(10);
  end loop;
  return everything;
end $$;
grant execute on all functions in schema test_helpers to anon, authenticated, service_role;

-- A live showroom that is there before.
insert into public.brands (id, slug, name, status) values ('50000000-0000-0000-0000-00000000000a', 'live-50', 'Live 50', 'live');
insert into public.brand_markets (brand_id, market_code, currency, locale, live, subdomain) values ('50000000-0000-0000-0000-00000000000a', 'QX', 'QXD', 'en-QX', true, 'live-50');
insert into public.models (id, brand_id, slug, name_en, name_ar, publish_state) values
  ('50000000-0000-0000-0001-00000000000a', '50000000-0000-0000-0000-00000000000a', 'seen', 'Seen', 'Seen', 'published'),
  ('50000000-0000-0000-0001-00000000000b', '50000000-0000-0000-0000-00000000000a', 'draft', 'Draft', 'Draft', 'draft');
insert into public.trims (id, brand_id, model_id, slug, name_en, name_ar, publish_state) values
  ('50000000-0000-0000-0002-00000000000a', '50000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0001-00000000000a', 'one', 'One', 'One', 'published');
insert into public.car_markets (brand_id, model_id, market_code)
  select m.brand_id, m.id, 'QX' from public.models m where m.brand_id = '50000000-0000-0000-0000-00000000000a';
create table test_helpers.public_ as select public.showroom_catalog('live-50') as v;

-- One brand, one car sold in two markets. The plan lies: it says live and published.
create table test_helpers.plans (name text primary key, plan jsonb);
insert into test_helpers.plans values ('aaaaaaaaaaaa', '{"inserts": {
  "brands": [{"id": "50000000-0000-0000-0000-000000000001", "slug": "two-50", "name": "Two 50", "status": "live"}],
  "brand_markets": [
    {"id": "50000000-0000-0000-0009-000000000001", "brand_id": "50000000-0000-0000-0000-000000000001", "market_code": "QX", "currency": "QXD", "locale": "en-QX", "rtl": false, "live": true},
    {"id": "50000000-0000-0000-0009-000000000002", "brand_id": "50000000-0000-0000-0000-000000000001", "market_code": "QY", "currency": "QYD", "locale": "en-QY", "rtl": false, "live": true}],
  "models": [{"id": "50000000-0000-0000-0001-000000000001", "brand_id": "50000000-0000-0000-0000-000000000001", "slug": "car", "name_en": "Car", "name_ar": "سيارة", "order_index": 0, "sale_status": "on_sale", "publish_state": "published"}],
  "trims": [{"id": "50000000-0000-0000-0002-000000000001", "brand_id": "50000000-0000-0000-0000-000000000001", "model_id": "50000000-0000-0000-0001-000000000001", "slug": "base", "name_en": "Base", "name_ar": "Base", "order_index": 0, "publish_state": "published"}],
  "vocabulary_registry": [{"id": "ext-white-50", "kind": "exterior_color", "display_en": "White", "display_ar": "أبيض"}],
  "option_assignments": [{"id": "50000000-0000-0000-0003-000000000001", "brand_id": "50000000-0000-0000-0000-000000000001", "model_id": "50000000-0000-0000-0001-000000000001", "kind": "exterior_color", "vocabulary_id": "ext-white-50", "display_en": "White", "display_ar": "أبيض", "swatch_hex": "#FFFFFF", "all_trims": true, "trim_ids": null, "order_index": 0, "selectable": true}],
  "trim_prices": [
    {"id": "50000000-0000-0000-0004-000000000001", "brand_id": "50000000-0000-0000-0000-000000000001", "trim_id": "50000000-0000-0000-0002-000000000001", "market_code": "QX", "price_amount": 100, "on_request": false},
    {"id": "50000000-0000-0000-0004-000000000002", "brand_id": "50000000-0000-0000-0000-000000000001", "trim_id": "50000000-0000-0000-0002-000000000001", "market_code": "QY", "price_amount": 7, "on_request": false}],
  "configurator_configs": [{"id": "50000000-0000-0000-0005-000000000001", "brand_id": "50000000-0000-0000-0000-000000000001", "model_id": "50000000-0000-0000-0001-000000000001", "version": 1, "document": {"side": "one"}}],
  "configurator_cars": [
    {"id": "50000000-0000-0000-0006-000000000001", "brand_id": "50000000-0000-0000-0000-000000000001", "model_id": "50000000-0000-0000-0001-000000000001", "brand_key": "two", "model_key": "car", "market_code": "QX", "is_main": true, "brand_name": "Two", "model_name": "Car", "document": null},
    {"id": "50000000-0000-0000-0006-000000000002", "brand_id": "50000000-0000-0000-0000-000000000001", "model_id": "50000000-0000-0000-0001-000000000001", "brand_key": "two-qy", "model_key": "car", "market_code": "QY", "is_main": false, "brand_name": "Two qy", "model_name": "Car_", "document": {"side": "two"}}],
  "legacy_ids": [
    {"id": "50000000-0000-0000-0007-000000000001", "system": "nmesis", "kind": "brand", "legacy_key": "two", "brand_id": "50000000-0000-0000-0000-000000000001"},
    {"id": "50000000-0000-0000-0007-000000000002", "system": "nmesis", "kind": "brand", "legacy_key": "two-qy", "brand_id": "50000000-0000-0000-0000-000000000001"},
    {"id": "50000000-0000-0000-0007-000000000003", "system": "nmesis", "kind": "model", "legacy_key": "car", "brand_id": "50000000-0000-0000-0000-000000000001", "model_id": "50000000-0000-0000-0001-000000000001"}]}}'),
  -- The next check: a new name and price for the draft car.
  ('bbbbbbbbbbbb', '{"updates": {
    "models": [{"id": "50000000-0000-0000-0001-000000000001", "name_en": "Car 2", "name_ar": "سيارة", "order_index": 0, "sale_status": "coming_soon"}],
    "trim_prices": [{"id": "50000000-0000-0000-0004-000000000001", "price_amount": 110, "on_request": false}]}}'),
  -- And seven that must be refused.
  ('c00000000001', '{"inserts": {"profiles": []}}'),
  ('c00000000002', '{"updates": {"legacy_ids": [{"id": "50000000-0000-0000-0007-000000000001"}]}}'),
  ('c00000000003', '{"updates": {"models": [{"id": "50000000-0000-0000-0001-00000000000a", "name_en": "Changed", "name_ar": "x", "order_index": 0, "sale_status": "on_sale"}]}}'),
  ('c00000000004', '{"updates": {"models": [{"id": "50000000-0000-0000-0001-0000000000ff", "name_en": "Nobody", "name_ar": "x", "order_index": 0, "sale_status": "on_sale"}]}}'),
  ('c00000000005', '{"updates": {"brands": [{"id": "50000000-0000-0000-0000-00000000000a", "name": "Changed"}]}}'),
  ('c00000000006', '{"inserts": {"trims": [{"id": "50000000-0000-0000-0002-0000000000ee", "brand_id": "50000000-0000-0000-0000-00000000000a", "model_id": "50000000-0000-0000-0001-00000000000a", "slug": "new", "name_en": "New", "name_ar": "x", "order_index": 1}]}}'),
  ('c00000000007', '{"inserts": {"trim_prices": [{"id": "50000000-0000-0000-0004-0000000000ee", "brand_id": "50000000-0000-0000-0000-00000000000a", "trim_id": "50000000-0000-0000-0002-00000000000a", "market_code": "QX", "price_amount": 1, "on_request": false}]}}');

-- A whole check, as the owner and the worker do it. Returns its id.
create function test_helpers.checked(p_name text) returns uuid language plpgsql as $$
declare v_id uuid; snap jsonb; st text;
begin
  v_id := (test_helpers.answer('superadmin', 'select public.admin_catalogue_import_check()') ->> 'id')::uuid;
  update public.jobs set status = 'done' where kind = 'catalogue-check';
  snap := test_helpers.answer('service_role', 'select public.catalogue_import_snapshot()');
  perform test_helpers.be('service_role');
  st := public.catalogue_import_store(v_id, jsonb_build_object('plan_name', p_name, 'snapshot_hash', snap ->> 'hash', 'report', '{"said": "yes"}'::jsonb,
          'source_commit', repeat('a', 40), 'plan', (select plan from test_helpers.plans where name = p_name)));
  perform test_helpers.back();
  if st <> 'ready' then raise exception 'FAIL: a stored plan is %, not ready', st; end if;
  return v_id;
end $$;
grant select on test_helpers.plans to service_role;

-- ---- 1. who may call ----
do $$
declare p record; c text; st text; n int := 0;
begin
  foreach c in array array['select public.admin_catalogue_import()', 'select public.admin_catalogue_import_check()',
                           'select public.admin_catalogue_import_approve(gen_random_uuid(), ''aaaaaaaaaaaa'')'] loop
    for p in select who from test_helpers.personas where who <> 'superadmin' union all values ('anon'), ('service_role') loop
      st := test_helpers.refused(p.who, c);
      if st <> '42501' then raise exception 'CRITICAL: % let % in (state %)', c, p.who, coalesce(nullif(st, ''), 'ok'); end if;
      n := n + 1;
    end loop;
  end loop;
  foreach c in array array['select public.catalogue_import_snapshot()', 'select public.catalogue_import_store(gen_random_uuid(), ''{}'')',
                           'select app_auth.catalogue_snapshot()', 'select app_auth.apply_catalogue_plan(''{}'')', 'select app_auth.require_owner(''r'')'] loop
    for p in select who from test_helpers.personas union all values ('anon') union all select 'service_role' where c like '%app_auth%' loop
      st := test_helpers.refused(p.who, c);
      if st <> '42501' then raise exception 'CRITICAL: % let % in (state %)', c, p.who, coalesce(nullif(st, ''), 'ok'); end if;
      n := n + 1;
    end loop;
  end loop;
  if exists (select 1 from public.catalogue_imports) or exists (select 1 from public.jobs where kind = 'catalogue-check') then
    raise exception 'CRITICAL: a refused caller left something behind'; end if;
  if test_helpers.answer('superadmin', 'select public.admin_catalogue_import()') is not null then raise exception 'FAIL: an answer before any check'; end if;
  raise notice 'PASS: % refused calls: only an owner asks and approves, only the worker reads and stores', n;
end $$;

-- ---- 2. the tables are closed ----
do $$
declare t text; who text; verb text; st text;
begin
  foreach t in array array['public.catalogue_imports', 'public.configurator_cars'] loop
    foreach who in array array['superadmin', 'ops', 'brand user', 'anon', 'service_role'] loop
      foreach verb in array array['select count(*) from %s', 'delete from %s', 'truncate %s cascade'] loop
        st := test_helpers.refused(who, format(verb, t));
        if st <> '42501' then raise exception 'CRITICAL: % can run "%" on % (state %)', who, verb, t, st; end if;
      end loop;
    end loop;
  end loop;
  raise notice 'PASS: nobody reaches the two tables but through the functions';
end $$;

-- ---- 3. a check ----
do $$
declare a uuid; b uuid; j jsonb; before_ text := test_helpers.cars_now();
begin
  a := (test_helpers.answer('superadmin', 'select public.admin_catalogue_import_check()') ->> 'id')::uuid;
  if (select count(*) from public.jobs where kind = 'catalogue-check' and payload ->> 'import_id' = a::text) <> 1 then raise exception 'FAIL: not one job'; end if;
  if test_helpers.refused('superadmin', 'select public.admin_catalogue_import_check()') <> 'PT409' then raise exception 'FAIL: two checks at once'; end if;
  -- The job gives up: the owner is told, and can ask again.
  update public.jobs set status = 'failed' where kind = 'catalogue-check';
  j := test_helpers.answer('superadmin', 'select public.admin_catalogue_import()');
  if j ->> 'status' <> 'failed' or j ->> 'reason' <> 'job_ended' then raise exception 'FAIL: an abandoned check says %', j; end if;
  b := (test_helpers.answer('superadmin', 'select public.admin_catalogue_import_check()') ->> 'id')::uuid;
  if (select status from public.catalogue_imports where id = a) <> 'failed' then raise exception 'FAIL: the abandoned check is still open'; end if;
  -- A check that found nothing; a late second answer changes nothing.
  perform test_helpers.be('service_role');
  if public.catalogue_import_store(b, '{"report": {"said": "nothing"}}') <> 'empty'
     or public.catalogue_import_store(b, '{"reason": "source_unreadable"}') <> 'empty' then raise exception 'FAIL: the first answer did not stay'; end if;
  perform test_helpers.back();
  if test_helpers.refused('service_role', 'select public.catalogue_import_store(gen_random_uuid(), ''{}'')') <> 'PT404' then raise exception 'FAIL: a check that does not exist'; end if;
  update public.jobs set status = 'done' where kind = 'catalogue-check';
  if before_ is distinct from test_helpers.cars_now() then raise exception 'CRITICAL: a check wrote a car'; end if;
  raise notice 'PASS: one check at a time, its first answer stays, and none of it writes a car';
end $$;

-- ---- 4. an approval ----
do $$
declare a uuid; j jsonb; once text; call text; n int;
begin
  a := test_helpers.checked('aaaaaaaaaaaa');
  j := test_helpers.answer('superadmin', 'select public.admin_catalogue_import()');
  if j ->> 'status' <> 'ready' or j -> 'report' <> '{"said": "yes"}' or j ->> 'requested_by' <> 'Staff superadmin 50' or j ? 'plan' then
    raise exception 'FAIL: what the owner reads: %', j; end if;
  call := format('select public.admin_catalogue_import_approve(%L, ''aaaaaaaaaaaa'', ''trace-50-aaaa'')', a);
  if test_helpers.refused('superadmin', replace(call, 'aaaaaaaaaaaa', 'bbbbbbbbbbbb')) <> 'PT409' then raise exception 'FAIL: another plan''s name was accepted'; end if;
  j := test_helpers.answer('superadmin', call);
  if j ->> 'status' <> 'imported' then raise exception 'FAIL: %', j; end if;
  if (select status::text from public.brands where slug = 'two-50') <> 'draft'
     or exists (select 1 from public.models where slug = 'car' and publish_state <> 'draft')
     or exists (select 1 from public.trims where slug = 'base' and publish_state <> 'draft')
     or exists (select 1 from public.brand_markets where live and brand_id = '50000000-0000-0000-0000-000000000001') then
    raise exception 'CRITICAL: the plan published something'; end if;
  -- One car, a price for each market, and both sides as they are today.
  if (select string_agg(market_code || ' ' || price_amount, ', ' order by market_code) from public.trim_prices where brand_id = '50000000-0000-0000-0000-000000000001') <> 'QX 100.00, QY 7.00'
     or (select string_agg(brand_key || '/' || model_key || ' ' || market_code || ' ' || coalesce(document ->> 'side', 'main'), ', ' order by brand_key)
           from public.configurator_cars) <> 'two/car QX main, two-qy/car QY two' then
    raise exception 'FAIL: the two sides of one car'; end if;
  once := test_helpers.cars_now();
  if test_helpers.answer('superadmin', call) ->> 'status' <> 'imported' or once is distinct from test_helpers.cars_now() then raise exception 'FAIL: approving twice'; end if;
  if (select plan is null and snapshot_hash is null and approved_by = '00000000-0000-0000-0000-0000000050b0' from public.catalogue_imports where id = a) is not true then
    raise exception 'FAIL: the used plan is still there, or nobody approved it'; end if;
  select count(*) into n from ops.audit_log where trace_id = 'trace-50-aaaa' and actor_id = '00000000-0000-0000-0000-0000000050b0'
     and entity_type in ('public.catalogue_imports', 'public.models', 'public.configurator_cars', 'public.option_assignments');
  if n <> 5 then raise exception 'FAIL: % rows in the change log, not 5', n; end if;
  if exists (select 1 from ops.audit_log where trace_id = 'trace-50-aaaa' and (after::text ~ '"side"' or after::text ~ '"said"')) then
    raise exception 'CRITICAL: a document or a report is in the change log'; end if;
  -- The next one changes the draft car.
  a := test_helpers.checked('bbbbbbbbbbbb');
  perform test_helpers.answer('superadmin', format('select public.admin_catalogue_import_approve(%L, ''bbbbbbbbbbbb'')', a));
  if (select name_en || ' ' || sale_status from public.models where slug = 'car') <> 'Car 2 coming_soon'
     or (select count(*) from public.price_history where trim_id = '50000000-0000-0000-0002-000000000001') <> 3 then raise exception 'FAIL: the second plan'; end if;
  raise notice 'PASS: an approval writes the plan once, as drafts, with both markets, and is in the change log';
end $$;

-- ---- 5. refused, with nothing written ----
do $$
declare a uuid; b uuid; p record; st text; before_ text;
begin
  for p in select name from test_helpers.plans where name like 'c%' order by name loop
    a := test_helpers.checked(p.name);
    before_ := test_helpers.cars_now();
    st := test_helpers.refused('superadmin', format('select public.admin_catalogue_import_approve(%L, %L)', a, p.name));
    if st <> '22023' then raise exception 'CRITICAL: plan % gave state %', p.name, coalesce(nullif(st, ''), 'ok'); end if;
    if before_ is distinct from test_helpers.cars_now() or (select status from public.catalogue_imports where id = a) <> 'ready' then
      raise exception 'CRITICAL: plan % left something behind', p.name; end if;
  end loop;
  -- A car changed after the check; then a newer check takes its place.
  a := test_helpers.checked('bbbbbbbbbbbb');
  update public.models set name_ar = 'غيرها' where slug = 'car';
  before_ := test_helpers.cars_now();
  if test_helpers.refused('superadmin', format('select public.admin_catalogue_import_approve(%L, ''bbbbbbbbbbbb'')', a)) <> 'PT409' then raise exception 'CRITICAL: a stale plan was written'; end if;
  b := test_helpers.checked('bbbbbbbbbbbb');
  if test_helpers.refused('superadmin', format('select public.admin_catalogue_import_approve(%L, ''bbbbbbbbbbbb'')', a)) <> 'PT409' then raise exception 'CRITICAL: a replaced check was written'; end if;
  if before_ is distinct from test_helpers.cars_now() then raise exception 'CRITICAL: a refused approval wrote something'; end if;
  if test_helpers.refused('superadmin', 'select public.admin_catalogue_import_approve(gen_random_uuid(), ''bbbbbbbbbbbb'')') <> 'PT404'
     or test_helpers.refused('superadmin', 'select public.admin_catalogue_import_approve(null, null)') <> '22023' then raise exception 'FAIL: bad arguments'; end if;
  raise notice 'PASS: stale, replaced, published, missing and unknown are refused, and nothing is written';
end $$;

-- ---- 6. one brand, two identities today; and the public ----
do $$
declare p record; st text; got text; want boolean; n int := 0;
  call text := 'select string_agg(concat_ws(''|'', market_code, brand_key, brand_name, model_name, is_main), '', '') from public.admin_catalogue_links(%s)';
begin
  -- The brand is "Two 50" here; there it is "Two" in one market and "Two qy" in the other.
  for p in select who, role from test_helpers.personas union all values ('anon', null), ('service_role', null) loop
    want := coalesce(p.role = any (array['superadmin', 'ops', 'sales', 'artist', 'tech', 'advisor', 'marketing', 'read_only']), false);
    st := test_helpers.refused(p.who, format(call, 'null'));
    if want and st <> '' then raise exception 'FAIL: the links refused % (state %)', p.who, st; end if;
    if not want and st <> '42501' then raise exception 'CRITICAL: % reads the links (state %)', p.who, coalesce(nullif(st, ''), 'ok'); end if;
    n := n + 1;
  end loop;
  if n <> 20 then raise exception 'FAIL: % callers tried, not 20', n; end if;
  perform test_helpers.be('read_only');
  execute format(call, '''50000000-0000-0000-0001-000000000001''') into got;
  if got is distinct from 'QX|two|Two|Car|t, QY|two-qy|Two qy|Car_|f' then raise exception 'FAIL: the links of one car in two markets: %', got; end if;
  execute format(call, '''50000000-0000-0000-0001-00000000000b''') into got;
  if got is not null then raise exception 'FAIL: a car the configurator doesn''t have has links: %', got; end if;
  perform test_helpers.back();
  update public.models set deleted_at = now() where slug = 'car';
  perform test_helpers.be('read_only');
  execute format(call, 'null') into got;
  perform test_helpers.back();
  update public.models set deleted_at = null where slug = 'car';
  if got is not null then raise exception 'FAIL: a deleted car has links: %', got; end if;
  raise notice 'PASS: a car sold in two markets has a link for each, with today''s names, for catalogue readers only';
end $$;

do $$ begin
  if (select v from test_helpers.public_) is null or (select v from test_helpers.public_) is distinct from public.showroom_catalog('live-50') then
    raise exception 'CRITICAL: the public showroom changed'; end if;
  raise notice 'PASS: the public showroom answers as before';
end $$;

-- ---- 7. the snapshot ----
do $$
declare s jsonb; was text;
begin
  insert into ops.frame_keys (brand, model, wrapped_key) values ('two', 'car', 'SECRET-50');
  s := test_helpers.answer('service_role', 'select public.catalogue_import_snapshot()');
  was := s ->> 'hash';
  if s -> 'snapshot' ? 'showroom' or s #>> '{snapshot,frameKeys,0,model}' is null then raise exception 'FAIL: the snapshot: %', left(s::text, 300); end if;
  if s::text ~ 'SECRET-50|wrapped' then raise exception 'CRITICAL: a frame key is in the snapshot'; end if;
  if was <> test_helpers.answer('service_role', 'select public.catalogue_import_snapshot()') ->> 'hash' then raise exception 'FAIL: the same rows gave another hash'; end if;

  create schema catalog;
  create table catalog.markets (code text, name text, currency text);
  create table catalog.models (id text, brand text, name text, status text);
  create table catalog.settings (model_id text, enhanced_url text, coming_soon boolean);
  create table catalog.trims (model_id text, id text, name text, powertrain text);
  create table catalog.options (model_id text, id text, kind text, name text, swatch text);
  create table catalog.option_rules (model_id text, trim_id text, option_id text, selectable boolean, reason text);
  create table catalog.prices (id bigint generated always as identity, market_code text, model_id text, trim_id text, option_id text, amount numeric(12,2), valid_from timestamptz);
  create table catalog.stock (model_id text);
  create table catalog.bookings (name text, phone text);
  insert into catalog.bookings values ('PERSON-50', 'PHONE-50');
  insert into catalog.models values ('car', 'two', 'Car', 'on_sale');
  insert into catalog.prices (market_code, model_id, trim_id, amount, valid_from) values
    ('QX', 'car', 'base', 1, now() - interval '2 days'), ('QX', 'car', 'base', 2, now() - interval '1 day'), ('QX', 'car', 'base', 3, now() + interval '1 day');
  s := test_helpers.answer('service_role', 'select public.catalogue_import_snapshot()');
  if s #> '{snapshot,showroom,prices}' <> '[{"amount": 2.00, "trim_id": "base", "model_id": "car", "option_id": null, "market_code": "QX"}]'
     or s #>> '{snapshot,showroom,models,0,coming_soon}' <> 'false' or s ->> 'hash' = was then raise exception 'FAIL: the showroom''s part: %', s #> '{snapshot,showroom}'; end if;
  if s::text ~ 'PERSON-50|PHONE-50' then raise exception 'CRITICAL: a booking is in the snapshot'; end if;
  drop schema catalog cascade;
  raise notice 'PASS: the snapshot holds today''s prices, with no booking and no frame key';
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
drop function public.admin_catalogue_links(uuid);
\ir ../migrations/20261231110000_catalogue_import.sql
-- Later versions replace some of these functions, so they follow, as they do on the live project.
\ir ../migrations/20261231130000_catalogue_sides.sql
\ir ../migrations/20261231200000_car_markets.sql
\ir ../migrations/20261231300000_showroom_car_markets.sql
\ir ../migrations/20261231310000_showroom_publish.sql
\ir ../migrations/20261231470000_showroom_sale_status.sql
\ir ../migrations/20261231490000_car_prices_writes.sql

do $$
begin
  if (select v from test_helpers.fp where k = 'catalogue') is distinct from test_helpers.fingerprint() then
    raise exception 'FAIL: another apply changed functions, grants or policies';
  end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
