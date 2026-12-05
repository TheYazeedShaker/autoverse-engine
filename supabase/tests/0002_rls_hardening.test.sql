-- 0002_rls_hardening.test.sql
-- MANDATORY test for migration 20260921151103_rls_hardening.sql (REV2 0-H.3).
-- Proves: the SECURITY DEFINER helpers left the API schema; trust is decided from the connection,
-- not from JWT presence (sign-up can only create a bare profile); the profile guard blocks
-- escalation at INSERT, UPDATE and DELETE; staff writes are scoped (read_only / artist /
-- marketing write nothing here, ops cannot touch a superadmin row or its own profile, nobody
-- changes their own role); anon sees nothing; a brand cannot write another brand's rows.
-- Since DB-1 (20261202180000_db1_baseline.sql, ADR 0032): brands and profiles have no write
-- policy and no DML grant, so this test puts a write path back inside its own transaction to drive
-- the guard; staff and manager need aal2; the guard gives a caller below aal2 no role and refuses a
-- profile delete by a non-manager; a direct login other than postgres / supabase_admin is a user.
-- Since DB-2 (20261203120000_db2_staff_identity_and_audit.sql): the ten roles; a manager is anyone
-- who can change clients (superadmin, ops, sales); only a superadmin (the access area) grants a
-- role, provisions staff or removes a profile. 0028 tests every role against every rule. A
-- refused profile UPDATE or DELETE raises 'not allowed' even when RLS hides every row it targets
-- (DB-2 section 6b), so the cases below that used to expect 0 rows now expect that error.
--
-- Every negative case asserts the error MESSAGE as well, so a block for the wrong reason
-- (an RLS or enum error instead of the guard) cannot pass as a success.
--
-- Runs in CI on every PR (the `isolation` job). A violation RAISES EXCEPTION = a failing test.
-- Rolls back, so no fixture data persists.

begin;

-- Helper for this test only: run a statement, return the error message ('' if it succeeded).
-- Runs as the CALLER (security invoker), so RLS and the guard apply exactly as for real traffic.
-- Lives in its own schema with explicit grants; the whole thing is rolled back at the end.
create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated;
create function test_helpers.try(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return '';
exception when others then
  return sqlerrm;
end $$;

-- ===== fixtures, seeded by the database owner (direct session = trusted 'server' context) =====
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000a1'),  -- Brand A admin
  ('00000000-0000-0000-0000-0000000000b1'),  -- Brand B admin
  ('00000000-0000-0000-0000-0000000000f1'),  -- superadmin
  ('00000000-0000-0000-0000-0000000000f2'),  -- ops
  ('00000000-0000-0000-0000-0000000000f3'),  -- read_only
  ('00000000-0000-0000-0000-0000000000f4'),  -- artist
  ('00000000-0000-0000-0000-0000000000f5'),  -- marketing
  ('00000000-0000-0000-0000-0000000000e1'),  -- brand-new user, no profile yet
  ('00000000-0000-0000-0000-0000000000e2');  -- another user, no profile yet

insert into public.brands (id, slug, name) values
  ('00000000-0000-0000-0000-00000000000a', 'brand-a', 'Brand A'),
  ('00000000-0000-0000-0000-00000000000b', 'brand-b', 'Brand B');

insert into public.profiles (id, brand_id, brand_role, platform_role, display_name) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', 'brand_admin', null, 'A'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b', 'brand_admin', null, 'B'),
  ('00000000-0000-0000-0000-0000000000f1', null, null, 'superadmin', 'Super'),
  ('00000000-0000-0000-0000-0000000000f2', null, null, 'ops', 'Ops'),
  ('00000000-0000-0000-0000-0000000000f3', null, null, 'read_only', 'RO'),
  ('00000000-0000-0000-0000-0000000000f4', null, null, 'artist', 'Artist'),
  ('00000000-0000-0000-0000-0000000000f5', null, null, 'marketing', 'Marketing');

