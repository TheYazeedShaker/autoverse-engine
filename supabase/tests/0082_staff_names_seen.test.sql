-- 0082_staff_names_seen.test.sql
-- Migration 20261231420000_staff_names_seen.sql (every active staff member sees their colleagues' names).
-- Proves:
--   1. app_auth.readable_person_name gives a staff member's name to each of the ten roles, also of somebody
--      switched off, and to nobody else (one-step sign-in, switched off, no profile, a brand user, anon, the
--      service role, no sign-in);
--   2. a client's person's name only to who reads the clients area, and somebody's with neither a brand nor a role
--      only to who reads the staff area;
--   3. through the reads: the change log and a car's saved versions have the name for a role that doesn't read Staff (a
--      lead's history: 0042); and no name is null, never blank;
--   4. nothing else opens: the profiles table, the staff list with its emails, and the change log's staff rows are
--      as before;
--   5. another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;
create table test_helpers.personas (who text primary key, uid uuid, role text, aal text, active boolean);
insert into test_helpers.personas
select r, ('00000000-0000-0000-0000-0000000082b' || (n - 1))::uuid, r, 'aal2', true
  from unnest(array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only']) with ordinality x(r, n);
insert into test_helpers.personas values
  ('owner, one step', '00000000-0000-0000-0000-0000000082b0', null, 'aal1', true),
  ('owner, no step said', '00000000-0000-0000-0000-0000000082b0', null, null, true),
  ('ops, switched off', '00000000-0000-0000-0000-0000000082c0', 'ops', 'aal2', false),
  ('no role', '00000000-0000-0000-0000-0000000082c1', null, 'aal2', true),
  ('brand user', '00000000-0000-0000-0000-0000000082c2', null, 'aal2', true),
  ('no profile', '00000000-0000-0000-0000-0000000082c4', null, 'aal2', true);
insert into auth.users (id, email) select distinct uid, 'person-' || right(uid::text, 2) || '@secret-82.test' from test_helpers.personas;
delete from public.profiles where id = '00000000-0000-0000-0000-0000000082c4';
insert into public.brands (id, slug, name, status) values ('00000000-0000-0000-0000-0000000082f1', 'brand-82', 'Brand 82', 'draft');
insert into public.models (id, brand_id, slug, name_en, name_ar) values
  ('00000000-0000-0000-0000-0000000082f2', '00000000-0000-0000-0000-0000000082f1', 'model-82', 'Model 82', 'Model 82');
insert into public.configurator_cars (brand_id, model_id, brand_key, model_key, is_main, brand_name, model_name) values
  ('00000000-0000-0000-0000-0000000082f1', '00000000-0000-0000-0000-0000000082f2', 'fx82', 'one', true, 'Fx', 'One');
insert into public.profiles (id, platform_role, active, display_name)
select uid, role::public.platform_role, active, 'Name of ' || who from test_helpers.personas where role is not null
on conflict (id) do update set platform_role = excluded.platform_role, active = excluded.active, display_name = excluded.display_name;
insert into public.profiles (id, brand_id, brand_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000082c1', null, null, true, 'Name of no role'),
  ('00000000-0000-0000-0000-0000000082c2', '00000000-0000-0000-0000-0000000082f1', 'brand_admin', true, 'Name of a client person')
on conflict (id) do update set brand_id = excluded.brand_id, brand_role = excluded.brand_role, display_name = excluded.display_name;

create function test_helpers.uid(p_who text) returns uuid language sql stable as $$ select uid from test_helpers.personas where who = p_who $$;
create function test_helpers.claim(p_who text) returns void language plpgsql as $$
declare p record;
begin
  select * into p from test_helpers.personas where who = p_who;
  perform set_config('request.jwt.claims', case
    when p_who = 'nobody' then ''
    when p_who in ('anon', 'service_role') then json_build_object('role', p_who)::text
    else json_strip_nulls(json_build_object('sub', p.uid, 'role', 'authenticated', 'aal', p.aal))::text end, true);
end $$;
-- As the reads call it: by their owner, with the person's claims.
create function test_helpers.told(p_who text, p_whose text) returns text language plpgsql as $$
declare v text;
begin
  perform test_helpers.claim(p_who);
  v := app_auth.readable_person_name(test_helpers.uid(p_whose));
  perform set_config('request.jwt.claims', '', true);
  return v;
end $$;
create function test_helpers.call(p_who text, p_call text) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  delete from app_auth.staff_write_hits;   -- a fresh minute, so a refusal is never that limit's
  perform test_helpers.claim(p_who);
  execute 'set local role authenticated';
  begin
    execute p_call into v;
  exception when others then
    v := to_jsonb(sqlstate);
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v;
end $$;

-- ---- 1 and 2. who is told whose ----
do $$
declare p record; staff boolean; n int := 0;
begin
  for p in select who, case when active and aal = 'aal2' then role end as role from test_helpers.personas
           union all values ('anon', null), ('service_role', null), ('nobody', null) loop
    staff := p.role is not null;
    if (test_helpers.told(p.who, 'tech') is not null) <> staff or (test_helpers.told(p.who, 'ops, switched off') is not null) <> (staff or p.who = 'ops, switched off') then
      raise exception 'CRITICAL: a staff member''s name and %: %', p.who, test_helpers.told(p.who, 'tech'); end if;
    if (test_helpers.told(p.who, 'brand user') is not null) <> (p.who = 'brand user' or exists (select 1 from app_auth.role_area_access a where a.role::text = p.role and a.area = 'clients' and a.access in ('r', 'rw'))) then
      raise exception 'CRITICAL: a client''s person''s name and %', p.who; end if;
    if (test_helpers.told(p.who, 'no role') is not null) <> (p.who = 'no role' or coalesce(p.role in ('superadmin', 'hr'), false)) then
      raise exception 'CRITICAL: the name of somebody without a role, and %', p.who; end if;
    n := n + 1;
  end loop;
  if test_helpers.told('sales', 'tech') <> 'Name of tech' or test_helpers.told('sales', 'no profile') is not null then raise exception 'FAIL: the name itself'; end if;
  update public.profiles set display_name = '  ' where id = test_helpers.uid('artist');
  if test_helpers.told('sales', 'artist') is not null then raise exception 'FAIL: a blank name is given as one'; end if;
  update public.profiles set display_name = null where id = test_helpers.uid('artist');
  if test_helpers.told('sales', 'artist') is not null or test_helpers.told('artist', 'artist') is not null then raise exception 'FAIL: no name isn''t null'; end if;
  raise notice 'PASS: % callers told a name, or not, as the header says', n;
end $$;

-- ---- 3 and 4. through the reads, for a role that doesn't read Staff, and what stays closed ----
do $$
declare v jsonb; doc jsonb := '{"ui":{},"defaults":{},"lightings":[],"defaults_lighting":"x","dayNight":null,"interactionBase":{},"interactions":[]}'; today text := (now() at time zone 'Africa/Cairo')::date;
begin
  -- Tech saves a car's settings, and somebody who has left did it before.
  v := test_helpers.call('tech', format('select public.admin_save_car_settings(''fx82'', ''one'', 0, ''print-0001'', %L, %L)', doc || '{"ui":{"a":1}}', doc));
  if v ->> 'version' is distinct from '2' then raise exception 'FAIL: the save: %', v; end if;
  update public.car_settings_versions set created_by = test_helpers.uid('ops, switched off') where version = 1 and configurator_car_id = (select id from public.configurator_cars where brand_key = 'fx82');
  v := test_helpers.call('sales', 'select public.admin_car_settings_versions(''fx82'', ''one'')') -> 'versions';
  if v -> 0 ->> 'created_by' is distinct from 'Name of tech' or v -> 1 ->> 'created_by' is distinct from 'Name of ops, switched off' then raise exception 'FAIL: the saved versions'' names: %', v; end if;

  v := test_helpers.call('sales', format('select coalesce(jsonb_agg(to_jsonb(l)), ''[]'') from public.admin_audit_log(%L, %L, null, null, null, 200) l', today, today));
  if jsonb_typeof(v) <> 'array' or not exists (select 1 from jsonb_array_elements(v) x where x ->> 'entity_type' = 'public.car_settings_versions' and x ->> 'actor_name' = 'Name of tech') then raise exception 'FAIL: the change log''s names: %', v; end if;
  -- The rows about people themselves, with their roles and who is switched off, stay with who reads Staff.
  perform test_helpers.call('superadmin', format('select public.admin_set_staff_name(%L, ''Renamed 82'', ''Name of finance'')', test_helpers.uid('finance')));
  v := test_helpers.call('sales', format('select coalesce(jsonb_agg(to_jsonb(l)), ''[]'') from public.admin_audit_log(%L, %L, null, null, null, 200) l', today, today));
  if exists (select 1 from jsonb_array_elements(v) x where x ->> 'area' in ('staff', 'access') or x ->> 'entity_type' in ('public.profiles', 'accounts.staff')) or v::text ~ 'secret-82' then raise exception 'CRITICAL: a row about a person reached sales'; end if;
  v := test_helpers.call('superadmin', format('select coalesce(jsonb_agg(to_jsonb(l)), ''[]'') from public.admin_audit_log(%L, %L, null, ''staff'', null, 200) l', today, today));
  if not exists (select 1 from jsonb_array_elements(v) x where x ->> 'entity_label' = 'Renamed 82') then raise exception 'FAIL: the owner no longer reads it: %', v; end if;

  -- Clients' people are sales' to read, as before; of the staff only themself.
  if test_helpers.call('sales', 'select jsonb_agg(p.id) from public.profiles p where p.brand_id is null and p.brand_role is null') is distinct from jsonb_build_array(test_helpers.uid('sales')) then raise exception 'CRITICAL: sales reads other profiles'; end if;
  if test_helpers.call('sales', 'select jsonb_agg(a.email) from public.admin_staff_accounts() a') is distinct from '"42501"' then raise exception 'CRITICAL: sales reads the staff''s emails'; end if;
  if test_helpers.call('sales', format('select to_jsonb(app_auth.readable_person_name(%L))', test_helpers.uid('tech'))) is distinct from '"42501"' then raise exception 'CRITICAL: a browser can ask for any name'; end if;
  raise notice 'PASS: the reads say who did it, and the staff list, emails and rows about people stay closed';
end $$;

-- ---- 5. another apply ----
create view test_helpers.now_is as
  select p.oid::regprocedure::text as k, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') || p.proowner || coalesce(obj_description(p.oid, 'pg_proc'), '') as v
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace) and p.prokind = 'f'
  union all select 'policy ' || policyname || tablename, coalesce(qual, '') || coalesce(with_check, '') from pg_policies where schemaname = 'public'
  union all select 'profiles', md5(string_agg(x::text, ',' order by x.id)) from public.profiles x;
create table test_helpers.was as select * from test_helpers.now_is;

\ir ../migrations/20261231420000_staff_names_seen.sql

do $$
begin
  if exists (select * from test_helpers.was except select * from test_helpers.now_is) or exists (select * from test_helpers.now_is except select * from test_helpers.was) then
    raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
