-- 0073_ngen_sign_out.test.sql
-- Migration 20261231330000_ngen_sign_out.sql (signing a client's person out of N-Gen).
-- Proves:
--   1. it answers or refuses (42501) the ten roles, aal1, a switched-off profile, no profile, a brand user, anon and
--      the service role: owner, operations and tech;
--   2. it ends the sessions of the one person the question is about, once, and marks their sign-ins from that
--      country up to the time seen: not a newer one, another person's, another country's or the test site's;
--   3. never one of ours, somebody with no account or no client, two people at one moment, or a question that
--      somebody has answered; and when N-Gen's own function refuses, nothing is marked;
--   4. one audit row, with no address, city or person's id; bad arguments (22023) and a missing row (PT404) after
--      the access check; another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;

create table test_helpers.personas (who text primary key, uid uuid, role text, aal text, active boolean);
insert into test_helpers.personas
select r, ('00000000-0000-0000-0000-0000000073b' || (n - 1))::uuid, r, 'aal2', true
  from unnest(array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only']) with ordinality x(r, n);
insert into test_helpers.personas values
  ('owner, one step', '00000000-0000-0000-0000-0000000073b0', null, 'aal1', true),
  ('owner, switched off', '00000000-0000-0000-0000-0000000073c0', 'superadmin', 'aal2', false),
  ('no profile', '00000000-0000-0000-0000-0000000073c1', null, 'aal2', true),
  ('brand user', '00000000-0000-0000-0000-0000000073c2', null, 'aal2', true);
insert into auth.users (id) select distinct uid from test_helpers.personas;
insert into public.brands (id, slug, name, status) values ('00000000-0000-0000-0000-0000000073f1', 'brand-73', 'Brand 73', 'draft');
insert into public.profiles (id, platform_role, active, display_name)
select uid, role::public.platform_role, active, 'Staff ' || who from test_helpers.personas where role is not null;
insert into public.profiles (id, brand_id, brand_role, active) values
  ('00000000-0000-0000-0000-0000000073c2', '00000000-0000-0000-0000-0000000073f1', 'brand_admin', true);

insert into accounts.organisations (id, name, kind, status) values ('73000000-0000-0000-0000-00000000000a', 'CLIENT73 A', 'client', 'active');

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
  if to_regclass('accounts.studio_sign_ins') is null
     and test_helpers.is_not(test_helpers.call('superadmin', 'public.admin_sign_out_ngen_person(now(), ''ZZ'')'), 'PT404') then
    raise exception 'FAIL: an answer without N-Gen''s tables'; end if;
  raise notice 'PASS: it says so where N-Gen keeps no sign-ins';
end $$;

create table if not exists accounts.studio_sign_ins (
  id bigint generated always as identity primary key, at timestamptz not null default now(), environment text not null, kind text not null,
  method text, user_id uuid, email text, org_id uuid references accounts.organisations (id) on delete cascade, staff boolean not null default false,
  country text, city text, device text, source text, flag text, reviewed_at timestamptz, reviewed_by text, review text);
alter table accounts.studio_sign_ins enable row level security;
revoke all on accounts.studio_sign_ins from public, anon, authenticated;
-- N-Gen's own function, standing in: it writes down who was signed out, and refuses one it doesn't take.
create table test_helpers.signed_out (n serial, uid uuid);
create or replace function accounts.studio_sign_out(p_user uuid) returns integer language plpgsql volatile security definer set search_path = '' as $fn$
begin
  if p_user = '73000000-0000-0000-0000-0000000000e4' then raise exception 'not a client''s person' using errcode = '22023'; end if;
  insert into test_helpers.signed_out (uid) values (p_user);
  return 2;
end $fn$;
revoke all on function accounts.studio_sign_out(uuid) from public, anon, authenticated;

delete from accounts.studio_sign_ins;
create table test_helpers.t as select now() - interval '1 hour' as at;
insert into accounts.studio_sign_ins (id, at, environment, kind, user_id, email, org_id, staff, country, city, flag, review) overriding system value
select v.id, t.at + v.off, v.env, 'signed_in', ('73000000-0000-0000-0000-0000000000' || v.uid)::uuid, v.who || '@client-73.test',
       case when v.org then '73000000-0000-0000-0000-00000000000a'::uuid end, v.staff, v.country, 'CITY73', v.flag, v.review
  from test_helpers.t, (values
  (7301, interval '0', 'production', 'e1', 'a', true, false, 'ZZ', 'country', null),
  (7302, interval '-3 days', 'production', 'e1', 'a', true, false, 'ZZ', 'country', null),
  (7303, interval '1 minute', 'production', 'e1', 'a', true, false, 'ZZ', 'country', null),
  (7304, interval '-1 day', 'production', 'e2', 'b', true, false, 'ZZ', 'country', null),
  (7305, interval '-1 day', 'production', 'e1', 'a', true, false, 'ZY', 'country', null),
  (7306, interval '-30 hours', 'preview', 'e1', 'a', true, false, 'ZZ', 'country', null),
  (7307, interval '-4 days', 'production', 'e1', 'a', true, false, 'ZZ', 'country', 'fine'),
  (7308, interval '-5 days', 'production', 'e3', 'ours', true, true, 'ZX', 'country', null),
  (7309, interval '-6 days', 'production', null, 'nobody', true, false, 'ZX', 'country', null),
  (7310, interval '-7 days', 'production', 'e1', 'a', false, false, 'ZX', 'country', null),
  (7311, interval '-8 days', 'production', 'e1', 'a', true, false, 'ZX', 'country', null),
  (7312, interval '-8 days', 'production', 'e2', 'b', true, false, 'ZX', 'country', null),
  (7313, interval '-9 days', 'production', 'e4', 'd', true, false, 'ZX', 'country', null),
  (7314, interval '-10 days', 'production', 'e1', 'a', true, false, 'ZW', 'no_access', null)) v(id, off, env, uid, who, org, staff, country, flag, review);

create function test_helpers.out(p_who text, p_id bigint, p_trace text default null) returns jsonb language plpgsql as $$
declare r record;
begin
  select s.at, s.country into r from accounts.studio_sign_ins s where s.id = p_id;
  return test_helpers.call(p_who, format('public.admin_sign_out_ngen_person(%L, %L, %L)', r.at, r.country, p_trace));
end $$;

-- ---- 1. who may call: on a question that is answered already, so nothing happens ----
do $$
declare p record; v jsonb; want boolean; n int := 0;
begin
  for p in select who, case when active and aal = 'aal2' then role end as role from test_helpers.personas
           union all values ('anon', null), ('service_role', null) loop
    want := coalesce(p.role = any (array['superadmin', 'ops', 'tech']), false);
    v := test_helpers.out(p.who, 7307);
    if want and v is distinct from '{"answered":0,"sessions":0}' then raise exception 'FAIL: % (%)', p.who, v; end if;
    if not want and test_helpers.is_not(v, '42501') then raise exception 'CRITICAL: % let in (%)', p.who, v; end if;
    n := n + 1;
  end loop;
  if exists (select 1 from test_helpers.signed_out) or exists (select 1 from ops.audit_log where action like 'ngen_%') then raise exception 'CRITICAL: an answered question signed somebody out'; end if;
  raise notice 'PASS: % callers allowed or refused, and an answered question signs nobody out', n;
end $$;

-- ---- 2, 3. whom ----
do $$
declare v jsonb; a record; done text; i int;
begin
  v := test_helpers.out('tech', 7301, 'trace-73-out');
  select string_agg(id::text, ',' order by id) into done from accounts.studio_sign_ins where review = 'signed_out';
  if v is distinct from '{"answered":2,"sessions":2}' or done is distinct from '7301,7302' then raise exception 'CRITICAL: answered % (%)', done, v; end if;
  if (select array_agg(uid::text) from test_helpers.signed_out) is distinct from array['73000000-0000-0000-0000-0000000000e1'] then raise exception 'CRITICAL: who was signed out'; end if;
  if (select review from accounts.studio_sign_ins where id = 7307) is distinct from 'fine' then raise exception 'CRITICAL: another answer was overwritten'; end if;
  if exists (select 1 from accounts.studio_sign_ins where review = 'signed_out' and (reviewed_at is null or reviewed_by is distinct from 'Staff tech')) then raise exception 'FAIL: who answered'; end if;
  select * into a from ops.audit_log where trace_id = 'trace-73-out';
  if a.actor_id is distinct from '00000000-0000-0000-0000-0000000073b5' or a.action <> 'ngen_person.signed_out' or a.area <> 'system' or a.entity_id <> '7301'
     or a.after <> '{"country":"ZZ","sign_ins":2,"sessions":2}' then raise exception 'CRITICAL: its audit row: %', a; end if;
  if test_helpers.out('tech', 7301) is distinct from '{"answered":0,"sessions":0}' then raise exception 'FAIL: signed out again'; end if;
  -- Ours, no account, no client.
  foreach i in array array[7308, 7309, 7310] loop
    if test_helpers.is_not(test_helpers.out('superadmin', i), '22023') then raise exception 'CRITICAL: % was signed out', i; end if;
  end loop;
  if test_helpers.is_not(test_helpers.out('superadmin', 7311), 'PT409') then raise exception 'CRITICAL: one of two people was signed out'; end if;
  if test_helpers.is_not(test_helpers.out('superadmin', 7306), 'PT404') or test_helpers.is_not(test_helpers.out('superadmin', 7314), 'PT404') then raise exception 'CRITICAL: the test site''s, or another reason'; end if;
  -- N-Gen's own function refuses: nothing is marked.
  if test_helpers.is_not(test_helpers.out('superadmin', 7313), '22023') or (select review from accounts.studio_sign_ins where id = 7313) is not null then raise exception 'CRITICAL: marked as signed out, and wasn''t'; end if;
  if (select count(*) from test_helpers.signed_out) <> 1 or (select count(*) from ops.audit_log where action like 'ngen_%') <> 1 then raise exception 'CRITICAL: more than one person, or row'; end if;
  if exists (select 1 from ops.audit_log l where to_jsonb(l)::text ~* 'client-73|CLIENT73|CITY73|0000000000e1') then raise exception 'CRITICAL: the person is in the audit log'; end if;
  raise notice 'PASS: only the client''s person asked about is signed out, once, and recorded without who';
end $$;

-- ---- arguments, after access ----
do $$
declare s text;
begin
  foreach s in array array['(null, ''ZZ'')', '(now(), null)', '(now(), ''zz'')'] loop
    if test_helpers.is_not(test_helpers.call('superadmin', 'public.admin_sign_out_ngen_person' || s), '22023') then raise exception 'FAIL: % isn''t refused as a bad argument', s; end if;
    if test_helpers.is_not(test_helpers.call('finance', 'public.admin_sign_out_ngen_person' || s), '42501') then raise exception 'CRITICAL: a refused caller''s arguments were looked at first: %', s; end if;
  end loop;
  if test_helpers.is_not(test_helpers.call('superadmin', 'public.admin_sign_out_ngen_person(now(), ''ZZ'')'), 'PT404') then raise exception 'FAIL: a missing one'; end if;
  raise notice 'PASS: bad arguments and a missing sign-in refused, access first';
end $$;

-- ---- 4. another apply ----
create view test_helpers.now_is as
  select p.oid::regprocedure::text as k, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') || p.proowner as v
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace) and p.prokind = 'f'
  union all
  select 'rows', (select count(*) from ops.audit_log) || ' ' || (select count(*) from accounts.studio_sign_ins where review is null);
create table test_helpers.was as select * from test_helpers.now_is;

\ir ../migrations/20261231330000_ngen_sign_out.sql

do $$
begin
  if exists (select * from test_helpers.was except select * from test_helpers.now_is) or exists (select * from test_helpers.now_is except select * from test_helpers.was) then
    raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
