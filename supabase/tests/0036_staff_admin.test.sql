-- 0036_staff_admin.test.sql
-- Migration 20261216200000_staff_admin.sql (A7a; ADR 0032 items 3 and 14, ADR 0031). Runs with
-- either default privileges: CI's local stack's, and the live project's.
-- Proves:
--   1. the gate (public.staff_admin_caller) answers only an active superadmin at aal2, with their
--      own id; it refuses aal1, a missing aal, a switched-off superadmin, no profile, a brand user,
--      ops, HR (who may change the staff area but not access), a non-user role and anon;
--   2. staff_admin_invite and staff_admin_apply refuse every one of those too, and write nothing;
--   3. invite: gives a never-signed-in user (no profile, or a bare one) a staff role, active, with
--      the caller as actor in the profile's audit row and in the staff_admin.invite row, and the
--      trace id; again for the same pending invite it updates; it refuses someone who has signed
--      in, a brand user, yourself, an unknown user, a bad role and a bad name;
--   4. apply: switch_off sets the profile and accounts.staff off and deletes the person's sessions
--      and refresh tokens, audited with the caller; again is a no-op; switch_on brings both back;
--      sign_out deletes sessions; reset_totp and resend check and audit; resend returns the email
--      only for a pending invite; yourself, the last active superadmin, a brand user, a missing
--      one, a bad action and a missing id are refused; every write counts against the write limit;
--   5. every new function: owner postgres, SECURITY DEFINER, search_path '', EXECUTE to
--      authenticated only (the public three) or to nobody (the helpers);
--   6. another apply changes nothing.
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

