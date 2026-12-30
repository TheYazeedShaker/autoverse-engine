-- 0060_view_reads.test.sql
-- Migration 20261231210000_view_reads.sql (interiors, live opens, Amazon's budget, N-Gen support access, plan
-- limits). Runs with either default privileges, like 0049. N-Gen's function comes from N-Gen's own setup file, so
-- this makes a stand-in, closed as that file leaves the real one.
-- Proves:
--   1. each refuses with 42501: aal1, no aal, a switched-off profile, no profile, a brand user, a non-user
--      token, no sub, empty claims, anon, the service role and every role whose area doesn't allow reading;
--      a refused caller learns nothing from the arguments; a bad argument is 22023;
--   2. interiors: one car, UTC days, both ends included, nothing but openings;
--   3. live opens: the 60 minutes and 24 hours, nothing older or later, and the newest event of any kind;
--   4. Amazon's budget: the figures and nothing else of what is kept; null when nothing is;
--   5. support access: only what stands now; null without N-Gen's function; limits: as accounts.seats and
--      accounts.entitlements say, exceptions counted, and no row for no plan, an ended contract or no limit;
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
  ('00000000-0000-0000-0000-0000000060a0'), ('00000000-0000-0000-0000-0000000060a1'), ('00000000-0000-0000-0000-0000000060c0'), ('00000000-0000-0000-0000-0000000060b0'), ('00000000-0000-0000-0000-0000000060b1'), ('00000000-0000-0000-0000-0000000060b2'), ('00000000-0000-0000-0000-0000000060b3'), ('00000000-0000-0000-0000-0000000060b4'), ('00000000-0000-0000-0000-0000000060b5'), ('00000000-0000-0000-0000-0000000060b6'), ('00000000-0000-0000-0000-0000000060b7'), ('00000000-0000-0000-0000-0000000060b8'), ('00000000-0000-0000-0000-0000000060b9');
insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-0000000060f1', 'brand-60', 'Brand 60', 'draft');
insert into public.models (id, brand_id, slug, name_en, name_ar) values
  ('00000000-0000-0000-0000-0000000060f2', '00000000-0000-0000-0000-0000000060f1', 'model-60', 'Model 60', 'Model 60');
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000060a1', '00000000-0000-0000-0000-0000000060f1', 'brand_admin', null, true, 'Brand Person 60'),
  ('00000000-0000-0000-0000-0000000060c0', null, null, 'superadmin', false, 'Off Person 60'),
  ('00000000-0000-0000-0000-0000000060b0', null, null, 'superadmin', true, 'Staff superadmin 60'),
  ('00000000-0000-0000-0000-0000000060b1', null, null, 'ops', true, 'Staff ops 60'),
  ('00000000-0000-0000-0000-0000000060b2', null, null, 'sales', true, 'Staff sales 60'),
  ('00000000-0000-0000-0000-0000000060b3', null, null, 'finance', true, 'Staff finance 60'),
  ('00000000-0000-0000-0000-0000000060b4', null, null, 'artist', true, 'Staff artist 60'),
  ('00000000-0000-0000-0000-0000000060b5', null, null, 'tech', true, 'Staff tech 60'),
  ('00000000-0000-0000-0000-0000000060b6', null, null, 'advisor', true, 'Staff advisor 60'),
  ('00000000-0000-0000-0000-0000000060b7', null, null, 'marketing', true, 'Staff marketing 60'),
  ('00000000-0000-0000-0000-0000000060b8', null, null, 'hr', true, 'Staff hr 60'),
  ('00000000-0000-0000-0000-0000000060b9', null, null, 'read_only', true, 'Staff read_only 60');

create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into test_helpers.personas values
  ('no profile', '{"sub":"00000000-0000-0000-0000-0000000060a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin', '{"sub":"00000000-0000-0000-0000-0000000060c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin', '{"sub":"00000000-0000-0000-0000-0000000060b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal', '{"sub":"00000000-0000-0000-0000-0000000060b0","role":"authenticated"}', null),
  ('superadmin, anon role', '{"sub":"00000000-0000-0000-0000-0000000060b0","role":"anon","aal":"aal2"}', null),
  ('aal2, no sub', '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims', '{}', null),
  ('brand user', '{"sub":"00000000-0000-0000-0000-0000000060a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin', '{"sub":"00000000-0000-0000-0000-0000000060b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops', '{"sub":"00000000-0000-0000-0000-0000000060b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales', '{"sub":"00000000-0000-0000-0000-0000000060b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance', '{"sub":"00000000-0000-0000-0000-0000000060b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist', '{"sub":"00000000-0000-0000-0000-0000000060b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech', '{"sub":"00000000-0000-0000-0000-0000000060b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor', '{"sub":"00000000-0000-0000-0000-0000000060b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing', '{"sub":"00000000-0000-0000-0000-0000000060b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr', '{"sub":"00000000-0000-0000-0000-0000000060b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only', '{"sub":"00000000-0000-0000-0000-0000000060b9","role":"authenticated","aal":"aal2"}', 'read_only');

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

