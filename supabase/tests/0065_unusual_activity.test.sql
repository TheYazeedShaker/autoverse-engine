-- 0065_unusual_activity.test.sql
-- Migration 20261231250000_unusual_activity.sql (unusual activity: solved, put away, brought back).
-- Proves:
--   1. each of the four answers or refuses (42501) the ten roles, aal1, a switched-off profile, no profile, a
--      brand user, anon and the service role: owner, operations and tech read, only the owner changes;
--   2. only the open ones named are put away, they stay open, and whoever did it first stays; they come back;
--   3. one is solved once, with who, and a new one for the same car is on the list again;
--   4. each change leaves one audit row, and doing it twice none;
--   5. bad arguments (22023) and a missing row (PT404), after the access check; another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;

create table test_helpers.personas (who text primary key, uid uuid, role text, aal text, active boolean);
insert into test_helpers.personas
select r, ('00000000-0000-0000-0000-0000000065b' || (n - 1))::uuid, r, 'aal2', true
  from unnest(array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only']) with ordinality x(r, n);
insert into test_helpers.personas values
  ('owner, one step', '00000000-0000-0000-0000-0000000065b0', null, 'aal1', true),
  ('owner, switched off', '00000000-0000-0000-0000-0000000065c0', 'superadmin', 'aal2', false),
  ('no profile', '00000000-0000-0000-0000-0000000065c1', null, 'aal2', true),
  ('brand user', '00000000-0000-0000-0000-0000000065c2', null, 'aal2', true);
insert into auth.users (id) select distinct uid from test_helpers.personas;
insert into public.brands (id, slug, name, status) values ('00000000-0000-0000-0000-0000000065f1', 'brand-65', 'Brand 65', 'draft');
insert into public.profiles (id, platform_role, active, display_name)
select uid, role::public.platform_role, active, 'Staff ' || who from test_helpers.personas where role is not null;
insert into public.profiles (id, brand_id, brand_role, active) values
  ('00000000-0000-0000-0000-0000000065c2', '00000000-0000-0000-0000-0000000065f1', 'brand_admin', true);

delete from ops.anomalies;
insert into ops.anomalies (id, at, kind, brand_id, model_id, detail, resolved_at) overriding system value values
  (651, now() - interval '1 hour', 'silent', 'brand-65', 'model-65', '{"sentence":"Quiet 65"}', null),
  (652, now() - interval '2 hours', 'problems', null, null, null, null),
  (653, now() - interval '3 hours', 'drop', 'brand-65', 'model-65', '{}', now() - interval '1 hour'),
  (654, now() - interval '4 hours', 'spike', 'brand-65', 'model-65', '{}', null);
-- As the current admin puts one away: by address.
insert into ops.anomaly_dismissals (anomaly_id, dismissed_by) values (654, 'someone@client-65.test');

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

-- ---- 1. who may call ----
do $$
declare c record; p record; v jsonb; want boolean; n int := 0;
begin
  for c in select * from (values
    ('r', '(select jsonb_build_object(''n'', count(*)) from public.admin_ops_put_away_problems())'),
    ('w', 'public.admin_solve_problem(653)'), ('w', 'public.admin_put_away_problems(array[653])'), ('w', 'public.admin_bring_back_problems(array[653])')) x(act, call) loop
    for p in select who, case when active and aal = 'aal2' then role end as role from test_helpers.personas
             union all values ('anon', null), ('service_role', null) loop
      want := coalesce(p.role = any (case c.act when 'w' then array['superadmin'] else array['superadmin', 'ops', 'tech'] end), false);
      v := test_helpers.call(p.who, c.call);
      if want and jsonb_typeof(v) <> 'object' then raise exception 'FAIL: % refused % (%)', c.call, p.who, v; end if;
      if not want and test_helpers.is_not(v, '42501') then raise exception 'CRITICAL: % let % in (%)', c.call, p.who, v; end if;
      n := n + 1;
    end loop;
  end loop;
  if exists (select 1 from ops.audit_log where entity_type = 'ops.anomalies') then raise exception 'FAIL: a call that changed nothing was recorded'; end if;
  raise notice 'PASS: % callers allowed or refused; only the owner may change', n;
end $$;

-- ---- 2. put away and brought back ----
do $$
declare v jsonb; a record; n bigint;
begin
  v := test_helpers.call('superadmin', 'public.admin_put_away_problems(array[651, 652, 653, 654, 659], ''trace-65-away'')');
  if v <> '{"put_away":2}' then raise exception 'FAIL: put away %', v; end if;
  if (select string_agg(anomaly_id::text, ',' order by anomaly_id) from ops.anomaly_dismissals) <> '651,652,654' then raise exception 'CRITICAL: a solved or unknown one was put away'; end if;
  if (select dismissed_by from ops.anomaly_dismissals where anomaly_id = 654) <> 'someone@client-65.test' then raise exception 'CRITICAL: whoever put it away first was overwritten'; end if;
  if (select dismissed_by from ops.anomaly_dismissals where anomaly_id = 651) <> 'Staff superadmin' then raise exception 'FAIL: who put it away'; end if;
  if exists (select 1 from ops.anomalies where id in (651, 652, 654) and resolved_at is not null) then raise exception 'CRITICAL: putting away closed one'; end if;
  select * into a from ops.audit_log where trace_id = 'trace-65-away';
  if a.actor_id is distinct from '00000000-0000-0000-0000-0000000065b0' or a.action is distinct from 'problems.put_away' or a.target <> '2 problems' or a.area <> 'system'
     or a.entity_id is not null or a.before <> '{"put_away":false}' or a.after <> '{"put_away":true,"ids":[651,652]}' then raise exception 'CRITICAL: its audit row: %', a; end if;

  v := test_helpers.call('superadmin', '(select jsonb_agg(x) from public.admin_ops_put_away_problems() x)');
  if (select string_agg(x ->> 'id', ',') from jsonb_array_elements(v) x) <> '651,652,654' or v -> 2 ->> 'put_away_by' <> 'someone@client-65.test' then raise exception 'FAIL: the list: %', v; end if;
  v := test_helpers.call('ops', '(select jsonb_agg(x) from public.admin_ops_put_away_problems() x)');
  if jsonb_array_length(v) <> 3 or v::text ~ 'client-65|Staff' then raise exception 'CRITICAL: operations see who: %', v; end if;

  v := test_helpers.call('superadmin', 'public.admin_bring_back_problems(array[654, 653], ''trace-65-back'')');
  if v <> '{"brought_back":1}' or (select string_agg(anomaly_id::text, ',' order by anomaly_id) from ops.anomaly_dismissals) <> '651,652' then raise exception 'FAIL: brought back %', v; end if;
  select * into a from ops.audit_log where trace_id = 'trace-65-back';
  if a.action is distinct from 'problems.brought_back' or a.target <> '1 problem' or a.entity_id <> '654' or a.after <> '{"put_away":false,"ids":[654]}' then raise exception 'CRITICAL: its audit row: %', a; end if;
  select count(*) into n from ops.audit_log;
  if test_helpers.call('superadmin', 'public.admin_bring_back_problems(array[654])') <> '{"brought_back":0}'
     or test_helpers.call('superadmin', 'public.admin_put_away_problems(array[651])') <> '{"put_away":0}'
     or (select count(*) from ops.audit_log) <> n then raise exception 'FAIL: doing it twice changed or recorded something'; end if;
  raise notice 'PASS: put away and brought back: only the open ones named, once, recorded, and still open';
end $$;

-- ---- 3. solved ----
do $$
declare v jsonb; a record; t timestamptz; r record;
begin
  select resolved_at into t from ops.anomalies where id = 653;
  v := test_helpers.call('superadmin', 'public.admin_solve_problem(651, ''trace-65-solved'')');
  select * into r from ops.anomalies where id = 651;
  if v <> '{"id":651,"changed":true}' or r.resolved_at is null or r.detail <> '{"sentence":"Quiet 65","resolvedBy":"Staff superadmin","resolvedByHand":true}' then raise exception 'FAIL: solved: % %', v, r; end if;
  select * into a from ops.audit_log where trace_id = 'trace-65-solved';
  if a.actor_id is distinct from '00000000-0000-0000-0000-0000000065b0' or a.action is distinct from 'problem.solved' or a.target <> 'silent brand-65/model-65' or a.area <> 'system'
     or a.entity_type <> 'ops.anomalies' or a.entity_id <> '651' or a.before <> '{"solved":false}' or a.after <> '{"solved":true}' then raise exception 'CRITICAL: its audit row: %', a; end if;
  if test_helpers.call('superadmin', 'public.admin_solve_problem(652)') ->> 'changed' is distinct from 'true' or (select detail ->> 'resolvedByHand' from ops.anomalies where id = 652) <> 'true' then
    raise exception 'FAIL: one with no detail'; end if;
  if test_helpers.call('superadmin', 'public.admin_solve_problem(653)') ->> 'changed' is distinct from 'false' or (select resolved_at from ops.anomalies where id = 653) <> t then raise exception 'CRITICAL: solved again'; end if;
  if (select count(*) from ops.audit_log where action = 'problem.solved') <> 2 then raise exception 'FAIL: the rows recorded'; end if;
  if (select count(*) from ops.anomalies where resolved_at is null) <> 1 then raise exception 'CRITICAL: another was closed'; end if;
  -- The server's check can open a new one for the same car, and nobody put that away.
  execute 'set local role service_role';
  insert into ops.anomalies (kind, brand_id, model_id) values ('silent', 'brand-65', 'model-65');
  execute 'reset role';
  if exists (select 1 from ops.anomalies x join ops.anomaly_dismissals d on d.anomaly_id = x.id where x.resolved_at is null and x.kind = 'silent') then raise exception 'FAIL: the new one is put away'; end if;
  raise notice 'PASS: one is solved once, by whom is kept, and it can come back as a new one';
end $$;

-- ---- 4. arguments, after access ----
do $$
declare s text;
begin
  foreach s in array array['admin_solve_problem(null)', 'admin_put_away_problems(null)', 'admin_put_away_problems(''{}'')', 'admin_put_away_problems(array[651, null])', 'admin_put_away_problems(array(select generate_series(1, 201)::bigint))',
    'admin_bring_back_problems(null)', 'admin_bring_back_problems(''{}'')', 'admin_bring_back_problems(array[651, null])', 'admin_bring_back_problems(array(select generate_series(1, 201)::bigint))'] loop
    if test_helpers.is_not(test_helpers.call('superadmin', 'public.' || s), '22023') then raise exception 'FAIL: % isn''t refused as a bad argument', s; end if;
    if test_helpers.is_not(test_helpers.call('ops', 'public.' || s), '42501') then raise exception 'CRITICAL: a refused caller''s arguments were looked at first: %', s; end if;
  end loop;
  if test_helpers.is_not(test_helpers.call('superadmin', 'public.admin_solve_problem(999999)'), 'PT404') then raise exception 'FAIL: a missing one'; end if;
  raise notice 'PASS: bad arguments and a missing row refused, access first';
end $$;

-- ---- 5. another apply ----
create view test_helpers.now_is as
  select p.oid::regprocedure::text as k, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') || p.proowner as v
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace) and p.prokind = 'f'
  union all
  select 'rows', (select count(*) from ops.audit_log) || ' ' || (select count(*) from ops.anomaly_dismissals);
create table test_helpers.was as select * from test_helpers.now_is;

\ir ../migrations/20261231250000_unusual_activity.sql

do $$
begin
  if exists (select * from test_helpers.was except select * from test_helpers.now_is) or exists (select * from test_helpers.now_is except select * from test_helpers.was) then
    raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
