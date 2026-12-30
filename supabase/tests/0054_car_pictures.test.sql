-- 0054_car_pictures.test.sql
-- Migration 20261231150000_car_pictures.sql (A12: the private bucket for the admin's car pictures). Speaks
-- to storage.objects as the Storage API does: as the signed-in role, with the person's claims.
-- Proves:
--   1. who sees: each of the ten roles as the owner's table says for the Catalogue, and nobody else (aal1,
--      no aal, a switched-off profile, no profile, a brand user, no sub, empty claims, anon);
--   2. who saves: those who may change the Catalogue, only a real car's own file, only in this bucket;
--      replacing too; nobody deletes; nobody else is told whether a car exists;
--   3. another bucket's files stay as they were, seen by nobody new;
--   4. the bucket is private, WebP only, 200 KB; one made public by hand is put back; another apply
--      changes nothing.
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
  ('00000000-0000-0000-0000-0000000054a0'), ('00000000-0000-0000-0000-0000000054a1'), ('00000000-0000-0000-0000-0000000054c0'), ('00000000-0000-0000-0000-0000000054b0'), ('00000000-0000-0000-0000-0000000054b1'), ('00000000-0000-0000-0000-0000000054b2'), ('00000000-0000-0000-0000-0000000054b3'), ('00000000-0000-0000-0000-0000000054b4'), ('00000000-0000-0000-0000-0000000054b5'), ('00000000-0000-0000-0000-0000000054b6'), ('00000000-0000-0000-0000-0000000054b7'), ('00000000-0000-0000-0000-0000000054b8'), ('00000000-0000-0000-0000-0000000054b9');
insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-0000000054f1', 'brand-54', 'Brand 54', 'draft');
insert into public.models (id, brand_id, slug, name_en, name_ar) values
  ('00000000-0000-0000-0000-0000000054f2', '00000000-0000-0000-0000-0000000054f1', 'model-54', 'Model 54', 'Model 54');
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000054a1', '00000000-0000-0000-0000-0000000054f1', 'brand_admin', null, true, 'Brand Person 54'),
  ('00000000-0000-0000-0000-0000000054c0', null, null, 'superadmin', false, 'Off Person 54'),
  ('00000000-0000-0000-0000-0000000054b0', null, null, 'superadmin', true, 'Staff superadmin 54'),
  ('00000000-0000-0000-0000-0000000054b1', null, null, 'ops', true, 'Staff ops 54'),
  ('00000000-0000-0000-0000-0000000054b2', null, null, 'sales', true, 'Staff sales 54'),
  ('00000000-0000-0000-0000-0000000054b3', null, null, 'finance', true, 'Staff finance 54'),
  ('00000000-0000-0000-0000-0000000054b4', null, null, 'artist', true, 'Staff artist 54'),
  ('00000000-0000-0000-0000-0000000054b5', null, null, 'tech', true, 'Staff tech 54'),
  ('00000000-0000-0000-0000-0000000054b6', null, null, 'advisor', true, 'Staff advisor 54'),
  ('00000000-0000-0000-0000-0000000054b7', null, null, 'marketing', true, 'Staff marketing 54'),
  ('00000000-0000-0000-0000-0000000054b8', null, null, 'hr', true, 'Staff hr 54'),
  ('00000000-0000-0000-0000-0000000054b9', null, null, 'read_only', true, 'Staff read_only 54');

create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into test_helpers.personas values
  ('no profile', '{"sub":"00000000-0000-0000-0000-0000000054a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin', '{"sub":"00000000-0000-0000-0000-0000000054c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin', '{"sub":"00000000-0000-0000-0000-0000000054b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal', '{"sub":"00000000-0000-0000-0000-0000000054b0","role":"authenticated"}', null),
  ('superadmin, anon role', '{"sub":"00000000-0000-0000-0000-0000000054b0","role":"anon","aal":"aal2"}', null),
  ('aal2, no sub', '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims', '{}', null),
  ('brand user', '{"sub":"00000000-0000-0000-0000-0000000054a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin', '{"sub":"00000000-0000-0000-0000-0000000054b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops', '{"sub":"00000000-0000-0000-0000-0000000054b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales', '{"sub":"00000000-0000-0000-0000-0000000054b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance', '{"sub":"00000000-0000-0000-0000-0000000054b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist', '{"sub":"00000000-0000-0000-0000-0000000054b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech', '{"sub":"00000000-0000-0000-0000-0000000054b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor', '{"sub":"00000000-0000-0000-0000-0000000054b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing', '{"sub":"00000000-0000-0000-0000-0000000054b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr', '{"sub":"00000000-0000-0000-0000-0000000054b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only', '{"sub":"00000000-0000-0000-0000-0000000054b9","role":"authenticated","aal":"aal2"}', 'read_only');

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
  ('00000000-0000-0000-0000-0000000054f1', '00000000-0000-0000-0000-0000000054f2', 'fx54',   'one', true,  'Fx', 'One'),
  ('00000000-0000-0000-0000-0000000054f1', '00000000-0000-0000-0000-0000000054f2', 'fx54-y', 'one', false, 'Fx', 'One');
