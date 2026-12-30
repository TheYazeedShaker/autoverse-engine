-- 0058_system_reads.test.sql
-- Migration 20261231190000_system_reads.sql (the System page's four reads). Runs with either default
-- privileges, like 0049. N-Gen's two tables come from N-Gen's own setup file, so this makes stand-ins,
-- closed as that file leaves the real ones; where they exist already it uses those.
-- Proves:
--   1. each refuses with 42501: aal1, no aal, a switched-off profile, no profile, a brand user, a non-user
--      token, no sub, empty claims, anon, the service role and every role but owner, operations and tech;
--      a bad number of days is 22023;
--   2. open problems: not a resolved one, not one put away; checks by Cairo day, one row a car;
--   3. alert emails: a pause that is over, the switches, the older list, somebody who left;
--   4. N-Gen's sign-ins: production only, one question for each reason, person and country whatever the
--      period, no ended client; null without N-Gen's tables;
--   5. addresses and cities only for a role that reads staff, client names only for one that reads clients,
--      and never a note, a person who changed something or a source, for anyone;
--   6. nothing is written; owner, SECURITY DEFINER, STABLE, search_path, EXECUTE; the tables stay closed;
--      another apply changes nothing.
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
  ('00000000-0000-0000-0000-0000000058a0'), ('00000000-0000-0000-0000-0000000058a1'), ('00000000-0000-0000-0000-0000000058c0'), ('00000000-0000-0000-0000-0000000058b0'), ('00000000-0000-0000-0000-0000000058b1'), ('00000000-0000-0000-0000-0000000058b2'), ('00000000-0000-0000-0000-0000000058b3'), ('00000000-0000-0000-0000-0000000058b4'), ('00000000-0000-0000-0000-0000000058b5'), ('00000000-0000-0000-0000-0000000058b6'), ('00000000-0000-0000-0000-0000000058b7'), ('00000000-0000-0000-0000-0000000058b8'), ('00000000-0000-0000-0000-0000000058b9');
insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-0000000058f1', 'brand-58', 'Brand 58', 'draft');
insert into public.models (id, brand_id, slug, name_en, name_ar) values
  ('00000000-0000-0000-0000-0000000058f2', '00000000-0000-0000-0000-0000000058f1', 'model-58', 'Model 58', 'Model 58');
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000058a1', '00000000-0000-0000-0000-0000000058f1', 'brand_admin', null, true, 'Brand Person 58'),
  ('00000000-0000-0000-0000-0000000058c0', null, null, 'superadmin', false, 'Off Person 58'),
  ('00000000-0000-0000-0000-0000000058b0', null, null, 'superadmin', true, 'Staff superadmin 58'),
  ('00000000-0000-0000-0000-0000000058b1', null, null, 'ops', true, 'Staff ops 58'),
  ('00000000-0000-0000-0000-0000000058b2', null, null, 'sales', true, 'Staff sales 58'),
  ('00000000-0000-0000-0000-0000000058b3', null, null, 'finance', true, 'Staff finance 58'),
  ('00000000-0000-0000-0000-0000000058b4', null, null, 'artist', true, 'Staff artist 58'),
  ('00000000-0000-0000-0000-0000000058b5', null, null, 'tech', true, 'Staff tech 58'),
  ('00000000-0000-0000-0000-0000000058b6', null, null, 'advisor', true, 'Staff advisor 58'),
  ('00000000-0000-0000-0000-0000000058b7', null, null, 'marketing', true, 'Staff marketing 58'),
  ('00000000-0000-0000-0000-0000000058b8', null, null, 'hr', true, 'Staff hr 58'),
  ('00000000-0000-0000-0000-0000000058b9', null, null, 'read_only', true, 'Staff read_only 58');

create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into test_helpers.personas values
  ('no profile', '{"sub":"00000000-0000-0000-0000-0000000058a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin', '{"sub":"00000000-0000-0000-0000-0000000058c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin', '{"sub":"00000000-0000-0000-0000-0000000058b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal', '{"sub":"00000000-0000-0000-0000-0000000058b0","role":"authenticated"}', null),
  ('superadmin, anon role', '{"sub":"00000000-0000-0000-0000-0000000058b0","role":"anon","aal":"aal2"}', null),
  ('aal2, no sub', '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims', '{}', null),
  ('brand user', '{"sub":"00000000-0000-0000-0000-0000000058a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin', '{"sub":"00000000-0000-0000-0000-0000000058b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops', '{"sub":"00000000-0000-0000-0000-0000000058b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales', '{"sub":"00000000-0000-0000-0000-0000000058b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance', '{"sub":"00000000-0000-0000-0000-0000000058b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist', '{"sub":"00000000-0000-0000-0000-0000000058b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech', '{"sub":"00000000-0000-0000-0000-0000000058b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor', '{"sub":"00000000-0000-0000-0000-0000000058b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing', '{"sub":"00000000-0000-0000-0000-0000000058b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr', '{"sub":"00000000-0000-0000-0000-0000000058b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only', '{"sub":"00000000-0000-0000-0000-0000000058b9","role":"authenticated","aal":"aal2"}', 'read_only');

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

create function test_helpers.ask(who text, stmt text) returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform test_helpers.be(who);
  execute stmt into j;
  perform test_helpers.back();
  return j;
end $$;

-- ---- 4a. without N-Gen's tables the answer is null, and still only for staff ----
do $$
begin
  if to_regclass('accounts.studio_sign_ins') is null then
    if test_helpers.ask('superadmin', 'select public.admin_ngen_sign_ins()') is not null then
      raise exception 'FAIL: an answer without N-Gen''s tables'; end if;
    perform test_helpers.be('hr');
    if test_helpers.state('select public.admin_ngen_sign_ins()') <> '42501' then raise exception 'CRITICAL: hr is not refused'; end if;
    perform test_helpers.back();
  end if;
  raise notice 'PASS: null where N-Gen keeps no sign-ins';
end $$;

create table if not exists accounts.studio_sign_ins (
  id bigint generated always as identity primary key, at timestamptz not null default now(), environment text not null, kind text not null,
  method text, user_id uuid, email text, org_id uuid references accounts.organisations (id) on delete cascade, staff boolean not null default false,
  country text, city text, device text, source text, flag text, reviewed_at timestamptz, reviewed_by text, review text);
create table if not exists accounts.studio_sign_in_countries (
  org_id uuid primary key references accounts.organisations (id) on delete cascade, countries text[] not null,
  updated_at timestamptz not null default now(), updated_by text);
alter table accounts.studio_sign_ins enable row level security;
alter table accounts.studio_sign_in_countries enable row level security;
revoke all on accounts.studio_sign_ins, accounts.studio_sign_in_countries from public, anon, authenticated;

-- ===== fixtures: every address has @x58, every city and client name is marked, and what must never come back has SECRET =====
delete from ops.anomalies; delete from ops.health_checks; delete from ops.alert_recipients; delete from ops.settings where key = 'alerts';
delete from accounts.studio_sign_ins;
insert into ops.anomalies (id, at, kind, brand_id, model_id, detail, resolved_at) overriding system value values
  (580001, now() - interval '3 hours', 'silent', 'b58', 'm1', '{"n":"SECRET"}', null),
  (580002, now() - interval '1 hour', 'problems', null, null, '{"n":"SECRET"}', null),
  (580003, now() - interval '2 hours', 'drop', 'b58', 'm2', null, now()),
  (580004, now() - interval '2 hours', 'spike', 'b58', 'm3', null, null);
insert into ops.anomaly_dismissals (anomaly_id, dismissed_by, note) values (580004, 'SECRET person', 'SECRET note');
-- Two checks either side of a Cairo midnight, one too old, one with no car.
insert into ops.health_checks (at, brand_id, model_id, ok, ms)
select ((now() at time zone 'Africa/Cairo')::date + v.off) at time zone 'Africa/Cairo', v.b, v.m, v.ok, 5
  from (values (interval '-1 minute', 'b58', 'm1', false), (interval '0', 'b58', 'm1', true), (interval '-20 days', 'b58', 'm1', true),
               (interval '0', 'b58', 'm2', null), (interval '0', null, null, true)) v(off, b, m, ok);
insert into ops.settings (key, value, updated_by) values
  ('alerts', '{"kinds":{"unusual":false,"pictures_down":true,"odd":"SECRET"},"recipients":["Old@x58.test","off@x58.test","SECRET not an address"],"later":"SECRET"}', 'SECRET person');
insert into ops.alert_recipients (address, enabled, kinds, unsubscribed_at, note, added_by) values
  ('all@x58.test', true, null, null, 'SECRET note', 'SECRET person'),
  ('some@x58.test', true, '["pictures_down"]', null, null, null),
  ('off@x58.test', false, null, now(), 'SECRET note', null);
update ops.alert_email_pause set paused = true, until = (now() at time zone 'UTC')::date - 1, note = 'SECRET note', updated_by = 'SECRET person';
insert into ops.alert_email_pause (paused, until) select true, (now() at time zone 'UTC')::date - 1 where not exists (select 1 from ops.alert_email_pause);

insert into accounts.organisations (id, name, kind, status) values
  ('58000000-0000-0000-0000-00000000000a', 'CLIENT58 A', 'client', 'active'), ('58000000-0000-0000-0000-00000000000b', 'CLIENT58 B', 'client', 'trial'),
  ('58000000-0000-0000-0000-00000000000c', 'CLIENT58 ended', 'client', 'ended'), ('58000000-0000-0000-0000-00000000000d', 'CLIENT58 house', 'internal', 'active');
insert into accounts.studio_sign_in_countries (org_id, countries, updated_by) values ('58000000-0000-0000-0000-00000000000a', array['QX', 'QY'], 'SECRET person');
insert into accounts.studio_sign_ins (at, environment, kind, method, user_id, email, org_id, staff, country, city, device, source, flag, review, reviewed_by) values
  (now() - interval '1 hour', 'production', 'signed_in', 'password', '00000000-0000-0000-0000-0000000058a0', 'a@x58.test', '58000000-0000-0000-0000-00000000000a', false, 'ZZ', 'CITY58', 'Phone', 'SECRET', 'country', null, null),
  (now() - interval '20 days', 'production', 'seen', null, '00000000-0000-0000-0000-0000000058a0', 'a@x58.test', '58000000-0000-0000-0000-00000000000a', false, 'ZZ', 'CITY58', 'Computer', 'SECRET', 'country', null, null),
  (now() - interval '2 hours', 'production', 'signed_in', 'link', '00000000-0000-0000-0000-0000000058a0', 'a@x58.test', '58000000-0000-0000-0000-00000000000a', false, 'QX', 'CITY58', 'Phone', null, null, null, null),
  (now() - interval '30 days', 'production', 'refused', 'password', null, 'stranger@x58.test', null, false, null, null, null, 'SECRET', 'many_refused', null, null),
  (now() - interval '3 hours', 'production', 'no_access', 'code', '00000000-0000-0000-0000-0000000058a1', 'b@x58.test', null, false, 'QX', null, null, null, 'no_access', 'fine', 'SECRET person'),
  (now() - interval '1 hour', 'preview', 'signed_in', 'link', null, 'preview@x58.test', null, true, 'QX', null, null, null, 'country', null, null);

create function test_helpers.rows_now() returns text language plpgsql as $$
declare t text; h text; everything text := '';
begin
  foreach t in array array['ops.anomalies', 'ops.anomaly_dismissals', 'ops.health_checks', 'ops.settings', 'ops.alert_recipients', 'ops.alert_email_pause',
    'ops.alerts', 'ops.audit_log', 'accounts.organisations', 'accounts.studio_sign_ins', 'accounts.studio_sign_in_countries'] loop
    execute format('select md5(string_agg(x::text, chr(10) order by x::text)) from %s x', t) into h;
    everything := everything || t || '=' || coalesce(h, 'empty') || chr(10);
  end loop;
  return everything;
end $$;
create table test_helpers.before_ as select test_helpers.rows_now() as v;

create table test_helpers.calls (stmt text primary key);
insert into test_helpers.calls values ('select jsonb_agg(x) from public.admin_ops_open_problems() x'), ('select jsonb_agg(x) from public.admin_ops_uptime_daily() x'),
  ('select public.admin_ops_alert_settings()'), ('select public.admin_ngen_sign_ins()');
grant select on test_helpers.calls to anon, authenticated, service_role;

-- ---- 1. who may call ----
do $$
declare p record; c record; st text; want boolean; n int := 0;
begin
  for p in select who, role from test_helpers.personas union all values ('anon', null), ('service_role', null) loop
    want := coalesce(p.role in ('superadmin', 'ops', 'tech'), false);
    if p.role is not null and want is distinct from exists (select 1 from app_auth.role_area_access x
                            where x.role::text = p.role and x.area = 'system' and x.access in ('r', 'rw')) then
      raise exception 'FAIL: the owner''s table for % is not the one this test types', p.role; end if;
    for c in select stmt from test_helpers.calls loop
      perform test_helpers.be(p.who);
      st := test_helpers.state(c.stmt);
      perform test_helpers.back();
      if want and st <> '' then raise exception 'FAIL: refused % (state %): %', p.who, st, c.stmt; end if;
      if not want and st <> '42501' then raise exception 'CRITICAL: let % read (state %): %', p.who, coalesce(nullif(st, ''), 'ok'), c.stmt; end if;
      n := n + 1;
    end loop;
  end loop;
  if n <> 80 then raise exception 'FAIL: % calls tried, not 80', n; end if;
  perform test_helpers.be('ops');
  foreach st in array array['select * from public.admin_ops_uptime_daily(0)', 'select * from public.admin_ops_uptime_daily(32)', 'select * from public.admin_ops_uptime_daily(null)',
      'select public.admin_ngen_sign_ins(0)', 'select public.admin_ngen_sign_ins(91)', 'select public.admin_ngen_sign_ins(null)'] loop
    if test_helpers.state(st) <> '22023' then raise exception 'FAIL: not refused: %', st; end if;
  end loop;
  perform test_helpers.back();
  raise notice 'PASS: % calls allowed or refused as the owner''s table says', n;
end $$;

-- ---- 2. open problems, and checks by day ----
do $$
declare j jsonb; today date := (now() at time zone 'Africa/Cairo')::date;
begin
  j := test_helpers.ask('tech', 'select jsonb_agg(jsonb_build_array(x.id, x.kind, x.brand_id, x.model_id)) from public.admin_ops_open_problems() x');
  if j is distinct from '[[580002, "problems", null, null], [580001, "silent", "b58", "m1"]]'::jsonb then raise exception 'FAIL: open problems: %', j; end if;
  j := test_helpers.ask('tech', 'select jsonb_agg(x) from public.admin_ops_uptime_daily(2) x');
  if j is distinct from jsonb_build_array(
       jsonb_build_object('brand_id', 'b58', 'model_id', 'm1', 'days', jsonb_build_array(
         jsonb_build_object('day', today - 1, 'checks', 1, 'ok', 0), jsonb_build_object('day', today, 'checks', 1, 'ok', 1))),
       jsonb_build_object('brand_id', 'b58', 'model_id', 'm2', 'days', jsonb_build_array(jsonb_build_object('day', today, 'checks', 1, 'ok', 0)))) then
    raise exception 'FAIL: checks by day: %', j; end if;
  j := test_helpers.ask('tech', 'select jsonb_agg(x) from public.admin_ops_uptime_daily(1) x');
  if j::text like '%' || (today - 1) || '%' then raise exception 'FAIL: one day has yesterday in it: %', j; end if;
  raise notice 'PASS: what is open now, and each Cairo day''s checks';
end $$;

-- ---- 3. alert emails ----
do $$
declare j jsonb := test_helpers.ask('superadmin', 'select public.admin_ops_alert_settings()');
begin
  if j is distinct from '{"emails": true, "paused": false, "until": null, "kinds": {"unusual": false, "pictures_down": true}, "recipients": [
       {"address": "all@x58.test", "on": true, "kinds": null, "left": false}, {"address": "old@x58.test", "on": true, "kinds": null, "left": false},
       {"address": "some@x58.test", "on": true, "kinds": ["pictures_down"], "left": false}, {"address": "off@x58.test", "on": false, "kinds": null, "left": true}]}'::jsonb then
    raise exception 'FAIL: alert settings: %', j; end if;
  update ops.alert_email_pause set until = (now() at time zone 'UTC')::date;
  j := test_helpers.ask('ops', 'select public.admin_ops_alert_settings()');
  if j ->> 'paused' <> 'true' or (j ->> 'until')::date <> (now() at time zone 'UTC')::date then raise exception 'FAIL: a pause isn''t on through its last day: %', j; end if;
  update ops.alert_email_pause set until = null;
  j := test_helpers.ask('ops', 'select public.admin_ops_alert_settings()');
  if j ->> 'paused' <> 'true' or j ->> 'until' is not null then raise exception 'FAIL: a pause with no day isn''t on: %', j; end if;
  if jsonb_array_length(j -> 'recipients') <> 4 then raise exception 'FAIL: who gets them can''t be counted without addresses: %', j; end if;
  update ops.alert_email_pause set until = (now() at time zone 'UTC')::date - 1;
  raise notice 'PASS: who gets alert emails, and a pause until its day';