-- The error message of a statement, '' if it succeeded.
create function test_helpers.try(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return '';
exception when others then
  return sqlerrm;
end $$;

-- ===== fixtures, seeded by the database owner (the server) =====
insert into auth.users (id, email, last_sign_in_at) values
  ('00000000-0000-0000-0000-0000000036a0', 'a0@example.test', now()),  -- signed in, no profile
  ('00000000-0000-0000-0000-0000000036a1', 'a1@example.test', now()),  -- brand user
  ('00000000-0000-0000-0000-0000000036a2', 'a2@example.test', null),   -- brand user, never signed in
  ('00000000-0000-0000-0000-0000000036b0', 'b0@example.test', now()),  -- superadmin
  ('00000000-0000-0000-0000-0000000036b1', 'b1@example.test', now()),  -- second superadmin
  ('00000000-0000-0000-0000-0000000036b2', 'b2@example.test', now()),  -- ops
  ('00000000-0000-0000-0000-0000000036b3', 'b3@example.test', now()),  -- hr
  ('00000000-0000-0000-0000-0000000036c0', 'c0@example.test', now()),  -- superadmin, switched off
  ('00000000-0000-0000-0000-0000000036d1', 'd1@example.test', now()),  -- sales, in accounts.staff
  ('00000000-0000-0000-0000-0000000036d2', 'd2@example.test', null),   -- invited, no profile
  ('00000000-0000-0000-0000-0000000036d3', 'd3@example.test', null),   -- invited, bare profile
  ('00000000-0000-0000-0000-0000000036d4', 'd4@example.test', now()),  -- signed in, bare profile
  ('00000000-0000-0000-0000-0000000036d5', 'd5@example.test', null);   -- invited as superadmin

insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-0000000036f1', 'brand-36-one', 'Brand 36 one', 'draft');

insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000036a1', '00000000-0000-0000-0000-0000000036f1', 'brand_admin', null, true, null),
  ('00000000-0000-0000-0000-0000000036a2', '00000000-0000-0000-0000-0000000036f1', 'brand_admin', null, true, null),
  ('00000000-0000-0000-0000-0000000036b0', null, null, 'superadmin', true,  null),
  ('00000000-0000-0000-0000-0000000036b1', null, null, 'superadmin', true,  null),
  ('00000000-0000-0000-0000-0000000036b2', null, null, 'ops',        true,  null),
  ('00000000-0000-0000-0000-0000000036b3', null, null, 'hr',         true,  null),
  ('00000000-0000-0000-0000-0000000036c0', null, null, 'superadmin', false, null),
  ('00000000-0000-0000-0000-0000000036d3', null, null, null,         true,  null),
  ('00000000-0000-0000-0000-0000000036d4', null, null, null,         true,  null);
-- d1 comes from accounts.staff, through A2's sync trigger.
insert into accounts.staff (user_id, name, role, active) values
  ('00000000-0000-0000-0000-0000000036d1', 'Staff 36', 'sales', true);

-- Sessions and refresh tokens for d1 and b1, where Auth's tables exist here.
create function test_helpers.add_sessions() returns void language plpgsql as $$
declare u uuid;
begin
  if to_regclass('auth.sessions') is null then
    raise notice 'NOTE: no auth.sessions in this database: the session checks only count zero';
    return;
  end if;
  foreach u in array array['00000000-0000-0000-0000-0000000036d1', '00000000-0000-0000-0000-0000000036b1']::uuid[] loop
    execute 'insert into auth.sessions (id, user_id) values (gen_random_uuid(), $1)' using u;
  end loop;
  if to_regclass('auth.refresh_tokens') is not null then
    execute $q$insert into auth.refresh_tokens (token, user_id, revoked, session_id)
               select 't36-' || s.id::text, s.user_id::text, false, s.id from auth.sessions s
                where s.user_id::text like '00000000-0000-0000-0000-000000003%'$q$;
    execute $q$insert into auth.refresh_tokens (token, user_id, revoked)
               values ('t36-legacy', '00000000-0000-0000-0000-0000000036d1', false)$q$;
  end if;
end $$;
select test_helpers.add_sessions();

create function test_helpers.sessions(p_user uuid) returns integer language plpgsql as $$
declare n integer := 0; m integer := 0;
begin
  if to_regclass('auth.sessions') is not null then
    execute 'select count(*) from auth.sessions where user_id = $1' into n using p_user;
  end if;
  if to_regclass('auth.refresh_tokens') is not null then
    execute 'select count(*) from auth.refresh_tokens where user_id = $1' into m using p_user::text;
  end if;
  return n + m;
end $$;

-- Personas: claims (null: not a user token).
create table test_helpers.personas (who text primary key, claims text not null, superadmin boolean not null);
insert into test_helpers.personas (who, claims, superadmin) values
  ('superadmin',             '{"sub":"00000000-0000-0000-0000-0000000036b0","role":"authenticated","aal":"aal2"}', true),
  ('aal1 superadmin',        '{"sub":"00000000-0000-0000-0000-0000000036b0","role":"authenticated","aal":"aal1"}', false),
  ('superadmin, no aal',     '{"sub":"00000000-0000-0000-0000-0000000036b0","role":"authenticated"}', false),
  ('superadmin, anon role',  '{"sub":"00000000-0000-0000-0000-0000000036b0","role":"anon","aal":"aal2"}', false),
  ('switched-off superadmin','{"sub":"00000000-0000-0000-0000-0000000036c0","role":"authenticated","aal":"aal2"}', false),
  ('no profile',             '{"sub":"00000000-0000-0000-0000-0000000036a0","role":"authenticated","aal":"aal2"}', false),
  ('brand user',             '{"sub":"00000000-0000-0000-0000-0000000036a1","role":"authenticated","aal":"aal2"}', false),
  ('ops',                    '{"sub":"00000000-0000-0000-0000-0000000036b2","role":"authenticated","aal":"aal2"}', false),
  ('hr',                     '{"sub":"00000000-0000-0000-0000-0000000036b3","role":"authenticated","aal":"aal2"}', false),
  ('empty claims',           '{}', false);

create function test_helpers.be(p_who text) returns void language plpgsql as $$
begin
  if p_who = 'anon' then
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute 'set local role anon';
    return;
  end if;
  perform set_config('request.jwt.claims', (select claims from test_helpers.personas where who = p_who), true);
  execute 'set local role authenticated';
end $$;
create function test_helpers.back() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  perform set_config('app.trace_id', '', true);
end $$;
-- Run a statement as a persona; the SQLSTATE, '' on success.
create function test_helpers.as_state(p_who text, stmt text) returns text language plpgsql as $$
declare st text;
begin
  perform test_helpers.be(p_who);
  st := test_helpers.state(stmt);
  perform test_helpers.back();
  return st;
end $$;
create function test_helpers.as_try(p_who text, stmt text) returns text language plpgsql as $$
declare msg text;
begin
  perform test_helpers.be(p_who);
  msg := test_helpers.try(stmt);
  perform test_helpers.back();
  return msg;
end $$;
-- Run a jsonb-returning statement as the superadmin; its result.
create function test_helpers.as_super(stmt text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform test_helpers.be('superadmin');
  execute stmt into r;
  perform test_helpers.back();
  return r;
end $$;
grant select on test_helpers.personas to authenticated, anon;
grant execute on all functions in schema test_helpers to authenticated, anon, service_role;

-- ---- 1 and 2. Only an active superadmin at aal2 gets past any of the three ----
do $$
declare p record; st text; s text; n_audit bigint; n_after bigint;
  stmts text[] := array[
    $q$select public.staff_admin_caller()$q$,
    $q$select public.staff_admin_invite('00000000-0000-0000-0000-0000000036d2', 'ops', null, 'trace-36-refused')$q$,
    $q$select public.staff_admin_apply('switch_off', '00000000-0000-0000-0000-0000000036d1', 'trace-36-refused')$q$,
    $q$select public.staff_admin_apply('reset_totp', '00000000-0000-0000-0000-0000000036d1')$q$,
    $q$select public.staff_admin_apply('resend', '00000000-0000-0000-0000-0000000036d2')$q$];
begin
  select count(*) into n_audit from ops.audit_log;
  for p in select * from test_helpers.personas where not superadmin loop
    foreach s in array stmts loop
      st := test_helpers.as_state(p.who, s);
      if st <> '42501' then
        raise exception 'CRITICAL: % got past % (state %)', p.who, s, coalesce(nullif(st, ''), 'ok');
      end if;
    end loop;
  end loop;
  foreach s in array stmts loop
    st := test_helpers.as_state('anon', s);
    if st <> '42501' then raise exception 'CRITICAL: anon got past % (state %)', s, coalesce(nullif(st, ''), 'ok'); end if;
  end loop;
  -- No claims at all, as authenticated.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', '', true);
  st := test_helpers.state($q$select public.staff_admin_caller()$q$);
  perform test_helpers.back();
  if st <> '42501' then raise exception 'CRITICAL: no claims got past the gate (state %)', coalesce(nullif(st, ''), 'ok'); end if;

  select count(*) into n_after from ops.audit_log;
  if n_after <> n_audit then raise exception 'CRITICAL: a refused call wrote % audit rows', n_after - n_audit; end if;
  if (select active from public.profiles where id = '00000000-0000-0000-0000-0000000036d1') is not true
     or exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-0000000036d2') then
    raise exception 'CRITICAL: a refused call changed a profile';
  end if;
  if test_helpers.sessions('00000000-0000-0000-0000-0000000036d1') = 0 and to_regclass('auth.sessions') is not null then
    raise exception 'CRITICAL: a refused call signed someone out';
  end if;

  -- The messages say why.
  if test_helpers.as_try('hr', $q$select public.staff_admin_caller()$q$) not like '%not allowed%' then
    raise exception 'FAIL: hr message';
  end if;
  if test_helpers.as_try('aal1 superadmin', $q$select public.staff_admin_caller()$q$) not like '%aal2%' then
    raise exception 'FAIL: aal1 message';
  end if;
  if test_helpers.as_try('switched-off superadmin', $q$select public.staff_admin_caller()$q$) not like '%switched off%' then
    raise exception 'FAIL: switched-off message';
  end if;

  -- The superadmin gets their own id.
  perform test_helpers.be('superadmin');
  if public.staff_admin_caller() is distinct from '00000000-0000-0000-0000-0000000036b0'::uuid then
    raise exception 'FAIL: the gate did not return the caller''s id';
  end if;
  perform test_helpers.back();
  raise notice 'PASS: the gate and both writers refuse aal1, no aal, a non-user role, a switched-off superadmin, no profile, a brand user, ops, hr, empty and no claims and anon (42501), and write nothing; a superadmin gets their own id';
end $$;

-- ---- 3. invite ----
do $$
declare r jsonb; a ops.audit_log; st text;
begin
  -- No profile yet: created, staff, active, with the name.
  r := test_helpers.as_super($q$select public.staff_admin_invite('00000000-0000-0000-0000-0000000036d2', 'ops', '  New Person  ', 'trace-36-invite')$q$);
  if r ->> 'role' <> 'ops' or (r ->> 'active')::boolean is not true then raise exception 'FAIL: invite returned %', r; end if;
  if not exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-0000000036d2'
                  and platform_role = 'ops' and active and display_name = 'New Person' and brand_id is null) then
    raise exception 'FAIL: the invite did not create the staff profile';
  end if;
  select * into a from ops.audit_log where entity_type = 'public.profiles' and entity_id = '00000000-0000-0000-0000-0000000036d2' order by id desc limit 1;
  if a.actor_id is distinct from '00000000-0000-0000-0000-0000000036b0'::uuid or a.action <> 'insert'
     or a.trace_id is distinct from 'trace-36-invite' or a.after ->> 'platform_role' <> 'ops' then
    raise exception 'FAIL: the profile''s audit row: % % % %', a.actor_id, a.action, a.trace_id, a.after;
  end if;
  select * into a from ops.audit_log where action = 'staff_admin.invite' and entity_id = '00000000-0000-0000-0000-0000000036d2' order by id desc limit 1;
  if a.actor_id is distinct from '00000000-0000-0000-0000-0000000036b0'::uuid or a.actor <> '00000000-0000-0000-0000-0000000036b0'
     or a.entity_type <> 'auth.users' or a.area <> 'access' or a.trace_id is distinct from 'trace-36-invite'
     or a.after <> '{"role": "ops", "active": true}'::jsonb then
    raise exception 'FAIL: the staff_admin.invite row: %', to_jsonb(a);
  end if;
  if a.after::text ~* 'example|new person' then raise exception 'CRITICAL: the audit row holds an email or a name'; end if;

  -- The same pending invite again, another role: updated, the name kept.
  r := test_helpers.as_super($q$select public.staff_admin_invite('00000000-0000-0000-0000-0000000036d2', 'finance', null, 'trace-36-invite2')$q$);
  if not exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-0000000036d2'
                  and platform_role = 'finance' and active and display_name = 'New Person') then
    raise exception 'FAIL: inviting again did not update the pending profile';
  end if;
  -- A bare profile: given its role. And superadmin, by a superadmin.
  perform test_helpers.as_super($q$select public.staff_admin_invite('00000000-0000-0000-0000-0000000036d3', 'read_only')$q$);
  perform test_helpers.as_super($q$select public.staff_admin_invite('00000000-0000-0000-0000-0000000036d5', 'superadmin')$q$);
  if (select platform_role::text from public.profiles where id = '00000000-0000-0000-0000-0000000036d3') <> 'read_only'
     or (select platform_role::text from public.profiles where id = '00000000-0000-0000-0000-0000000036d5') <> 'superadmin' then
    raise exception 'FAIL: invite of a bare profile or of a superadmin';
  end if;

  -- Refusals.
  st := test_helpers.as_state('superadmin', $q$select public.staff_admin_invite('00000000-0000-0000-0000-0000000036d4', 'ops')$q$);
  if st <> 'PT409' then raise exception 'CRITICAL: invite changed the role of someone who has signed in (state %)', coalesce(nullif(st, ''), 'ok'); end if;
  st := test_helpers.as_state('superadmin', $q$select public.staff_admin_invite('00000000-0000-0000-0000-0000000036a2', 'ops')$q$);
  if st <> 'PT409' then raise exception 'CRITICAL: invite made a brand user staff (state %)', coalesce(nullif(st, ''), 'ok'); end if;
  st := test_helpers.as_state('superadmin', $q$select public.staff_admin_invite('00000000-0000-0000-0000-0000000036b0', 'ops')$q$);
  if st <> 'PT409' then raise exception 'CRITICAL: invite on yourself (state %)', coalesce(nullif(st, ''), 'ok'); end if;
  st := test_helpers.as_state('superadmin', $q$select public.staff_admin_invite('00000000-0000-0000-0000-0000000036ff', 'ops')$q$);
  if st <> 'PT404' then raise exception 'FAIL: invite of an unknown user (state %)', coalesce(nullif(st, ''), 'ok'); end if;
  foreach st in array array[
      $q$select public.staff_admin_invite('00000000-0000-0000-0000-0000000036d2', 'owner')$q$,
      $q$select public.staff_admin_invite('00000000-0000-0000-0000-0000000036d2', 'content_editor')$q$,
      $q$select public.staff_admin_invite('00000000-0000-0000-0000-0000000036d2', null)$q$,
      $q$select public.staff_admin_invite(null, 'ops')$q$,
      $q$select public.staff_admin_invite('00000000-0000-0000-0000-0000000036d2', 'ops', repeat('x', 121))$q$,
      $q$select public.staff_admin_invite('00000000-0000-0000-0000-0000000036d2', 'ops', E'two\nlines')$q$] loop
    if test_helpers.as_state('superadmin', st) <> '22023' then raise exception 'FAIL: % is not refused as a bad argument', st; end if;
  end loop;
  if (select platform_role::text from public.profiles where id = '00000000-0000-0000-0000-0000000036d2') <> 'finance' then
    raise exception 'FAIL: a refused invite changed the profile';
  end if;
  raise notice 'PASS: invite gives a never-signed-in user a staff role (new or bare profile, again for a pending invite, superadmin by a superadmin), audited with the caller and the trace id, no email or name in the row; refuses someone signed in, a brand user, yourself, an unknown user, bad roles, ids and names';
