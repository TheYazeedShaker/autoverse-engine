-- 0037_catalogue_expand.test.sql
-- Migration 20261216220000_catalogue_expand.sql (A10, DB-5: the crosswalk, D26's catalogue columns
-- and tables, configurator_configs, embed_hosts, the nullable brand_uuid columns and the catalogue
-- RPCs). Runs with either default privileges: CI's local stack's, and the live project's
-- (supabase/ci/live-default-privileges.sql). Touches the new tables as anon, authenticated or the
-- service role only to prove they are refused; everything else goes through the RPCs or runs as
-- the owner (the server).
-- Proves:
--   1. D26's columns: defaults on existing and new rows, every CHECK and foreign key; the package
--      kind is allowed on an option assignment; a used fuel key is marked;
--   2. the crosswalk's shapes and uniqueness, and that its rows go with their Engine rows;
--   3. configurator_configs, embed_hosts, option_prices, stock: their checks and keys;
--   4. price_history: every price change to a trim or an option is recorded (insert, update,
--      delete; not an update that changes no price), with the actor and trace id, and the history
--      can't be updated or deleted;
--   5. the new tables are closed: RLS on, no policy, and anon, authenticated and the service role
--      can't read or write any of them (42501);
--   6. access: every RPC refuses aal1, no aal, a switched-off profile, no profile, a brand user, a
--      non-user token, anon and the service role with 42501, and for each of the ten roles agrees
--      with A2's role x area table for the catalogue area (writes: owner, ops, artist, tech; reads:
--      those and sales, advisor, marketing, viewer);
--   7. the writes: what each changes, its no-ops, every refusal (22023, PT404, PT409), the audit
--      row (actor, entity, before, after, trace id; free text and the document by name only), and
--      the rate limit (PT429);
--   8. the reads: rows, filters, order and refusals;
--   9. the adopted tables: brand_uuid (and model_uuid) are nullable with no default and their
--      foreign keys NOT VALID; a set value must exist and is restricted on delete; today's
--      writers still work as the service role with today's columns (the configurator server's
--      shared links and rollups, the brand links) and analytics.rollup_day still writes its rows;
--      today's Engine writers (models, trims, options, prices with today's columns) and the public
--      showroom read still work;
--  10. every new function: owner postgres, SECURITY DEFINER where it should be, search_path '',
--      EXECUTE for authenticated on the six RPCs only; no browser DML anywhere; DB-1's assert;
--  11. another apply changes nothing, rows included.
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
  ('00000000-0000-0000-0000-0000000037a0'),  -- signed in, no profile
  ('00000000-0000-0000-0000-0000000037a1'),  -- brand user
  ('00000000-0000-0000-0000-0000000037b0'), ('00000000-0000-0000-0000-0000000037b1'),
  ('00000000-0000-0000-0000-0000000037b2'), ('00000000-0000-0000-0000-0000000037b3'),
  ('00000000-0000-0000-0000-0000000037b4'), ('00000000-0000-0000-0000-0000000037b5'),
  ('00000000-0000-0000-0000-0000000037b6'), ('00000000-0000-0000-0000-0000000037b7'),
  ('00000000-0000-0000-0000-0000000037b8'), ('00000000-0000-0000-0000-0000000037b9'),
  ('00000000-0000-0000-0000-0000000037c0');  -- superadmin, switched off

insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-0000000037f1', 'brand-37-one', 'Brand 37 one', 'draft'),
  ('00000000-0000-0000-0000-0000000037f2', 'brand-37-two', 'Brand 37 two', 'draft');
insert into public.brand_markets (brand_id, market_code, currency, locale, live) values
  ('00000000-0000-0000-0000-0000000037f1', 'EG', 'EGP', 'ar-EG', false),
  ('00000000-0000-0000-0000-0000000037f2', 'EG', 'EGP', 'ar-EG', false);

-- Models and trims with today's columns only (the new ones take their defaults).
insert into public.models (id, brand_id, slug, name_en, name_ar) values
  ('00000000-0000-0000-0000-0000000037e1', '00000000-0000-0000-0000-0000000037f1', 'model-37-a', 'Model A', 'موديل أ'),
  ('00000000-0000-0000-0000-0000000037e2', '00000000-0000-0000-0000-0000000037f1', 'model-37-b', 'Model B', 'موديل ب'),
  ('00000000-0000-0000-0000-0000000037e3', '00000000-0000-0000-0000-0000000037f2', 'model-37-a', 'Model A two', 'موديل أ ٢'),
  ('00000000-0000-0000-0000-0000000037e9', '00000000-0000-0000-0000-0000000037f1', 'model-37-gone', 'Gone', 'محذوف');
update public.models set deleted_at = now() where id = '00000000-0000-0000-0000-0000000037e9';
insert into public.trims (id, brand_id, model_id, slug, name_en, name_ar) values
  ('00000000-0000-0000-0000-0000000037d1', '00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e1', 'base', 'Base', 'أساسي'),
  ('00000000-0000-0000-0000-0000000037d2', '00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e1', 'top', 'Top', 'أعلى'),
  ('00000000-0000-0000-0000-0000000037d3', '00000000-0000-0000-0000-0000000037f2', '00000000-0000-0000-0000-0000000037e3', 'base', 'Base', 'أساسي');

insert into public.vocabulary_registry (id, kind, display_en, display_ar) values
  ('test-37-white', 'exterior_color', 'White', 'أبيض'),
  ('test-37-black', 'interior_color', 'Black', 'أسود'),
  ('test-37-pack',  'package',        'Pack',  'باقة'),
  ('test-37-fuel',  'fuel',           'Test fuel', 'وقود');
insert into public.option_assignments (id, brand_id, model_id, kind, vocabulary_id, swatch_hex) values
  ('00000000-0000-0000-0000-0000000037c1', '00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e1', 'exterior_color', 'test-37-white', '#FFFFFF'),
  ('00000000-0000-0000-0000-0000000037c2', '00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e1', 'interior_color', 'test-37-black', null),
  ('00000000-0000-0000-0000-0000000037c9', '00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e9', 'exterior_color', 'test-37-white', null);

insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000037a1', '00000000-0000-0000-0000-0000000037f1', 'brand_admin', null, true, null),
  ('00000000-0000-0000-0000-0000000037b0', null, null, 'superadmin', true,  null),
  ('00000000-0000-0000-0000-0000000037b1', null, null, 'ops',        true,  null),
  ('00000000-0000-0000-0000-0000000037b2', null, null, 'sales',      true,  null),
  ('00000000-0000-0000-0000-0000000037b3', null, null, 'finance',    true,  null),
  ('00000000-0000-0000-0000-0000000037b4', null, null, 'artist',     true,  null),
  ('00000000-0000-0000-0000-0000000037b5', null, null, 'tech',       true,  null),
  ('00000000-0000-0000-0000-0000000037b6', null, null, 'advisor',    true,  null),
  ('00000000-0000-0000-0000-0000000037b7', null, null, 'marketing',  true,  null),
  ('00000000-0000-0000-0000-0000000037b8', null, null, 'hr',         true,  null),
  ('00000000-0000-0000-0000-0000000037b9', null, null, 'read_only',  true,  null),
  ('00000000-0000-0000-0000-0000000037c0', null, null, 'superadmin', false, null);