-- ---- 5a. without N-Gen's function the answer is null, and still only for staff ----
do $$
begin
  if to_regprocedure('accounts.studio_support_access(uuid, uuid)') is null then
    if test_helpers.ask('superadmin', 'select public.admin_client_support_access()') is not null then
      raise exception 'FAIL: an answer without N-Gen''s function'; end if;
    perform test_helpers.be('artist');
    if test_helpers.state('select public.admin_client_support_access()') <> '42501' then raise exception 'CRITICAL: artist is not refused'; end if;
    perform test_helpers.back();
  end if;
  raise notice 'PASS: null where N-Gen isn''t set up';
end $$;

create table test_helpers.grants (org_id uuid primary key, until timestamptz);
create or replace function accounts.studio_support_access(p_org uuid, p_staff uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare u timestamptz;
begin
  if p_staff is null then return '{"granted": false}'; end if;
  perform set_config('studio.user_id', p_staff::text, true);
  select g.until into u from test_helpers.grants g where g.org_id = p_org and g.until > clock_timestamp();
  perform set_config('studio.user_id', '', true);
  if u is null then return '{"granted": false}'; end if;
  return jsonb_build_object('granted', true, 'until', u, 'note', 'SECRET note');
end $fn$;
revoke all on function accounts.studio_support_access(uuid, uuid) from public, anon, authenticated;

-- ===== fixtures: what must never come back has SECRET =====
delete from analytics.events; delete from ops.settings where key = 'cost_explorer';
insert into accounts.cars (brand_id, model_id, live) values
  ('b60', 'm1', true), ('b60', 'm2', true), ('b60', 'old', false), ('b60x', 'm1', true), ('b60y', 'm1', true);
insert into analytics.events (at, brand_id, model_id, kind, session, props)
select t::timestamptz, b, m, k, 'SECRET session', p::jsonb from (values
  ('2026-05-01 00:00:00+00', 'b60', 'm1', 'interior_opened', '{"interior":"Tan"}'),
  ('2026-05-02 12:00:00+00', 'b60', 'm1', 'interior_opened', '{"interior":"Tan"}'),
  ('2026-05-02 23:59:59+00', 'b60', 'm1', 'interior_opened', '{"interior":"Black"}'),
  ('2026-05-02 10:00:00+00', 'b60', 'm1', 'interior_opened', null),
  ('2026-04-30 23:59:59+00', 'b60', 'm1', 'interior_opened', '{"interior":"Before"}'),
  ('2026-05-03 00:00:00+00', 'b60', 'm1', 'interior_opened', '{"interior":"After"}'),
  ('2026-05-02 10:00:00+00', 'b60', 'm2', 'interior_opened', '{"interior":"Other car"}'),
  ('2026-05-02 10:00:00+00', 'b60', 'm1', 'colour_changed', '{"interior":"Other kind"}')) v(t, b, m, k, p);
-- now() is the same through this transaction, so these are exact.
insert into analytics.events (at, brand_id, model_id, kind, session)
select v.at, v.b, v.m, v.k, 'SECRET session' from (values
  (now(), 'b60', 'm1', 'opened'), (date_trunc('minute', now()), 'b60', 'm1', 'opened'),
  (date_trunc('minute', now()) - interval '59 minutes', 'b60', 'm2', 'opened'),
  (date_trunc('minute', now()) - interval '59 minutes 1 second', 'b60', 'm2', 'opened'),
  (date_trunc('hour', now(), 'UTC') - interval '23 hours', 'b60x', 'm1', 'opened'),
  (date_trunc('hour', now(), 'UTC') - interval '23 hours 1 second', 'b60x', 'm1', 'opened'),
  (now(), 'b60', 'm1', 'rotated'), (now() + interval '1 minute', 'b60', 'm1', 'opened')) v(at, b, m, k);

insert into accounts.products (key, name) values ('p60', 'Product 60');
insert into accounts.features (key, product_key, label, kind) values
  ('configurator.cars_max', 'p60', 'Cars', 'number'), ('studio.seats', 'p60', 'Seats', 'number') on conflict do nothing;
insert into accounts.plans (id, name) values ('p60', 'Plan 60'), ('p60free', 'Plan 60 no limits');
insert into accounts.plan_features (plan_id, feature_key, value) values
  ('p60', 'configurator.cars_max', '1'), ('p60', 'studio.seats', '2'), ('p60free', 'configurator.cars_max', null);
insert into accounts.organisations (id, name, kind, status) values
  ('60000000-0000-0000-0000-00000000000a', 'SECRET over', 'client', 'active'), ('60000000-0000-0000-0000-00000000000b', 'SECRET excepted', 'client', 'active'),
  ('60000000-0000-0000-0000-00000000000c', 'SECRET ended', 'client', 'ended'), ('60000000-0000-0000-0000-00000000000d', 'SECRET house', 'internal', 'active'),
  ('60000000-0000-0000-0000-00000000000e', 'SECRET no plan', 'client', 'active'), ('60000000-0000-0000-0000-00000000000f', 'SECRET no limits', 'client', 'active');
insert into accounts.organisation_brands (org_id, brand_id) values
  ('60000000-0000-0000-0000-00000000000a', 'b60'), ('60000000-0000-0000-0000-00000000000b', 'b60x'), ('60000000-0000-0000-0000-00000000000f', 'b60y');
insert into accounts.subscriptions (org_id, plan_id, status, price) values
  ('60000000-0000-0000-0000-00000000000a', 'p60', 'active', 606060), ('60000000-0000-0000-0000-00000000000b', 'p60', 'active', null),
  ('60000000-0000-0000-0000-00000000000c', 'p60', 'ended', null), ('60000000-0000-0000-0000-00000000000d', 'p60', 'active', null),
  ('60000000-0000-0000-0000-00000000000f', 'p60free', 'active', null);
insert into accounts.overrides (org_id, feature_key, value, expires_on) values
  ('60000000-0000-0000-0000-00000000000b', 'configurator.cars_max', '5', null), ('60000000-0000-0000-0000-00000000000b', 'studio.seats', '9', date '2026-01-01');
insert into accounts.members (org_id, user_id, role, status) values
  ('60000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000060a0', 'owner', 'active'),
  ('60000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000060a1', 'owner', 'invited'),
  ('60000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000060c0', 'owner', 'removed');
insert into test_helpers.grants values
  ('60000000-0000-0000-0000-00000000000a', now() + interval '2 days'), ('60000000-0000-0000-0000-00000000000b', now() - interval '1 second'),
  ('60000000-0000-0000-0000-00000000000d', now() + interval '2 days');

create table test_helpers.calls (stmt text primary key, area text not null);
insert into test_helpers.calls values
  ('select jsonb_agg(x) from public.admin_analytics_interiors(''2026-05-01'', ''2026-05-02'', ''b60'', ''m1'') x', 'analytics'),
  ('select public.admin_analytics_live()', 'analytics'), ('select public.admin_finance_aws_budget()', 'finance'),
  ('select public.admin_client_support_access()', 'clients'), ('select jsonb_agg(x) from public.admin_client_limits() x', 'clients');
create function test_helpers.rows_now() returns text language sql as $$
  select md5(concat((select jsonb_agg(e order by e.id)::text from analytics.events e), (select jsonb_agg(s order by s.key)::text from ops.settings s),
    (select jsonb_agg(o order by o.id)::text from accounts.organisations o), (select jsonb_agg(m order by m.org_id, m.user_id)::text from accounts.members m),
    (select count(*)::text from ops.audit_log)))
$$;

-- ---- 4a. nothing kept ----
do $$
begin
  if test_helpers.ask('finance', 'select public.admin_finance_aws_budget()') is not null then raise exception 'FAIL: a budget nobody kept'; end if;
end $$;
insert into ops.settings (key, value, updated_by) values ('cost_explorer', '{"at": "2026-12-29T08:00:00.000Z", "by": "SECRET person",
  "budget": {"available": true, "name": "SECRET budget", "currency": "USD", "limit": 200, "actual": 150.5, "forecast": null, "usedPct": 75.3},
  "services": {"available": true, "currency": "USD", "from": "2026-12-01", "to": "2026-12-30", "total": 149.2, "days": [], "services": [{"name": "SECRET"}]}}', 'SECRET person');

-- ---- 6a. nothing told that shouldn't be, and nothing written ----
do $$
declare c record; txt text := ''; was text := test_helpers.rows_now();
begin
  for c in select stmt from test_helpers.calls loop txt := txt || coalesce(test_helpers.ask('superadmin', c.stmt)::text, ''); end loop;
  if txt like '%SECRET%' or txt like '%606060%' then raise exception 'CRITICAL: a session, name, note, person or price is told: %', txt; end if;
  if was is distinct from test_helpers.rows_now() then raise exception 'CRITICAL: a read changed a row'; end if;
  raise notice 'PASS: nothing told that shouldn''t be, and nothing written';
end $$;

-- ---- 1. who is refused, and bad arguments ----
do $$
declare p record; c record; s text; want text;
begin
  for c in select * from test_helpers.calls loop
    for p in select who, role from test_helpers.personas union all values ('anon', null), ('service_role', null) loop
      want := case when p.role is not null and exists (select 1 from app_auth.role_area_access a
                where a.role::text = p.role and a.area = c.area and a.access in ('r', 'rw')) then '' else '42501' end;
      perform test_helpers.be(p.who);
      s := test_helpers.state(c.stmt);
      perform test_helpers.back();
      if s <> want then raise exception 'CRITICAL: % gets "%" and not "%" from %', p.who, s, want, c.stmt; end if;
    end loop;
  end loop;
  if (select string_agg(a.role::text, ',' order by a.role::text) from app_auth.role_area_access a where a.area = 'finance' and a.access in ('r', 'rw'))
     <> 'advisor,finance,superadmin' then raise exception 'CRITICAL: Amazon''s cost is open to more than owner, finance and advisor'; end if;
  perform test_helpers.be('artist');
  if test_helpers.state('select public.admin_analytics_interiors(null, null, null, null)') <> '42501' then raise exception 'CRITICAL: arguments before the check'; end if;
  perform test_helpers.back();
  perform test_helpers.be('superadmin');
  foreach s in array array[
    $q$null, '2026-05-02', 'b60', 'm1'$q$, $q$'2026-05-02', '2026-05-01', 'b60', 'm1'$q$, $q$'2026-01-01', '2026-04-04', 'b60', 'm1'$q$,
    $q$'2026-05-01', '2026-05-02', null, null$q$, $q$'2026-05-01', '2026-05-02', 'b60', null$q$, $q$'2026-05-01', '2026-05-02', null, 'm1'$q$,
    $q$'2026-05-01', '2026-05-02', 'nobody', 'm1'$q$, $q$'2026-05-01', '2026-05-02', 'b60x', 'm2'$q$] loop
    if test_helpers.state('select public.admin_analytics_interiors(' || s || ')') <> '22023' then raise exception 'FAIL: (%) is not refused', s; end if;
  end loop;
  if test_helpers.state($q$select public.admin_analytics_interiors('2026-01-01', '2026-04-03', 'b60', 'm1')$q$) <> '' then raise exception 'FAIL: 93 days are refused'; end if;
  perform test_helpers.back();
  raise notice 'PASS: refusals, and the arguments';
end $$;

-- ---- 2. interiors ----
do $$
declare j jsonb := test_helpers.ask('marketing', (select stmt from test_helpers.calls where stmt like '%interiors%'));
begin
  if j is distinct from '[{"interior": "Tan", "opens": 2}, {"interior": "Black", "opens": 1}, {"interior": null, "opens": 1}]'::jsonb then
    raise exception 'FAIL: interiors: %', j; end if;
  raise notice 'PASS: one car''s interiors, both days whole';
end $$;

-- ---- 3. live opens ----
do $$
declare j jsonb := test_helpers.ask('read_only', 'select public.admin_analytics_live()'); mins jsonb; per_car jsonb;
begin
  select jsonb_agg(jsonb_build_array(m ->> 'model_id', (m ->> 'opens')::int) order by n) into mins from jsonb_array_elements(j -> 'minutes') with ordinality a(m, n);
  if mins is distinct from '[["m2", 1], ["m1", 2]]'::jsonb then raise exception 'FAIL: the last hour: %', j; end if;
  select jsonb_object_agg(k, n) into per_car from (select (h ->> 'brand_id') || '/' || (h ->> 'model_id') as k, sum((h ->> 'opens')::int) as n
    from jsonb_array_elements(j -> 'hours') h group by 1) x;
  if per_car is distinct from '{"b60/m1": 2, "b60/m2": 2, "b60x/m1": 1}'::jsonb then raise exception 'FAIL: the last day: %', j; end if;
  if (j ->> 'newest')::timestamptz <> now() or (j ->> 'now')::timestamptz <> now() then raise exception 'FAIL: newest: %', j; end if;
  if (j ->> 'hours_from')::timestamptz <> (select min((h ->> 'at')::timestamptz) from jsonb_array_elements(j -> 'hours') h) then raise exception 'FAIL: the first hour: %', j; end if;
  delete from analytics.events;
  j := test_helpers.ask('read_only', 'select public.admin_analytics_live()');
  if j -> 'minutes' <> '[]' or j -> 'hours' <> '[]' or j -> 'newest' <> 'null' then raise exception 'FAIL: nothing at all: %', j; end if;
  raise notice 'PASS: 60 minutes and 24 hours, and no more';
end $$;

-- ---- 4b. Amazon's budget ----
do $$
declare j jsonb;
begin
  j := test_helpers.ask('advisor', 'select public.admin_finance_aws_budget()');
  if j is distinct from '{"at": "2026-12-29T08:00:00.000Z", "budget": {"currency": "USD", "amount": 200, "spent": 150.5, "forecast": null},
       "month": {"currency": "USD", "from": "2026-12-01", "to": "2026-12-30", "total": 149.2}}'::jsonb then raise exception 'FAIL: the budget: %', j; end if;
  update ops.settings set value = '{"budget": {"available": false, "detail": "SECRET", "limit": 5}, "services": {"available": true, "total": "SECRET"}}' where key = 'cost_explorer';
  j := test_helpers.ask('superadmin', 'select public.admin_finance_aws_budget()');
  if j -> 'budget' <> 'null'::jsonb or j #> '{month,total}' <> 'null'::jsonb or j ->> 'at' is null or j::text like '%SECRET%' then
    raise exception 'FAIL: a refused budget: %', j; end if;
  update ops.settings set value = '"SECRET"' where key = 'cost_explorer';
  if test_helpers.ask('superadmin', 'select public.admin_finance_aws_budget()') is not null then raise exception 'FAIL: an answer from something else'; end if;
  raise notice 'PASS: the budget''s figures, and nothing else that is kept';