end $$;

-- ---- 4b. N-Gen's sign-ins ----
do $$
declare j jsonb := test_helpers.ask('superadmin', 'select public.admin_ngen_sign_ins(7)'); got jsonb;
begin
  if j -> 'counts' <> '{"signed_in": 2, "seen": 0, "refused": 0, "no_access": 1}' then raise exception 'FAIL: counts: %', j -> 'counts'; end if;
  select jsonb_agg(jsonb_build_array(q ->> 'flag', q ->> 'email', (q ->> 'times')::int, q ->> 'device', q -> 'expected', q ->> 'known') order by n) into got
    from jsonb_array_elements(j -> 'questions') with ordinality a(q, n);
  if got is distinct from '[["country", "a@x58.test", 2, "Phone", ["QX", "QY"], "true"], ["many_refused", "stranger@x58.test", 1, null, [], "false"]]'::jsonb then
    raise exception 'FAIL: what waits for an answer: %', got; end if;
  select jsonb_agg(jsonb_build_array(s ->> 'kind', s ->> 'email', s ->> 'review') order by n) into got from jsonb_array_elements(j -> 'sign_ins') with ordinality a(s, n);
  if got is distinct from '[["signed_in", "a@x58.test", null], ["signed_in", "a@x58.test", null], ["no_access", "b@x58.test", "fine"]]'::jsonb then
    raise exception 'FAIL: the sign-ins: %', got; end if;
  select jsonb_agg(jsonb_build_array(c ->> 'name', c -> 'countries') order by n) into got from jsonb_array_elements(j -> 'clients') with ordinality a(c, n)
   where c ->> 'name' like 'CLIENT58%';
  if got is distinct from '[["CLIENT58 A", ["QX", "QY"]], ["CLIENT58 B", []]]'::jsonb then raise exception 'FAIL: the clients: %', got; end if;
  if jsonb_array_length(test_helpers.ask('ops', 'select public.admin_ngen_sign_ins(90)') -> 'sign_ins') <> 5 then raise exception 'FAIL: 90 days isn''t the five of production'; end if;
  raise notice 'PASS: sign-ins, what waits for an answer, and the expected countries';