-- Personas: claims, and the role each should hold (null: not staff).
create table test_helpers.personas (who text primary key, uid uuid, claims text not null, role text);
insert into test_helpers.personas (who, uid, claims, role) values
  ('no profile',              '00000000-0000-0000-0000-0000000037a0', '{"sub":"00000000-0000-0000-0000-0000000037a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin', '00000000-0000-0000-0000-0000000037c0', '{"sub":"00000000-0000-0000-0000-0000000037c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin',         '00000000-0000-0000-0000-0000000037b0', '{"sub":"00000000-0000-0000-0000-0000000037b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal',      '00000000-0000-0000-0000-0000000037b0', '{"sub":"00000000-0000-0000-0000-0000000037b0","role":"authenticated"}', null),
  ('superadmin, anon role',   '00000000-0000-0000-0000-0000000037b0', '{"sub":"00000000-0000-0000-0000-0000000037b0","role":"anon","aal":"aal2"}', null),
  ('aal2, no sub',            null,                                   '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims',            null,                                   '{}', null),
  ('brand user',              '00000000-0000-0000-0000-0000000037a1', '{"sub":"00000000-0000-0000-0000-0000000037a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin',              '00000000-0000-0000-0000-0000000037b0', '{"sub":"00000000-0000-0000-0000-0000000037b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops',                     '00000000-0000-0000-0000-0000000037b1', '{"sub":"00000000-0000-0000-0000-0000000037b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales',                   '00000000-0000-0000-0000-0000000037b2', '{"sub":"00000000-0000-0000-0000-0000000037b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance',                 '00000000-0000-0000-0000-0000000037b3', '{"sub":"00000000-0000-0000-0000-0000000037b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist',                  '00000000-0000-0000-0000-0000000037b4', '{"sub":"00000000-0000-0000-0000-0000000037b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech',                    '00000000-0000-0000-0000-0000000037b5', '{"sub":"00000000-0000-0000-0000-0000000037b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor',                 '00000000-0000-0000-0000-0000000037b6', '{"sub":"00000000-0000-0000-0000-0000000037b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing',               '00000000-0000-0000-0000-0000000037b7', '{"sub":"00000000-0000-0000-0000-0000000037b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr',                      '00000000-0000-0000-0000-0000000037b8', '{"sub":"00000000-0000-0000-0000-0000000037b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only',               '00000000-0000-0000-0000-0000000037b9', '{"sub":"00000000-0000-0000-0000-0000000037b9","role":"authenticated","aal":"aal2"}', 'read_only');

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
  perform set_config('request.headers', '', true);
end $$;
-- A statement's SQLSTATE as a persona ('' when it succeeded).
create function test_helpers.state_as(p_who text, stmt text) returns text language plpgsql as $$
declare st text;
begin
  perform test_helpers.be(p_who);
  st := test_helpers.state(stmt);
  perform test_helpers.back();
  return st;
end $$;
-- A query's rows as a persona, as JSON in the order returned.
create function test_helpers.rows_as(p_who text, q text) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform test_helpers.be(p_who);
  execute format('select coalesce(jsonb_agg(to_jsonb(r)), ''[]'') from (%s) r', q) into v;
  perform test_helpers.back();
  return v;
end $$;
-- A scalar jsonb result as a persona.
create function test_helpers.call_as(p_who text, q text) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform test_helpers.be(p_who);
  execute q into v;
  perform test_helpers.back();
  return v;
end $$;
-- The newest audit row for an entity (read as the owner).
create function test_helpers.last_audit(p_entity text, p_id text) returns ops.audit_log language sql stable as $$
  select * from ops.audit_log where entity_type = p_entity and entity_id = p_id order by id desc limit 1
$$;
grant select on test_helpers.personas to anon, authenticated, service_role;
grant execute on all functions in schema test_helpers to anon, authenticated, service_role;

-- ---- 1. D26's columns ----
do $$
declare m public.models%rowtype; o public.option_assignments%rowtype; t public.trims%rowtype; st text;
begin
  select * into m from public.models where id = '00000000-0000-0000-0000-0000000037e1';
  if m.sale_status <> 'on_sale' or m.enhanced_url is not null or m.asset_base_path is not null then
    raise exception 'FAIL: a model written with today''s columns has % / % / %', m.sale_status, m.enhanced_url, m.asset_base_path;
  end if;
  select * into o from public.option_assignments where id = '00000000-0000-0000-0000-0000000037c1';
  if not o.selectable or o.unavailable_reason_en is not null or o.unavailable_reason_ar is not null or o.swatch_hex_2 is not null then
    raise exception 'FAIL: an option written with today''s columns is not selectable with no reason and no second swatch';
  end if;
  select * into t from public.trims where id = '00000000-0000-0000-0000-0000000037d1';
  if t.fuel is not null or t.fuel_kind <> 'fuel' then raise exception 'FAIL: a trim written with today''s columns has fuel %', t.fuel; end if;

  -- models
  if test_helpers.state($q$update public.models set sale_status = 'sold_out' where id = '00000000-0000-0000-0000-0000000037e1'$q$) <> '23514' then
    raise exception 'FAIL: sale_status took a value outside on_sale / coming_soon';
  end if;
  if test_helpers.state($q$update public.models set sale_status = null where id = '00000000-0000-0000-0000-0000000037e1'$q$) <> '23502' then
    raise exception 'FAIL: sale_status took null';
  end if;
  foreach st in array array['http://cfg.example.test/a', 'https://', 'https://cfg example.test/', 'javascript:alert(1)', 'https://a.test/' || repeat('x', 2048)] loop
    if test_helpers.state(format('update public.models set enhanced_url = %L where id = %L', st, '00000000-0000-0000-0000-0000000037e1')) <> '23514' then
      raise exception 'FAIL: enhanced_url took %', left(st, 40);
    end if;
  end loop;
  foreach st in array array['../frames', 'a/../b', 'a/./b', '/abs/path', 'a b', 'a\b', 'http://cdn.example.test/x', ''] loop
    if test_helpers.state(format('update public.models set asset_base_path = %L where id = %L', st, '00000000-0000-0000-0000-0000000037e1')) <> '23514' then
      raise exception 'FAIL: asset_base_path took %', st;
    end if;
  end loop;
  update public.models set sale_status = 'coming_soon', enhanced_url = 'https://cfg.example.test:8443/view?car=a',
                           asset_base_path = 'cars/brand-37-one/model-37-a/'
   where id = '00000000-0000-0000-0000-0000000037e1';
  update public.models set asset_base_path = 'https://cdn.example.test/cars/a' where id = '00000000-0000-0000-0000-0000000037e1';
  update public.models set sale_status = 'on_sale', enhanced_url = null, asset_base_path = null where id = '00000000-0000-0000-0000-0000000037e1';

  -- trims: fuel is a fuel key
  if test_helpers.state($q$update public.trims set fuel = 'test-37-white' where id = '00000000-0000-0000-0000-0000000037d1'$q$) <> '23503' then
    raise exception 'FAIL: trims.fuel took a key of another kind';
  end if;
  if test_helpers.state($q$update public.trims set fuel = 'no-such-fuel' where id = '00000000-0000-0000-0000-0000000037d1'$q$) <> '23503' then
    raise exception 'FAIL: trims.fuel took an unknown key';
  end if;
  if test_helpers.state($q$update public.trims set fuel_kind = 'drive' where id = '00000000-0000-0000-0000-0000000037d1'$q$) not in ('23514', '23503') then
    raise exception 'FAIL: trims.fuel_kind changed';
  end if;
  update public.trims set fuel = 'test-37-fuel' where id = '00000000-0000-0000-0000-0000000037d1';
  if not (select ever_used from public.vocabulary_registry where id = 'test-37-fuel') then
    raise exception 'FAIL: a trim''s fuel key was not marked used';
  end if;
  if test_helpers.state($q$delete from public.vocabulary_registry where id = 'test-37-fuel'$q$) = '' then
    raise exception 'FAIL: a used fuel key was deleted';
  end if;

  -- option_assignments
  if test_helpers.state($q$update public.option_assignments set swatch_hex_2 = '#000000' where id = '00000000-0000-0000-0000-0000000037c2'$q$) <> '23514' then
    raise exception 'FAIL: swatch_hex_2 without swatch_hex';
  end if;
  if test_helpers.state($q$update public.option_assignments set swatch_hex_2 = 'black' where id = '00000000-0000-0000-0000-0000000037c1'$q$) <> '23514' then
    raise exception 'FAIL: swatch_hex_2 took a non-hex value';
  end if;
  update public.option_assignments set swatch_hex_2 = '#000000' where id = '00000000-0000-0000-0000-0000000037c1';
  if test_helpers.state($q$update public.option_assignments set unavailable_reason_en = 'x' where id = '00000000-0000-0000-0000-0000000037c1'$q$) <> '23514' then
    raise exception 'FAIL: a selectable option took a reason';
  end if;
  if test_helpers.state($q$update public.option_assignments set selectable = false, unavailable_reason_en = '' where id = '00000000-0000-0000-0000-0000000037c1'$q$) <> '23514' then
    raise exception 'FAIL: an empty reason was taken';
  end if;
  if test_helpers.state($q$update public.option_assignments set selectable = null where id = '00000000-0000-0000-0000-0000000037c1'$q$) <> '23502' then
    raise exception 'FAIL: selectable took null';
  end if;
  update public.option_assignments set swatch_hex_2 = null where id = '00000000-0000-0000-0000-0000000037c1';

  -- the package kind
  insert into public.option_assignments (id, brand_id, model_id, kind, vocabulary_id) values
    ('00000000-0000-0000-0000-0000000037c3', '00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e1', 'package', 'test-37-pack');
  if test_helpers.state($q$insert into public.option_assignments (brand_id, model_id, kind, vocabulary_id)
                          values ('00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e1', 'fuel', 'test-37-fuel')$q$) <> '23514' then
    raise exception 'FAIL: an attribute kind (fuel) became an option';
  end if;
  raise notice 'PASS: D26''s columns: defaults on rows written with today''s columns; every check and key; the package kind; a used fuel key is marked and kept';
