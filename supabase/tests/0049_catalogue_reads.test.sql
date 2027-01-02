-- 0049_catalogue_reads.test.sql
-- Migration 20261231100000_catalogue_reads.sql (A12, the first part: the Cars pages' two reads). Runs with
-- either default privileges, like 0045: it reads as a Data API role only through the two.
-- Proves:
--   1. each refuses with 42501: aal1, no aal, a switched-off profile, no profile, a brand user, a
--      non-user token, no sub, empty claims, anon and the service role; and each of the ten roles is
--      allowed or refused as the owner's table says (typed here, and compared with A2's table);
--   2. the cars: their order, drafts included, a deleted car and a deleted brand's cars left out, the
--      lowest price in each market, and one car whole (trims, options, specs, pictures, settings);
--   3. prices: every role that reads the catalogue gets the same ones (owner, 2026-12-29);
--   4. the refused arguments (22023, PT404), after the access check;
--   5. nothing is written; owners, SECURITY DEFINER, STABLE, search_path, EXECUTE; the tables stay
--      closed, and the public showroom read answers as before; another apply changes nothing.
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
  ('00000000-0000-0000-0000-0000000049a0'), ('00000000-0000-0000-0000-0000000049a1'), ('00000000-0000-0000-0000-0000000049c0'), ('00000000-0000-0000-0000-0000000049b0'), ('00000000-0000-0000-0000-0000000049b1'), ('00000000-0000-0000-0000-0000000049b2'), ('00000000-0000-0000-0000-0000000049b3'), ('00000000-0000-0000-0000-0000000049b4'), ('00000000-0000-0000-0000-0000000049b5'), ('00000000-0000-0000-0000-0000000049b6'), ('00000000-0000-0000-0000-0000000049b7'), ('00000000-0000-0000-0000-0000000049b8'), ('00000000-0000-0000-0000-0000000049b9');
insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-0000000049f1', 'brand-48', 'Brand 48', 'draft');
insert into public.models (id, brand_id, slug, name_en, name_ar) values
  ('00000000-0000-0000-0000-0000000049f2', '00000000-0000-0000-0000-0000000049f1', 'model-48', 'Model 48', 'Model 48');
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000049a1', '00000000-0000-0000-0000-0000000049f1', 'brand_admin', null, true, 'Brand Person 48'),
  ('00000000-0000-0000-0000-0000000049c0', null, null, 'superadmin', false, 'Off Person 48'),
  ('00000000-0000-0000-0000-0000000049b0', null, null, 'superadmin', true, 'Staff superadmin 48'),
  ('00000000-0000-0000-0000-0000000049b1', null, null, 'ops', true, 'Staff ops 48'),
  ('00000000-0000-0000-0000-0000000049b2', null, null, 'sales', true, 'Staff sales 48'),
  ('00000000-0000-0000-0000-0000000049b3', null, null, 'finance', true, 'Staff finance 48'),
  ('00000000-0000-0000-0000-0000000049b4', null, null, 'artist', true, 'Staff artist 48'),
  ('00000000-0000-0000-0000-0000000049b5', null, null, 'tech', true, 'Staff tech 48'),
  ('00000000-0000-0000-0000-0000000049b6', null, null, 'advisor', true, 'Staff advisor 48'),
  ('00000000-0000-0000-0000-0000000049b7', null, null, 'marketing', true, 'Staff marketing 48'),
  ('00000000-0000-0000-0000-0000000049b8', null, null, 'hr', true, 'Staff hr 48'),
  ('00000000-0000-0000-0000-0000000049b9', null, null, 'read_only', true, 'Staff read_only 48');