insert into storage.buckets (id, name, public) values ('other-54', 'other-54', false);
insert into storage.objects (bucket_id, name) values
  ('car-pictures', 'fx54.one.webp'), ('other-54', 'fx54.one.webp'), ('other-54', 'secret-54.pdf');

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

-- ---- 1, 2 and 3. who sees, saves and deletes ----
do $$
declare
  p record; got text; n int := 0; r boolean; w boolean;
  readers constant text[] := array['superadmin', 'ops', 'sales', 'artist', 'tech', 'advisor', 'marketing', 'read_only'];
  writers constant text[] := array['superadmin', 'ops', 'artist', 'tech'];
begin
  for p in select who, role from test_helpers.personas union all values ('anon', null) loop
    r := coalesce(p.role = any (readers), false);
    w := coalesce(p.role = any (writers), false);
    if p.role is not null and not exists (select 1 from app_auth.role_area_access x where x.role::text = p.role and x.area = 'catalogue'
                                           and (x.access in ('r', 'rw')) = r and (x.access = 'rw') = w) then
      raise exception 'FAIL: the owner''s table for % is not the one this test types', p.role;
    end if;
    perform test_helpers.be(p.who);
    -- The Storage API takes the database role from the token's own claim.
    if p.who = 'superadmin, anon role' then execute 'set local role anon'; end if;
    got := test_helpers.tried('select 1 from storage.objects');  -- of every bucket
    if (got = '1') <> r or got not in ('0', '1', '42501') then
      raise exception 'CRITICAL: % sees % files (may see the picture: %)', p.who, got, r; end if;

    got := test_helpers.tried('insert into storage.objects (bucket_id, name) values (''car-pictures'', ''fx54-y.one.webp'')');
    if (got = '1') <> w then raise exception 'CRITICAL: % adding a picture: % (may: %)', p.who, got, w; end if;
    got := test_helpers.tried('update storage.objects set metadata = ''{"v":2}'' where bucket_id = ''car-pictures'' and name = ''fx54.one.webp''');
    if (got = '1') <> w then raise exception 'CRITICAL: % replacing a picture: % (may: %)', p.who, got, w; end if;

    -- What nobody may: a car nobody has, another kind of file, another bucket, a move, a delete.
    foreach got in array array[
      test_helpers.tried('insert into storage.objects (bucket_id, name) values (''car-pictures'', ''nobody.one.webp'')'),
      test_helpers.tried('insert into storage.objects (bucket_id, name) values (''car-pictures'', ''fx54.one.html'')'),
      test_helpers.tried('insert into storage.objects (bucket_id, name) values (''other-54'', ''fx54-y.one.webp'')'),
      test_helpers.tried('update storage.objects set bucket_id = ''other-54'', name = ''moved'' where bucket_id = ''car-pictures'' and name = ''fx54.one.webp'''),
      test_helpers.tried('update storage.objects set name = ''nobody.one.webp'' where bucket_id = ''car-pictures'''),
      test_helpers.tried('update storage.objects set name = ''x'' where bucket_id = ''other-54'''),
      test_helpers.tried('delete from storage.objects')] loop
      if got not in ('0', '42501') then raise exception 'CRITICAL: % did what nobody may (%)', p.who, got; end if;
    end loop;
    if p.who not in ('anon', 'superadmin, anon role') and app_auth.may_save_car_picture('fx54.one.webp') <> w then
      raise exception 'CRITICAL: % is told whether a car exists', p.who; end if;
    perform test_helpers.back();
    delete from storage.objects where name = 'fx54-y.one.webp' and bucket_id = 'car-pictures';
    n := n + 1;
  end loop;
  if n <> 19 then raise exception 'FAIL: % people tried, want 19', n; end if;
  if (select count(*) from storage.objects where bucket_id = 'other-54') <> 2 then raise exception 'CRITICAL: another bucket changed'; end if;
  raise notice 'PASS: % people see and save only as the owner''s table says; other buckets stay closed', n;
end $$;

-- ---- 4. the bucket, and applying again ----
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
do $$
begin
  if not exists (select 1 from storage.buckets where id = 'car-pictures' and not public and file_size_limit = 204800
                    and allowed_mime_types = array['image/webp']) then
    raise exception 'CRITICAL: the bucket isn''t private, WebP only and 200 KB'; end if;
end $$;

-- And 20261231350000, which replaced one of its functions (0075).
\ir ../migrations/20261231150000_car_pictures.sql
\ir ../migrations/20261231350000_turn_pictures.sql

do $$
begin
  if (select v from test_helpers.fp) is distinct from test_helpers.fingerprint() then raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
end $$;
update storage.buckets set public = true where id = 'car-pictures';

\ir ../migrations/20261231150000_car_pictures.sql

do $$
begin
  if (select public from storage.buckets where id = 'car-pictures') then raise exception 'CRITICAL: a public bucket stayed public'; end if;
  raise notice 'PASS: the bucket is private and stays so; another apply changes nothing';
end $$;

rollback;