end $$;

-- ---- 2. the crosswalk ----
do $$
begin
  insert into public.legacy_ids (system, kind, legacy_key, brand_id, model_id, trim_id, vocabulary_id) values
    ('nmesis',   'brand',      'brand-37-one',          '00000000-0000-0000-0000-0000000037f1', null, null, null),
    ('nmesis',   'brand',      'brand-37-two',          '00000000-0000-0000-0000-0000000037f2', null, null, null),
    ('nmesis',   'model',      'model-37-a',            '00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e1', null, null),
    ('nmesis',   'model',      'model-37-a',            '00000000-0000-0000-0000-0000000037f2', '00000000-0000-0000-0000-0000000037e3', null, null),
    ('nmesis',   'trim',       'Base_Grade',            '00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e1', '00000000-0000-0000-0000-0000000037d1', null),
    ('nmesis',   'trim',       'Base_Grade',            '00000000-0000-0000-0000-0000000037f2', '00000000-0000-0000-0000-0000000037e3', '00000000-0000-0000-0000-0000000037d3', null),
    ('nmesis',   'colour',     'Pearl_&_White',         '00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e1', null, 'test-37-white'),
    ('nmesis',   'interior',   'Black_&_Brown',         '00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e1', null, 'test-37-black'),
    ('nmesis',   'cdn_prefix', 'cars/brand-37-one/a/',  '00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e1', null, null),
    ('showcase', 'model',      'model-37-a-showcase',   '00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e1', null, null),
    ('nmesis',   'model',      'model-37-b',            '00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e2', null, null);
  -- Uniqueness where the legacy system keeps keys unique.
  if test_helpers.state($q$insert into public.legacy_ids (system, kind, legacy_key, brand_id) values ('nmesis', 'brand', 'brand-37-one', '00000000-0000-0000-0000-0000000037f2')$q$) <> '23505' then
    raise exception 'FAIL: a brand key mapped twice';
  end if;
  if test_helpers.state($q$insert into public.legacy_ids (system, kind, legacy_key, brand_id, model_id) values ('nmesis', 'model', 'model-37-a', '00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e2')$q$) <> '23505' then
    raise exception 'FAIL: a model key mapped twice in one brand';
  end if;
  if test_helpers.state($q$insert into public.legacy_ids (system, kind, legacy_key, brand_id, model_id) values ('nmesis', 'cdn_prefix', 'cars/brand-37-one/a/', '00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e2')$q$) <> '23505' then
    raise exception 'FAIL: a CDN prefix mapped to two models';
  end if;
  if test_helpers.state($q$insert into public.legacy_ids (system, kind, legacy_key, brand_id, model_id, vocabulary_id) values ('nmesis', 'colour', 'Pearl_&_White', '00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e1', 'test-37-black')$q$) <> '23505' then
    raise exception 'FAIL: a colour key mapped twice in one model';
  end if;
  -- Shapes.
  if test_helpers.state($q$insert into public.legacy_ids (system, kind, legacy_key, brand_id, model_id) values ('nmesis', 'trim', 'No_Trim', '00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e1')$q$) <> '23514' then
    raise exception 'FAIL: a trim row without a trim';
  end if;
  if test_helpers.state($q$insert into public.legacy_ids (system, kind, legacy_key, brand_id, model_id) values ('nmesis', 'colour', 'No_Vocab', '00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e1')$q$) <> '23514' then
    raise exception 'FAIL: a colour row without a vocabulary id';
  end if;
  if test_helpers.state($q$insert into public.legacy_ids (system, kind, legacy_key, brand_id, model_id) values ('nmesis', 'brand', 'brand-x', '00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e1')$q$) <> '23514' then
    raise exception 'FAIL: a brand row with a model';
  end if;
  if test_helpers.state($q$insert into public.legacy_ids (system, kind, legacy_key, brand_id) values ('other', 'brand', 'brand-x', '00000000-0000-0000-0000-0000000037f1')$q$) <> '23514' then
    raise exception 'FAIL: an unknown system';
  end if;
  if test_helpers.state($q$insert into public.legacy_ids (system, kind, legacy_key, brand_id) values ('nmesis', 'grade', 'brand-x', '00000000-0000-0000-0000-0000000037f1')$q$) <> '23514' then
    raise exception 'FAIL: an unknown kind';
  end if;
  if test_helpers.state($q$insert into public.legacy_ids (system, kind, legacy_key, brand_id) values ('nmesis', 'brand', '', '00000000-0000-0000-0000-0000000037f1')$q$) <> '23514'
     or test_helpers.state(format('insert into public.legacy_ids (system, kind, legacy_key, brand_id) values (''nmesis'', ''brand'', %L, ''00000000-0000-0000-0000-0000000037f1'')', E'a\nb')) <> '23514' then
    raise exception 'FAIL: an empty key or a key with a control character';
  end if;
  -- A model of another brand can't be named (composite key).
  if test_helpers.state($q$insert into public.legacy_ids (system, kind, legacy_key, brand_id, model_id) values ('nmesis', 'model', 'model-37-x', '00000000-0000-0000-0000-0000000037f2', '00000000-0000-0000-0000-0000000037e1')$q$) <> '23503' then
    raise exception 'FAIL: a crosswalk row joined a brand to another brand''s model';
  end if;
  -- Rows go with their Engine row.
  delete from public.models where id = '00000000-0000-0000-0000-0000000037e2';
  if exists (select 1 from public.legacy_ids where legacy_key = 'model-37-b') then
    raise exception 'FAIL: a deleted model''s crosswalk row stayed';
  end if;
  raise notice 'PASS: the crosswalk: keys unique where the legacy system keeps them unique, one shape per kind, composite keys, rows go with their Engine row';
end $$;