create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into test_helpers.personas values
  ('no profile', '{"sub":"00000000-0000-0000-0000-0000000049a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin', '{"sub":"00000000-0000-0000-0000-0000000049c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin', '{"sub":"00000000-0000-0000-0000-0000000049b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal', '{"sub":"00000000-0000-0000-0000-0000000049b0","role":"authenticated"}', null),
  ('superadmin, anon role', '{"sub":"00000000-0000-0000-0000-0000000049b0","role":"anon","aal":"aal2"}', null),
  ('aal2, no sub', '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims', '{}', null),
  ('brand user', '{"sub":"00000000-0000-0000-0000-0000000049a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin', '{"sub":"00000000-0000-0000-0000-0000000049b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops', '{"sub":"00000000-0000-0000-0000-0000000049b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales', '{"sub":"00000000-0000-0000-0000-0000000049b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance', '{"sub":"00000000-0000-0000-0000-0000000049b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist', '{"sub":"00000000-0000-0000-0000-0000000049b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech', '{"sub":"00000000-0000-0000-0000-0000000049b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor', '{"sub":"00000000-0000-0000-0000-0000000049b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing', '{"sub":"00000000-0000-0000-0000-0000000049b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr', '{"sub":"00000000-0000-0000-0000-0000000049b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only', '{"sub":"00000000-0000-0000-0000-0000000049b9","role":"authenticated","aal":"aal2"}', 'read_only');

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

-- ===== catalogue fixtures =====
-- Every price starts with 777. (Ids and times are random, so the check below looks at amounts only.)
insert into public.brands (id, slug, name, status, deleted_at) values
  ('48000000-0000-0000-0000-00000000000a', 'alpha-48', 'Alpha 48', 'live', null),
  ('48000000-0000-0000-0000-00000000000b', 'gone-48', 'Gone 48', 'draft', now());
insert into public.brand_markets (brand_id, market_code, currency, locale, live, subdomain) values
  ('48000000-0000-0000-0000-00000000000a', 'QX', 'QXD', 'en-QX', true, 'alpha-48'), ('48000000-0000-0000-0000-00000000000a', 'QY', 'QYD', 'en-QY', false, null);
insert into public.models (id, brand_id, slug, name_en, name_ar, order_index, publish_state, deleted_at, body_type, fuel, sale_status, seats) values
  ('48000000-0000-0000-0001-000000000001', '48000000-0000-0000-0000-00000000000a', 'second', 'Second', 'ثانية', 2, 'published', null, null, null, 'on_sale', null),
  ('48000000-0000-0000-0001-000000000002', '48000000-0000-0000-0000-00000000000a', 'first', 'First', 'أولى', 1, 'draft', null, 'suv', 'phev', 'coming_soon', 7),
  ('48000000-0000-0000-0001-000000000003', '48000000-0000-0000-0000-00000000000a', 'binned', 'Binned', 'محذوفة', 0, 'draft', now(), null, null, 'on_sale', null),
  ('48000000-0000-0000-0001-000000000004', '48000000-0000-0000-0000-00000000000b', 'orphan', 'Orphan', 'يتيمة', 0, 'draft', null, null, null, 'on_sale', null);
insert into public.trims (id, brand_id, model_id, slug, name_en, name_ar, order_index, fuel) values
  ('48000000-0000-0000-0002-000000000001', '48000000-0000-0000-0000-00000000000a', '48000000-0000-0000-0001-000000000002', 'top', 'Top', 'أعلى', 2, 'ev'),
  ('48000000-0000-0000-0002-000000000002', '48000000-0000-0000-0000-00000000000a', '48000000-0000-0000-0001-000000000002', 'base', 'Base', 'أساسية', 1, null);
insert into public.trim_prices (brand_id, trim_id, market_code, price_amount, on_request) values
  ('48000000-0000-0000-0000-00000000000a', '48000000-0000-0000-0002-000000000001', 'QX', 77702, false), ('48000000-0000-0000-0000-00000000000a', '48000000-0000-0000-0002-000000000002', 'QX', 77701.50, false),
  ('48000000-0000-0000-0000-00000000000a', '48000000-0000-0000-0002-000000000001', 'QY', 77703, false), ('48000000-0000-0000-0000-00000000000a', '48000000-0000-0000-0002-000000000002', 'QY', null, true);
