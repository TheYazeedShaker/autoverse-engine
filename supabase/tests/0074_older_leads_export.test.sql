-- 0074_older_leads_export.test.sql
-- Migration 20261231340000_older_leads_export.sql (the older requests' export).
-- Proves:
--   1. it answers or refuses (42501) the ten roles, aal1, a switched-off profile, no profile, a brand user, anon and
--      the service role: owner and operations only;
--   2. the answer holds exactly the requests named, once each, newest first, with the full details and the visitor's
--      answers, no staff note, and says that no consent was recorded;
--   3. each export leaves one audit row with who, the counts and the ids, and no detail of a person;
--   4. at most 5 in 24 hours over both lists; a refused or empty one counts for nothing;
--   5. bad arguments (22023) and nobody found (PT404) after the access check; nothing of ops.leads changes, and
--      another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;

create table test_helpers.personas (who text primary key, uid uuid, role text, aal text, active boolean);
insert into test_helpers.personas
select r, ('00000000-0000-0000-0000-0000000074b' || (n - 1))::uuid, r, 'aal2', true
  from unnest(array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only']) with ordinality x(r, n);
insert into test_helpers.personas values
  ('owner, one step', '00000000-0000-0000-0000-0000000074b0', null, 'aal1', true),
  ('owner, switched off', '00000000-0000-0000-0000-0000000074c0', 'superadmin', 'aal2', false),
  ('no profile', '00000000-0000-0000-0000-0000000074c1', null, 'aal2', true),
  ('brand user', '00000000-0000-0000-0000-0000000074c2', null, 'aal2', true);
insert into auth.users (id) select distinct uid from test_helpers.personas;
insert into public.brands (id, slug, name, status) values ('00000000-0000-0000-0000-0000000074f1', 'brand-74', 'Brand 74', 'draft');
insert into public.profiles (id, platform_role, active, display_name)
select uid, role::public.platform_role, active, 'Staff ' || who from test_helpers.personas where role is not null;
insert into public.profiles (id, brand_id, brand_role, active) values
  ('00000000-0000-0000-0000-0000000074c2', '00000000-0000-0000-0000-0000000074f1', 'brand_admin', true);

insert into ops.leads (id, at, brand_id, model_id, kind, name, phone, email, city, preferred_date, "trim", colour, source_host, status, notes) overriding system value values
  (740001, '2026-12-01 10:00+00', 'brand-74', 'model-74', 'test_drive', 'Older Person 74', '+999 100 000 7401', 'older74@client-74.test', 'City 74', 'Sunday', 'Trim 74', 'Red', 'site-74.test', 'booked', 'Buying within a month'),
  (740002, '2026-12-02 10:00+00', 'brand-74', 'model-74', 'build_price', 'Older Person 74', '+999-100-000-7401', ' ', null, null, null, null, null, 'new', ' '),
  (740003, '2026-12-03 10:00+00', 'brand-74', 'model-74', 'test_drive', 'Not Asked 74', '+999 100 000 7403', null, null, null, null, null, null, 'closed', null);
insert into ops.lead_activities (lead_id, actor_id, kind, note) values (740001, '00000000-0000-0000-0000-0000000074b0', 'note', 'Staff note 74');
create table test_helpers.before as select l.* from ops.leads l;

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

create function test_helpers.out(p_who text, p_ids text, p_trace text default null) returns jsonb language sql as $$
  select test_helpers.call(p_who, format('admin_export_legacy_leads(%L, %L)', p_ids, p_trace)) $$;

-- ---- 1. who may call ----
do $$
declare p record; v jsonb; want boolean; n int := 0;
begin
  for p in select who, case when active and aal = 'aal2' then role end as role from test_helpers.personas
           union all values ('anon', null), ('service_role', null) loop
    want := coalesce(p.role = any (array['superadmin', 'ops']), false);
    v := test_helpers.out(p.who, '{740001}');
    if want and jsonb_typeof(v) <> 'object' then raise exception 'FAIL: % refused (%)', p.who, v; end if;
    if not want and test_helpers.is_not(v, '42501') then raise exception 'CRITICAL: % let in (%)', p.who, v; end if;
    n := n + 1;
  end loop;
  if (select count(*) from ops.audit_log where action = 'lead.export') <> 2 then raise exception 'CRITICAL: the rows recorded'; end if;
  raise notice 'PASS: % callers allowed or refused: owner and operations only', n;
end $$;

-- ---- 2, 3. what is in it, and what is recorded ----
do $$
declare v jsonb; a record;
begin
  -- One named twice, one that is gone.
  v := test_helpers.out('ops', '{740001,740002,740001,749999}', 'trace-74-export');
  if (v - 'rows') <> '{"leads":2,"people":1,"consent_recorded":false}' then raise exception 'FAIL: the counts: %', v - 'rows'; end if;
  if v -> 'rows' -> 1 <> '{"id":740001,"brand_id":"brand-74","model_id":"model-74","trim_name":"Trim 74","colour":"Red","type":"test_drive","legacy_kind":"test_drive","status":"scheduled","full_name":"Older Person 74","phone":"+999 100 000 7401","email":"older74@client-74.test","city":"City 74","preferred_date":"Sunday","source_host":"site-74.test","answers":"Buying within a month"}'::jsonb
        || jsonb_build_object('created_at', '2026-12-01 10:00+00'::timestamptz) then raise exception 'FAIL: a row: %', v -> 'rows' -> 1; end if;
  if v -> 'rows' -> 0 ->> 'id' <> '740002' or v -> 'rows' -> 0 ->> 'type' <> 'quote' or v -> 'rows' -> 0 -> 'email' <> 'null' or v -> 'rows' -> 0 -> 'answers' <> 'null' then raise exception 'FAIL: the newest: %', v -> 'rows' -> 0; end if;
  if v::text ~ 'Not Asked|7403|Staff note' then raise exception 'CRITICAL: a request nobody named, or a staff note, is in the export'; end if;
  select * into a from ops.audit_log where trace_id = 'trace-74-export';
  if a.actor_id is distinct from '00000000-0000-0000-0000-0000000074b1' or a.actor <> a.actor_id::text or a.action <> 'lead.export' or a.target <> '1 person' or a.area <> 'leads' or a.entity_type <> 'ops.leads'
     or a.after <> '{"people":1,"leads":2,"older":true,"ids":[740002,740001]}' then raise exception 'CRITICAL: its audit row: %', a; end if;
  if exists (select 1 from ops.audit_log l where to_jsonb(l)::text ~ 'Older Person|client-74|000 7401|within a month') then raise exception 'CRITICAL: a person''s details are in the audit log'; end if;
  raise notice 'PASS: exactly the requests named, and one audit row without a person''s details';
end $$;

-- ---- 4. the limit ----
do $$
begin
  -- Operations has 2. A refused, empty or wrong one counts for nothing.
  if test_helpers.is_not(test_helpers.out('ops', '{749999}'), 'PT404') then raise exception 'FAIL: nobody found'; end if;
  perform test_helpers.out('ops', '{}');
  insert into ops.audit_log (actor, action, actor_id, area) select 'x', 'lead.export', '00000000-0000-0000-0000-0000000074b1', 'leads' from generate_series(1, 2);
  if test_helpers.out('ops', '{740001}') ->> 'leads' is distinct from '1' then raise exception 'FAIL: the fifth'; end if;
  if test_helpers.is_not(test_helpers.out('ops', '{740001}'), 'PT429') then raise exception 'CRITICAL: a sixth export in 24 hours'; end if;
  if test_helpers.is_not(test_helpers.call('ops', 'admin_export_leads()'), 'PT429') then raise exception 'CRITICAL: the new leads'' export doesn''t count the older ones'; end if;
  -- Another person has their own.
  if test_helpers.out('superadmin', '{740001}') ->> 'leads' is distinct from '1' then raise exception 'FAIL: another person''s limit'; end if;
  raise notice 'PASS: five in 24 hours for each person, over both lists';
end $$;

-- ---- 5. arguments ----
do $$
declare s text;
begin
  foreach s in array array['null', '''{}''', '''{1,null}''', '(select array_agg(i::bigint) from generate_series(1, 501) i)'] loop
    if test_helpers.is_not(test_helpers.call('ops', 'admin_export_legacy_leads(' || s || ')'), '22023') then raise exception 'FAIL: % isn''t refused as a bad argument', s; end if;
    if test_helpers.is_not(test_helpers.call('sales', 'admin_export_legacy_leads(' || s || ')'), '42501') then raise exception 'CRITICAL: a refused caller''s arguments were looked at first: %', s; end if;
  end loop;
  if test_helpers.call('superadmin', 'admin_export_legacy_leads((select array_agg(i::bigint) from generate_series(739502, 740001) i))') ->> 'leads' is distinct from '1' then raise exception 'FAIL: 500 ids'; end if;
  if exists (select * from ops.leads except select * from test_helpers.before) or (select count(*) from ops.leads) <> (select count(*) from test_helpers.before) then raise exception 'CRITICAL: a request was changed'; end if;
  raise notice 'PASS: bad arguments refused, access first, and no request is changed';
end $$;

-- ---- another apply ----
create view test_helpers.now_is as
  select p.oid::regprocedure::text as k, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') || p.proowner as v
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace) and p.prokind = 'f'
  union all
  select 'rows', (select count(*) from ops.audit_log) || ' ' || (select md5(string_agg(l::text, ',' order by l.id)) from ops.leads l);
create table test_helpers.was as select * from test_helpers.now_is;

\ir ../migrations/20261231340000_older_leads_export.sql

do $$
begin
  if exists (select * from test_helpers.was except select * from test_helpers.now_is) or exists (select * from test_helpers.now_is except select * from test_helpers.was) then
    raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