end $$;

-- ---- 5. who is told what ----
do $$
declare p text; c record; txt text;
begin
  foreach p in array array['superadmin', 'ops', 'tech'] loop
    txt := '';
    for c in select stmt from test_helpers.calls loop txt := txt || coalesce(test_helpers.ask(p, c.stmt)::text, ''); end loop;
    if txt like '%SECRET%' then raise exception 'CRITICAL: % is given a note, a person or a stored setting: %', p, txt; end if;
    if p <> 'superadmin' and (txt like '%@%' or txt like '%CITY58%') then raise exception 'CRITICAL: % is given an address or a city', p; end if;
    if p = 'tech' and txt like '%CLIENT58%' then raise exception 'CRITICAL: tech is given a client''s name'; end if;
    if p <> 'tech' and txt not like '%CLIENT58 A%' then raise exception 'FAIL: % is not given a client''s name', p; end if;
    if p = 'superadmin' and (txt not like '%a@x58.test%' or txt not like '%CITY58%') then raise exception 'FAIL: the owner is not given an address or a city'; end if;
  end loop;
  raise notice 'PASS: addresses and cities for the owner, client names for owner and operations, no secrets';
end $$;

-- ---- 6. nothing written; the functions as the migration says; the tables stay closed ----
do $$
declare p record; n int := 0;
begin
  if (select v from test_helpers.before_) is distinct from test_helpers.rows_now() then raise exception 'CRITICAL: a read changed a row'; end if;
  for p in select * from pg_proc where pronamespace = 'public'::regnamespace
     and proname in ('admin_ops_open_problems', 'admin_ops_uptime_daily', 'admin_ops_alert_settings', 'admin_ngen_sign_ins') loop
    n := n + 1;
    if not p.prosecdef or p.provolatile <> 's' or pg_get_userbyid(p.proowner) <> 'postgres' or array_to_string(p.proconfig, ',') <> 'search_path=""'
       or has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('service_role', p.oid, 'EXECUTE')
       or not has_function_privilege('authenticated', p.oid, 'EXECUTE') then raise exception 'CRITICAL: % is not as the migration says', p.proname; end if;
  end loop;
  if n <> 4 then raise exception 'FAIL: % functions, not 4', n; end if;
  if exists (select 1 from app_auth.adopted_exposure()) or exists (select 1 from app_auth.browser_table_dml()) then
    raise exception 'CRITICAL: a table is open to a browser role'; end if;
  raise notice 'PASS: no row changed; owner, EXECUTE and search_path as the migration says';
end $$;

create table test_helpers.fp (k text primary key, v text);
create function test_helpers.fingerprint() returns text language sql stable as $$
  select md5(string_agg(x, E'\n' order by x)) from (
    select p.oid::regprocedure::text || ' ' || md5(p.prosrc) || ' ' || p.prosecdef || ' ' || p.provolatile::text
           || ' ' || coalesce(array_to_string(p.proconfig, ','), '') || ' ' || coalesce(p.proacl::text, '')
           || ' ' || pg_get_userbyid(p.proowner) || ' ' || pg_get_function_result(p.oid) as x
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts', 'brochures')
    union all
    select 'acl ' || c.oid::regclass || ' ' || coalesce(c.relacl::text, '') || ' ' || c.relrowsecurity
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts', 'brochures') and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
    union all
    select 'policy ' || polrelid::regclass || ' ' || polname
      from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts', 'brochures')
  ) s
$$;
insert into test_helpers.fp select 'system', test_helpers.fingerprint();

\ir ../migrations/20261231190000_system_reads.sql

do $$
begin
  if (select v from test_helpers.fp where k = 'system') is distinct from test_helpers.fingerprint() then
    raise exception 'FAIL: another apply changed functions, grants or policies';
  end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