-- ---- 1. helpers are gone from the API-exposed schema ----
do $$
begin
  if to_regprocedure('public.current_brand_id()') is not null
     or to_regprocedure('public.is_autoverse_staff()') is not null
     or to_regprocedure('public.profiles_guard_privileged_cols()') is not null then
    raise exception 'CRITICAL: a SECURITY DEFINER helper is still in public (callable over RPC)';
  end if;
  if to_regprocedure('app_auth.current_brand_id()') is null
     or to_regprocedure('app_auth.is_autoverse_staff()') is null
     or to_regprocedure('app_auth.can_manage_tenancy()') is null then
    raise exception 'FAIL: app_auth helpers missing';
  end if;
  raise notice 'PASS: SECURITY DEFINER helpers live in app_auth, not public';
end $$;

-- ---- 2. trust comes from the connection, not from JWT presence ----
do $$
declare got text;
begin
  -- GoTrue sign-up trigger: no JWT, but NOT trusted — the user controls the metadata.
  got := app_auth.request_trust('supabase_auth_admin', 'none');
  if got <> 'signup' then raise exception 'CRITICAL: auth sign-up context classified as % (must be signup)', got; end if;
  got := app_auth.request_trust('supabase_auth_admin', 'service_role');
  if got <> 'signup' then raise exception 'CRITICAL: auth sign-up context classified as % (must be signup)', got; end if;
  -- PostgREST: only a real service_role request is trusted; a missing role is NOT.
  if app_auth.request_trust('authenticator', 'service_role') <> 'server' then raise exception 'FAIL: service role via API not trusted'; end if;
  if app_auth.request_trust('authenticator', 'authenticated') <> 'user' then raise exception 'CRITICAL: authenticated API request trusted'; end if;
  if app_auth.request_trust('authenticator', 'anon') <> 'user' then raise exception 'CRITICAL: anon API request trusted'; end if;
  if app_auth.request_trust('authenticator', 'none') <> 'user' then raise exception 'CRITICAL: API request with no role set is trusted'; end if;
  if app_auth.request_trust('authenticator', null) <> 'user' then raise exception 'CRITICAL: API request with null role is trusted'; end if;
  -- Direct sessions: trusted only while no user role is switched on.
  if app_auth.request_trust('postgres', 'none') <> 'server' then raise exception 'FAIL: migrations / SQL editor not trusted'; end if;
  if app_auth.request_trust('postgres', 'authenticated') <> 'user' then raise exception 'CRITICAL: SET ROLE authenticated trusted'; end if;
  if app_auth.request_trust('postgres', 'anon') <> 'user' then raise exception 'CRITICAL: SET ROLE anon trusted'; end if;
  if app_auth.request_trust('postgres', 'some_custom_role') <> 'user' then raise exception 'CRITICAL: unrecognised role trusted'; end if;
  -- DB-1 (ADR 0032 item 15): with no role switched on, only postgres and supabase_admin are the
  -- server. Any other direct login (the Studio's, or any future one) is a user.
  if app_auth.request_trust('supabase_admin', 'none') <> 'server' then raise exception 'FAIL: supabase_admin not trusted'; end if;
  if app_auth.request_trust('studio_app', 'none') <> 'user' then raise exception 'CRITICAL: the Studio''s direct login is trusted as the server'; end if;
  if app_auth.request_trust('studio_app', null) <> 'user' then raise exception 'CRITICAL: a direct login with null role is trusted'; end if;
  if app_auth.request_trust('some_other_login', 'none') <> 'user' then raise exception 'CRITICAL: an unknown direct login is trusted'; end if;
  raise notice 'PASS: trust is decided from the connection (sign-up, API and direct sessions)';
end $$;

-- ---- 2b. DB-1: brands and profiles keep read policies only, and anon / authenticated hold no DML ----
do $$
declare bad text;
begin
  select string_agg(tablename || '.' || policyname, ', ') into bad
    from pg_catalog.pg_policies
   where schemaname = 'public' and tablename in ('brands', 'profiles') and cmd <> 'SELECT';
  if bad is not null then raise exception 'CRITICAL: write policies are still on brands / profiles: %', bad; end if;

  select string_agg(r || ' on ' || t, ', ') into bad
    from unnest(array['anon', 'authenticated']) r, unnest(array['public.brands', 'public.profiles']) t
   where has_table_privilege(r, t, 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
      or has_any_column_privilege(r, t, 'INSERT, UPDATE, REFERENCES');
  if bad is not null then raise exception 'CRITICAL: table DML is still granted: %', bad; end if;
  raise notice 'PASS: brands and profiles have read policies only, and no DML for anon or authenticated';
end $$;

-- The guard must hold for every write path that comes next: DB-2's typed RPCs run under the
-- caller's JWT, so the guard sees a 'user' session there too. A1 removed the table write path, so
-- this test puts one back inside its own transaction, to drive the guard: the old self-signup,
-- self-update and manager policies, and the DML grants. All of it rolls back with the test.
grant insert, update, delete on public.brands, public.profiles to authenticated;
create policy test_self_signup on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy test_self_update on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy test_brands_manager_insert on public.brands
  for insert to authenticated with check (app_auth.can_manage_tenancy());
create policy test_brands_manager_update on public.brands
  for update to authenticated using (app_auth.can_manage_tenancy()) with check (app_auth.can_manage_tenancy());
create policy test_brands_manager_delete on public.brands
  for delete to authenticated using (app_auth.can_manage_tenancy());
create policy test_profiles_manager_insert on public.profiles
  for insert to authenticated with check (app_auth.can_manage_tenancy());
create policy test_profiles_manager_update on public.profiles
  for update to authenticated using (app_auth.can_manage_tenancy()) with check (app_auth.can_manage_tenancy());
create policy test_profiles_manager_delete on public.profiles
  for delete to authenticated using (app_auth.can_manage_tenancy());

set local role authenticated;

-- ---- 3. INSERT guard: a new user cannot create a privileged profile ----
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated","aal":"aal2"}', true);
do $$
declare msg text;
begin
  if app_auth.request_trust(session_user::text, current_setting('role', true)) <> 'user' then
    raise exception 'FAIL: this test session is not classified as user — the checks below would prove nothing';
  end if;

  msg := test_helpers.try($q$insert into public.profiles (id, platform_role)
                        values ('00000000-0000-0000-0000-0000000000e1', 'superadmin')$q$);
  if msg not like 'not allowed%' then raise exception 'CRITICAL: self-insert as superadmin not blocked by the guard (%)', msg; end if;
  raise notice 'PASS: self-insert as superadmin blocked by the guard';

  msg := test_helpers.try($q$insert into public.profiles (id, brand_id, brand_role)
                        values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000000a', 'brand_admin')$q$);
  if msg not like 'not allowed%' then raise exception 'CRITICAL: self-insert into a tenant not blocked by the guard (%)', msg; end if;
  raise notice 'PASS: self-insert into a tenant blocked by the guard';

  msg := test_helpers.try($q$insert into public.profiles (id, display_name)
                        values ('00000000-0000-0000-0000-0000000000e1', 'New User')$q$);
  if msg <> '' then raise exception 'FAIL: a bare self-insert was blocked (guard too strict): %', msg; end if;
  raise notice 'PASS: bare self-insert (no tenant, no roles) allowed';
end $$;

-- ---- 4. read_only / artist / marketing: read brands, write no brand or profile ----
do $$
declare
  who text; n int; msg text;
  staff constant text[] := array[
    '00000000-0000-0000-0000-0000000000f3',  -- read_only
    '00000000-0000-0000-0000-0000000000f4',  -- artist
    '00000000-0000-0000-0000-0000000000f5'   -- marketing
  ];
begin
  foreach who in array staff loop
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated","aal":"aal2"}', who), true);

    select count(*) into n from public.brands;
    if n <> 2 then raise exception 'FAIL: staff % should still read all brands (got %)', who, n; end if;

    update public.brands set name = 'hacked' where id = '00000000-0000-0000-0000-00000000000a';
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'CRITICAL: staff % updated a brand', who; end if;

    delete from public.brands where id = '00000000-0000-0000-0000-00000000000b';
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'CRITICAL: staff % deleted a brand', who; end if;

    msg := test_helpers.try($q$insert into public.brands (slug, name) values ('rogue', 'Rogue')$q$);
    if msg not like '%row-level security%' then raise exception 'CRITICAL: staff % created a brand (%)', who, msg; end if;

    -- DB-2: a refused profile write raises; it never changes 0 rows in silence.
    msg := test_helpers.try($q$update public.profiles set display_name = 'hacked'
                          where id = '00000000-0000-0000-0000-0000000000a1'$q$);
    if msg not like 'not allowed%' then
      raise exception 'CRITICAL: staff % edited another user''s profile, or was refused in silence (%)',
        who, coalesce(nullif(msg, ''), 'no error');
    end if;

    msg := test_helpers.try($q$update public.profiles set brand_role = 'brand_viewer'
                          where id = '00000000-0000-0000-0000-0000000000a1'$q$);
    if msg not like 'not allowed%' then
      raise exception 'CRITICAL: staff % changed a brand user''s role, or was refused in silence (%)',
        who, coalesce(nullif(msg, ''), 'no error');
    end if;
  end loop;
  raise notice 'PASS: read_only, artist and marketing read brands and write no brand or profile';
end $$;

-- ---- 5. ops: changes brands (the clients area), never a role (DB-2: only a superadmin grants) ----
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f2","role":"authenticated","aal":"aal2"}', true);
do $$
declare n int; msg text;
begin
  -- positive control: ops can do its job
  update public.brands set name = 'Brand A (renamed)' where id = '00000000-0000-0000-0000-00000000000a';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: ops could not update a brand'; end if;
  raise notice 'PASS: ops can change brands';

  msg := test_helpers.try($q$update public.profiles set brand_role = 'brand_analyst'
                        where id = '00000000-0000-0000-0000-0000000000a1'$q$);
  if msg not like 'not allowed: only a superadmin can grant or change a role%' then
    raise exception 'CRITICAL: ops changed a brand user''s role (%)', coalesce(nullif(msg, ''), 'it changed');
  end if;
  msg := test_helpers.try($q$insert into public.profiles (id, platform_role)
                        values ('00000000-0000-0000-0000-0000000000e2', 'artist')$q$);
  if msg not like 'not allowed: only a superadmin can grant a role%' then
    raise exception 'CRITICAL: ops provisioned a staff user (%)', coalesce(nullif(msg, ''), 'it was created');
  end if;
  raise notice 'PASS: ops cannot grant a role or provision staff (DB-2: the access area)';

  msg := test_helpers.try($q$update public.profiles set platform_role = 'superadmin'
                        where id = '00000000-0000-0000-0000-0000000000f2'$q$);
  if msg not like 'not allowed%' then raise exception 'CRITICAL: ops promoted itself to superadmin (%)', msg; end if;
  raise notice 'PASS: ops cannot change its own role';

  msg := test_helpers.try($q$update public.profiles set platform_role = 'superadmin'
                        where id = '00000000-0000-0000-0000-0000000000f3'$q$);
  if msg not like 'not allowed%' then raise exception 'CRITICAL: ops granted superadmin via UPDATE (%)', msg; end if;
  raise notice 'PASS: ops cannot grant superadmin by UPDATE';

  msg := test_helpers.try($q$delete from public.profiles where id = '00000000-0000-0000-0000-0000000000f3'$q$);
  if msg not like 'not allowed to delete this profile%' then
    raise exception 'CRITICAL: ops removed a staff profile (%)', coalesce(nullif(msg, ''), 'it was deleted');
  end if;
  msg := test_helpers.try($q$insert into public.profiles (id, platform_role)
                        values ('00000000-0000-0000-0000-0000000000e2', 'superadmin')$q$);
  if msg not like 'not allowed%' then raise exception 'CRITICAL: ops created a new superadmin by INSERT (%)', msg; end if;
  raise notice 'PASS: ops cannot remove staff or create a superadmin by INSERT';

  msg := test_helpers.try($q$update public.profiles set platform_role = 'ops'
                        where id = '00000000-0000-0000-0000-0000000000f1'$q$);
  if msg not like 'not allowed%' then raise exception 'CRITICAL: ops demoted a superadmin (%)', msg; end if;
  msg := test_helpers.try($q$update public.profiles set display_name = 'Totally the superadmin'
                        where id = '00000000-0000-0000-0000-0000000000f1'$q$);
  if msg not like 'not allowed%' then raise exception 'CRITICAL: ops edited a superadmin''s profile (%)', msg; end if;
  msg := test_helpers.try($q$delete from public.profiles where id = '00000000-0000-0000-0000-0000000000f1'$q$);
  if msg not like 'not allowed%' then raise exception 'CRITICAL: ops deleted a superadmin (%)', msg; end if;
  raise notice 'PASS: ops cannot demote, edit or delete a superadmin';

  msg := test_helpers.try($q$delete from public.profiles where id = '00000000-0000-0000-0000-0000000000f2'$q$);
  if msg not like 'not allowed%' then raise exception 'CRITICAL: ops deleted its own profile (re-create route) (%)', msg; end if;
  raise notice 'PASS: ops cannot delete its own profile';
end $$;

-- ---- 6. superadmin: grants roles and superadmin, provisions staff; never changes its own role ----
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated","aal":"aal2"}', true);
do $$
declare n int; msg text;
begin
  msg := test_helpers.try($q$update public.profiles set platform_role = 'ops'
                        where id = '00000000-0000-0000-0000-0000000000f1'$q$);
  if msg not like 'not allowed%' then raise exception 'CRITICAL: a superadmin changed its own role (%)', msg; end if;
  raise notice 'PASS: superadmin cannot change its own role';

  update public.profiles set display_name = 'Super (renamed)' where id = '00000000-0000-0000-0000-0000000000f1';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: superadmin could not edit its own display_name'; end if;

  update public.profiles set brand_role = 'brand_analyst' where id = '00000000-0000-0000-0000-0000000000a1';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: superadmin could not change a brand user''s role (guard too strict)'; end if;

  msg := test_helpers.try($q$insert into public.profiles (id, platform_role)
                        values ('00000000-0000-0000-0000-0000000000e2', 'artist')$q$);
  if msg <> '' then raise exception 'FAIL: superadmin could not provision a staff user (%)', msg; end if;

  update public.profiles set platform_role = 'superadmin' where id = '00000000-0000-0000-0000-0000000000f2';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: superadmin could not grant superadmin (guard too strict)'; end if;
  raise notice 'PASS: superadmin edits its own name, grants roles and superadmin, and provisions staff';
end $$;

-- ---- 7. a brand cannot write another brand's rows (or its own brand row) ----
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated","aal":"aal2"}', true);
do $$
declare n int; msg text;
begin
  msg := test_helpers.try($q$update public.profiles set display_name = 'hacked'
                        where id = '00000000-0000-0000-0000-0000000000b1'$q$);
  if msg not like 'not allowed%' then
    raise exception 'CRITICAL: Brand A edited Brand B''s profile, or was refused in silence (%)', coalesce(nullif(msg, ''), 'no error');
  end if;

  update public.brands set name = 'hacked' where id = '00000000-0000-0000-0000-00000000000b';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'CRITICAL: Brand A edited Brand B''s brand row'; end if;

  update public.brands set name = 'self-edit' where id = '00000000-0000-0000-0000-00000000000a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'CRITICAL: a brand user wrote its own brand row directly (writes must go via edge functions)'; end if;

  raise notice 'PASS: brand users write no brand rows, their own or anyone else''s';
end $$;

-- ---- 7b. below aal2 nobody is staff or a manager, superadmin included (ADR 0032) ----
do $$
declare
  claim text; n int; msg text;
  claims constant text[] := array[
    '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated","aal":"aal1"}',  -- superadmin, aal1
    '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated"}',               -- superadmin, no aal
    '{"sub":"00000000-0000-0000-0000-0000000000f2","role":"authenticated","aal":"aal1"}',  -- ops, aal1
    '{"sub":"00000000-0000-0000-0000-0000000000f2","role":"authenticated","aal":null}',    -- ops, null aal
    '{}'                                                                                   -- empty claims
  ];
begin
  foreach claim in array claims loop
    perform set_config('request.jwt.claims', claim, true);
    if app_auth.is_autoverse_staff() is distinct from false then
      raise exception 'CRITICAL: % counts as staff below aal2', claim;
    end if;
    if app_auth.can_manage_tenancy() is distinct from false then
      raise exception 'CRITICAL: % counts as a manager below aal2', claim;
    end if;
    select count(*) into n from public.brands;
    if n <> 0 then raise exception 'CRITICAL: % read % brands below aal2', claim, n; end if;
    msg := test_helpers.try($q$update public.profiles set brand_role = 'brand_viewer'
                          where id = '00000000-0000-0000-0000-0000000000a1'$q$);
    if msg not like 'not allowed%' then
      raise exception 'CRITICAL: % changed a brand user''s role below aal2, or was refused in silence (%)',
        claim, coalesce(nullif(msg, ''), 'no error');
    end if;
  end loop;

  -- Positive control: the same people at aal2 are staff and managers.
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f2","role":"authenticated","aal":"aal2"}', true);
  if not app_auth.is_autoverse_staff() or not app_auth.can_manage_tenancy() then
    raise exception 'FAIL: ops at aal2 is not staff and a manager (the helpers are too strict)';
  end if;
  -- A brand user at aal2 is neither.
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated","aal":"aal2"}', true);
  if app_auth.is_autoverse_staff() is distinct from false or app_auth.can_manage_tenancy() is distinct from false then
    raise exception 'CRITICAL: a brand user counts as staff';
  end if;
  raise notice 'PASS: staff and manager need aal2; a missing or lower aal is false, never null';
end $$;

-- The guard on its own, with RLS opened wide for this block only, so nothing but the guard can
-- refuse: below aal2 a superadmin holds no role, deleting a profile needs the access area (a
-- superadmin, DB-2), and anyone else creates a bare profile only for themself.
reset role;
create policy test_any_insert on public.profiles for insert to authenticated with check (true);
create policy test_any_read on public.profiles for select to authenticated using (true);
create policy test_any_update on public.profiles for update to authenticated using (true) with check (true);
create policy test_any_delete on public.profiles for delete to authenticated using (true);
set local role authenticated;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated","aal":"aal1"}', true);
do $$
declare msg text;
begin
  msg := test_helpers.try($q$update public.profiles set brand_role = 'brand_viewer'
                        where id = '00000000-0000-0000-0000-0000000000a1'$q$);
  if msg not like 'not allowed%' then raise exception 'CRITICAL: the guard let an aal1 superadmin change a role (%)', msg; end if;
  msg := test_helpers.try($q$update public.profiles set platform_role = 'superadmin'
                        where id = '00000000-0000-0000-0000-0000000000f3'$q$);
  if msg not like 'not allowed%' then raise exception 'CRITICAL: the guard let an aal1 superadmin grant superadmin (%)', msg; end if;
  msg := test_helpers.try($q$delete from public.profiles where id = '00000000-0000-0000-0000-0000000000b1'$q$);
  if msg not like 'not allowed%' then raise exception 'CRITICAL: the guard let an aal1 superadmin delete a profile (%)', msg; end if;
  raise notice 'PASS: the guard gives an aal1 superadmin no role';
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f3","role":"authenticated","aal":"aal2"}', true);
do $$
declare msg text;
begin
  msg := test_helpers.try($q$delete from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'$q$);
  if msg not like 'not allowed to delete this profile%' then
    raise exception 'CRITICAL: the guard let a read_only staff member delete a profile (%)', msg;
  end if;
  raise notice 'PASS: the guard refuses a profile delete by anyone but a superadmin';
end $$;

-- A non-manager (a brand user, then read_only staff) creating a bare profile for another id.
do $$
declare who text; msg text;
begin
  foreach who in array array['00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f3'] loop
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated","aal":"aal2"}', who), true);
    msg := test_helpers.try($q$insert into public.profiles (id, display_name)
                          values ('00000000-0000-0000-0000-0000000000e3', 'Someone else')$q$);
    if msg not like 'not allowed to create a profile for someone else%' then
      raise exception 'CRITICAL: the guard let % create a bare profile for someone else (%)', who, coalesce(nullif(msg, ''), 'it was created');
    end if;
  end loop;
  raise notice 'PASS: the guard refuses a non-manager a bare profile for someone else';
end $$;

reset role;
drop policy test_any_insert on public.profiles;
drop policy test_any_read on public.profiles;
drop policy test_any_update on public.profiles;
drop policy test_any_delete on public.profiles;

-- ---- 8. anon sees nothing ----
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare nb int; np int;
begin
  select count(*) into nb from public.brands;
  select count(*) into np from public.profiles;
  if nb <> 0 or np <> 0 then
    raise exception 'CRITICAL: anon can read % brands and % profiles', nb, np;
  end if;
  raise notice 'PASS: anon reads no brands and no profiles';
end $$;

rollback;
