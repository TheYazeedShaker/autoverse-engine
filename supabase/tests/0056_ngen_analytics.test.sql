-- 0056_ngen_analytics.test.sql
-- Migration 20261231170000_ngen_analytics.sql (A19b: public.admin_ngen_analytics). Runs with either default
-- privileges, like 0034: it reads as a Data API role only through that function. accounts.studio_analytics
-- isn't made by this repository, so a stand-in answers with the fields the real one has, and one more.
-- Proves:
--   1. without N-Gen's function the answer is null, and only for someone who may ask;
--   2. who may call: every refusal 42501, and the ten roles as the owner's table says;
--   3. cost only for owner and finance, absent for everyone else; names only for a role that reads clients;
--      and in no answer an email address, the balance's other fields, or a field nobody asked for;
--   4. one client: only its rows, its people and its tokens; an unknown one has none;
--   5. the days asked for are passed on; bad arguments 22023, after the access check;
--   6. owner, SECURITY DEFINER, search_path, EXECUTE; N-Gen's function stays closed; another apply changes nothing.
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
  ('00000000-0000-0000-0000-0000000056a0'), ('00000000-0000-0000-0000-0000000056a1'), ('00000000-0000-0000-0000-0000000056c0'), ('00000000-0000-0000-0000-0000000056b0'), ('00000000-0000-0000-0000-0000000056b1'), ('00000000-0000-0000-0000-0000000056b2'), ('00000000-0000-0000-0000-0000000056b3'), ('00000000-0000-0000-0000-0000000056b4'), ('00000000-0000-0000-0000-0000000056b5'), ('00000000-0000-0000-0000-0000000056b6'), ('00000000-0000-0000-0000-0000000056b7'), ('00000000-0000-0000-0000-0000000056b8'), ('00000000-0000-0000-0000-0000000056b9');
insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-0000000056f1', 'brand-56', 'Brand 56', 'draft');
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000056a1', '00000000-0000-0000-0000-0000000056f1', 'brand_admin', null, true, 'Brand Person 56'),
  ('00000000-0000-0000-0000-0000000056c0', null, null, 'superadmin', false, 'Off Person 56'),
  ('00000000-0000-0000-0000-0000000056b0', null, null, 'superadmin', true, 'Staff superadmin 56'),
  ('00000000-0000-0000-0000-0000000056b1', null, null, 'ops', true, 'Staff ops 56'),
  ('00000000-0000-0000-0000-0000000056b2', null, null, 'sales', true, 'Staff sales 56'),
  ('00000000-0000-0000-0000-0000000056b3', null, null, 'finance', true, 'Staff finance 56'),
  ('00000000-0000-0000-0000-0000000056b4', null, null, 'artist', true, 'Staff artist 56'),
  ('00000000-0000-0000-0000-0000000056b5', null, null, 'tech', true, 'Staff tech 56'),
  ('00000000-0000-0000-0000-0000000056b6', null, null, 'advisor', true, 'Staff advisor 56'),
  ('00000000-0000-0000-0000-0000000056b7', null, null, 'marketing', true, 'Staff marketing 56'),
  ('00000000-0000-0000-0000-0000000056b8', null, null, 'hr', true, 'Staff hr 56'),
  ('00000000-0000-0000-0000-0000000056b9', null, null, 'read_only', true, 'Staff read_only 56');

create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into test_helpers.personas values
  ('no profile', '{"sub":"00000000-0000-0000-0000-0000000056a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin', '{"sub":"00000000-0000-0000-0000-0000000056c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin', '{"sub":"00000000-0000-0000-0000-0000000056b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal', '{"sub":"00000000-0000-0000-0000-0000000056b0","role":"authenticated"}', null),
  ('superadmin, anon role', '{"sub":"00000000-0000-0000-0000-0000000056b0","role":"anon","aal":"aal2"}', null),
  ('aal2, no sub', '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims', '{}', null),
  ('brand user', '{"sub":"00000000-0000-0000-0000-0000000056a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin', '{"sub":"00000000-0000-0000-0000-0000000056b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops', '{"sub":"00000000-0000-0000-0000-0000000056b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales', '{"sub":"00000000-0000-0000-0000-0000000056b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance', '{"sub":"00000000-0000-0000-0000-0000000056b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist', '{"sub":"00000000-0000-0000-0000-0000000056b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech', '{"sub":"00000000-0000-0000-0000-0000000056b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor', '{"sub":"00000000-0000-0000-0000-0000000056b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing', '{"sub":"00000000-0000-0000-0000-0000000056b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr', '{"sub":"00000000-0000-0000-0000-0000000056b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only', '{"sub":"00000000-0000-0000-0000-0000000056b9","role":"authenticated","aal":"aal2"}', 'read_only');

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

