-- 0057_finance_exceptions.test.sql
-- Migration 20261231180000_finance_exceptions.sql (A22: the Finance page's one missing read). Runs with
-- either default privileges, like 0045.
-- Proves:
--   1. it refuses with 42501: aal1, no aal, a switched-off profile, no profile, a brand user, a non-user
--      token, no sub, empty claims, anon and the service role; and only owner, finance and advisor of the
--      ten roles are allowed, as the owner's table says;
--   2. the exceptions from today to the last day asked for, both included, soonest first; ended ones, later
--      ones, ones with no last day and our own organisations left out; who made one never comes back;
--   3. the refused arguments (22023), after the access check;
--   4. nothing is written; owner, SECURITY DEFINER, STABLE, search_path, EXECUTE; the tables stay closed;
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
  ('00000000-0000-0000-0000-0000000057a0'), ('00000000-0000-0000-0000-0000000057a1'), ('00000000-0000-0000-0000-0000000057c0'), ('00000000-0000-0000-0000-0000000057b0'), ('00000000-0000-0000-0000-0000000057b1'), ('00000000-0000-0000-0000-0000000057b2'), ('00000000-0000-0000-0000-0000000057b3'), ('00000000-0000-0000-0000-0000000057b4'), ('00000000-0000-0000-0000-0000000057b5'), ('00000000-0000-0000-0000-0000000057b6'), ('00000000-0000-0000-0000-0000000057b7'), ('00000000-0000-0000-0000-0000000057b8'), ('00000000-0000-0000-0000-0000000057b9');
insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-0000000057f1', 'brand-57', 'Brand 57', 'draft');
insert into public.models (id, brand_id, slug, name_en, name_ar) values
  ('00000000-0000-0000-0000-0000000057f2', '00000000-0000-0000-0000-0000000057f1', 'model-57', 'Model 57', 'Model 57');
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000057a1', '00000000-0000-0000-0000-0000000057f1', 'brand_admin', null, true, 'Brand Person 57'),
  ('00000000-0000-0000-0000-0000000057c0', null, null, 'superadmin', false, 'Off Person 57'),
  ('00000000-0000-0000-0000-0000000057b0', null, null, 'superadmin', true, 'Staff superadmin 57'),
  ('00000000-0000-0000-0000-0000000057b1', null, null, 'ops', true, 'Staff ops 57'),
  ('00000000-0000-0000-0000-0000000057b2', null, null, 'sales', true, 'Staff sales 57'),
  ('00000000-0000-0000-0000-0000000057b3', null, null, 'finance', true, 'Staff finance 57'),
  ('00000000-0000-0000-0000-0000000057b4', null, null, 'artist', true, 'Staff artist 57'),
  ('00000000-0000-0000-0000-0000000057b5', null, null, 'tech', true, 'Staff tech 57'),
  ('00000000-0000-0000-0000-0000000057b6', null, null, 'advisor', true, 'Staff advisor 57'),
  ('00000000-0000-0000-0000-0000000057b7', null, null, 'marketing', true, 'Staff marketing 57'),
  ('00000000-0000-0000-0000-0000000057b8', null, null, 'hr', true, 'Staff hr 57'),
  ('00000000-0000-0000-0000-0000000057b9', null, null, 'read_only', true, 'Staff read_only 57');

create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into test_helpers.personas values
  ('no profile', '{"sub":"00000000-0000-0000-0000-0000000057a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin', '{"sub":"00000000-0000-0000-0000-0000000057c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin', '{"sub":"00000000-0000-0000-0000-0000000057b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal', '{"sub":"00000000-0000-0000-0000-0000000057b0","role":"authenticated"}', null),
  ('superadmin, anon role', '{"sub":"00000000-0000-0000-0000-0000000057b0","role":"anon","aal":"aal2"}', null),
  ('aal2, no sub', '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims', '{}', null),
  ('brand user', '{"sub":"00000000-0000-0000-0000-0000000057a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin', '{"sub":"00000000-0000-0000-0000-0000000057b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops', '{"sub":"00000000-0000-0000-0000-0000000057b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales', '{"sub":"00000000-0000-0000-0000-0000000057b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance', '{"sub":"00000000-0000-0000-0000-0000000057b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist', '{"sub":"00000000-0000-0000-0000-0000000057b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech', '{"sub":"00000000-0000-0000-0000-0000000057b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor', '{"sub":"00000000-0000-0000-0000-0000000057b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing', '{"sub":"00000000-0000-0000-0000-0000000057b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr', '{"sub":"00000000-0000-0000-0000-0000000057b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only', '{"sub":"00000000-0000-0000-0000-0000000057b9","role":"authenticated","aal":"aal2"}', 'read_only');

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

-- ===== exceptions =====
create function test_helpers.day(n int) returns date language sql stable as $$ select (now() at time zone 'Africa/Cairo')::date + n $$;
insert into accounts.products (key, name, sort) values ('test-57', 'Test 57', 1);
insert into accounts.features (key, product_key, label, kind, sort) values
  ('test-57.seats', 'test-57', 'Seats 57', 'number', 1), ('test-57.flag', 'test-57', 'Flag 57', 'flag', 2),
  ('test-57.late', 'test-57', 'Late 57', 'flag', 3), ('test-57.open', 'test-57', 'Open 57', 'flag', 4);
insert into accounts.organisations (id, name, kind, currency) values
  ('57000000-0000-0000-0000-00000000000a', 'Client A 57', 'client', 'USD'), ('57000000-0000-0000-0000-00000000000b', 'Client B 57', 'client', 'EGP'),
  ('57000000-0000-0000-0000-00000000000c', 'Ours 57', 'internal', 'USD');
insert into accounts.overrides (org_id, feature_key, value, reason, expires_on, created_by) values
  ('57000000-0000-0000-0000-00000000000a', 'test-57.seats', '9', 'Paid USD 777 for it', test_helpers.day(60), 'SECRET person'),
  ('57000000-0000-0000-0000-00000000000a', 'test-57.flag', 'false', null, test_helpers.day(-1), 'SECRET person'),
  ('57000000-0000-0000-0000-00000000000a', 'test-57.late', 'true', null, test_helpers.day(61), 'SECRET person'),
  ('57000000-0000-0000-0000-00000000000a', 'test-57.open', 'true', null, null, 'SECRET person'),
  ('57000000-0000-0000-0000-00000000000b', 'test-57.seats', 'null', 'No limit for the launch', test_helpers.day(0), 'SECRET person'),
  ('57000000-0000-0000-0000-00000000000b', 'test-57.flag', 'true', null, test_helpers.day(5), 'SECRET person'),
  ('57000000-0000-0000-0000-00000000000c', 'test-57.seats', '99', null, test_helpers.day(5), 'SECRET person');

create function test_helpers.rows(who text, p_days int) returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform test_helpers.be(who);
  select coalesce(jsonb_agg(x), '[]') into j from public.admin_finance_exceptions(p_days) x where x.feature_key like 'test-57.%';
  perform test_helpers.back();
  return j;
end $$;
create function test_helpers.rows_now() returns text language plpgsql as $$
declare t text; h text; everything text := '';
begin
  foreach t in array array['accounts.overrides', 'accounts.organisations', 'accounts.features', 'ops.audit_log'] loop
    execute format('select md5(string_agg(x::text, chr(10) order by x::text)) from %s x', t) into h;
    everything := everything || t || '=' || coalesce(h, 'empty') || chr(10);
  end loop;
  return everything;
end $$;
create table test_helpers.before_ as select test_helpers.rows_now() as v;

-- ---- 1. who may call ----
do $$
declare p record; st text; want boolean; n int := 0;
begin
  for p in select who, role from test_helpers.personas union all values ('anon', null), ('service_role', null) loop
    want := coalesce(p.role = any (array['superadmin', 'finance', 'advisor']), false);
    if p.role is not null and want is distinct from exists (select 1 from app_auth.role_area_access x
                            where x.role::text = p.role and x.area = 'finance' and x.access in ('r', 'rw')) then
      raise exception 'FAIL: the owner''s table for % is not the one this test types', p.role;
    end if;
    perform test_helpers.be(p.who);
    st := test_helpers.state('select * from public.admin_finance_exceptions()');
    perform test_helpers.back();
    if want and st <> '' then raise exception 'FAIL: refused % (state %)', p.who, st; end if;
    if not want and st <> '42501' then raise exception 'CRITICAL: let % read (state %)', p.who, coalesce(nullif(st, ''), 'ok'); end if;
    n := n + 1;
  end loop;
  if n <> 20 then raise exception 'FAIL: % callers tried, not 20', n; end if;
  raise notice 'PASS: % callers allowed or refused as the owner''s table says', n;
end $$;

-- ---- 2. the exceptions ----
do $$
declare got text; j jsonb;
begin
  j := test_helpers.rows('finance', 60);
  select string_agg(concat_ws('|', x ->> 'org_name', x ->> 'feature_label', x ->> 'feature_kind', coalesce(x -> 'value', 'null')::text,
           coalesce(x ->> 'reason', '-'), (x ->> 'expires_on')::date - test_helpers.day(0)), E'\n' order by n)
    into got from jsonb_array_elements(j) with ordinality a(x, n);
  if got is distinct from concat_ws(E'\n', 'Client B 57|Seats 57|number|null|No limit for the launch|0', 'Client B 57|Flag 57|flag|true|-|5',
       'Client A 57|Seats 57|number|9|Paid USD 777 for it|60') then raise exception E'FAIL: the exceptions:\n%', got; end if;
  if j::text like '%SECRET%' then raise exception 'CRITICAL: who made an exception comes back'; end if;
  if jsonb_array_length(test_helpers.rows('advisor', 0)) <> 1 or jsonb_array_length(test_helpers.rows('superadmin', 400)) <> 4 then
    raise exception 'FAIL: the number of days isn''t followed'; end if;
  raise notice 'PASS: from today to the last day asked for, soonest first, for clients only';
end $$;

-- ---- 3. arguments ----
do $$
declare arg text; st text;
begin
  foreach arg in array array['null', '-1', '401'] loop
    perform test_helpers.be('finance');
    st := test_helpers.state(format('select * from public.admin_finance_exceptions(%s)', arg));
    perform test_helpers.back();
    if st <> '22023' then raise exception 'FAIL: % gave %', arg, st; end if;
    perform test_helpers.be('ops');
    st := test_helpers.state(format('select * from public.admin_finance_exceptions(%s)', arg));
    perform test_helpers.back();
    if st <> '42501' then raise exception 'CRITICAL: the argument is checked before the caller (%)', st; end if;
  end loop;
  raise notice 'PASS: a wrong number of days is refused, after the access check';
end $$;

-- ---- 4. nothing written; the function as the migration says; the tables stay closed ----
do $$
declare p record;
begin
  if (select v from test_helpers.before_) is distinct from test_helpers.rows_now() then raise exception 'CRITICAL: a read changed a row'; end if;
  select * into p from pg_proc where oid = 'public.admin_finance_exceptions(integer)'::regprocedure;
  if not p.prosecdef or p.provolatile <> 's' or pg_get_userbyid(p.proowner) <> 'postgres' or array_to_string(p.proconfig, ',') <> 'search_path=""'
     or has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('service_role', p.oid, 'EXECUTE')
     or not has_function_privilege('authenticated', p.oid, 'EXECUTE') then raise exception 'CRITICAL: the function is not as the migration says'; end if;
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
insert into test_helpers.fp select 'finance', test_helpers.fingerprint();

\ir ../migrations/20261231180000_finance_exceptions.sql

do $$
begin
  if (select v from test_helpers.fp where k = 'finance') is distinct from test_helpers.fingerprint() then
    raise exception 'FAIL: another apply changed functions, grants or policies';
  end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