-- ---- 3. configurator_configs, embed_hosts, option_prices, stock ----
do $$
declare h text;
begin
  if test_helpers.state($q$insert into public.configurator_configs (brand_id, model_id, version, document) values ('00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e1', 1, '[]')$q$) <> '23514'
     or test_helpers.state($q$insert into public.configurator_configs (brand_id, model_id, version, document) values ('00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037e1', 0, '{}')$q$) <> '23514'
     or test_helpers.state($q$insert into public.configurator_configs (brand_id, model_id, version, document) values ('00000000-0000-0000-0000-0000000037f2', '00000000-0000-0000-0000-0000000037e1', 1, '{}')$q$) <> '23503' then
    raise exception 'FAIL: configurator_configs took a non-object, version 0, or another brand''s model';
  end if;

  foreach h in array array['www.site-37.test', 'site-37.test:8443', 'localhost', 'a.b.c.d.test'] loop
    insert into public.embed_hosts (brand_id, host, state) values ('00000000-0000-0000-0000-0000000037f1', h, 'allowed');
  end loop;
  foreach h in array array['https://site.test', 'Site.test', '*.site.test', 'site.test/path', '-site.test', 'site..test', 'site.test:', ''] loop
    if test_helpers.state(format('insert into public.embed_hosts (brand_id, host, state) values (%L, %L, %L)', '00000000-0000-0000-0000-0000000037f1', h, 'blocked')) <> '23514' then
      raise exception 'FAIL: embed_hosts took host %', h;
    end if;
  end loop;
  if test_helpers.state($q$insert into public.embed_hosts (brand_id, host, state) values ('00000000-0000-0000-0000-0000000037f1', 'www.site-37.test', 'blocked')$q$) <> '23505'
     or test_helpers.state($q$insert into public.embed_hosts (brand_id, host, state) values ('00000000-0000-0000-0000-0000000037f1', 'other.test', 'paused')$q$) <> '23514' then
    raise exception 'FAIL: embed_hosts took a host twice, or a state outside allowed / blocked';
  end if;
  insert into public.embed_hosts (brand_id, host, state) values ('00000000-0000-0000-0000-0000000037f2', 'www.site-37.test', 'blocked');

  if test_helpers.state($q$insert into public.option_prices (brand_id, option_assignment_id, market_code, price_amount) values ('00000000-0000-0000-0000-0000000037f2', '00000000-0000-0000-0000-0000000037c1', 'EG', 10)$q$) <> '23503'
     or test_helpers.state($q$insert into public.option_prices (brand_id, option_assignment_id, market_code, price_amount) values ('00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037c1', 'AE', 10)$q$) <> '23503'
     or test_helpers.state($q$insert into public.option_prices (brand_id, option_assignment_id, market_code, price_amount, on_request) values ('00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037c1', 'EG', 10, true)$q$) <> '23514'
     or test_helpers.state($q$insert into public.option_prices (brand_id, option_assignment_id, market_code, price_amount) values ('00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037c1', 'EG', -1)$q$) <> '23514'
     or test_helpers.state($q$insert into public.option_prices (brand_id, option_assignment_id, market_code) values ('00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037c1', 'EG')$q$) <> '23514' then
    raise exception 'FAIL: option_prices took another brand''s option, a market the brand lacks, a price on request, a negative or a missing price';
  end if;

  insert into public.stock (brand_id, market_code, trim_id, exterior_id, interior_id, quantity, status) values
    ('00000000-0000-0000-0000-0000000037f1', 'EG', '00000000-0000-0000-0000-0000000037d1', 'test-37-white', null, 3, 'in_stock');
  if test_helpers.state($q$insert into public.stock (brand_id, market_code, trim_id, exterior_id, interior_id, quantity) values ('00000000-0000-0000-0000-0000000037f1', 'EG', '00000000-0000-0000-0000-0000000037d1', 'test-37-white', null, 1)$q$) <> '23505'
     or test_helpers.state($q$insert into public.stock (brand_id, market_code, trim_id, quantity) values ('00000000-0000-0000-0000-0000000037f1', 'EG', '00000000-0000-0000-0000-0000000037d2', -1)$q$) <> '23514'
     or test_helpers.state($q$insert into public.stock (brand_id, market_code, trim_id, quantity, status) values ('00000000-0000-0000-0000-0000000037f1', 'EG', '00000000-0000-0000-0000-0000000037d2', 1, 'In Stock')$q$) <> '23514'
     or test_helpers.state($q$insert into public.stock (brand_id, market_code, trim_id, quantity) values ('00000000-0000-0000-0000-0000000037f2', 'EG', '00000000-0000-0000-0000-0000000037d1', 1)$q$) <> '23503'
     or test_helpers.state($q$insert into public.stock (brand_id, market_code, trim_id, exterior_id, quantity) values ('00000000-0000-0000-0000-0000000037f1', 'EG', '00000000-0000-0000-0000-0000000037d2', 'no-such-colour', 1)$q$) <> '23503' then
    raise exception 'FAIL: stock took a cell twice, a negative quantity, a bad status, another brand''s trim or an unknown colour';
  end if;
  raise notice 'PASS: configurator_configs, embed_hosts, option_prices and stock hold their checks and keys';
end $$;

-- ---- 4. price_history ----
do $$
declare n int; r public.price_history%rowtype; st text;
begin
  -- A trim price, written as a staff member would (with a trace id), changed, touched and removed.
  perform set_config('request.jwt.claims', (select claims from test_helpers.personas where who = 'ops'), true);
  perform set_config('app.trace_id', 'trace-37-prices', true);
  insert into public.trim_prices (brand_id, trim_id, market_code, price_amount) values
    ('00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037d1', 'EG', 1000000);
  update public.trim_prices set price_amount = 1100000 where trim_id = '00000000-0000-0000-0000-0000000037d1';
  update public.trim_prices set updated_at = now() + interval '1 second' where trim_id = '00000000-0000-0000-0000-0000000037d1';  -- no price change
  update public.trim_prices set price_amount = null, on_request = true where trim_id = '00000000-0000-0000-0000-0000000037d1';
  delete from public.trim_prices where trim_id = '00000000-0000-0000-0000-0000000037d1';
  perform set_config('request.jwt.claims', '', true);
  perform set_config('app.trace_id', '', true);

  select count(*) into n from public.price_history where trim_id = '00000000-0000-0000-0000-0000000037d1';
  if n <> 4 then raise exception 'FAIL: % trim price history rows (want 4: insert, update, update, delete)', n; end if;
  if (select string_agg(change || ':' || coalesce(price_amount::text, 'null') || ':' || on_request, ',' order by changed_at, ctid)
        from public.price_history where trim_id = '00000000-0000-0000-0000-0000000037d1')
     is distinct from 'insert:1000000.00:false,update:1100000.00:false,update:null:true,delete:null:true' then
    raise exception 'FAIL: the trim price history is %',
      (select string_agg(change || ':' || coalesce(price_amount::text, 'null') || ':' || on_request, ',' order by changed_at, ctid)
         from public.price_history where trim_id = '00000000-0000-0000-0000-0000000037d1');
  end if;
  if exists (select 1 from public.price_history where trim_id = '00000000-0000-0000-0000-0000000037d1'
              and (entity <> 'trim' or brand_id <> '00000000-0000-0000-0000-0000000037f1' or market_code <> 'EG'
                   or changed_by is distinct from '00000000-0000-0000-0000-0000000037b1' or trace_id is distinct from 'trace-37-prices'
                   or option_assignment_id is not null)) then
    raise exception 'FAIL: a trim price history row lacks its entity, brand, market, actor or trace id';
  end if;

  -- An option price, by the server (no actor).
  insert into public.option_prices (brand_id, option_assignment_id, market_code, price_amount) values
    ('00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037c1', 'EG', 5000);
  select * into r from public.price_history where option_assignment_id = '00000000-0000-0000-0000-0000000037c1';
  if r.entity <> 'option' or r.change <> 'insert' or r.price_amount <> 5000 or r.changed_by is not null or r.trim_id is not null then
    raise exception 'FAIL: the option price history row is %', row_to_json(r);
  end if;

  -- Append-only, for everyone (the owner included).
  if test_helpers.state('update public.price_history set price_amount = 1') <> '42501'
     or test_helpers.state('delete from public.price_history') <> '42501' then
    raise exception 'CRITICAL: price_history was changed';
  end if;
  -- An option goes, so its price goes, and the history records the delete.
  insert into public.option_prices (brand_id, option_assignment_id, market_code, on_request) values
    ('00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037c3', 'EG', true);
  delete from public.option_assignments where id = '00000000-0000-0000-0000-0000000037c3';
  if (select string_agg(change, ',' order by changed_at, ctid) from public.price_history
       where option_assignment_id = '00000000-0000-0000-0000-0000000037c3') is distinct from 'insert,delete' then
    raise exception 'FAIL: a price removed with its option was not recorded';
  end if;
  raise notice 'PASS: price_history records every price change to a trim or an option (not a touch), with actor and trace id, and is append-only';
end $$;