insert into public.vocabulary_registry (id, kind, display_en, display_ar) values
  ('ext-white-48', 'exterior_color', 'White', 'أبيض'), ('int-tan-48', 'interior_color', 'Tan', 'بني');
insert into public.option_assignments (id, brand_id, model_id, kind, vocabulary_id, display_en, swatch_hex, swatch_hex_2, all_trims, trim_ids, selectable, unavailable_reason_en) values
  ('48000000-0000-0000-0003-000000000001', '48000000-0000-0000-0000-00000000000a', '48000000-0000-0000-0001-000000000002', 'exterior_color', 'ext-white-48', 'Snow', '#FFFFFF', '#101010', false, array['48000000-0000-0000-0002-000000000001'::uuid], false, 'Later'),
  ('48000000-0000-0000-0003-000000000002', '48000000-0000-0000-0000-00000000000a', '48000000-0000-0000-0001-000000000002', 'interior_color', 'int-tan-48', null, null, null, true, null, true, null);
insert into public.option_prices (brand_id, option_assignment_id, market_code, price_amount) values
  ('48000000-0000-0000-0000-00000000000a', '48000000-0000-0000-0003-000000000001', 'QX', 777);
insert into public.spec_tabs (id, brand_id, model_id, key, title_en, title_ar) values
  ('48000000-0000-0000-0004-000000000001', '48000000-0000-0000-0000-00000000000a', '48000000-0000-0000-0001-000000000002', 'size', 'Size', 'المقاس');
insert into public.spec_groups (id, brand_id, model_id, tab_id, title_en, title_ar, note_en) values
  ('48000000-0000-0000-0005-000000000001', '48000000-0000-0000-0000-00000000000a', '48000000-0000-0000-0001-000000000002', '48000000-0000-0000-0004-000000000001', 'Outside', 'الخارج', 'Check it');
insert into public.spec_rows (brand_id, model_id, group_id, key_en, key_ar, value_en, value_ar) values
  ('48000000-0000-0000-0000-00000000000a', '48000000-0000-0000-0001-000000000002', '48000000-0000-0000-0005-000000000001', 'Length', 'الطول', '4 m', '4 م');
insert into public.assets (brand_id, kind, storage_path, model_id, view_key, width, height) values
  ('48000000-0000-0000-0000-00000000000a', 'render', 'alpha-48/first/side.png', '48000000-0000-0000-0001-000000000002', 'side', 4096, 2160),
  ('48000000-0000-0000-0000-00000000000a', 'document', 'alpha-48/first/secret.pdf', '48000000-0000-0000-0001-000000000002', null, null, null);
insert into public.configurator_configs (brand_id, model_id, version, document) values
  ('48000000-0000-0000-0000-00000000000a', '48000000-0000-0000-0001-000000000002', 1, '{"model":{"totalFrames":1}}'),
  ('48000000-0000-0000-0000-00000000000a', '48000000-0000-0000-0001-000000000002', 2, '{"model":{"totalFrames":92},"grades":[{"id":"top","price":"77,702 (777)"}],"colors":[{"id":"x"}],"paths":{"frames":"f"}}');
insert into public.legacy_ids (system, kind, legacy_key, brand_id, model_id) values
  ('nmesis', 'model', 'first', '48000000-0000-0000-0000-00000000000a', '48000000-0000-0000-0001-000000000002');

create function test_helpers.answer(who text, call text) returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform test_helpers.be(who);
  execute call into j;
  perform test_helpers.back();
  return j;
end $$;
create table test_helpers.calls (name text, call text);
insert into test_helpers.calls values
  ('admin_catalogue_cars', 'select public.admin_catalogue_cars()'),
  ('admin_catalogue_car', $q$select public.admin_catalogue_car('48000000-0000-0000-0001-000000000002')$q$);
