-- 0067_ngen_sign_in_answers.test.sql
-- Migration 20261231270000_ngen_sign_in_answers.sql (N-Gen sign-ins marked as fine, and expected countries).
-- Proves:
--   1. both answer or refuse (42501) the ten roles, aal1, a switched-off profile, no profile, a brand user, anon
--      and the service role: owner, operations and tech;
--   2. "it's fine" answers one person's question up to the time seen: not a newer sign-in, another person,
--      another country, the test site, or one already answered; nor when two people share that moment;
--   3. a client's countries change only from what was seen (PT409); none takes the rule away;
--   4. each change leaves one audit row with no address, city or client's name; the same again none;
--   5. bad arguments (22023), missing rows (PT404), after the access check; another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;

create table test_helpers.personas (who text primary key, uid uuid, role text, aal text, active boolean);
insert into test_helpers.personas
select r, ('00000000-0000-0000-0000-0000000067b' || (n - 1))::uuid, r, 'aal2', true
  from unnest(array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only']) with ordinality x(r, n);
insert into test_helpers.personas values
  ('owner, one step', '00000000-0000-0000-0000-0000000067b0', null, 'aal1', true),
  ('owner, switched off', '00000000-0000-0000-0000-0000000067c0', 'superadmin', 'aal2', false),
  ('no profile', '00000000-0000-0000-0000-0000000067c1', null, 'aal2', true),
  ('brand user', '00000000-0000-0000-0000-0000000067c2', null, 'aal2', true);
insert into auth.users (id) select distinct uid from test_helpers.personas;
insert into public.brands (id, slug, name, status) values ('00000000-0000-0000-0000-0000000067f1', 'brand-67', 'Brand 67', 'draft');
insert into public.profiles (id, platform_role, active, display_name)
select uid, role::public.platform_role, active, 'Staff ' || who from test_helpers.personas where role is not null;
insert into public.profiles (id, brand_id, brand_role, active) values
  ('00000000-0000-0000-0000-0000000067c2', '00000000-0000-0000-0000-0000000067f1', 'brand_admin', true);

-- Where N-Gen's tables aren't here, both say so; then they are made, as its own setup file makes them.
insert into accounts.organisations (id, name, kind, status) values
  ('67000000-0000-0000-0000-00000000000a', 'CLIENT67 A', 'client', 'active'), ('67000000-0000-0000-0000-00000000000b', 'CLIENT67 B', 'client', 'active'),
  ('67000000-0000-0000-0000-00000000000d', 'CLIENT67 house', 'internal', 'active');

create function test_helpers.call(p_who text, p_call text) returns jsonb language plpgsql as $$
declare v jsonb; p record; api boolean := p_who in ('anon', 'service_role');
begin
  delete from app_auth.staff_write_hits;   -- a fresh minute, so a refusal is never that limit's
  select * into p from test_helpers.personas where who = p_who;
  perform set_config('request.jwt.claims', case when api then json_build_object('role', p_who)
    else json_build_object('sub', p.uid, 'role', 'authenticated', 'aal', p.aal) end::text, true);
  execute format('set local role %I', case when api then p_who else 'authenticated' end);
  begin
    execute 'select ' || p_call into v;
  exception when others then
    v := to_jsonb(sqlstate);
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v;
end $$;
create function test_helpers.is_not(got jsonb, code text) returns boolean language sql immutable as $$ select got is distinct from to_jsonb(code) $$;

do $$
begin
  if to_regclass('accounts.studio_sign_ins') is null then
    if test_helpers.is_not(test_helpers.call('superadmin', 'public.admin_mark_ngen_sign_in_fine(now(), ''country'', ''ZZ'')'), 'PT404')
       or test_helpers.is_not(test_helpers.call('superadmin', 'public.admin_set_ngen_countries(''67000000-0000-0000-0000-00000000000a'', ''{QX}'', ''{}'')'), 'PT404') then
      raise exception 'FAIL: an answer without N-Gen''s tables'; end if;
  end if;
  raise notice 'PASS: both say so where N-Gen keeps no sign-ins';
end $$;

create table if not exists accounts.studio_sign_ins (
  id bigint generated always as identity primary key, at timestamptz not null default now(), environment text not null, kind text not null,
  method text, user_id uuid, email text, org_id uuid references accounts.organisations (id) on delete cascade, staff boolean not null default false,
  country text, city text, device text, source text, flag text, reviewed_at timestamptz, reviewed_by text, review text);
create table if not exists accounts.studio_sign_in_countries (
  org_id uuid primary key references accounts.organisations (id) on delete cascade, countries text[] not null check (cardinality(countries) between 1 and 30),
  updated_at timestamptz not null default now(), updated_by text);
alter table accounts.studio_sign_ins enable row level security;
alter table accounts.studio_sign_in_countries enable row level security;
revoke all on accounts.studio_sign_ins, accounts.studio_sign_in_countries from public, anon, authenticated;

delete from accounts.studio_sign_ins;
insert into accounts.studio_sign_in_countries (org_id, countries) values ('67000000-0000-0000-0000-00000000000a', array['QY', 'QX']);
create table test_helpers.t as select now() - interval '1 hour' as at;
insert into accounts.studio_sign_ins (id, at, environment, kind, email, org_id, country, city, flag, review) overriding system value
select v.id, t.at + v.off, v.env, 'signed_in', v.email, '67000000-0000-0000-0000-00000000000a', v.country, 'CITY67', v.flag, v.review
  from test_helpers.t, (values
  (6701, interval '0', 'production', 'a@client-67.test', 'ZZ', 'country', null),
  (6702, interval '-3 days', 'production', 'a@client-67.test', 'ZZ', 'country', null),
  (6703, interval '1 minute', 'production', 'a@client-67.test', 'ZZ', 'country', null),
  (6704, interval '-1 day', 'production', 'b@client-67.test', 'ZZ', 'country', null),
  (6705, interval '-1 day', 'production', 'a@client-67.test', 'ZY', 'country', null),
  (6706, interval '-30 hours', 'preview', 'a@client-67.test', 'ZZ', 'country', null),
  (6707, interval '-4 days', 'production', 'a@client-67.test', 'ZZ', 'country', 'signed_out'),
  (6708, interval '-2 days', 'production', null, null, 'many_refused', null),
  (6709, interval '-5 days', 'production', 'c@client-67.test', 'ZX', 'country', null),
  (6710, interval '-5 days', 'production', 'd@client-67.test', 'ZX', 'country', null)) v(id, off, env, email, country, flag, review);

create function test_helpers.fine(p_who text, p_id bigint, p_trace text default null) returns jsonb language plpgsql as $$
declare r record;
begin
  select s.at, s.flag, s.country into r from accounts.studio_sign_ins s where s.id = p_id;
  return test_helpers.call(p_who, format('public.admin_mark_ngen_sign_in_fine(%L, %L, %L, %L)', r.at, r.flag, r.country, p_trace));
end $$;
create function test_helpers.set_(p_who text, p_new text, p_seen text, p_org text default 'a', p_trace text default null) returns jsonb language sql as $$
  select test_helpers.call(p_who, format('public.admin_set_ngen_countries(%L, %L, %L, %L)', '67000000-0000-0000-0000-00000000000' || p_org, p_new, p_seen, p_trace)) $$;

-- ---- 1. who may call ----
do $$
declare p record; v jsonb; want boolean; n int := 0;
begin
  for p in select who, case when active and aal = 'aal2' then role end as role from test_helpers.personas
           union all values ('anon', null), ('service_role', null) loop
    want := coalesce(p.role = any (array['superadmin', 'ops', 'tech']), false);
    for v in select test_helpers.fine(p.who, 6707) union all select test_helpers.set_(p.who, '{QX,QY}', '{QX,QY}') loop
      if want and jsonb_typeof(v) <> 'object' then raise exception 'FAIL: % refused (%)', p.who, v; end if;
      if not want and test_helpers.is_not(v, '42501') then raise exception 'CRITICAL: % let in (%)', p.who, v; end if;
      n := n + 1;
    end loop;
  end loop;
  if exists (select 1 from ops.audit_log where action like 'ngen_%') then raise exception 'FAIL: a call that changed nothing was recorded'; end if;
  raise notice 'PASS: % callers allowed or refused as the owner''s table says', n;
end $$;

-- ---- 2. "it's fine" ----
do $$
declare v jsonb; a record; done text;
begin
  v := test_helpers.fine('tech', 6701, 'trace-67-fine');
  select string_agg(id::text, ',' order by id) into done from accounts.studio_sign_ins where review = 'fine';
  -- Not a newer one, another person's, another country's, the test site's, or one already answered.
  if v is distinct from '{"answered":2}' or done is distinct from '6701,6702' then raise exception 'CRITICAL: answered % (%)', done, v; end if;
  if (select review from accounts.studio_sign_ins where id = 6707) is distinct from 'signed_out' then raise exception 'CRITICAL: another answer was overwritten'; end if;
  if exists (select 1 from accounts.studio_sign_ins where review = 'fine' and (reviewed_at is null or reviewed_by is distinct from 'Staff tech')) then raise exception 'FAIL: who answered'; end if;
  select * into a from ops.audit_log where trace_id = 'trace-67-fine';
  if a.actor_id is distinct from '00000000-0000-0000-0000-0000000067b5' or a.action <> 'ngen_sign_in.fine' or a.target <> 'country' or a.area <> 'system' or a.entity_type <> 'accounts.studio_sign_ins'
     or a.entity_id <> '6701' or a.after <> '{"country":"ZZ","sign_ins":2}' then raise exception 'CRITICAL: its audit row: %', a; end if;
  if test_helpers.fine('tech', 6701) is distinct from '{"answered":0}' then raise exception 'FAIL: answered again'; end if;
  if (select count(*) from ops.audit_log where action = 'ngen_sign_in.fine') <> 1 then raise exception 'FAIL: answering again changed or recorded something'; end if;
  -- One with no address and no country.
  if test_helpers.fine('superadmin', 6708) is distinct from '{"answered":1}' then raise exception 'FAIL: one with no address'; end if;
  if (select reviewed_by from accounts.studio_sign_ins where id = 6708) is distinct from 'Staff superadmin' then raise exception 'FAIL: who answered the one with no address'; end if;
  -- Two people at the same moment: never the wrong one's.
  if test_helpers.is_not(test_helpers.fine('ops', 6709), 'PT409') then raise exception 'CRITICAL: answered for two people'; end if;
  -- The test site's alone is no question.
  if test_helpers.is_not(test_helpers.fine('ops', 6706), 'PT404') then raise exception 'CRITICAL: the test site''s sign-in'; end if;
  raise notice 'PASS: one question is answered, up to the time that was seen, and recorded without an address';
end $$;

-- ---- 3. the countries ----
do $$
declare v jsonb; a record; org uuid := '67000000-0000-0000-0000-00000000000a';
begin
  v := test_helpers.set_('ops', '{QZ,QX,QZ}', '{QX,QY}', 'a', 'trace-67-set');
  if v is distinct from '{"countries":["QX","QZ"],"changed":true}' or (select countries from accounts.studio_sign_in_countries where org_id = org) is distinct from array['QX', 'QZ'] then raise exception 'FAIL: changed: %', v; end if;
  select * into a from ops.audit_log where trace_id = 'trace-67-set';
  if a.actor_id is distinct from '00000000-0000-0000-0000-0000000067b1' or a.action <> 'ngen_countries.changed' or a.entity_id <> org::text or a.before <> '{"countries":"QX, QY"}' or a.after <> '{"countries":"QX, QZ"}' or a.area <> 'system' then
    raise exception 'CRITICAL: its audit row: %', a; end if;
  if test_helpers.is_not(test_helpers.set_('superadmin', '{QW}', '{QX,QY}'), 'PT409') or test_helpers.is_not(test_helpers.set_('superadmin', '{}', '{}'), 'PT409') then raise exception 'CRITICAL: saved over somebody else''s change'; end if;
  if test_helpers.set_('superadmin', '{QZ,QX}', '{}') ->> 'changed' is distinct from 'false' then raise exception 'FAIL: the same is a change'; end if;
  perform test_helpers.set_('superadmin', '{QW}', '{}', 'b');
  if (select updated_by from accounts.studio_sign_in_countries where org_id = '67000000-0000-0000-0000-00000000000b') is distinct from 'Staff superadmin' then raise exception 'FAIL: a client''s first rule'; end if;
  perform test_helpers.set_('superadmin', '{}', '{QX,QZ}');
  if (select count(*) from accounts.studio_sign_in_countries) <> 1 or exists (select 1 from accounts.studio_sign_in_countries where org_id = org) then raise exception 'CRITICAL: taken away: another client''s, or nothing'; end if;
  if (select count(*) from ops.audit_log where action = 'ngen_countries.changed') <> 3 then raise exception 'FAIL: the rows recorded'; end if;
  if test_helpers.is_not(test_helpers.set_('superadmin', '{QX}', '{}', 'd'), 'PT404') or test_helpers.is_not(test_helpers.set_('superadmin', '{QX}', '{}', 'e'), 'PT404') then raise exception 'CRITICAL: our own company, or nobody, was given countries'; end if;
  if exists (select 1 from ops.audit_log l where to_jsonb(l)::text ~* 'client-67|CLIENT67|CITY67') then raise exception 'CRITICAL: a person or a client is named in the audit log'; end if;
  raise notice 'PASS: a client''s countries change only from what was seen, and none takes the rule away';
end $$;

-- ---- 4. arguments, after access ----
do $$
declare s text; o text := quote_literal('67000000-0000-0000-0000-00000000000a');
begin
  foreach s in array array['admin_mark_ngen_sign_in_fine(null, ''country'', ''ZZ'')', 'admin_mark_ngen_sign_in_fine(now(), null, ''ZZ'')', 'admin_mark_ngen_sign_in_fine(now(), ''odd'', ''ZZ'')', 'admin_mark_ngen_sign_in_fine(now(), ''country'', ''zz'')',
    'admin_set_ngen_countries(null, ''{}'', ''{}'')', 'admin_set_ngen_countries(' || o || ', null, ''{}'')', 'admin_set_ngen_countries(' || o || ', ''{QX}'', null)', 'admin_set_ngen_countries(' || o || ', ''{qx}'', ''{}'')',
    'admin_set_ngen_countries(' || o || ', ''{QX,null}'', ''{}'')', 'admin_set_ngen_countries(' || o || ', array(select chr(65 + i / 26) || chr(65 + i % 26) from generate_series(0, 30) i), ''{}'')'] loop
    if test_helpers.is_not(test_helpers.call('superadmin', 'public.' || s), '22023') then raise exception 'FAIL: % isn''t refused as a bad argument', s; end if;
    if test_helpers.is_not(test_helpers.call('finance', 'public.' || s), '42501') then raise exception 'CRITICAL: a refused caller''s arguments were looked at first: %', s; end if;
  end loop;
  if test_helpers.is_not(test_helpers.call('superadmin', 'public.admin_mark_ngen_sign_in_fine(now(), ''country'', ''ZZ'')'), 'PT404') then raise exception 'FAIL: a missing one'; end if;
  raise notice 'PASS: bad arguments and a missing sign-in refused, access first';
end $$;

-- ---- 5. another apply ----
create view test_helpers.now_is as
  select p.oid::regprocedure::text as k, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') || p.proowner as v
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace) and p.prokind = 'f'
  union all
  select 'rows', (select count(*) from ops.audit_log) || ' ' || (select count(*) from accounts.studio_sign_in_countries);
create table test_helpers.was as select * from test_helpers.now_is;

\ir ../migrations/20261231270000_ngen_sign_in_answers.sql

do $$
begin
  if exists (select * from test_helpers.was except select * from test_helpers.now_is) or exists (select * from test_helpers.now_is except select * from test_helpers.was) then
    raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