-- ---- 5. the new tables are closed ----
do $$
declare t text; who text; st text; bad text := '';
begin
  foreach t in array array['public.legacy_ids', 'public.configurator_configs', 'public.embed_hosts',
                           'public.option_prices', 'public.price_history', 'public.stock'] loop
    if not (select relrowsecurity from pg_class where oid = t::regclass) then bad := bad || t || ' RLS off; '; end if;
    if exists (select 1 from pg_policy where polrelid = t::regclass) then bad := bad || t || ' has a policy; '; end if;
    foreach who in array array['anon', 'service_role', 'superadmin', 'brand user'] loop
      st := test_helpers.state_as(who, format('select 1 from %s limit 1', t));
      if st <> '42501' then bad := bad || who || ' read ' || t || ' (' || coalesce(nullif(st, ''), 'ok') || '); '; end if;
      st := test_helpers.state_as(who, format('delete from %s where false', t));
      if st <> '42501' then bad := bad || who || ' could delete from ' || t || ' (' || coalesce(nullif(st, ''), 'ok') || '); '; end if;
      st := test_helpers.state_as(who, format('truncate %s', t));
      if st <> '42501' then bad := bad || who || ' could truncate ' || t || ' (' || coalesce(nullif(st, ''), 'ok') || '); '; end if;
    end loop;
  end loop;
  if bad <> '' then raise exception 'CRITICAL: %', bad; end if;
  raise notice 'PASS: the six new tables have RLS on and no policy, and anon, the service role, staff and brand users can''t read, delete or truncate them';
end $$;

-- ---- 6. access: every RPC, every persona ----
create table test_helpers.calls (rpc text primary key, access text, stmt text);
insert into test_helpers.calls values
  ('admin_set_model_sale_status',        'w', $q$select public.admin_set_model_sale_status('00000000-0000-0000-0000-0000000037e1', 'on_sale')$q$),
  ('admin_set_option_selectable',        'w', $q$select public.admin_set_option_selectable('00000000-0000-0000-0000-0000000037c2', true)$q$),
  ('admin_save_configurator_config',     'w', $q$select public.admin_save_configurator_config('00000000-0000-0000-0000-0000000037e3', '{"ui":{}}')$q$),
  ('admin_catalogue_crosswalk',          'r', $q$select * from public.admin_catalogue_crosswalk('00000000-0000-0000-0000-0000000037f1')$q$),
  ('admin_configurator_config_versions', 'r', $q$select * from public.admin_configurator_config_versions('00000000-0000-0000-0000-0000000037e1')$q$),
  ('admin_configurator_config',          'r', $q$select * from public.admin_configurator_config('00000000-0000-0000-0000-0000000037e1')$q$);
grant select on test_helpers.calls to anon, authenticated, service_role;

do $$
declare c record; p record; st text; want boolean; v_access text; n int := 0;
begin
  for c in select * from test_helpers.calls loop
    -- Not staff, not aal2, not a user: 42501.
    for p in select who from test_helpers.personas where role is null union all select 'anon' union all select 'service_role' loop
      st := test_helpers.state_as(p.who, c.stmt);
      if st <> '42501' then
        raise exception 'CRITICAL: % let % in (state %)', c.rpc, p.who, coalesce(nullif(st, ''), 'ok');
      end if;
      n := n + 1;
    end loop;
    -- The ten roles: A2's table decides.
    for p in select * from test_helpers.personas where role is not null loop
      select x.access into v_access from app_auth.role_area_access x where x.role::text = p.role and x.area = 'catalogue';
      want := case c.access when 'r' then v_access in ('r', 'rw') else v_access = 'rw' end;
      delete from app_auth.staff_write_hits;
      st := test_helpers.state_as(p.who, c.stmt);
      if (st = '') is distinct from want or (not want and st <> '42501') then
        raise exception 'CRITICAL: % for % is state % (want %)', c.rpc, p.who, coalesce(nullif(st, ''), 'ok'), case when want then 'ok' else '42501' end;
      end if;
      n := n + 1;
    end loop;
  end loop;
  -- The table, as this test reads it: writes for owner, ops, artist, tech; reads also for sales,
  -- advisor, marketing, viewer; finance and hr nothing.
  if (select string_agg(x.role::text || '=' || x.access, ',' order by x.role::text) from app_auth.role_area_access x where x.area = 'catalogue')
     is distinct from 'advisor=r,artist=rw,finance=none,hr=none,marketing=r,ops=rw,read_only=r,sales=r,superadmin=rw,tech=rw' then
    raise exception 'FAIL: the catalogue area''s row in A2''s table is not what this test expects';
  end if;
  delete from app_auth.staff_write_hits;
  raise notice 'PASS: % calls: every RPC refuses non-staff, aal1, no aal, switched-off, brand users, anon and the service role (42501), and agrees with A2''s table for the ten roles', n;
end $$;

-- ---- 7. the writes ----
-- 7a. admin_set_model_sale_status
do $$
declare v jsonb; a ops.audit_log; n int;
begin
  v := test_helpers.call_as('artist', $q$select public.admin_set_model_sale_status('00000000-0000-0000-0000-0000000037e1', 'coming_soon', 'trace-37-sale')$q$);
  if v ->> 'sale_status' <> 'coming_soon' or v ->> 'id' <> '00000000-0000-0000-0000-0000000037e1' then
    raise exception 'FAIL: set_model_sale_status returned %', v;
  end if;
  if (select sale_status from public.models where id = '00000000-0000-0000-0000-0000000037e1') <> 'coming_soon' then
    raise exception 'FAIL: the sale status was not saved';
  end if;
  a := test_helpers.last_audit('public.models', '00000000-0000-0000-0000-0000000037e1');
  if a.actor_id is distinct from '00000000-0000-0000-0000-0000000037b4' or a.action <> 'update' or a.area <> 'catalogue'
     or a.trace_id is distinct from 'trace-37-sale' or a.before ->> 'sale_status' <> 'on_sale' or a.after ->> 'sale_status' <> 'coming_soon' then
    raise exception 'FAIL: the sale status audit row is %', row_to_json(a);
  end if;
  -- The same value again: a no-op, no audit row.
  select count(*) into n from ops.audit_log where entity_type = 'public.models' and entity_id = '00000000-0000-0000-0000-0000000037e1';
  v := test_helpers.call_as('artist', $q$select public.admin_set_model_sale_status('00000000-0000-0000-0000-0000000037e1', 'coming_soon')$q$);
  if v ->> 'sale_status' <> 'coming_soon'
     or (select count(*) from ops.audit_log where entity_type = 'public.models' and entity_id = '00000000-0000-0000-0000-0000000037e1') <> n then
    raise exception 'FAIL: setting the same sale status again was not a no-op';
  end if;
  -- Refusals.
  if test_helpers.state_as('ops', $q$select public.admin_set_model_sale_status(null, 'on_sale')$q$) <> '22023'
     or test_helpers.state_as('ops', $q$select public.admin_set_model_sale_status('00000000-0000-0000-0000-0000000037e1', null)$q$) <> '22023'
     or test_helpers.state_as('ops', $q$select public.admin_set_model_sale_status('00000000-0000-0000-0000-0000000037e1', 'hidden')$q$) <> '22023'
     or test_helpers.state_as('ops', $q$select public.admin_set_model_sale_status('00000000-0000-0000-0000-0000000037ff', 'on_sale')$q$) <> 'PT404'
     or test_helpers.state_as('ops', $q$select public.admin_set_model_sale_status('00000000-0000-0000-0000-0000000037e9', 'on_sale')$q$) <> 'PT409' then
    raise exception 'FAIL: set_model_sale_status refusals (22023, 22023, 22023, PT404, PT409)';
  end if;
  -- A refused caller learns nothing about the arguments.
  if test_helpers.state_as('sales', $q$select public.admin_set_model_sale_status(null, 'hidden')$q$) <> '42501' then
    raise exception 'FAIL: a refused caller got an argument error before 42501';
  end if;
  raise notice 'PASS: admin_set_model_sale_status saves, audits (actor, area, trace id, before and after), is a no-op when unchanged, and refuses bad arguments, a missing model and a deleted one';
end $$;