end $$;

-- ---- 4. apply ----
do $$
declare r jsonb; a ops.audit_log; st text; msg text; n integer;
  had_sessions boolean := test_helpers.sessions('00000000-0000-0000-0000-0000000036d1') > 0;
begin
  -- Bad arguments, a brand user, a missing one.
  foreach st in array array[
      $q$select public.staff_admin_apply('delete', '00000000-0000-0000-0000-0000000036d1')$q$,
      $q$select public.staff_admin_apply(null, '00000000-0000-0000-0000-0000000036d1')$q$,
      $q$select public.staff_admin_apply('switch_off', null)$q$] loop
    if test_helpers.as_state('superadmin', st) <> '22023' then raise exception 'FAIL: % is not refused as a bad argument', st; end if;
  end loop;
  foreach st in array array[
      $q$select public.staff_admin_apply('switch_off', '00000000-0000-0000-0000-0000000036a1')$q$,
      $q$select public.staff_admin_apply('reset_totp', '00000000-0000-0000-0000-0000000036a1')$q$,
      $q$select public.staff_admin_apply('switch_off', '00000000-0000-0000-0000-0000000036a0')$q$,
      $q$select public.staff_admin_apply('switch_off', '00000000-0000-0000-0000-0000000036ff')$q$] loop
    if test_helpers.as_state('superadmin', st) <> 'PT404' then raise exception 'CRITICAL: % is not refused as no such staff member', st; end if;
  end loop;

  -- Yourself: refused for every action.
  foreach st in array array['switch_off', 'switch_on', 'reset_totp', 'sign_out', 'resend'] loop
    msg := test_helpers.as_try('superadmin', format('select public.staff_admin_apply(%L, %L)', st, '00000000-0000-0000-0000-0000000036b0'));
    if msg not like '%your own account%' then raise exception 'CRITICAL: % on yourself: %', st, coalesce(nullif(msg, ''), 'allowed'); end if;
  end loop;

  -- switch_off: the profile and accounts.staff off, signed out, audited.
  r := test_helpers.as_super($q$select public.staff_admin_apply('switch_off', '00000000-0000-0000-0000-0000000036d1', 'trace-36-off')$q$);
  if (r ->> 'active')::boolean is not false then raise exception 'FAIL: switch_off returned %', r; end if;
  if (select active from public.profiles where id = '00000000-0000-0000-0000-0000000036d1')
     or (select active from accounts.staff where user_id = '00000000-0000-0000-0000-0000000036d1') then
    raise exception 'CRITICAL: switch_off left the person on (profile or accounts.staff)';
  end if;
  if test_helpers.sessions('00000000-0000-0000-0000-0000000036d1') <> 0 then
    raise exception 'CRITICAL: switch_off left sessions or refresh tokens';
  end if;
  if had_sessions and (r ->> 'sessions_revoked')::int <> 1 then raise exception 'FAIL: sessions_revoked %', r; end if;
  if test_helpers.sessions('00000000-0000-0000-0000-0000000036b1') = 0 and had_sessions then
    raise exception 'CRITICAL: switch_off signed someone else out';
  end if;
  select * into a from ops.audit_log where action = 'staff_admin.switch_off' order by id desc limit 1;
  if a.actor_id is distinct from '00000000-0000-0000-0000-0000000036b0'::uuid or a.entity_id <> '00000000-0000-0000-0000-0000000036d1'
     or a.trace_id is distinct from 'trace-36-off' or a.after ->> 'active' <> 'false' then
    raise exception 'FAIL: the staff_admin.switch_off row: %', to_jsonb(a);
  end if;
  foreach st in array array['public.profiles', 'accounts.staff'] loop
    select * into a from ops.audit_log where entity_type = st and entity_id = '00000000-0000-0000-0000-0000000036d1' order by id desc limit 1;
    if a.actor_id is distinct from '00000000-0000-0000-0000-0000000036b0'::uuid or a.after ->> 'active' <> 'false'
       or a.trace_id is distinct from 'trace-36-off' then
      raise exception 'FAIL: the % audit row of the switch-off: %', st, to_jsonb(a);
    end if;
  end loop;
  -- Again: a no-op that succeeds.
  r := test_helpers.as_super($q$select public.staff_admin_apply('switch_off', '00000000-0000-0000-0000-0000000036d1')$q$);
  if (r ->> 'sessions_revoked')::int <> 0 then raise exception 'FAIL: switch_off again: %', r; end if;

  -- switch_on: both back on. Not for someone with no role.
  perform test_helpers.as_super($q$select public.staff_admin_apply('switch_on', '00000000-0000-0000-0000-0000000036d1')$q$);
  if not (select active from public.profiles where id = '00000000-0000-0000-0000-0000000036d1')
     or not (select active from accounts.staff where user_id = '00000000-0000-0000-0000-0000000036d1') then
    raise exception 'FAIL: switch_on did not bring the person back';
  end if;
  if test_helpers.as_state('superadmin', $q$select public.staff_admin_apply('switch_on', '00000000-0000-0000-0000-0000000036d4')$q$) <> 'PT409' then
    raise exception 'FAIL: switch_on of someone with no role';
  end if;

  -- reset_totp: the checks and its row; sign_out: the sessions.
  r := test_helpers.as_super($q$select public.staff_admin_apply('reset_totp', '00000000-0000-0000-0000-0000000036b1', 'trace-36-totp')$q$);
  if r ->> 'role' <> 'superadmin' then raise exception 'FAIL: reset_totp returned %', r; end if;
  if not exists (select 1 from ops.audit_log where action = 'staff_admin.reset_totp' and trace_id = 'trace-36-totp'
                  and actor_id = '00000000-0000-0000-0000-0000000036b0' and entity_id = '00000000-0000-0000-0000-0000000036b1') then
    raise exception 'FAIL: no staff_admin.reset_totp row';
  end if;
  r := test_helpers.as_super($q$select public.staff_admin_apply('sign_out', '00000000-0000-0000-0000-0000000036b1', 'trace-36-totp')$q$);
  if test_helpers.sessions('00000000-0000-0000-0000-0000000036b1') <> 0 then raise exception 'CRITICAL: sign_out left sessions'; end if;
  if not exists (select 1 from ops.audit_log where action = 'staff_admin.sign_out' and trace_id = 'trace-36-totp'
                  and actor_id = '00000000-0000-0000-0000-0000000036b0') then
    raise exception 'FAIL: no staff_admin.sign_out row';
  end if;
  if not (select active from public.profiles where id = '00000000-0000-0000-0000-0000000036b1') then
    raise exception 'FAIL: sign_out switched the person off';
  end if;

  -- resend: the email for a pending invite only.
  r := test_helpers.as_super($q$select public.staff_admin_apply('resend', '00000000-0000-0000-0000-0000000036d2')$q$);
  if r ->> 'email' <> 'd2@example.test' then raise exception 'FAIL: resend returned %', r; end if;
  if (select after from ops.audit_log where action = 'staff_admin.resend' order by id desc limit 1)::text ~ 'example' then
    raise exception 'CRITICAL: the resend audit row holds the email';
  end if;
  if test_helpers.as_state('superadmin', $q$select public.staff_admin_apply('resend', '00000000-0000-0000-0000-0000000036d1')$q$) <> 'PT409' then
    raise exception 'FAIL: resend to someone who has signed in';
  end if;
  if test_helpers.as_state('superadmin', $q$select public.staff_admin_apply('resend', '00000000-0000-0000-0000-0000000036d4')$q$) <> 'PT404' then
    raise exception 'FAIL: resend to someone with no staff role';
  end if;

  -- The last active superadmin: b1 and d5 off first, then b0 is the last one.
  perform test_helpers.as_super($q$select public.staff_admin_apply('switch_off', '00000000-0000-0000-0000-0000000036b1')$q$);
  perform test_helpers.as_super($q$select public.staff_admin_apply('switch_off', '00000000-0000-0000-0000-0000000036d5')$q$);
  msg := test_helpers.as_try('superadmin', $q$select public.staff_admin_apply('switch_off', '00000000-0000-0000-0000-0000000036b0')$q$);
  if msg not like '%last active owner%' then raise exception 'CRITICAL: the last active superadmin: %', coalesce(nullif(msg, ''), 'switched off'); end if;
  if not (select active from public.profiles where id = '00000000-0000-0000-0000-0000000036b0') then
    raise exception 'CRITICAL: the last active superadmin was switched off';
  end if;

  -- Every write counted against the caller's write limit.
  select coalesce(sum(hits), 0) into n from app_auth.staff_write_hits where user_id = '00000000-0000-0000-0000-0000000036b0';
  if n < 10 then raise exception 'FAIL: the writes were not counted (% hits)', n; end if;
  raise notice 'PASS: switch_off (profile and accounts.staff off, sessions and refresh tokens deleted, audited with the caller), again a no-op, switch_on, reset_totp, sign_out and resend; yourself, the last active superadmin, brand users, missing ones and bad arguments refused; writes counted';