-- ---- 1. without N-Gen's function ----
drop function if exists accounts.studio_analytics(integer);
do $$
declare got jsonb; st text;
begin
  perform test_helpers.be('superadmin');
  got := public.admin_ngen_analytics();
  st := test_helpers.state('select public.admin_ngen_analytics(0)');
  perform test_helpers.back();
  if got is not null then raise exception 'FAIL: an answer without figures: %', got; end if;
  if st <> '22023' then raise exception 'FAIL: 0 days is not refused (state %)', st; end if;
  perform test_helpers.be('hr');
  st := test_helpers.state('select public.admin_ngen_analytics()');
  perform test_helpers.back();
  if st <> '42501' then raise exception 'CRITICAL: hr is not refused (state %)', st; end if;
  raise notice 'PASS: null where N-Gen keeps no figures';
end $$;

-- The stand-in, owned and closed as N-Gen's setup file leaves the real one.
create function accounts.studio_analytics(p_days integer default 30) returns jsonb
language sql stable security definer set search_path = '' as $fn$
  select jsonb_build_object(
    'days', p_days, 'token_usd', 0.025, 'later_field', 'Later56',
    'people', '{"p1": "Person One56", "p2": "Person Two56", "p3": "Person Three56"}'::jsonb,
    'groups', '[
      {"day": "2025-06-10", "org": "00000000-0000-0000-0000-00000056aaaa", "actor": "p1", "action": "Key visual", "tool": "key_visual", "size": "2k", "wide": null, "car": "Brand Car", "n": 2, "tokens": 48, "usd": 0.34, "plan_usd": 0.14, "prompt": "Prompt56"},
      {"day": "2025-06-11", "org": "00000000-0000-0000-0000-00000056bbbb", "actor": "p2", "action": "Upscale", "tool": "upscale", "size": "4k", "wide": null, "car": null, "n": 1, "tokens": 5, "usd": 0.05, "plan_usd": null}]'::jsonb,
    'failed', '[
      {"at": "2025-06-10T09:00:00+00:00", "org": "00000000-0000-0000-0000-00000056aaaa", "actor": "p3", "action": "Key visual", "reason": "quota", "tokens": 24},
      {"at": "2025-06-12T09:00:00+00:00", "org": "00000000-0000-0000-0000-00000056bbbb", "actor": "p2", "action": "Upscale", "reason": null, "tokens": 5}]'::jsonb,
    'clients', '[
      {"id": "00000000-0000-0000-0000-00000056aaaa", "name": "Client A56", "internal": false, "status": "trial", "ends": null, "week": 48, "balance": {"used": 384, "total": 616, "monthly": 1000, "period_to": "2025-12-21", "packs": 777}},
      {"id": "00000000-0000-0000-0000-00000056bbbb", "name": "Our House56", "internal": true, "status": null, "ends": null, "week": 0, "balance": null}]'::jsonb)
$fn$;
revoke all on function accounts.studio_analytics(integer) from public, anon, authenticated;

-- ---- 2 and 3. who may call, and what each gets ----
do $$
declare
  p record; st text; got jsonb; txt text; want boolean; n int := 0;
  readers text[] := array['superadmin', 'ops', 'sales', 'finance', 'tech', 'advisor', 'marketing', 'read_only'];
begin
  for p in select who, role from test_helpers.personas union all values ('anon', null), ('service_role', null) loop
    want := coalesce(p.role = any (readers), false);
    if p.role is not null and want is distinct from (select x.access in ('r', 'rw') from app_auth.role_area_access x
                                                      where x.role::text = p.role and x.area = 'analytics') then
      raise exception 'FAIL: the owner''s table for % is not the one this test types', p.role;
    end if;
    perform test_helpers.be(p.who);
    st := test_helpers.state('select public.admin_ngen_analytics(7)');
    if want and st = '' then got := public.admin_ngen_analytics(7); else got := null; end if;
    perform test_helpers.back();
    n := n + 1;
    if want and st <> '' then raise exception 'FAIL: % is refused (state %)', p.who, st; end if;
    if not want and st <> '42501' then raise exception 'CRITICAL: % can read (state %)', p.who, coalesce(nullif(st, ''), 'ok'); end if;
    continue when not want;

    txt := got::text;
    if (got ->> 'money')::boolean is distinct from (p.role in ('superadmin', 'finance')) then
      raise exception 'CRITICAL: money is % for %', got ->> 'money', p.role; end if;
    if p.role in ('superadmin', 'finance') then
      if got ->> 'token_usd' <> '0.025' or got #>> '{groups,0,usd}' <> '0.34' or got #>> '{groups,0,plan_usd}' <> '0.14' then
        raise exception 'FAIL: % doesn''t get the cost', p.role; end if;
    elsif txt ~ 'usd|0\.34|0\.14|0\.05|0\.025' then
      raise exception 'CRITICAL: an amount in the answer for %: %', p.role, txt; end if;
    if (got ->> 'names')::boolean is distinct from (p.role <> 'tech') then
      raise exception 'CRITICAL: names is % for %', got ->> 'names', p.role; end if;
    if p.role = 'tech' then
      if txt ~ 'Person|Client A|Our House' or got -> 'people' <> '{}'::jsonb then
        raise exception 'CRITICAL: a name in the answer for a role that can''t read clients: %', txt; end if;
    elsif got #>> '{people,p1}' <> 'Person One56' or got #>> '{clients,0,name}' <> 'Client A56' then
      raise exception 'FAIL: % doesn''t get the names', p.role; end if;
    if txt ~ '@|Prompt56|Later56|777|monthly|packs|balance' then
      raise exception 'CRITICAL: something nobody asked for in the answer for %: %', p.role, txt; end if;
    if jsonb_array_length(got -> 'groups') <> 2 or jsonb_array_length(got -> 'failed') <> 2 or got ->> 'days' <> '7'
       or (got -> 'clients' -> 0) - 'name' <> '{"id": "00000000-0000-0000-0000-00000056aaaa", "internal": false, "status": "trial", "ends": null, "week": 48, "used": 384, "left": 616, "period_to": "2025-12-21"}'::jsonb
       or got #>> '{clients,1,left}' is not null or got #>> '{clients,1,internal}' <> 'true' then
      raise exception 'FAIL: the figures for %: %', p.role, txt; end if;
  end loop;
  if n <> 20 then raise exception 'FAIL: % callers tried, want 20', n; end if;
  raise notice 'PASS: % callers; cost for owner and finance only, names only with the clients area', n;