-- 7b. admin_set_option_selectable
do $$
declare v jsonb; a ops.audit_log;
begin
  v := test_helpers.call_as('tech', $q$select public.admin_set_option_selectable('00000000-0000-0000-0000-0000000037c1', false, '  Not with this trim  ', 'غير متاح', 'trace-37-select')$q$);
  if (v ->> 'selectable')::boolean or v ->> 'unavailable_reason_en' <> 'Not with this trim' or v ->> 'unavailable_reason_ar' <> 'غير متاح' then
    raise exception 'FAIL: set_option_selectable returned %', v;
  end if;
  a := test_helpers.last_audit('public.option_assignments', '00000000-0000-0000-0000-0000000037c1');
  if a.actor_id is distinct from '00000000-0000-0000-0000-0000000037b5' or a.area <> 'catalogue' or a.trace_id is distinct from 'trace-37-select'
     or (a.after ->> 'selectable')::boolean or not (a.before ->> 'selectable')::boolean
     or not (a.after -> '_changed') ? 'unavailable_reason_en' or a.after ? 'unavailable_reason_en'
     or a::text like '%Not with this trim%' then
    raise exception 'FAIL: the selectable audit row is % (reasons must be by name only)', row_to_json(a);
  end if;
  -- Not selectable with no reason; then selectable again (the reasons go).
  v := test_helpers.call_as('tech', $q$select public.admin_set_option_selectable('00000000-0000-0000-0000-0000000037c1', false, null, ' ')$q$);
  if (v ->> 'selectable')::boolean or v ->> 'unavailable_reason_en' is not null or v ->> 'unavailable_reason_ar' is not null then
    raise exception 'FAIL: not selectable with no reason returned %', v;
  end if;
  v := test_helpers.call_as('tech', $q$select public.admin_set_option_selectable('00000000-0000-0000-0000-0000000037c1', true)$q$);
  if not (v ->> 'selectable')::boolean then raise exception 'FAIL: selectable again returned %', v; end if;
  if test_helpers.state_as('ops', $q$select public.admin_set_option_selectable(null, true)$q$) <> '22023'
     or test_helpers.state_as('ops', $q$select public.admin_set_option_selectable('00000000-0000-0000-0000-0000000037c1', null)$q$) <> '22023'
     or test_helpers.state_as('ops', $q$select public.admin_set_option_selectable('00000000-0000-0000-0000-0000000037c1', true, 'reason', 'سبب')$q$) <> '22023'
     or test_helpers.state_as('ops', $q$select public.admin_set_option_selectable('00000000-0000-0000-0000-0000000037c1', false, 'reason only in English')$q$) <> '22023'
     or test_helpers.state_as('ops', format('select public.admin_set_option_selectable(%L, false, %L, %L)', '00000000-0000-0000-0000-0000000037c1', repeat('x', 201), 'سبب')) <> '22023'
     or test_helpers.state_as('ops', $q$select public.admin_set_option_selectable('00000000-0000-0000-0000-0000000037ff', true)$q$) <> 'PT404'
     or test_helpers.state_as('ops', $q$select public.admin_set_option_selectable('00000000-0000-0000-0000-0000000037c9', true)$q$) <> 'PT409' then
    raise exception 'FAIL: set_option_selectable refusals (22023 x5, PT404, PT409)';
  end if;
  raise notice 'PASS: admin_set_option_selectable saves (reasons trimmed, both or neither), audits with the reasons by name only, and refuses bad arguments, a missing option and one of a deleted model';
end $$;

-- 7c. admin_save_configurator_config
do $$
declare v jsonb; a ops.audit_log; r public.configurator_configs%rowtype;
begin
  v := test_helpers.call_as('ops', $q$select public.admin_save_configurator_config('00000000-0000-0000-0000-0000000037e1', '{"lightings":[{"id":"day"}],"secret-ish":"not-recorded-37"}', 'trace-37-config')$q$);
  if (v ->> 'version')::int <> 1 or v ->> 'brand_id' <> '00000000-0000-0000-0000-0000000037f1' or v ? 'document'
     or (v ->> 'document_bytes')::int <= 0 or v ->> 'created_by' <> '00000000-0000-0000-0000-0000000037b1' or v ->> 'published_at' is not null then
    raise exception 'FAIL: save_configurator_config returned %', v;
  end if;
  v := test_helpers.call_as('artist', $q$select public.admin_save_configurator_config('00000000-0000-0000-0000-0000000037e1', '{"lightings":[]}')$q$);
  if (v ->> 'version')::int <> 2 then raise exception 'FAIL: the second save is version %', v ->> 'version'; end if;
  select * into r from public.configurator_configs where model_id = '00000000-0000-0000-0000-0000000037e1' and version = 1;
  if r.document <> '{"lightings":[{"id":"day"}],"secret-ish":"not-recorded-37"}'::jsonb then raise exception 'FAIL: version 1 holds %', r.document; end if;
  a := test_helpers.last_audit('public.configurator_configs', r.id::text);
  if a.actor_id is distinct from '00000000-0000-0000-0000-0000000037b1' or a.action <> 'insert' or a.area <> 'catalogue'
     or a.trace_id is distinct from 'trace-37-config' or (a.after ->> 'version')::int <> 1
     or not (a.after -> '_changed') ? 'document' or a::text like '%not-recorded-37%' then
    raise exception 'FAIL: the config audit row is % (the document must be by name only)', row_to_json(a);
  end if;
  if test_helpers.state_as('ops', $q$select public.admin_save_configurator_config(null, '{}')$q$) <> '22023'
     or test_helpers.state_as('ops', $q$select public.admin_save_configurator_config('00000000-0000-0000-0000-0000000037e1', null)$q$) <> '22023'
     or test_helpers.state_as('ops', $q$select public.admin_save_configurator_config('00000000-0000-0000-0000-0000000037e1', '[1]')$q$) <> '22023'
     or test_helpers.state_as('ops', $q$select public.admin_save_configurator_config('00000000-0000-0000-0000-0000000037e1', '"x"')$q$) <> '22023'
     or test_helpers.state_as('ops', format('select public.admin_save_configurator_config(%L, %L::jsonb)', '00000000-0000-0000-0000-0000000037e1',
                                            jsonb_build_object('big', (select string_agg(md5(i::text), '') from generate_series(1, 40000) i)))) <> '22023'
     or test_helpers.state_as('ops', $q$select public.admin_save_configurator_config('00000000-0000-0000-0000-0000000037ff', '{}')$q$) <> 'PT404'
     or test_helpers.state_as('ops', $q$select public.admin_save_configurator_config('00000000-0000-0000-0000-0000000037e9', '{}')$q$) <> 'PT409' then
    raise exception 'FAIL: save_configurator_config refusals (22023 x5, PT404, PT409)';
  end if;
  raise notice 'PASS: admin_save_configurator_config saves numbered versions with the model''s brand and the caller, audits with the document by name only, and refuses non-objects, more than 1 MB, a missing model and a deleted one';
end $$;

-- 7d. the rate limit: the 61st write in a minute raises PT429, for each write RPC.
do $$
declare c record;
begin
  for c in select * from test_helpers.calls where access = 'w' loop
    delete from app_auth.staff_write_hits;
    insert into app_auth.staff_write_hits (user_id, window_start, hits)
    values ('00000000-0000-0000-0000-0000000037b1', date_trunc('minute', now()), app_auth.staff_write_limit());
    if test_helpers.state_as('ops', c.stmt) <> 'PT429' then
      raise exception 'CRITICAL: % was not rate limited', c.rpc;
    end if;
  end loop;
  delete from app_auth.staff_write_hits;
  raise notice 'PASS: each write RPC takes a slot of the per-user limit and raises PT429 over it';
end $$;

