-- 0081_staff_names.test.sql
-- Migration 20261231410000_staff_names.sql (a staff member's name, set by themself or by who may change Staff).
-- Proves:
--   1. each of the three functions answers or refuses (42501) the ten roles, one-step sign-in, a switched-off
--      profile, no profile, a brand user, anon and the service role as the header says;
--   2. one's own name: only one's own row, and nothing else of it; the current admin's name is suggested only while
--      there is none, and only to its own person;
--   3. another's: owner and HR; an owner's only by an owner; never a brand user's; a direct write stays refused;
--   4. nobody saves over somebody else (PT409); what isn't a name (22023), after access;
--   5. who sees a name is as before; the change log has whose, by whom and when, and never the name;
--   6. another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;
create table test_helpers.personas (who text primary key, uid uuid, role text, aal text, active boolean);
insert into test_helpers.personas
select r, ('00000000-0000-0000-0000-0000000081b' || (n - 1))::uuid, r, 'aal2', true
  from unnest(array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only']) with ordinality x(r, n);
insert into test_helpers.personas values
  ('second owner', '00000000-0000-0000-0000-0000000081c3', 'superadmin', 'aal2', true),
  ('owner, one step', '00000000-0000-0000-0000-0000000081b0', null, 'aal1', true),
  ('owner, switched off', '00000000-0000-0000-0000-0000000081c0', 'superadmin', 'aal2', false),
  ('no profile', '00000000-0000-0000-0000-0000000081c1', null, 'aal2', true),
  ('brand user', '00000000-0000-0000-0000-0000000081c2', null, 'aal2', true);
insert into auth.users (id, email) select distinct uid, 'p' || right(uid::text, 2) || '@example.test' from test_helpers.personas;
insert into public.brands (id, slug, name, status) values ('00000000-0000-0000-0000-0000000081f1', 'brand-81', 'Brand 81', 'draft');
insert into public.profiles (id, platform_role, active)
select uid, role::public.platform_role, active from test_helpers.personas where role is not null
on conflict (id) do update set platform_role = excluded.platform_role, active = excluded.active;
insert into public.profiles (id, brand_id, brand_role, active) values
  ('00000000-0000-0000-0000-0000000081c2', '00000000-0000-0000-0000-0000000081f1', 'brand_admin', true)
on conflict (id) do update set brand_id = excluded.brand_id, brand_role = excluded.brand_role;
-- The current admin's own names: one good, one it made from the id, one that is no name.
insert into accounts.staff (user_id, name, role) values
  ('00000000-0000-0000-0000-0000000081b2', '  Suggested Sales 81 ', 'sales'),
  ('00000000-0000-0000-0000-0000000081b3', '00000000', 'finance'),
  ('00000000-0000-0000-0000-0000000081b1', E'Two\nlines', 'ops');

create function test_helpers.uid(p_who text) returns uuid language sql stable as $$ select uid from test_helpers.personas where who = p_who $$;
create function test_helpers.call(p_who text, p_call text) returns jsonb language plpgsql as $$
declare v jsonb; p record; api boolean := p_who in ('anon', 'service_role');
begin
  delete from app_auth.staff_write_hits;   -- a fresh minute, so a refusal is never that limit's
  select * into p from test_helpers.personas where who = p_who;
  perform set_config('request.jwt.claims', case when api then json_build_object('role', p_who)
    else json_build_object('sub', p.uid, 'role', 'authenticated', 'aal', p.aal) end::text, true);
  execute format('set local role %I', case when api then p_who else 'authenticated' end);
  begin
    execute 'select public.' || p_call into v;
  exception when others then
    v := to_jsonb(sqlstate);
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v;
end $$;
create function test_helpers.is_not(got jsonb, code text) returns boolean language sql immutable as $$ select got is distinct from to_jsonb(code) $$;
create function test_helpers.own(p_name text, p_was text default null) returns text language sql immutable as $$
  select format('admin_set_own_name(%L, %L, ''trace-81-own'')', p_name, p_was) $$;
create function test_helpers.other(p_who text, p_name text, p_was text default null) returns text language sql stable as $$
  select format('admin_set_staff_name(%L, %L, %L, ''trace-81-other'')', test_helpers.uid(p_who), p_name, p_was) $$;
create function test_helpers.name_of(p_who text) returns text language sql volatile as $$ select display_name from public.profiles where id = test_helpers.uid(p_who) $$;
-- Every profile but its name, to show that nothing else changes.
create function test_helpers.rest() returns text language sql volatile as $$ select md5(string_agg((to_jsonb(p) - 'display_name')::text, ',' order by p.id)) from public.profiles p $$;

-- ---- 1. who may call ----
do $$
declare c record; p record; v jsonb; want boolean; n int := 0; was text := test_helpers.rest();
begin
  for c in select * from (values ('any', 'admin_own_profile()'), ('any', test_helpers.own('')), ('staff', test_helpers.other('read_only', ''))) x(who, call) loop
    for p in select who, case when active and aal = 'aal2' then role end as role from test_helpers.personas
             union all values ('anon', null), ('service_role', null) loop
      want := p.role is not null and (c.who = 'any' or p.role in ('superadmin', 'hr'));
      v := test_helpers.call(p.who, c.call);
      -- The writes are wrong on purpose: who may is told so, anybody else only that they may not.
      if want and v = '"42501"' or want and c.call not like '%own_profile%' and test_helpers.is_not(v, '22023') then raise exception 'FAIL: % answered % with %', c.call, p.who, v; end if;
      if not want and test_helpers.is_not(v, '42501') then raise exception 'CRITICAL: % let % in (%)', c.call, p.who, v; end if;
      n := n + 1;
    end loop;
  end loop;
  if exists (select 1 from public.profiles where display_name is not null and id in (select uid from test_helpers.personas)) or was <> test_helpers.rest() then raise exception 'CRITICAL: a refused call changed a profile'; end if;
  raise notice 'PASS: % callers allowed or refused as the header says', n;
end $$;

-- ---- 2. one's own ----
do $$
declare v jsonb; was text := test_helpers.rest();
begin
  v := test_helpers.call('sales', 'admin_own_profile()');
  if v ->> 'name' is not null or v ->> 'suggested_name' <> 'Suggested Sales 81' or v ->> 'email' <> 'pb2@example.test' or not v ? 'last_sign_in_at' then raise exception 'FAIL: the own profile: %', v; end if;
  if test_helpers.call('finance', 'admin_own_profile()') ->> 'suggested_name' is not null or test_helpers.call('ops', 'admin_own_profile()') ->> 'suggested_name' is not null
     or test_helpers.call('superadmin', 'admin_own_profile()')::text ~ 'Suggested' then raise exception 'CRITICAL: a suggestion that is no name, or somebody else''s'; end if;
  v := test_helpers.call('sales', test_helpers.own('  Sales Person 81 '));
  if v <> '{"name": "Sales Person 81"}' or test_helpers.name_of('sales') <> 'Sales Person 81' then raise exception 'FAIL: the own name: %', v; end if;
  v := test_helpers.call('sales', 'admin_own_profile()');
  if v ->> 'name' <> 'Sales Person 81' or v ->> 'suggested_name' is not null then raise exception 'FAIL: suggested over a name: %', v; end if;
  -- Arabic, an accent, an apostrophe: names.
  if test_helpers.call('sales', test_helpers.own('سارة 81', 'Sales Person 81')) <> '{"name": "سارة 81"}' or test_helpers.call('sales', test_helpers.own('Zoë O''Neil-81', 'سارة 81')) ->> 'name' <> 'Zoë O''Neil-81' then raise exception 'FAIL: a real name was refused'; end if;
  if (select count(*) from public.profiles where display_name is not null and id in (select uid from test_helpers.personas)) <> 1 or was <> test_helpers.rest() then raise exception 'CRITICAL: more than the own name changed'; end if;
  if (select name from accounts.staff where user_id = test_helpers.uid('sales')) <> '  Suggested Sales 81 ' then raise exception 'CRITICAL: the current admin''s name changed'; end if;
  raise notice 'PASS: everybody sets their own name and nothing else';
end $$;

-- ---- 3 and 4. another's, somebody else first, and what isn't a name ----
do $$
declare v jsonb; s text; was text := test_helpers.rest();
begin
  if test_helpers.call('hr', test_helpers.other('tech', 'Tech Person 81')) ->> 'name' <> 'Tech Person 81' or test_helpers.call('superadmin', test_helpers.other('hr', 'Hr Person 81')) ->> 'name' <> 'Hr Person 81' then raise exception 'FAIL: another''s name'; end if;
  if test_helpers.is_not(test_helpers.call('hr', test_helpers.other('superadmin', 'Not mine')), 'PT409') or test_helpers.name_of('superadmin') is not null then raise exception 'CRITICAL: HR changed an owner''s name'; end if;
  if test_helpers.call('superadmin', test_helpers.other('second owner', 'Owner Two 81')) ->> 'name' <> 'Owner Two 81' then raise exception 'FAIL: an owner can''t name an owner'; end if;
  if test_helpers.call('superadmin', test_helpers.other('owner, switched off', 'Gone Owner 81')) ->> 'name' <> 'Gone Owner 81' then raise exception 'FAIL: somebody switched off can''t be named'; end if;
  foreach s in array array['brand user', 'no profile'] loop
    if test_helpers.is_not(test_helpers.call('superadmin', test_helpers.other(s, 'X 81')), 'PT404') then raise exception 'CRITICAL: % is taken for staff', s; end if;
  end loop;
  -- The table itself stays closed to a browser.
  perform set_config('request.jwt.claims', json_build_object('sub', test_helpers.uid('hr'), 'role', 'authenticated', 'aal', 'aal2')::text, true);
  begin
    set local role authenticated;
    update public.profiles set display_name = 'Direct' where id = test_helpers.uid('hr');
    raise exception 'CRITICAL: a direct write went through';
  exception when insufficient_privilege then null;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);

  if test_helpers.is_not(test_helpers.call('superadmin', test_helpers.other('tech', 'Late 81')), 'PT409') or test_helpers.is_not(test_helpers.call('superadmin', test_helpers.other('tech', 'Late 81', 'Other')), 'PT409')
     or test_helpers.is_not(test_helpers.call('tech', test_helpers.own('Late 81')), 'PT409') or test_helpers.name_of('tech') <> 'Tech Person 81' then raise exception 'CRITICAL: saved over somebody else'; end if;

  foreach s in array array['', '   ', repeat('x', 121), E'Two\nlines', E'Tab\there', '...', U&'\200B', U&'Ab\202Ecd', U&'Ab\2066cd', U&'Ab\2028cd'] loop
    if test_helpers.is_not(test_helpers.call('tech', test_helpers.own(s, 'Tech Person 81')), '22023') or test_helpers.is_not(test_helpers.call('hr', test_helpers.other('tech', s, 'Tech Person 81')), '22023') then raise exception 'FAIL: "%" was taken for a name', s; end if;
    if test_helpers.is_not(test_helpers.call('ops', test_helpers.other('tech', s, 'Tech Person 81')), '42501') then raise exception 'CRITICAL: a refused caller''s arguments were looked at first'; end if;
  end loop;
  if test_helpers.is_not(test_helpers.call('hr', 'admin_set_staff_name(null, ''A'', null)'), '22023') or test_helpers.is_not(test_helpers.call('hr', 'admin_set_own_name(null, null)'), '22023') then raise exception 'FAIL: nothing was taken for a name'; end if;
  if test_helpers.call('tech', test_helpers.own(repeat('x', 120), 'Tech Person 81')) ->> 'name' <> repeat('x', 120) then raise exception 'FAIL: 120 characters are refused'; end if;
  if was <> test_helpers.rest() then raise exception 'CRITICAL: more than names changed'; end if;
  raise notice 'PASS: owner and HR name others, an owner only an owner; nobody over somebody else; only names';
end $$;

-- ---- 5. who sees it, and the change log ----
do $$
declare a record; n int;
begin
  if test_helpers.call('superadmin', 'admin_audit_log(current_date - 1, current_date + 1, null, null, null, 100)') = '"42501"' then raise exception 'FAIL: the owner can''t read the log'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', test_helpers.uid('ops'), 'role', 'authenticated', 'aal', 'aal2')::text, true);
  if app_auth.readable_person_name(test_helpers.uid('sales')) is not null then raise exception 'CRITICAL: a name to somebody who may not read Staff'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', test_helpers.uid('hr'), 'role', 'authenticated', 'aal', 'aal2')::text, true);
  if app_auth.readable_person_name(test_helpers.uid('sales')) <> 'Zoë O''Neil-81' then raise exception 'FAIL: HR isn''t told a name'; end if;
  perform set_config('request.jwt.claims', '', true);
  if exists (select 1 from ops.audit_log l where l.entity_type = 'public.profiles' and to_jsonb(l.*)::text ~ 'Neil|Person 81|Two 81|Owner 81|سارة|xxxx') then raise exception 'CRITICAL: a name is in the change log'; end if;
  select * into a from ops.audit_log where entity_type = 'public.profiles' and entity_id = test_helpers.uid('hr')::text and action = 'update' order by id desc limit 1;
  if a.actor_id is distinct from test_helpers.uid('superadmin') or a.area <> 'staff' or a.trace_id <> 'trace-81-other' or not a.after -> '_changed' ? 'display_name' then raise exception 'FAIL: the change''s row: %', a; end if;
  select count(*) into n from ops.audit_log where entity_type = 'public.profiles' and action = 'update' and trace_id = 'trace-81-own';
  if n <> 4 then raise exception 'FAIL: % rows for four changes of an own name', n; end if;
  raise notice 'PASS: a name is seen by who may read Staff; the log has the change and never the name';
end $$;

-- ---- 6. another apply ----
create view test_helpers.now_is as
  select p.oid::regprocedure::text as k, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') || p.proowner as v
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace) and p.prokind = 'f'
  union all select 'profiles', md5(string_agg(x::text, ',' order by x.id)) from public.profiles x
  union all select 'current admin', md5(string_agg(x::text, ',' order by x.user_id)) from accounts.staff x
  union all select 'audited', count(*)::text from app_auth.audited_tables;
create table test_helpers.was as select * from test_helpers.now_is;

\ir ../migrations/20261231410000_staff_names.sql

do $$
begin
  if exists (select * from test_helpers.was except select * from test_helpers.now_is) or exists (select * from test_helpers.now_is except select * from test_helpers.was) then
    raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
