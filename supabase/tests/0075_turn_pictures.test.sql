-- 0075_turn_pictures.test.sql
-- Migration 20261231350000_turn_pictures.sql (A12: a car's turn pictures in the private bucket car-pictures).
-- Speaks to storage.objects as the Storage API does: as the signed-in role, with the person's claims.
-- Proves:
--   1. who sees a turn picture: the Catalogue's readers and nobody else, of all ten roles and the people without one;
--   2. who saves and replaces one: those who may change the Catalogue; nobody deletes; nobody else is told
--      whether a car exists;
--   3. the name: only a real car's, exactly as written; every near miss is refused; the car's own picture
--      still works; the same name in another bucket is refused;
--   4. another apply changes nothing.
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
  ('00000000-0000-0000-0000-0000000075a0'), ('00000000-0000-0000-0000-0000000075a1'), ('00000000-0000-0000-0000-0000000075c0'), ('00000000-0000-0000-0000-0000000075b0'), ('00000000-0000-0000-0000-0000000075b1'), ('00000000-0000-0000-0000-0000000075b2'), ('00000000-0000-0000-0000-0000000075b3'), ('00000000-0000-0000-0000-0000000075b4'), ('00000000-0000-0000-0000-0000000075b5'), ('00000000-0000-0000-0000-0000000075b6'), ('00000000-0000-0000-0000-0000000075b7'), ('00000000-0000-0000-0000-0000000075b8'), ('00000000-0000-0000-0000-0000000075b9');
insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-0000000075f1', 'brand-75', 'Brand 75', 'draft');
insert into public.models (id, brand_id, slug, name_en, name_ar) values
  ('00000000-0000-0000-0000-0000000075f2', '00000000-0000-0000-0000-0000000075f1', 'model-75', 'Model 75', 'Model 75');
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000075a1', '00000000-0000-0000-0000-0000000075f1', 'brand_admin', null, true, 'Brand Person 75'),
  ('00000000-0000-0000-0000-0000000075c0', null, null, 'superadmin', false, 'Off Person 75'),
  ('00000000-0000-0000-0000-0000000075b0', null, null, 'superadmin', true, 'Staff superadmin 75'),
  ('00000000-0000-0000-0000-0000000075b1', null, null, 'ops', true, 'Staff ops 75'),
  ('00000000-0000-0000-0000-0000000075b2', null, null, 'sales', true, 'Staff sales 75'),
  ('00000000-0000-0000-0000-0000000075b3', null, null, 'finance', true, 'Staff finance 75'),
  ('00000000-0000-0000-0000-0000000075b4', null, null, 'artist', true, 'Staff artist 75'),
  ('00000000-0000-0000-0000-0000000075b5', null, null, 'tech', true, 'Staff tech 75'),
  ('00000000-0000-0000-0000-0000000075b6', null, null, 'advisor', true, 'Staff advisor 75'),
  ('00000000-0000-0000-0000-0000000075b7', null, null, 'marketing', true, 'Staff marketing 75'),
  ('00000000-0000-0000-0000-0000000075b8', null, null, 'hr', true, 'Staff hr 75'),
  ('00000000-0000-0000-0000-0000000075b9', null, null, 'read_only', true, 'Staff read_only 75');

create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into test_helpers.personas values
  ('no profile', '{"sub":"00000000-0000-0000-0000-0000000075a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin', '{"sub":"00000000-0000-0000-0000-0000000075c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin', '{"sub":"00000000-0000-0000-0000-0000000075b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal', '{"sub":"00000000-0000-0000-0000-0000000075b0","role":"authenticated"}', null),
  ('superadmin, anon role', '{"sub":"00000000-0000-0000-0000-0000000075b0","role":"anon","aal":"aal2"}', null),
  ('aal2, no sub', '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims', '{}', null),
  ('brand user', '{"sub":"00000000-0000-0000-0000-0000000075a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin', '{"sub":"00000000-0000-0000-0000-0000000075b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops', '{"sub":"00000000-0000-0000-0000-0000000075b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales', '{"sub":"00000000-0000-0000-0000-0000000075b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance', '{"sub":"00000000-0000-0000-0000-0000000075b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist', '{"sub":"00000000-0000-0000-0000-0000000075b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech', '{"sub":"00000000-0000-0000-0000-0000000075b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor', '{"sub":"00000000-0000-0000-0000-0000000075b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing', '{"sub":"00000000-0000-0000-0000-0000000075b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr', '{"sub":"00000000-0000-0000-0000-0000000075b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only', '{"sub":"00000000-0000-0000-0000-0000000075b9","role":"authenticated","aal":"aal2"}', 'read_only');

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

-- Supabase refuses a direct delete here unless this is on, as the Storage API sets it: on, only the policies
-- stand in the way of one.
select set_config('storage.allow_delete_query', 'true', true);
insert into public.configurator_cars (brand_id, model_id, brand_key, model_key, is_main, brand_name, model_name) values
  ('00000000-0000-0000-0000-0000000075f1', '00000000-0000-0000-0000-0000000075f2', 'fx75',   'one', true,  'Fx', 'One'),
  ('00000000-0000-0000-0000-0000000075f1', '00000000-0000-0000-0000-0000000075f2', 'fx75-y', 'one', false, 'Fx', 'One');
insert into storage.buckets (id, name, public) values ('other-75', 'other-75', false);
insert into storage.objects (bucket_id, name) values
  ('car-pictures', 'turn/fx75.one.0a1b2c3d.16.webp'), ('other-75', 'fx75.one.webp'), ('other-75', 'secret-75.pdf');

-- The rows a statement reached, or the SQLSTATE that refused it.
create function test_helpers.tried(stmt text) returns text language plpgsql as $$
declare n int;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n::text;
exception when others then
  return sqlstate;
end $$;
grant execute on all functions in schema test_helpers to anon, authenticated, service_role;

-- ---- 1 and 2. who sees, saves, replaces and deletes ----
do $$
declare
  p record; got text; n int := 0; r boolean; w boolean;
  readers constant text[] := array['superadmin', 'ops', 'sales', 'artist', 'tech', 'advisor', 'marketing', 'read_only'];
  writers constant text[] := array['superadmin', 'ops', 'artist', 'tech'];
begin
  for p in select who, role from test_helpers.personas union all values ('anon', null) loop
    r := coalesce(p.role = any (readers), false);
    w := coalesce(p.role = any (writers), false);
    perform test_helpers.be(p.who);
    -- The Storage API takes the database role from the token's own claim.
    if p.who = 'superadmin, anon role' then execute 'set local role anon'; end if;
    got := test_helpers.tried('select 1 from storage.objects');  -- of every bucket
    if (got = '1') <> r or got not in ('0', '1', '42501') then
      raise exception 'CRITICAL: % sees % files (may see the picture: %)', p.who, got, r; end if;
    got := test_helpers.tried('insert into storage.objects (bucket_id, name) values (''car-pictures'', ''turn/fx75-y.one.0a1b2c3d.1.webp'')');
    if (got = '1') <> w then raise exception 'CRITICAL: % adding a turn picture: % (may: %)', p.who, got, w; end if;
    got := test_helpers.tried('update storage.objects set metadata = ''{"v":2}'' where bucket_id = ''car-pictures'' and name = ''turn/fx75.one.0a1b2c3d.16.webp''');
    if (got = '1') <> w then raise exception 'CRITICAL: % replacing a turn picture: % (may: %)', p.who, got, w; end if;
    foreach got in array array[
      test_helpers.tried('insert into storage.objects (bucket_id, name) values (''other-75'', ''turn/fx75.one.0a1b2c3d.2.webp'')'),
      test_helpers.tried('insert into storage.objects (bucket_id, name) values (''car-pictures'', ''turn/nobody.one.0a1b2c3d.2.webp'')'),
      test_helpers.tried('update storage.objects set name = ''turn/nobody.one.0a1b2c3d.2.webp'' where bucket_id = ''car-pictures'''),
      test_helpers.tried('delete from storage.objects')] loop
      if got not in ('0', '42501') then raise exception 'CRITICAL: % did what nobody may (%)', p.who, got; end if;
    end loop;
    if p.who not in ('anon', 'superadmin, anon role') and app_auth.may_save_car_picture('turn/fx75.one.0a1b2c3d.16.webp') <> w then
      raise exception 'CRITICAL: % is told whether a car exists', p.who; end if;
    perform test_helpers.back();
    delete from storage.objects where name = 'turn/fx75-y.one.0a1b2c3d.1.webp' and bucket_id = 'car-pictures';
    n := n + 1;
  end loop;
  if n <> 19 then raise exception 'FAIL: % people tried, want 19', n; end if;
  raise notice 'PASS: % people see and save turn pictures only as the owner''s table says', n;
end $$;

-- ---- 3. the name, asked as the owner ----
do $$
declare
  x text; h constant text := '0a1b2c3d';
begin
  perform test_helpers.be('superadmin');
  foreach x in array array[
    'fx75.one.webp', 'fx75-y.one.webp',
    'turn/fx75.one.' || h || '.1.webp', 'turn/fx75.one.' || h || '.999.webp', 'turn/fx75-y.one.' || h || '.16.webp'] loop
    if app_auth.may_save_car_picture(x) is not true then raise exception 'FAIL: % is refused', x; end if;
  end loop;
  foreach x in array array[
    -- another car, a longer or shorter id, capitals
    'turn/nobody.one.' || h || '.1.webp', 'turn/fx75.two.' || h || '.1.webp', 'turn/fx75.on.' || h || '.1.webp',
    'turn/fx75.onee.' || h || '.1.webp', 'turn/FX75.one.' || h || '.1.webp',
    -- the hex: missing, short, long, capitals, not hex
    'turn/fx75.one.1.webp', 'turn/fx75.one.0a1b2c3.1.webp', 'turn/fx75.one.0a1b2c3d4.1.webp',
    'turn/fx75.one.0A1B2C3D.1.webp', 'turn/fx75.one.0a1b2c3g.1.webp',
    -- the number: missing, 0, leading 0, too long, a sign, a fraction, another script's digit
    'turn/fx75.one.' || h || '.webp', 'turn/fx75.one.' || h || '.0.webp', 'turn/fx75.one.' || h || '.01.webp',
    'turn/fx75.one.' || h || '.1000.webp', 'turn/fx75.one.' || h || '.-1.webp', 'turn/fx75.one.' || h || '.1.5.webp',
    'turn/fx75.one.' || h || '.' || chr(1633) || '.webp',
    -- the folder and the ends of the name
    'fx75.one.' || h || '.1.webp', '/turn/fx75.one.' || h || '.1.webp', 'turn//fx75.one.' || h || '.1.webp',
    'Turn/fx75.one.' || h || '.1.webp', 'x/turn/fx75.one.' || h || '.1.webp', 'turn/../fx75.one.' || h || '.1.webp',
    'turn/fx75.one.webp', 'turn/x/fx75.one.' || h || '.1.webp', 'turn/fx75.one.' || h || '.1.png',
    'turn/fx75.one.' || h || '.1.webp.html', 'turn/fx75.one.' || h || '.1webp', 'turn/fx75.one.' || h || '.1.webp' || chr(10),
    'turn/fx75.one.' || h || '.1.webp ', chr(10) || 'turn/fx75.one.' || h || '.1.webp', 'turn/', ''] loop
    if app_auth.may_save_car_picture(x) is not false then raise exception 'CRITICAL: "%" is taken', x; end if;
  end loop;
  if app_auth.may_save_car_picture(null) is true then raise exception 'CRITICAL: no name is taken'; end if;
  perform test_helpers.back();
  raise notice 'PASS: only a real car''s name, exactly as written';
end $$;

-- ---- 4. applying again ----
create table test_helpers.fp (v text);
create function test_helpers.fingerprint() returns text language sql stable as $$
  select md5(string_agg(x, E'\n' order by x)) from (
    select p.oid::regprocedure::text || md5(p.prosrc) || p.prosecdef || coalesce(p.proacl::text, '') || coalesce(p.proconfig::text, '') as x
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'app_auth')
    union all
    select policyname || roles::text || cmd || coalesce(qual, '') || coalesce(with_check, '') from pg_policies where schemaname in ('storage', 'public')
    union all
    select 'bucket ' || b.id || b.public || coalesce(b.file_size_limit::text, '') || coalesce(b.allowed_mime_types::text, '') from storage.buckets b) s
$$;
insert into test_helpers.fp select test_helpers.fingerprint();
\ir ../migrations/20261231350000_turn_pictures.sql

do $$
begin
  if (select v from test_helpers.fp) is distinct from test_helpers.fingerprint() then raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