-- ---- 8. the reads ----
do $$
declare v jsonb;
begin
  v := test_helpers.rows_as('sales', $q$select * from public.admin_catalogue_crosswalk('00000000-0000-0000-0000-0000000037f1')$q$);
  if (select string_agg(e ->> 'system' || '/' || (e ->> 'kind') || '/' || (e ->> 'legacy_key'), ',' order by o) from jsonb_array_elements(v) with ordinality x(e, o))
     is distinct from 'nmesis/brand/brand-37-one,nmesis/cdn_prefix/cars/brand-37-one/a/,nmesis/colour/Pearl_&_White,nmesis/interior/Black_&_Brown,nmesis/model/model-37-a,nmesis/trim/Base_Grade,showcase/model/model-37-a-showcase' then
    raise exception 'FAIL: the crosswalk read returned %', v;
  end if;
  if exists (select 1 from jsonb_array_elements(v) e where e ->> 'brand_id' <> '00000000-0000-0000-0000-0000000037f1') then
    raise exception 'FAIL: the crosswalk read crossed brands';
  end if;
  v := test_helpers.rows_as('sales', $q$select * from public.admin_catalogue_crosswalk('00000000-0000-0000-0000-0000000037f2', '00000000-0000-0000-0000-0000000037e3')$q$);
  if jsonb_array_length(v) <> 2 or exists (select 1 from jsonb_array_elements(v) e where e ->> 'model_id' <> '00000000-0000-0000-0000-0000000037e3') then
    raise exception 'FAIL: the crosswalk model filter returned %', v;
  end if;
  if test_helpers.state_as('sales', $q$select * from public.admin_catalogue_crosswalk(null)$q$) <> '22023' then
    raise exception 'FAIL: the crosswalk read took no brand';
  end if;

  v := test_helpers.rows_as('marketing', $q$select * from public.admin_configurator_config_versions('00000000-0000-0000-0000-0000000037e1')$q$);
  if (select string_agg(e ->> 'version', ',' order by o) from jsonb_array_elements(v) with ordinality x(e, o)) is distinct from '2,1'
     or exists (select 1 from jsonb_array_elements(v) e where e ? 'document' or (e ->> 'document_bytes')::int <= 0) then
    raise exception 'FAIL: the versions read returned %', v;
  end if;
  v := test_helpers.rows_as('read_only', $q$select * from public.admin_configurator_config('00000000-0000-0000-0000-0000000037e1')$q$);
  if jsonb_array_length(v) <> 1 or (v -> 0 ->> 'version')::int <> 2 or v -> 0 -> 'document' <> '{"lightings":[]}'::jsonb then
    raise exception 'FAIL: the newest config read returned %', v;
  end if;
  v := test_helpers.rows_as('advisor', $q$select * from public.admin_configurator_config('00000000-0000-0000-0000-0000000037e1', 1)$q$);
  if jsonb_array_length(v) <> 1 or (v -> 0 ->> 'version')::int <> 1 then raise exception 'FAIL: version 1 read returned %', v; end if;
  v := test_helpers.rows_as('advisor', $q$select * from public.admin_configurator_config('00000000-0000-0000-0000-0000000037e1', 9)$q$);
  if jsonb_array_length(v) <> 0 then raise exception 'FAIL: a missing version returned rows'; end if;
  v := test_helpers.rows_as('advisor', $q$select * from public.admin_configurator_config('00000000-0000-0000-0000-0000000037e2')$q$);
  if jsonb_array_length(v) <> 0 then raise exception 'FAIL: a model with no config returned rows'; end if;
  if test_helpers.state_as('advisor', $q$select * from public.admin_configurator_config(null)$q$) <> '22023'
     or test_helpers.state_as('advisor', $q$select * from public.admin_configurator_config('00000000-0000-0000-0000-0000000037e1', 0)$q$) <> '22023'
     or test_helpers.state_as('advisor', $q$select * from public.admin_configurator_config_versions(null)$q$) <> '22023' then
    raise exception 'FAIL: the config reads took a null model or version 0';
  end if;
  raise notice 'PASS: the crosswalk read (one brand, optionally one model, ordered), the versions read (newest first, no documents) and the config read (newest or a given version)';
end $$;

-- ---- 9. the adopted tables and today's readers and writers ----
do $$
declare c record; st text; n int; v jsonb;
begin
  for c in
    select a.attrelid::regclass::text as tbl, a.attname, a.attnotnull, a.atthasdef
      from pg_attribute a
     where a.attrelid in ('accounts.organisation_brands'::regclass, 'ops.shared_configs'::regclass, 'analytics.daily_model_stats'::regclass)
       and a.attname in ('brand_uuid', 'model_uuid') and not a.attisdropped
  loop
    if c.attnotnull or c.atthasdef then raise exception 'CRITICAL: %.% is not null or has a default', c.tbl, c.attname; end if;
  end loop;
  select count(*) into n from pg_attribute
   where attrelid in ('accounts.organisation_brands'::regclass, 'ops.shared_configs'::regclass, 'analytics.daily_model_stats'::regclass)
     and attname in ('brand_uuid', 'model_uuid') and not attisdropped;
  if n <> 4 then raise exception 'FAIL: % brand_uuid / model_uuid columns on the adopted tables (want 4)', n; end if;
  if (select string_agg(conrelid::regclass || '.' || conname || ':' || convalidated || ':' || confdeltype::text, ',' order by conname)
        from pg_constraint where contype = 'f' and conname like '%\_uuid\_fkey'
         and conrelid in ('accounts.organisation_brands'::regclass, 'ops.shared_configs'::regclass, 'analytics.daily_model_stats'::regclass))
     is distinct from 'analytics.daily_model_stats.daily_model_stats_brand_uuid_fkey:false:r,analytics.daily_model_stats.daily_model_stats_model_uuid_fkey:false:r,accounts.organisation_brands.organisation_brands_brand_uuid_fkey:false:r,ops.shared_configs.shared_configs_brand_uuid_fkey:false:r' then
    raise exception 'FAIL: the adopted tables'' foreign keys are %',
      (select string_agg(conrelid::regclass || '.' || conname || ':' || convalidated || ':' || confdeltype::text, ',' order by conname)
         from pg_constraint where contype = 'f' and conname like '%\_uuid\_fkey'
          and conrelid in ('accounts.organisation_brands'::regclass, 'ops.shared_configs'::regclass, 'analytics.daily_model_stats'::regclass));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'daily_model_stats_model_uuid_brand_ck'
                  and conrelid = 'analytics.daily_model_stats'::regclass and not convalidated) then
    raise exception 'FAIL: daily_model_stats_model_uuid_brand_ck is missing or validated';
  end if;
  -- The adopted tables keep their staff policies only (ADR 0027 point 5): no new policy.
  if exists (select 1 from pg_policies where schemaname || '.' || tablename in ('accounts.organisation_brands', 'ops.shared_configs', 'analytics.daily_model_stats')
              and policyname not like '%_staff_read') then
    raise exception 'CRITICAL: an adopted table has a policy other than its staff read';
  end if;

  -- Today's writers, as the service role (the configurator server's and the Studio's server-side
  -- role on these tables), with today's columns only.
  insert into accounts.organisations (id, name) values ('00000000-0000-0000-0000-0000000037d9', 'Client 37');
  perform test_helpers.be('service_role');
  insert into ops.shared_configs (id, brand_id, model_id, data) values ('cfg-37-a', 'brand-37-one', 'model-37-a', '{"c":"white"}');
  insert into analytics.daily_model_stats (day, brand_id, model_id, opens, sessions) values ('2026-11-02', 'brand-37-one', 'model-37-a', 3, 2);
  update analytics.daily_model_stats set opens = 4 where brand_id = 'brand-37-one' and day = '2026-11-02';
  insert into accounts.organisation_brands (org_id, brand_id) values ('00000000-0000-0000-0000-0000000037d9', 'brand-37-one');
  select count(*) into n from ops.shared_configs where id = 'cfg-37-a' and brand_uuid is null;
  if n <> 1 then raise exception 'FAIL: the service role could not read its shared link back'; end if;
  perform test_helpers.back();
  if (select count(*) from analytics.daily_model_stats where brand_id = 'brand-37-one' and brand_uuid is null and model_uuid is null and opens = 4) <> 1
     or (select count(*) from accounts.organisation_brands where brand_id = 'brand-37-one' and brand_uuid is null) <> 1 then
    raise exception 'FAIL: today''s writes did not land as before (new columns null)';
  end if;

  -- The rollup the configurator server runs still writes its rows (named columns).
  insert into analytics.events (at, brand_id, model_id, kind, session) values
    ('2026-11-05 10:00:00+00', 'brand-37-one', 'model-37-a', 'opened', 's37');
  perform analytics.rollup_day('2026-11-05');
  if (select count(*) from analytics.daily_model_stats where day = '2026-11-05' and brand_id = 'brand-37-one' and brand_uuid is null) <> 1 then
    raise exception 'FAIL: analytics.rollup_day did not write its row';
  end if;

  -- A set brand_uuid must exist, and holds its brand (on delete restrict); the model must be that
  -- brand's.
  if test_helpers.state($q$update ops.shared_configs set brand_uuid = '00000000-0000-0000-0000-0000000037ff' where id = 'cfg-37-a'$q$) <> '23503'
     or test_helpers.state($q$update analytics.daily_model_stats set brand_uuid = '00000000-0000-0000-0000-0000000037f2', model_uuid = '00000000-0000-0000-0000-0000000037e1' where brand_id = 'brand-37-one'$q$) <> '23503'
     or test_helpers.state($q$update analytics.daily_model_stats set model_uuid = '00000000-0000-0000-0000-0000000037ff' where brand_id = 'brand-37-one'$q$) <> '23514' then
    raise exception 'FAIL: a brand_uuid / model_uuid that doesn''t match an Engine row (or a model without its brand) was taken';
  end if;
  update ops.shared_configs set brand_uuid = '00000000-0000-0000-0000-0000000037f1' where id = 'cfg-37-a';
  update analytics.daily_model_stats set brand_uuid = '00000000-0000-0000-0000-0000000037f1', model_uuid = '00000000-0000-0000-0000-0000000037e1' where brand_id = 'brand-37-one';
  update accounts.organisation_brands set brand_uuid = '00000000-0000-0000-0000-0000000037f1' where brand_id = 'brand-37-one';
  if test_helpers.state($q$delete from public.brands where id = '00000000-0000-0000-0000-0000000037f1'$q$) <> '23503'
     or test_helpers.state($q$delete from public.models where id = '00000000-0000-0000-0000-0000000037e1'$q$) <> '23503' then
    raise exception 'CRITICAL: a brand or model still named by an adopted row was deleted';
  end if;

  -- Today's Engine writers and the public read: a trim price with today's columns, and the
  -- showroom read for a live brand.
  insert into public.trim_prices (brand_id, trim_id, market_code, price_amount) values
    ('00000000-0000-0000-0000-0000000037f2', '00000000-0000-0000-0000-0000000037d3', 'EG', 900000);
  update public.brands set status = 'live' where id = '00000000-0000-0000-0000-0000000037f2';
  update public.brand_markets set live = true, subdomain = 'b37-eg' where brand_id = '00000000-0000-0000-0000-0000000037f2';
  insert into public.car_markets (brand_id, model_id, market_code) values
    ('00000000-0000-0000-0000-0000000037f2', '00000000-0000-0000-0000-0000000037e3', 'EG');
  update public.models set publish_state = 'published' where id = '00000000-0000-0000-0000-0000000037e3';
  update public.trims set publish_state = 'published' where id = '00000000-0000-0000-0000-0000000037d3';
  perform test_helpers.be('anon');
  v := public.showroom_catalog('b37-eg');
  perform test_helpers.back();
  if v is null or v::text not like '%model-37-a%' then
    raise exception 'FAIL: the public showroom read no longer returns a live brand''s published model: %', left(v::text, 200);
  end if;
  raise notice 'PASS: the adopted tables: brand_uuid / model_uuid nullable, no default, foreign keys NOT VALID and restrictive, no new policy; today''s service-role writes, the rollup, the Engine''s writers and the public showroom read work as before';