end $$;

-- ---- 5b. support access and the plan's limits ----
do $$
declare j jsonb;
begin
  j := test_helpers.ask('sales', 'select public.admin_client_support_access()');
  if j is distinct from jsonb_build_array(jsonb_build_object('org_id', '60000000-0000-0000-0000-00000000000a', 'until', now() + interval '2 days')) then
    raise exception 'FAIL: who let us in: %', j; end if;
  select jsonb_agg(jsonb_build_array(right(x ->> 'org_id', 1), x ->> 'feature_key', x -> 'used', x -> 'allowed') order by n) into j
    from jsonb_array_elements(test_helpers.ask('sales', 'select jsonb_agg(x) from public.admin_client_limits() x')) with ordinality a(x, n)
   where x ->> 'org_id' like '60000000-%';
  if j is distinct from '[["a", "configurator.cars_max", 2, 1], ["a", "studio.seats", 2, 2], ["b", "configurator.cars_max", 1, 5], ["b", "studio.seats", 0, 2]]'::jsonb then
    raise exception 'FAIL: the limits: %', j; end if;
  if (accounts.seats('60000000-0000-0000-0000-00000000000a') ->> 'used')::int <> 2 then raise exception 'FAIL: seats aren''t counted as accounts.seats counts them'; end if;
  raise notice 'PASS: support access that stands, and each limit';