end $$;

-- ---- 4 and 5. one client, and the arguments ----
do $$
declare got jsonb; s text; st text;
begin
  perform test_helpers.be('finance');
  got := public.admin_ngen_analytics(30, '00000000-0000-0000-0000-00000056aaaa');
  if got::text ~ '56bbbb|Two56|Our House' or jsonb_array_length(got -> 'groups') <> 1 or jsonb_array_length(got -> 'failed') <> 1
     or jsonb_array_length(got -> 'clients') <> 1 or got -> 'people' <> '{"p1": "Person One56", "p3": "Person Three56"}'::jsonb then
    raise exception 'FAIL: one client: %', got; end if;
  got := public.admin_ngen_analytics(30, '00000000-0000-0000-0000-00000056cccc');
  if got - 'days' - 'money' - 'names' - 'token_usd' <> '{"groups": [], "failed": [], "clients": [], "people": {}}'::jsonb then
    raise exception 'FAIL: an unknown client: %', got; end if;
  if public.admin_ngen_analytics() ->> 'days' <> '30' or public.admin_ngen_analytics(120) ->> 'days' <> '120' then
    raise exception 'FAIL: the days are not passed on'; end if;
  foreach s in array array['null', '0', '-1', '121'] loop
    st := test_helpers.state(format('select public.admin_ngen_analytics(%s)', s));
    if st <> '22023' then raise exception 'FAIL: % days is not refused (state %)', s, coalesce(nullif(st, ''), 'ok'); end if;
  end loop;
  perform test_helpers.be('aal1 superadmin');
  st := test_helpers.state('select public.admin_ngen_analytics(0)');
  perform test_helpers.back();
  if st <> '42501' then raise exception 'CRITICAL: a refused caller''s arguments were looked at first'; end if;
  raise notice 'PASS: one client is only its own; 1 to 120 days; access first';
end $$;

-- ---- 6. owner, EXECUTE, search_path; N-Gen's function stays closed; another apply ----
do $$
declare bad text; r text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into bad
    from pg_proc p where p.oid = 'public.admin_ngen_analytics(integer,uuid)'::regprocedure
     and (pg_get_userbyid(p.proowner) <> 'postgres' or not p.prosecdef or p.provolatile <> 's'
      or coalesce(array_to_string(p.proconfig, ','), '') <> 'search_path=""'
      or not has_function_privilege('authenticated', p.oid, 'EXECUTE')
      or has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('service_role', p.oid, 'EXECUTE'));
  if bad is not null then raise exception 'CRITICAL: not as the migration says: %', bad; end if;
  foreach r in array array['superadmin', 'anon'] loop
    perform test_helpers.be(r);
    if test_helpers.state('select accounts.studio_analytics(30)') <> '42501' then
      raise exception 'CRITICAL: % can call N-Gen''s function without the check', r; end if;
    perform test_helpers.back();
  end loop;
  if exists (select 1 from app_auth.adopted_exposure()) then raise exception 'CRITICAL: something is open'; end if;
  raise notice 'PASS: owner, EXECUTE and search_path as the migration says; N-Gen''s function stays closed';
end $$;

create table test_helpers.fp (v text);
create function test_helpers.fingerprint() returns text language sql stable as $$
  select md5(string_agg(x, E'\n' order by x)) from (
    select p.oid::regprocedure::text || ' ' || md5(p.prosrc) || ' ' || p.prosecdef || ' ' || p.provolatile::text
           || ' ' || coalesce(array_to_string(p.proconfig, ','), '') || ' ' || coalesce(p.proacl::text, '')
           || ' ' || pg_get_userbyid(p.proowner) || ' ' || pg_get_function_result(p.oid) as x
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts')
  ) s
$$;
insert into test_helpers.fp select test_helpers.fingerprint();

\ir ../migrations/20261231170000_ngen_analytics.sql

do $$
begin
  if (select v from test_helpers.fp) is distinct from test_helpers.fingerprint() then
    raise exception 'FAIL: another apply changed a function or a grant';
  end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