end $$;

-- ---- 5. every new function: owner, SECURITY DEFINER, search_path, EXECUTE ----
do $$
declare f record; bad text;
begin
  for f in select p.oid, n.nspname, p.proname, p.prosecdef, p.proconfig, pg_get_userbyid(p.proowner) as owner
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where (n.nspname, p.proname) in (('app_auth', 'require_superadmin'), ('app_auth', 'revoke_sessions'),
                    ('app_auth', 'staff_admin_audit'), ('public', 'staff_admin_caller'),
                    ('public', 'staff_admin_invite'), ('public', 'staff_admin_apply')) loop
    if f.owner <> 'postgres' then raise exception 'FAIL: %.% is owned by %', f.nspname, f.proname, f.owner; end if;
    if not f.prosecdef then raise exception 'FAIL: %.% is not SECURITY DEFINER', f.nspname, f.proname; end if;
    if f.proconfig is distinct from array['search_path=""'] then
      raise exception 'FAIL: %.% search_path %', f.nspname, f.proname, f.proconfig;
    end if;
    if has_function_privilege('anon', f.oid, 'EXECUTE') or has_function_privilege('service_role', f.oid, 'EXECUTE') then
      raise exception 'CRITICAL: anon or service_role can execute %.%', f.nspname, f.proname;
    end if;
    if has_function_privilege('authenticated', f.oid, 'EXECUTE') <> (f.nspname = 'public') then
      raise exception 'CRITICAL: authenticated EXECUTE on %.% is wrong', f.nspname, f.proname;
    end if;
    select string_agg(r.rolname, ', ') into bad from pg_roles r
     where r.rolname not in ('postgres', 'authenticated') and not r.rolsuper
       and not pg_has_role(r.oid, 'postgres', 'USAGE') and not pg_has_role(r.oid, 'authenticated', 'USAGE')
       and has_function_privilege(r.oid, f.oid, 'EXECUTE');
    if bad is not null then raise exception 'CRITICAL: % can execute %.%', bad, f.nspname, f.proname; end if;
  end loop;
  if (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where (n.nspname, p.proname) in (('app_auth', 'require_superadmin'), ('app_auth', 'revoke_sessions'),
               ('app_auth', 'staff_admin_audit'), ('public', 'staff_admin_caller'),
               ('public', 'staff_admin_invite'), ('public', 'staff_admin_apply'))) <> 6 then
    raise exception 'FAIL: not the six functions';
  end if;
  raise notice 'PASS: the six functions: owner postgres, SECURITY DEFINER, search_path empty, EXECUTE to authenticated on the public three only';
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

\ir ../migrations/20261216200000_staff_admin.sql

do $$
begin
  if (select v from test_helpers.fp) is distinct from test_helpers.fingerprint() || ' ' || (select count(*) from ops.audit_log) then
    raise exception 'FAIL: another apply changed functions, grants or audit rows';
  end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing (every function and grant in public and app_auth, relation grants, audit rows)';
end $$;

rollback;