create function test_helpers.rows_now() returns text language plpgsql as $$
declare t text; h text; everything text := '';
begin
  foreach t in array array['public.brands', 'public.brand_markets', 'public.models', 'public.trims', 'public.trim_prices', 'public.vocabulary_registry',
    'public.option_assignments', 'public.option_prices', 'public.price_history', 'public.spec_tabs', 'public.spec_groups', 'public.spec_rows', 'public.assets',
    'public.configurator_configs', 'public.legacy_ids'] loop
    execute format('select md5(string_agg(x::text, chr(10) order by x::text)) from %s x', t) into h;
    everything := everything || t || '=' || coalesce(h, 'empty') || chr(10);
  end loop;
  return everything || (select count(*) from ops.audit_log) || coalesce(public.showroom_catalog('alpha-48')::text, 'none');
end $$;
create table test_helpers.before_ as select test_helpers.rows_now() as v;

-- ---- 1. who may call ----
do $$
declare c record; p record; st text; want boolean; n int := 0;
  allowed text[] := array['superadmin', 'ops', 'sales', 'artist', 'tech', 'advisor', 'marketing', 'read_only'];
begin
  for c in select * from test_helpers.calls loop
    for p in select who, role from test_helpers.personas union all values ('anon', null), ('service_role', null) loop
      want := coalesce(p.role = any (allowed), false);
      if p.role is not null and want is distinct from exists (select 1 from app_auth.role_area_access x
                              where x.role::text = p.role and x.area = 'catalogue' and x.access in ('r', 'rw')) then
        raise exception 'FAIL: the owner''s table for % is not the one this test types', p.role;
      end if;
      perform test_helpers.be(p.who);
      st := test_helpers.state(c.call);
      perform test_helpers.back();
      if want and st <> '' then raise exception 'FAIL: % refused % (state %)', c.name, p.who, st; end if;
      if not want and st <> '42501' then
        raise exception 'CRITICAL: % let % read (state %)', c.name, p.who, coalesce(nullif(st, ''), 'ok');
      end if;
      n := n + 1;
    end loop;
  end loop;
  if n <> 2 * 20 then raise exception 'FAIL: % calls tried, not 40', n; end if;
  raise notice 'PASS: % callers allowed or refused as the owner''s table says', n;
end $$;

-- ---- 2. the answers ----
do $$
declare j jsonb; c jsonb;
begin
  j := test_helpers.answer('superadmin', 'select public.admin_catalogue_cars()');
  if (select string_agg(x ->> 'name_en', ',' order by n) from jsonb_array_elements(j -> 'cars') with ordinality a(x, n)
       where x ->> 'brand_slug' like '%-48') <> 'First,Second,Model 48' then
    raise exception 'FAIL: the cars, or their order: %', j; end if;
  select x into c from jsonb_array_elements(j -> 'cars') x where x ->> 'slug' = 'first';
  if c -> 'prices_from' <> '[{"amount": 77701.50, "currency": "QXD", "is_official": true, "market_code": "QX"}, {"amount": 77703, "currency": "QYD", "is_official": true, "market_code": "QY"}]'
     or c ->> 'trims' <> '2' or c ->> 'body_type' <> 'SUV' or c ->> 'sale_status' <> 'coming_soon' or c ->> 'in_configurator' <> 'true' then
    raise exception 'FAIL: one row of the list: %', c; end if;
  c := test_helpers.answer('superadmin', $q$select public.admin_catalogue_car('48000000-0000-0000-0001-000000000002')$q$);
  if c #>> '{trims,0,name_en}' <> 'Base' or c #>> '{trims,1,fuel}' <> 'Electric' or c #>> '{trims,0,prices,1,on_request}' <> 'true'
     or c #>> '{options,0,name_en}' <> 'Snow' or c #>> '{options,0,name_ar}' <> 'أبيض' or c #>> '{options,0,prices,0,amount}' not like '777%'
     or c #>> '{options,0,trim_ids,0}' <> '48000000-0000-0000-0002-000000000001' or c #>> '{options,1,name_en}' <> 'Tan'
     or c #>> '{specs,0,groups,0,rows,0,value_en}' <> '4 m' or jsonb_array_length(c -> 'pictures') <> 1 or c #>> '{pictures,0,view_key}' <> 'side'
     or c -> 'settings' -> 'document' <> '{"model": {"totalFrames": 92}}' or c #>> '{settings,version}' <> '2' then
    raise exception 'FAIL: one car: %', c; end if;
  c := test_helpers.answer('read_only', $q$select public.admin_catalogue_car('48000000-0000-0000-0001-000000000001')$q$);
  if c -> 'trims' <> '[]' or c -> 'options' <> '[]' or c -> 'specs' <> '[]' or c -> 'pictures' <> '[]' or c -> 'settings' <> 'null' then
    raise exception 'FAIL: a car with nothing yet: %', c; end if;
  raise notice 'PASS: the cars in order, drafts included and deleted ones not, and one car whole';
