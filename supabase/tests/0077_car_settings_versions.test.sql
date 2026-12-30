-- 0077_car_settings_versions.test.sql
-- Migration 20261231370000_car_settings_versions.sql (the versions of a car's Setup and Interactions).
-- Proves:
--   1. each of the three functions answers or refuses (42501) the ten roles, one-step sign-in, a switched-off
--      profile, no profile, a brand user, anon and the service role as the owner's table says for the Catalogue;
--   2. versions follow one another, each configurator with its own; what was live before is kept first, once, and
--      again after a change made elsewhere;
--   3. nobody saves over somebody else, and only the newest version goes live (PT409);
--   4. bad arguments (22023), after access; no such configurator or version, and a deleted car (PT404);
--   5. the audit log says who, which version and when, and never a setting;
--   6. a removed configurator takes its versions with it; the table is closed; another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;
create table test_helpers.personas (who text primary key, uid uuid, role text, aal text, active boolean);
insert into test_helpers.personas
select r, ('00000000-0000-0000-0000-0000000077b' || (n - 1))::uuid, r, 'aal2', true
  from unnest(array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only']) with ordinality x(r, n);
insert into test_helpers.personas values
  ('owner, one step', '00000000-0000-0000-0000-0000000077b0', null, 'aal1', true),
  ('owner, switched off', '00000000-0000-0000-0000-0000000077c0', 'superadmin', 'aal2', false),
  ('no profile', '00000000-0000-0000-0000-0000000077c1', null, 'aal2', true),
  ('brand user', '00000000-0000-0000-0000-0000000077c2', null, 'aal2', true);
insert into auth.users (id) select distinct uid from test_helpers.personas;
insert into public.brands (id, slug, name, status) values ('00000000-0000-0000-0000-0000000077f1', 'brand-77', 'Brand 77', 'draft');
insert into public.models (id, brand_id, slug, name_en, name_ar) values
  ('00000000-0000-0000-0000-0000000077f2', '00000000-0000-0000-0000-0000000077f1', 'model-77', 'Model 77', 'Model 77'),
  ('00000000-0000-0000-0000-0000000077f3', '00000000-0000-0000-0000-0000000077f1', 'gone-77', 'Gone 77', 'Gone 77');
insert into public.configurator_cars (brand_id, model_id, brand_key, model_key, is_main, brand_name, model_name) values
  ('00000000-0000-0000-0000-0000000077f1', '00000000-0000-0000-0000-0000000077f2', 'fx77',   'one', true,  'Fx', 'One'),
  ('00000000-0000-0000-0000-0000000077f1', '00000000-0000-0000-0000-0000000077f2', 'fx77-y', 'one', false, 'Fx', 'One'),
  ('00000000-0000-0000-0000-0000000077f1', '00000000-0000-0000-0000-0000000077f3', 'fx77', 'gone', true,  'Fx', 'Gone');
update public.models set deleted_at = now() where id = '00000000-0000-0000-0000-0000000077f3';
insert into public.profiles (id, platform_role, active, display_name)
select uid, role::public.platform_role, active, 'Staff ' || who from test_helpers.personas where role is not null;
insert into public.profiles (id, brand_id, brand_role, active) values
  ('00000000-0000-0000-0000-0000000077c2', '00000000-0000-0000-0000-0000000077f1', 'brand_admin', true);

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
create function test_helpers.doc(p_word text, p_more jsonb default '{}') returns jsonb language sql immutable as $$
  select jsonb_build_object('ui', jsonb_build_object('showPrice', false, 'word', p_word), 'defaults', '{"frameIndex": 12}'::jsonb, 'lightings', '[]'::jsonb,
    'defaults_lighting', 'Outdoor', 'dayNight', null, 'interactionBase', '{}'::jsonb, 'interactions', '[]'::jsonb) || p_more $$;
create function test_helpers.save(p_seen int, p_based text, p_doc jsonb, p_live jsonb default null, p_brand text default 'fx77', p_model text default 'one') returns text
language sql immutable as $$
  select format('admin_save_car_settings(%L, %L, %L, %L, %L, %L, ''trace-77'')', p_brand, p_model, p_seen, p_based, p_doc, p_live) $$;
create function test_helpers.live(p_version int, p_print text, p_brand text default 'fx77') returns text language sql immutable as $$
  select format('admin_mark_car_settings_live(%L, ''one'', %L, %L, ''trace-77'')', p_brand, p_version, p_print) $$;
-- "3 admin live=print-0003" for each version, the newest first.
create function test_helpers.history(p_brand text default 'fx77') returns text language sql volatile as $$
  select coalesce(string_agg((x ->> 'version') || ' ' || (x ->> 'source') || coalesce(' ' || (x ->> 'live_fingerprint'), ''), ', ' order by n), '')
    from jsonb_array_elements(test_helpers.call('superadmin', format('admin_car_settings_versions(%L, ''one'')', p_brand)) -> 'versions') with ordinality y(x, n) $$;

-- ---- 1. who may call ----
do $$
declare c record; p record; v jsonb; want boolean; n int := 0;
begin
  for c in select * from (values
    ('r', 'admin_car_settings_versions(''fx77'', ''one'')'),
    ('w', test_helpers.save(-1, 'print-0001', test_helpers.doc('a'))), ('w', test_helpers.live(0, 'print-0001'))) x(act, call) loop
    for p in select who, case when active and aal = 'aal2' then role end as role from test_helpers.personas
             union all values ('anon', null), ('service_role', null) loop
      want := exists (select 1 from app_auth.role_area_access a where a.area = 'catalogue' and a.role::text = p.role and (a.access = 'rw' or (c.act = 'r' and a.access = 'r')));
      if p.role is not null and want <> (p.role = any (case c.act when 'r' then array['superadmin', 'ops', 'sales', 'artist', 'tech', 'advisor', 'marketing', 'read_only'] else array['superadmin', 'ops', 'artist', 'tech'] end)) then
        raise exception 'FAIL: the owner''s table for % is not the one this test types', p.role; end if;
      v := test_helpers.call(p.who, c.call);
      -- The writes are wrong on purpose: somebody who may is told so, anybody else only that they may not.
      if want and test_helpers.is_not(v, '22023') and c.act = 'w' or want and v = '"42501"' then raise exception 'FAIL: % answered % with %', c.call, p.who, v; end if;
      if not want and test_helpers.is_not(v, '42501') then raise exception 'CRITICAL: % let % in (%)', c.call, p.who, v; end if;
      n := n + 1;
    end loop;
  end loop;
  if exists (select 1 from public.car_settings_versions) then raise exception 'CRITICAL: a refused call kept a version'; end if;
  raise notice 'PASS: % callers allowed or refused as the owner''s table says', n;
end $$;

-- ---- 2 and 3. versions, what was live before, and somebody else ----
do $$
declare v jsonb; doc jsonb := test_helpers.doc('before');
begin
  -- The first save has to bring what is live.
  if test_helpers.is_not(test_helpers.call('ops', test_helpers.save(0, 'print-0001', test_helpers.doc('a'))), '22023') then raise exception 'CRITICAL: what was live before isn''t kept'; end if;
  v := test_helpers.call('ops', test_helpers.save(0, 'print-0001', test_helpers.doc('a'), doc));
  if v ->> 'version' <> '2' or v ->> 'found_version' <> '1' then raise exception 'FAIL: the first save: %', v; end if;
  if test_helpers.history() <> '2 admin, 1 found print-0001' then raise exception 'FAIL: after the first save: %', test_helpers.history(); end if;
  if test_helpers.call('sales', 'admin_car_settings_versions(''fx77'', ''one'', 1)') -> 'sections' <> doc then raise exception 'CRITICAL: what was live can''t be put back'; end if;

  -- Somebody who hasn't seen it can't save, nor say an older one is live.
  if test_helpers.is_not(test_helpers.call('tech', test_helpers.save(0, 'print-0001', test_helpers.doc('b'), doc)), 'PT409')
     or test_helpers.is_not(test_helpers.call('tech', test_helpers.save(1, 'print-0001', test_helpers.doc('b'))), 'PT409')
     or test_helpers.is_not(test_helpers.call('tech', test_helpers.save(3, 'print-0001', test_helpers.doc('b'))), 'PT409') then raise exception 'CRITICAL: saved over somebody else'; end if;
  v := test_helpers.call('tech', test_helpers.save(2, 'print-0001', test_helpers.doc('b'), doc));
  if v ->> 'version' <> '3' or v -> 'found_version' <> 'null' then raise exception 'FAIL: what was live is kept twice: %', v; end if;
  if test_helpers.is_not(test_helpers.call('ops', test_helpers.live(2, 'print-0002')), 'PT409') then raise exception 'CRITICAL: an older version went live'; end if;
  v := test_helpers.call('tech', test_helpers.live(3, 'print-0003'));
  if v ->> 'live_at' is null or test_helpers.call('tech', test_helpers.live(3, 'print-0003')) <> v then raise exception 'FAIL: live, said twice: %', v; end if;
  if test_helpers.is_not(test_helpers.call('tech', test_helpers.live(3, 'print-0004')), 'PT409') then raise exception 'FAIL: one version live as two files'; end if;

  -- Based on that: nothing to bring. After a change made elsewhere: what it says is kept too.
  perform test_helpers.call('artist', test_helpers.save(3, 'print-0003', test_helpers.doc('c')));
  if test_helpers.is_not(test_helpers.call('artist', test_helpers.save(4, 'print-else', test_helpers.doc('d'))), '22023') then raise exception 'CRITICAL: a change made elsewhere is lost'; end if;
  perform test_helpers.call('artist', test_helpers.save(4, 'print-else', test_helpers.doc('d'), test_helpers.doc('elsewhere')));
  if test_helpers.history() <> '6 admin, 5 found print-else, 4 admin, 3 admin print-0003, 2 admin, 1 found print-0001' then raise exception 'FAIL: the history: %', test_helpers.history(); end if;

  -- The other country's configurator has its own.
  if test_helpers.history('fx77-y') <> '' then raise exception 'CRITICAL: one configurator shows the other''s versions'; end if;
  v := test_helpers.call('ops', test_helpers.save(0, 'print-0003', test_helpers.doc('y'), test_helpers.doc('y before'), 'fx77-y'));
  if v ->> 'version' <> '2' or test_helpers.history('fx77-y') <> '2 admin, 1 found print-0003' or test_helpers.history() !~ '^6 ' then raise exception 'FAIL: the second configurator: %', v; end if;

  -- A name goes only to somebody who may read the staff.
  if test_helpers.call('superadmin', 'admin_car_settings_versions(''fx77'', ''one'')') -> 'versions' -> 0 ->> 'created_by' is distinct from 'Staff artist' then raise exception 'FAIL: who saved it isn''t said'; end if;
  v := test_helpers.call('sales', 'admin_car_settings_versions(''fx77'', ''one'')');
  if not app_auth.can_read('staff') and v::text ~ 'Staff artist' and not exists (select 1 from app_auth.role_area_access a where a.area = 'staff' and a.role = 'sales' and a.access in ('r', 'rw')) then raise exception 'CRITICAL: a name to somebody who may not read it'; end if;
  if v -> 'sections' <> 'null' then raise exception 'FAIL: the settings came unasked'; end if;
  raise notice 'PASS: every version and what was live before are kept; nobody saves over somebody else';
end $$;

-- ---- 4. bad arguments, and what isn't there ----
do $$
declare s text; d jsonb; good jsonb := test_helpers.doc('x');
begin
  foreach d in array array['[]'::jsonb, 'null', '"x"', '{}', good - 'ui', good || '{"colors": []}', good || '{"ui": []}', good || '{"interactions": {}}', good || '{"lightings": "x"}',
                           good || '{"defaults_lighting": 1}', good || '{"defaults": 3}', (good - 'ui') || '{"UI": {}}', test_helpers.doc(repeat('x', 24000))] loop
    if test_helpers.is_not(test_helpers.call('ops', test_helpers.save(6, 'print-else', d)), '22023') then raise exception 'FAIL: the document % was taken', left(d::text, 80); end if;
    if d <> 'null' and test_helpers.is_not(test_helpers.call('ops', test_helpers.save(6, 'print-else', good, d)), '22023') then raise exception 'FAIL: the live document % was taken', left(d::text, 80); end if;
  end loop;
  if test_helpers.is_not(test_helpers.call('ops', 'admin_save_car_settings(''fx77'', ''one'', 6, ''print-else'', null)'), '22023') then raise exception 'FAIL: no document was taken'; end if;
  foreach s in array array[test_helpers.save(null, 'print-else', good), test_helpers.save(-1, 'print-else', good), test_helpers.save(6, null, good), test_helpers.save(6, 'short', good),
    test_helpers.save(6, 'has a space', good), test_helpers.save(6, repeat('x', 129), good), test_helpers.save(6, 'print-else', good, null, null), test_helpers.live(null, 'print-0009'), test_helpers.live(0, 'print-0009'), test_helpers.live(6, null), test_helpers.live(6, 'a b c d e f'),
    'admin_car_settings_versions(null, ''one'')'] loop
    if test_helpers.is_not(test_helpers.call('ops', s), '22023') then raise exception 'FAIL: % isn''t refused as a bad argument (%)', s, test_helpers.call('ops', s); end if;
    if test_helpers.is_not(test_helpers.call('finance', s), '42501') then raise exception 'CRITICAL: a refused caller''s arguments were looked at first: %', s; end if;
  end loop;
  foreach s in array array[test_helpers.save(0, 'print-else', good, good, 'fx77', 'two'), test_helpers.save(0, 'print-else', good, good, 'fx77', 'gone'), test_helpers.save(0, 'print-else', good, good, 'FX77'), test_helpers.live(7, 'print-0009'), test_helpers.live(1, 'print-0009', 'nobody'),
    'admin_car_settings_versions(''fx77'', ''gone'')', 'admin_car_settings_versions(''fx77'', ''one'', 7)', 'admin_car_settings_versions(''fx77'', ''one'', 0)'] loop
    if test_helpers.is_not(test_helpers.call('ops', s), 'PT404') then raise exception 'FAIL: % isn''t PT404 (%)', s, test_helpers.call('ops', s); end if;
  end loop;
  if test_helpers.history() !~ '^6 ' then raise exception 'CRITICAL: a refused save was kept'; end if;
  raise notice 'PASS: bad arguments and what isn''t there are refused, access first';
end $$;

-- ---- 5. the audit log ----
do $$
declare a record;
begin
  if exists (select 1 from ops.audit_log where entity_type = 'public.car_settings_versions' and to_jsonb(ops.audit_log.*)::text ~ 'showPrice|frameIndex|elsewhere|y before|print-(0|else)') then raise exception 'CRITICAL: a setting is in the audit log'; end if;
  select * into a from ops.audit_log where entity_type = 'public.car_settings_versions' and action = 'update' order by id desc limit 1;
  if a.actor_id is distinct from '00000000-0000-0000-0000-0000000077b5' or a.area <> 'catalogue' or a.trace_id <> 'trace-77' or a.after ->> 'live_at' is null then raise exception 'FAIL: the row for going live: %', a; end if;
  if (select count(*) from ops.audit_log where entity_type = 'public.car_settings_versions' and action = 'insert') <> 8 then raise exception 'FAIL: not one row for each version'; end if;
  raise notice 'PASS: who saved which version and when is recorded, without a setting';
end $$;

-- ---- 6. a removed configurator, the table, and another apply ----
do $$
begin
  delete from public.configurator_cars where brand_key = 'fx77-y';
  if (select count(*) from public.car_settings_versions) <> 6 then raise exception 'FAIL: a removed configurator leaves its versions'; end if;
  if exists (select 1 from unnest(array['anon', 'authenticated', 'service_role']) r where has_table_privilege(r, 'public.car_settings_versions', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')) then raise exception 'CRITICAL: an API role can reach the table'; end if;
  if exists (select 1 from app_auth.browser_table_dml()) then raise exception 'CRITICAL: a table is open to a browser role'; end if;
  raise notice 'PASS: the table is closed';
end $$;
create view test_helpers.now_is as
  select p.oid::regprocedure::text as k, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') || p.proowner as v
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace) and p.prokind = 'f'
  union all
  select c.oid::regclass::text, coalesce(c.relacl::text, '') || c.relrowsecurity || (select count(*) from pg_constraint k where k.conrelid = c.oid) || (select count(*) from pg_trigger g where g.tgrelid = c.oid)
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'i')
  union all select 'versions', md5(string_agg(l::text, ',' order by l.id)) from public.car_settings_versions l
  union all select 'audited', count(*)::text from app_auth.audited_tables;
create table test_helpers.was as select * from test_helpers.now_is;

\ir ../migrations/20261231370000_car_settings_versions.sql

do $$
begin
  if exists (select * from test_helpers.was except select * from test_helpers.now_is) or exists (select * from test_helpers.now_is except select * from test_helpers.was) then
    raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