end $$;

-- ---- 10. the new functions, and no browser DML ----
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
        ('app_auth.mark_trim_fuel_vocabulary_used()',                        true,  'v', ''),
        ('app_auth.price_history_append_only()',                             false, 'v', ''),
        ('app_auth.record_price_change()',                                   true,  'v', ''),
        ('public.admin_set_model_sale_status(uuid,text,text)',               true,  'v', 'authenticated'),
        ('public.admin_set_option_selectable(uuid,boolean,text,text,text)',  true,  'v', 'authenticated'),
        ('public.admin_save_configurator_config(uuid,jsonb,text)',           true,  'v', 'authenticated'),
        ('public.admin_catalogue_crosswalk(uuid,uuid)',                      true,  's', 'authenticated'),
        ('public.admin_configurator_config_versions(uuid)',                  true,  's', 'authenticated'),
        ('public.admin_configurator_config(uuid,integer)',                   true,  's', 'authenticated')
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
  if exists (select 1 from app_auth.adopted_exposure()) then
    raise exception 'CRITICAL: the adopted schemas are exposed';
  end if;
  if exists (select 1 from app_auth.browser_table_dml()) then
    raise exception 'CRITICAL: a browser can write a table: %',
      (select string_agg(grantee || ' ' || privilege || ' ' || object_schema || '.' || object_name, '; ') from app_auth.browser_table_dml());
  end if;
  raise notice 'PASS: every new function as the migration says; no browser DML; the adopted schemas unexposed:%', line;
end $$;

-- ---- 11. another apply changes nothing (rows included) ----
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
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts') and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S', 'i')
    union all
    select 'policy ' || polrelid::regclass || ' ' || polname || ' ' || pg_get_expr(polqual, polrelid)
      from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts')
    union all
    select 'enum ' || enumtypid::regtype || ' ' || enumlabel || ' ' || enumsortorder
      from pg_enum where enumtypid = 'public.option_kind'::regtype
    union all
    select 'column ' || attrelid::regclass || '.' || attname || ' ' || format_type(atttypid, atttypmod) || ' ' || attnotnull
           || ' ' || atthasdef || ' ' || attnum || ' ' || coalesce(col_description(attrelid, attnum), '')
      from pg_attribute
     where attrelid in ('public.models'::regclass, 'public.trims'::regclass, 'public.option_assignments'::regclass,
                        'accounts.organisation_brands'::regclass, 'ops.shared_configs'::regclass, 'analytics.daily_model_stats'::regclass,
                        'public.legacy_ids'::regclass, 'public.configurator_configs'::regclass, 'public.embed_hosts'::regclass,
                        'public.option_prices'::regclass, 'public.price_history'::regclass, 'public.stock'::regclass)
       and attnum > 0 and not attisdropped
    union all
    select 'constraint ' || conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid) || ' ' || convalidated
      from pg_constraint
     where conrelid in ('public.models'::regclass, 'public.trims'::regclass, 'public.option_assignments'::regclass,
                        'accounts.organisation_brands'::regclass, 'ops.shared_configs'::regclass, 'analytics.daily_model_stats'::regclass,
                        'public.legacy_ids'::regclass, 'public.configurator_configs'::regclass, 'public.embed_hosts'::regclass,
                        'public.option_prices'::regclass, 'public.price_history'::regclass, 'public.stock'::regclass)
    union all
    select 'trigger ' || tgrelid::regclass || ' ' || tgname || ' ' || tgfoid::regprocedure
      from pg_trigger where not tgisinternal
       and tgrelid in ('public.models'::regclass, 'public.trims'::regclass, 'public.option_assignments'::regclass,
                       'public.trim_prices'::regclass, 'public.configurator_configs'::regclass, 'public.embed_hosts'::regclass,
                       'public.option_prices'::regclass, 'public.price_history'::regclass, 'public.stock'::regclass)
    union all
    select 'audited ' || entity_type || ' ' || area || ' ' || key_columns::text || ' ' || value_columns::text || ' ' || money_columns::text
      from app_auth.audited_tables
    union all select 'model '   || m::text from public.models m where m.brand_id in ('00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037f2')
    union all select 'option '  || o::text from public.option_assignments o where o.brand_id = '00000000-0000-0000-0000-0000000037f1'
    union all select 'trim '    || t::text from public.trims t where t.brand_id in ('00000000-0000-0000-0000-0000000037f1', '00000000-0000-0000-0000-0000000037f2')
    union all select 'legacy '  || l::text from public.legacy_ids l
    union all select 'config '  || c::text from public.configurator_configs c
    union all select 'history ' || h::text from public.price_history h
    union all select 'link '    || s::text from ops.shared_configs s
    union all select 'stats '   || d::text from analytics.daily_model_stats d
    union all select 'org '     || b::text from accounts.organisation_brands b
    union all select 'audit '   || count(*)::text from ops.audit_log
  ) s
$$;
insert into test_helpers.fp select 'catalogue', test_helpers.fingerprint();

\ir ../migrations/20261216220000_catalogue_expand.sql
-- A later version replaces one of these functions, so it follows, as it does on the live project.
\ir ../migrations/20261231490000_car_prices_writes.sql

do $$
begin
  if (select v from test_helpers.fp where k = 'catalogue') is distinct from test_helpers.fingerprint() then
    raise exception 'FAIL: another apply changed functions, grants, policies, enum values, columns, constraints, triggers, the audit allow-lists or rows';
  end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing (functions, grants, policies, the option kinds, columns, constraints, triggers, audit allow-lists, and every row)';
end $$;

rollback;