end $$;

-- ---- 3. prices ----
do $$
declare p record; c record; owner_sees jsonb;
begin
  for c in select * from test_helpers.calls loop
    owner_sees := test_helpers.answer('superadmin', c.call);
    if owner_sees::text !~ '"amount": 777' then raise exception 'FAIL: % gives no price', c.name; end if;
    for p in select who from test_helpers.personas where role in ('ops', 'sales', 'artist', 'tech', 'advisor', 'marketing', 'read_only') loop
      if test_helpers.answer(p.who, c.call) is distinct from owner_sees then
        raise exception 'FAIL: % and the owner get different answers from %', p.who, c.name; end if;
    end loop;
  end loop;
  raise notice 'PASS: every role that reads the catalogue sees the same cars and prices';
end $$;

-- ---- 4. arguments ----
do $$
declare c record; st text;
begin
  for c in select * from (values ('null', '22023'), ('gen_random_uuid()', 'PT404'),
      ($q$'48000000-0000-0000-0001-000000000003'$q$, 'PT404'), ($q$'48000000-0000-0000-0001-000000000004'$q$, 'PT404')) v(arg, want) loop
    perform test_helpers.be('ops');
    st := test_helpers.state(format('select public.admin_catalogue_car(%s)', c.arg));
    perform test_helpers.back();
    if st <> c.want then raise exception 'FAIL: % gave %, not %', c.arg, st, c.want; end if;
    perform test_helpers.be('hr');
    st := test_helpers.state(format('select public.admin_catalogue_car(%s)', c.arg));
    perform test_helpers.back();
    if st <> '42501' then raise exception 'CRITICAL: the argument is checked before the caller (%)', st; end if;
  end loop;
  raise notice 'PASS: a missing, deleted or absent car is refused, after the access check';
end $$;

-- ---- 5. nothing written; the functions as the migration says; the tables stay closed ----
do $$
declare bad text; n int;
begin
  if (select v from test_helpers.before_) is distinct from test_helpers.rows_now() then
    raise exception 'CRITICAL: a read changed a row, or the public showroom'; end if;
  select count(*), string_agg(p.oid::regprocedure::text, ', ') filter (where
           p.prosecdef <> x.open or has_function_privilege('authenticated', p.oid, 'EXECUTE') <> x.open
           or pg_get_userbyid(p.proowner) <> 'postgres' or p.provolatile <> 's' or coalesce(array_to_string(p.proconfig, ','), '') <> 'search_path=""'
           or has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('service_role', p.oid, 'EXECUTE')) into n, bad
    from (select 'public' as s, name, true as open from test_helpers.calls union all select 'app_auth', 'catalogue_car_record', false) x
    join pg_proc p on p.proname = x.name and p.pronamespace = x.s::regnamespace;
  if n <> 3 or bad is not null then raise exception 'CRITICAL: % functions, not as the migration says: %', n, bad; end if;
  if exists (select 1 from app_auth.browser_table_dml()) then raise exception 'CRITICAL: a table is open to a browser role'; end if;
  raise notice 'PASS: no row and no public answer changed; owners, EXECUTE and search_path as the migration says';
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

\ir ../migrations/20261231100000_catalogue_reads.sql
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