end $$;

-- ---- 6b. the functions as the migration says; the tables stay closed ----
do $$
declare p record; n int := 0;
begin
  for p in select * from pg_proc where pronamespace = 'public'::regnamespace and proname in ('admin_analytics_interiors', 'admin_analytics_live',
     'admin_finance_aws_budget', 'admin_client_support_access', 'admin_client_limits') loop
    n := n + 1;
    if not p.prosecdef or p.provolatile <> 's' or pg_get_userbyid(p.proowner) <> 'postgres' or array_to_string(p.proconfig, ',') <> 'search_path=""'
       or has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('service_role', p.oid, 'EXECUTE')
       or not has_function_privilege('authenticated', p.oid, 'EXECUTE') then raise exception 'CRITICAL: % is not as the migration says', p.proname; end if;
  end loop;
  if n <> 5 then raise exception 'FAIL: % functions, not 5', n; end if;
  if exists (select 1 from app_auth.adopted_exposure()) or exists (select 1 from app_auth.browser_table_dml()) then
    raise exception 'CRITICAL: a table is open to a browser role'; end if;
  raise notice 'PASS: owner, EXECUTE and search_path as the migration says';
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
insert into test_helpers.fp select 'views', test_helpers.fingerprint();

\ir ../migrations/20261231210000_view_reads.sql

do $$
begin
  if (select v from test_helpers.fp where k = 'views') is distinct from test_helpers.fingerprint() then
    raise exception 'FAIL: another apply changed functions, grants or policies';
  end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
