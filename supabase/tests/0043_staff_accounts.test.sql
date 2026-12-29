-- 0043_staff_accounts.test.sql
-- Migration 20261229110000_staff_accounts.sql (A7b: public.staff_admin_change_role,
-- public.admin_staff_accounts and public.admin_role_matrix). Runs with either default privileges.
-- Proves:
--   1. who may call each: change_role an owner only, staff_accounts the roles that read staff (owner,
--      HR), role_matrix every active staff role; all three refuse (42501) aal1, no aal, a non-user
--      token, no sub, empty claims, a switched-off owner, no profile, a brand user, anon and the
--      service role; a refused change writes nothing;
--   2. change_role: every one of the ten roles; the profile and accounts.staff change, on or off stays;
--      one staff_admin.change_role entry with the old and the new role, the caller and the trace id;
--      refused: yourself, the last active owner, the same role, a brand user, someone with no role, a
--      missing person, bad arguments; it counts against the write limit;
--   3. staff_accounts: exactly the staff, only its four columns, pending or accepted, and the later of
--      the last sign-in and the last session refresh;
--   4. role_matrix: the owner's table, all 150 cells, as app_auth.role_matrix() gives them;
--   5. owners, SECURITY DEFINER, search_path, EXECUTE; another apply changes nothing.
-- Two owners acting at the same moment needs two connections, which this file can't open: the PR says
-- how that was tested. What it relies on (rows locked in id order, then checked again) is checked in 5.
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
create function test_helpers.try(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return '';
exception when others then
  return sqlerrm;
end $$;

-- ===== fixtures =====
insert into auth.users (id, email, last_sign_in_at) values
  ('00000000-0000-0000-0000-0000000043b0', 'b0@example.test', '2026-12-01 10:00+00'),
  ('00000000-0000-0000-0000-0000000043b1', 'b1@example.test', '2026-12-01 10:00+00'),
  ('00000000-0000-0000-0000-0000000043b2', 'b2@example.test', '2026-12-01 10:00+00'),
  ('00000000-0000-0000-0000-0000000043b3', 'b3@example.test', '2026-12-01 10:00+00'),
  ('00000000-0000-0000-0000-0000000043b4', 'b4@example.test', '2026-12-01 10:00+00'),
  ('00000000-0000-0000-0000-0000000043b5', 'b5@example.test', '2026-12-01 10:00+00'),
  ('00000000-0000-0000-0000-0000000043b6', 'b6@example.test', '2026-12-01 10:00+00'),
  ('00000000-0000-0000-0000-0000000043b7', 'b7@example.test', '2026-12-01 10:00+00'),
  ('00000000-0000-0000-0000-0000000043b8', 'b8@example.test', '2026-12-01 10:00+00'),
  ('00000000-0000-0000-0000-0000000043b9', 'b9@example.test', '2026-12-01 10:00+00'),
  ('00000000-0000-0000-0000-0000000043a0', 'a0@example.test', '2026-12-01 10:00+00'),
  ('00000000-0000-0000-0000-0000000043a1', 'a1@example.test', '2026-12-01 10:00+00'),
  ('00000000-0000-0000-0000-0000000043c0', 'c0@example.test', '2026-12-01 10:00+00'),
  ('00000000-0000-0000-0000-0000000043d1', 'd1@example.test', '2026-12-01 10:00+00'),
  ('00000000-0000-0000-0000-0000000043d2', 'd2@example.test', null),
  ('00000000-0000-0000-0000-0000000043d3', 'd3@example.test', '2026-12-01 10:00+00'),
  ('00000000-0000-0000-0000-0000000043d4', 'd4@example.test', '2026-12-01 10:00+00');
insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-0000000043f1', 'brand-43', 'Brand 43', 'draft');
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000043b0', null, null, 'superadmin', true, 'Staff superadmin 43'),
  ('00000000-0000-0000-0000-0000000043b1', null, null, 'ops', true, 'Staff ops 43'),
  ('00000000-0000-0000-0000-0000000043b2', null, null, 'sales', true, 'Staff sales 43'),
  ('00000000-0000-0000-0000-0000000043b3', null, null, 'finance', true, 'Staff finance 43'),
  ('00000000-0000-0000-0000-0000000043b4', null, null, 'artist', true, 'Staff artist 43'),
  ('00000000-0000-0000-0000-0000000043b5', null, null, 'tech', true, 'Staff tech 43'),
  ('00000000-0000-0000-0000-0000000043b6', null, null, 'advisor', true, 'Staff advisor 43'),
  ('00000000-0000-0000-0000-0000000043b7', null, null, 'marketing', true, 'Staff marketing 43'),
  ('00000000-0000-0000-0000-0000000043b8', null, null, 'hr', true, 'Staff hr 43'),
  ('00000000-0000-0000-0000-0000000043b9', null, null, 'read_only', true, 'Staff read_only 43'),
  ('00000000-0000-0000-0000-0000000043a1', '00000000-0000-0000-0000-0000000043f1', 'brand_admin', null, true, null),
  ('00000000-0000-0000-0000-0000000043c0', null, null, 'superadmin', false, null),
  ('00000000-0000-0000-0000-0000000043d2', null, null, 'ops', true, null),
  ('00000000-0000-0000-0000-0000000043d3', null, null, null, true, null),
  ('00000000-0000-0000-0000-0000000043d4', null, null, 'tech', false, null);
-- d1 comes from accounts.staff, through A2's sync trigger.
insert into accounts.staff (user_id, name, role, active) values ('00000000-0000-0000-0000-0000000043d1', 'Staff 43', 'sales', true);
-- Only this file's owners: the checks on the last one must not depend on who else is there.
update public.profiles set active = false where platform_role = 'superadmin' and active and id <> '00000000-0000-0000-0000-0000000043b0';

create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into test_helpers.personas values
  ('no profile', '{"sub":"00000000-0000-0000-0000-0000000043a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin', '{"sub":"00000000-0000-0000-0000-0000000043c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin', '{"sub":"00000000-0000-0000-0000-0000000043b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal', '{"sub":"00000000-0000-0000-0000-0000000043b0","role":"authenticated"}', null),
  ('superadmin, anon role', '{"sub":"00000000-0000-0000-0000-0000000043b0","role":"anon","aal":"aal2"}', null),
  ('aal2, no sub', '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims', '{}', null),
  ('brand user', '{"sub":"00000000-0000-0000-0000-0000000043a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin', '{"sub":"00000000-0000-0000-0000-0000000043b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops', '{"sub":"00000000-0000-0000-0000-0000000043b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales', '{"sub":"00000000-0000-0000-0000-0000000043b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance', '{"sub":"00000000-0000-0000-0000-0000000043b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist', '{"sub":"00000000-0000-0000-0000-0000000043b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech', '{"sub":"00000000-0000-0000-0000-0000000043b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor', '{"sub":"00000000-0000-0000-0000-0000000043b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing', '{"sub":"00000000-0000-0000-0000-0000000043b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr', '{"sub":"00000000-0000-0000-0000-0000000043b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only', '{"sub":"00000000-0000-0000-0000-0000000043b9","role":"authenticated","aal":"aal2"}', 'read_only');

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
  perform set_config('app.trace_id', '', true);
end $$;
-- The owner changes a role; the SQLSTATE or the message, '' when it worked.
create function test_helpers.change(p_user text, p_role text) returns text language plpgsql as $$
declare st text;
begin
  perform test_helpers.be('superadmin');
  st := test_helpers.state(format('select public.staff_admin_change_role(%L, %L)', p_user, p_role));
  perform test_helpers.back();
  return st;
end $$;
create function test_helpers.change_says(p_user text, p_role text) returns text language plpgsql as $$
declare msg text;
begin
  perform test_helpers.be('superadmin');
  msg := test_helpers.try(format('select public.staff_admin_change_role(%L, %L)', p_user, p_role));
  perform test_helpers.back();
  return msg;
end $$;
grant select on test_helpers.personas to anon, authenticated, service_role;
grant execute on all functions in schema test_helpers to anon, authenticated, service_role;

-- ---- 1. who may call ----
do $$
declare c record; p record; st text; want boolean; n int := 0; v_audit bigint; v_all text;
begin
  select count(*) into v_audit from ops.audit_log;
  select md5(string_agg(x::text, '' order by x.id)) into v_all from public.profiles x;
  for c in select * from (values
    ('change_role', $q$select public.staff_admin_change_role('00000000-0000-0000-0000-0000000043d1', 'ops')$q$, array['superadmin']),
    ('staff_accounts', 'select * from public.admin_staff_accounts()', array['superadmin', 'hr']),
    ('role_matrix', 'select * from public.admin_role_matrix()', array['superadmin', 'ops', 'sales', 'finance', 'artist',
                                                                     'tech', 'advisor', 'marketing', 'hr', 'read_only'])) v(fn, call, allowed) loop
    for p in select who, role from test_helpers.personas union all values ('anon', null), ('service_role', null) loop
      -- A token whose role claim is anon never reaches the database as authenticated: PostgREST runs it
      -- as anon, tried here too. role_matrix() has no check of its own for it.
      continue when c.fn = 'role_matrix' and p.who = 'superadmin, anon role';
      want := coalesce(p.role = any (c.allowed), false);
      continue when want and c.fn = 'change_role';  -- section 2
      perform test_helpers.be(p.who);
      st := test_helpers.state(c.call);
      perform test_helpers.back();
      if want and st <> '' then raise exception 'FAIL: % refused % (state %)', c.fn, p.who, st; end if;
      if not want and st <> '42501' then
        raise exception 'CRITICAL: % let % in (state %)', c.fn, p.who, coalesce(nullif(st, ''), 'ok');
      end if;
      n := n + 1;
    end loop;
  end loop;
  if (select array_agg(x.role::text order by x.role::text) from app_auth.role_area_access x where x.area = 'staff' and x.access <> 'none')
     <> array['hr', 'superadmin'] then
    raise exception 'FAIL: the owner''s table for the staff area is not the one this test types';
  end if;
  if (select count(*) from ops.audit_log) <> v_audit
     or (select md5(string_agg(x::text, '' order by x.id)) from public.profiles x) <> v_all then
    raise exception 'CRITICAL: a refused call wrote something';
  end if;
  raise notice 'PASS: % callers allowed or refused as the owner''s table says; a refused one writes nothing', n;
end $$;

-- ---- 2. change_role ----
do $$
declare r jsonb; a ops.audit_log; v_role text; v_old text := 'sales'; v_from bigint; n int; st text;
begin
  -- Each of the ten, one after the other, ending on the one it began with.
  foreach v_role in array array['ops', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only', 'superadmin', 'sales'] loop
    select coalesce(max(id), 0) into v_from from ops.audit_log;
    perform test_helpers.be('superadmin');
    r := public.staff_admin_change_role('00000000-0000-0000-0000-0000000043d1', v_role, 'trace-43-' || replace(v_role, '_', '-'));
    perform test_helpers.back();
    if r <> jsonb_build_object('user_id', '00000000-0000-0000-0000-0000000043d1', 'role', v_role, 'previous_role', v_old, 'active', true) then
      raise exception 'FAIL: change_role returned %', r;
    end if;
    if (select platform_role::text from public.profiles where id = '00000000-0000-0000-0000-0000000043d1' and active) is distinct from v_role
       or (select s.role from accounts.staff s where s.user_id = '00000000-0000-0000-0000-0000000043d1' and s.active)
          is distinct from (select x.nmesis_role from app_auth.staff_roles x where x.role::text = v_role) then
      raise exception 'FAIL: % is not on both the profile and accounts.staff', v_role;
    end if;
    select count(*) into n from ops.audit_log where id > v_from and action like 'staff_admin.%';
    select * into a from ops.audit_log where id > v_from and action = 'staff_admin.change_role';
    if n <> 1 or a.before <> jsonb_build_object('role', v_old) or a.after <> jsonb_build_object('role', v_role)
       or a.actor_id is distinct from '00000000-0000-0000-0000-0000000043b0'::uuid or a.actor <> '00000000-0000-0000-0000-0000000043b0' or a.entity_type <> 'auth.users'
       or a.entity_id <> '00000000-0000-0000-0000-0000000043d1' or a.area <> 'access' or a.trace_id is distinct from 'trace-43-' || replace(v_role, '_', '-') then
      raise exception 'FAIL: % staff_admin entries, %', n, to_jsonb(a);
    end if;
    -- A2's own record of each changed row, by the same person: one per table, none left over.
    select count(*) into n from ops.audit_log where id > v_from and action = 'update' and actor_id = '00000000-0000-0000-0000-0000000043b0'
       and entity_type in ('public.profiles', 'accounts.staff') and entity_id = '00000000-0000-0000-0000-0000000043d1';
    if n <> 2 or (select count(*) from ops.audit_log where id > v_from) <> 3 then
      raise exception 'FAIL: the row records of a role change: %', n;
    end if;
    v_old := v_role;
  end loop;

  -- Someone with no accounts.staff row, a pending invite, and someone switched off, who stays off.
  if test_helpers.change('00000000-0000-0000-0000-0000000043b2', 'ops') || test_helpers.change('00000000-0000-0000-0000-0000000043d2', 'hr') || test_helpers.change('00000000-0000-0000-0000-0000000043d4', 'artist') <> '' then
    raise exception 'FAIL: a role change of an ordinary, a pending or a switched-off person';
  end if;
  if (select active from public.profiles where id = '00000000-0000-0000-0000-0000000043d4') or not (select active from public.profiles where id = '00000000-0000-0000-0000-0000000043d2') then
    raise exception 'CRITICAL: a role change switched someone on or off';
  end if;

  -- Refused.
  select coalesce(max(id), 0) into v_from from ops.audit_log;
  if test_helpers.change('00000000-0000-0000-0000-0000000043b1', 'ops') <> 'PT409' then raise exception 'FAIL: the role they already have'; end if;
  if test_helpers.change('00000000-0000-0000-0000-0000000043a1', 'ops') <> 'PT404' then raise exception 'CRITICAL: a brand user was given a staff role'; end if;
  if test_helpers.change('00000000-0000-0000-0000-0000000043d3', 'ops') <> 'PT404' then raise exception 'CRITICAL: a person with no staff role was given one'; end if;
  if test_helpers.change('00000000-0000-0000-0000-0000000043a0', 'ops') <> 'PT404' or test_helpers.change('00000000-0000-0000-0000-0000000043ff', 'ops') <> 'PT404' then
    raise exception 'FAIL: a missing person'; end if;
  foreach st in array array['owner', 'viewer', 'content_editor', 'support', 'OPS', ''] loop
    if test_helpers.change('00000000-0000-0000-0000-0000000043b1', st) <> '22023' then raise exception 'FAIL: the role "%" is not refused', st; end if;
  end loop;
  if test_helpers.change('00000000-0000-0000-0000-0000000043b1', null) <> '22023' or test_helpers.change(null, 'ops') <> '22023' then
    raise exception 'FAIL: a missing argument'; end if;

  -- Yourself: the last owner has that reason; with a second owner, it is still yourself.
  if test_helpers.change_says('00000000-0000-0000-0000-0000000043b0', 'ops') not like '%last active owner%' then raise exception 'CRITICAL: the last owner'; end if;
  if (select max(id) from ops.audit_log) <> v_from then raise exception 'CRITICAL: a refused change was written'; end if;
  if test_helpers.change('00000000-0000-0000-0000-0000000043b1', 'superadmin') <> '' then raise exception 'FAIL: a second owner'; end if;
  if test_helpers.change_says('00000000-0000-0000-0000-0000000043b0', 'ops') not like '%your own account%' then raise exception 'CRITICAL: your own role'; end if;
  if test_helpers.change('00000000-0000-0000-0000-0000000043b1', 'ops') <> '' then raise exception 'FAIL: an owner who is not the last is changed back'; end if;
  -- A switched-off owner isn't one of the owners who count, and can be changed.
  if test_helpers.change('00000000-0000-0000-0000-0000000043c0', 'ops') <> '' then raise exception 'FAIL: a switched-off owner'; end if;
  if (select count(*) from public.profiles where platform_role = 'superadmin' and active) <> 1 then raise exception 'CRITICAL: the owners'; end if;

  -- The write limit: successful changes count, and the next one over it is refused.
  if (select coalesce(sum(hits), 0) from app_auth.staff_write_hits where user_id = '00000000-0000-0000-0000-0000000043b0') < 16 then raise exception 'FAIL: changes are not counted'; end if;
  update app_auth.staff_write_hits set hits = app_auth.staff_write_limit() where user_id = '00000000-0000-0000-0000-0000000043b0';
  if test_helpers.change('00000000-0000-0000-0000-0000000043b1', 'tech') <> 'PT429' then raise exception 'FAIL: the write limit'; end if;
  raise notice 'PASS: change_role: ten roles, both tables, one entry with the old and the new role; every refusal, and the limit';
end $$;

-- ---- 3. staff_accounts ----
do $$
declare v_who text; v_cols text;
begin
  update auth.users set last_sign_in_at = '2026-12-01 10:00+00' where id = '00000000-0000-0000-0000-0000000043b0';
  if exists (select 1 from pg_attribute where attrelid = to_regclass('auth.sessions') and attname = 'refreshed_at' and not attisdropped) then
    -- A later refresh counts, the newest of two; an older one doesn't take the sign-in's place.
    execute $q$insert into auth.sessions (id, user_id, refreshed_at) values
      (gen_random_uuid(), '00000000-0000-0000-0000-0000000043b1', '2026-12-20 08:00'), (gen_random_uuid(), '00000000-0000-0000-0000-0000000043b1', '2026-12-21 08:00'),
      (gen_random_uuid(), '00000000-0000-0000-0000-0000000043b1', null), (gen_random_uuid(), '00000000-0000-0000-0000-0000000043b3', '2026-11-01 08:00')$q$;
  else
    raise notice 'NOTE: no auth.sessions.refreshed_at in this database: only the last sign-in is tested';
  end if;
  foreach v_who in array array['superadmin', 'hr'] loop
    perform test_helpers.be(v_who);
    set local timezone = 'Africa/Cairo';  -- the answer must not depend on it
    create temp table got on commit drop as select * from public.admin_staff_accounts();
    reset timezone;
    perform test_helpers.back();
    if exists ((select user_id, email from got) except
               (select p.id, u.email::text from public.profiles p join auth.users u on u.id = p.id where p.platform_role is not null))
       or (select count(*) from got) <> (select count(*) from public.profiles where platform_role is not null) then
      raise exception 'CRITICAL: % did not get exactly the staff', v_who;
    end if;
    if exists (select 1 from got where user_id in ('00000000-0000-0000-0000-0000000043a0', '00000000-0000-0000-0000-0000000043a1', '00000000-0000-0000-0000-0000000043d3')) then
      raise exception 'CRITICAL: someone who is not staff is in the list';
    end if;
    if (select invite_status || coalesce(last_active_at::text, ' never') from got where user_id = '00000000-0000-0000-0000-0000000043d2') <> 'pending never'
       or (select invite_status from got where user_id = '00000000-0000-0000-0000-0000000043d1') <> 'accepted'
       or (select last_active_at from got where user_id = '00000000-0000-0000-0000-0000000043b3') <> '2026-12-01 10:00+00' then
      raise exception 'FAIL: pending, accepted or last active';
    end if;
    if exists (select 1 from pg_attribute where attrelid = to_regclass('auth.sessions') and attname = 'refreshed_at')
       and (select last_active_at from got where user_id = '00000000-0000-0000-0000-0000000043b1') <> '2026-12-21 08:00+00' then
      raise exception 'FAIL: a session refreshed later is the last activity';
    end if;
    select string_agg(attname, ',' order by attnum) into v_cols from pg_attribute where attrelid = 'got'::regclass and attnum > 0;
    if v_cols <> 'user_id,email,last_active_at,invite_status' then raise exception 'CRITICAL: it returns %', v_cols; end if;
    drop table got;
  end loop;
  raise notice 'PASS: staff_accounts: exactly the staff, four columns, pending or accepted, last active';
end $$;

-- ---- 4. role_matrix ----
do $$
declare v_who text; n int; v_diff int;
begin
  foreach v_who in array array['superadmin', 'read_only'] loop
    perform test_helpers.be(v_who);
    create temp table got on commit drop as select row_number() over () as o, m.* from public.admin_role_matrix() m;
    perform test_helpers.back();
    select count(*) into n from got;
    select count(*) into v_diff from got g
      full join (select r.role::text, r.label, r.description, a.area, a.label as area_label, x.access,
                        row_number() over (order by r.sort, a.sort) as o
                   from app_auth.role_area_access x join app_auth.staff_roles r on r.role = x.role
                   join app_auth.staff_areas a on a.area = x.area) t on t.o = g.o
     where (g.role, g.role_label, g.role_description, g.area, g.area_label, g.access)
           is distinct from (t.role, t.label, t.description, t.area, t.area_label, t.access);
    if n <> 150 or v_diff <> 0 then raise exception 'FAIL: % got % cells, % wrong', v_who, n, v_diff; end if;
    drop table got;
  end loop;
  raise notice 'PASS: role_matrix: the owner''s table, 150 cells in order';
end $$;

-- ---- 5. the functions themselves ----
do $$
declare f record; n int := 0; v_src text;
begin
  for f in select p.oid, p.proname, p.prosecdef, p.proconfig, p.provolatile, pg_get_userbyid(p.proowner) as owner
             from pg_proc p where p.pronamespace = 'public'::regnamespace
              and p.proname in ('staff_admin_change_role', 'admin_staff_accounts', 'admin_role_matrix') loop
    n := n + 1;
    if f.owner <> 'postgres' or not f.prosecdef or f.proconfig is distinct from array['search_path=""']
       or (f.provolatile = 'v') <> (f.proname = 'staff_admin_change_role') then
      raise exception 'FAIL: %: owner, SECURITY DEFINER, search_path or volatility', f.proname;
    end if;
    if has_function_privilege('anon', f.oid, 'EXECUTE') or has_function_privilege('service_role', f.oid, 'EXECUTE')
       or not has_function_privilege('authenticated', f.oid, 'EXECUTE') then
      raise exception 'CRITICAL: EXECUTE on % is not authenticated only', f.proname;
    end if;
  end loop;
  if n <> 3 then raise exception 'FAIL: not the three functions'; end if;
  if exists (select 1 from app_auth.browser_table_dml()) then raise exception 'CRITICAL: a browser role can write a table'; end if;
  -- Two owners at once: the rows locked in one order, then the caller checked again after the wait.
  select prosrc into v_src from pg_proc where proname = 'staff_admin_change_role';
  if v_src !~ 'order by p\.id\s+for update;\s+perform app_auth\.require_superadmin\(\);' then
    raise exception 'CRITICAL: change_role no longer locks in order and checks the caller again';
  end if;
  raise notice 'PASS: owners, SECURITY DEFINER, search_path, EXECUTE to authenticated only, the locks';
end $$;

-- ---- 6. another apply changes nothing ----
create table test_helpers.fp (v text);
create function test_helpers.fingerprint() returns text language sql stable as $$
  select md5(string_agg(x, E'\n' order by x)) from (
    select p.oid::regprocedure::text || ' ' || md5(p.prosrc) || ' ' || p.prosecdef || ' ' || p.provolatile::text
           || ' ' || coalesce(array_to_string(p.proconfig, ','), '') || ' ' || coalesce(p.proacl::text, '')
           || ' ' || pg_get_userbyid(p.proowner) as x
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'app_auth')
    union all
    select 'acl ' || c.oid::regclass || ' ' || coalesce(c.relacl::text, '') || ' ' || c.relrowsecurity
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'app_auth', 'ops', 'accounts') and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
  ) s
$$;
insert into test_helpers.fp select test_helpers.fingerprint() || ' ' || (select count(*) from ops.audit_log);

\ir ../migrations/20261229110000_staff_accounts.sql

do $$
begin
  if (select v from test_helpers.fp) is distinct from test_helpers.fingerprint() || ' ' || (select count(*) from ops.audit_log) then
    raise exception 'FAIL: another apply changed functions, grants or audit rows';
  end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing (every function and grant in public and app_auth, relation grants, audit rows)';
end $$;

rollback;
