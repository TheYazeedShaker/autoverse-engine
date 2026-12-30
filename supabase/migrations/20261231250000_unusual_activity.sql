-- 20261231250000_unusual_activity.sql
-- Step 2 of what the new admin can change, second part: unusual activity (A7b; ADR 0032, D7's table).
--
--   public.admin_ops_put_away_problems   what somebody put away and is still open                      system r
--   public.admin_solve_problem           closes one by hand                                            overview w
--   public.admin_put_away_problems       takes the ones named off everybody's list, still open         overview w
--   public.admin_bring_back_problems     puts the ones named back on it                                overview w
--
-- WHO. As in the current admin: whoever may change the Overview, which today is the owner alone. Operations and
-- tech keep reading the list. Each checks app_auth.require_staff first (every refusal 42501), then its
-- arguments (22023), then the row (PT404).
--
-- SOLVED AND PUT AWAY ARE DIFFERENT. Solved closes the row; if its cause is still there, the configurator
-- server's check opens a new one within the quarter of an hour. Put away leaves it open, so that check still
-- closes it when the figures are normal again; a new one is a new row that nobody put away. Solved can't be
-- taken back: ops.anomalies allows one open row for each kind and car, and a newer one may be there.
--
-- The three writes take rows by number, never "all", so one that arrives meanwhile is left alone, and doing
-- one twice changes and records nothing. Each leaves one row of ops.audit_log.
--
-- THE CONFIGURATOR SERVER keeps writing both tables as before: no table, column, trigger, policy or grant is
-- changed. Safe to run twice (supabase/tests/0065). To take it back: drop the four functions.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('una.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('una.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. What was put away. Newest first, at most 200. The current admin stores who as an email address, so it is
--    given only to a role that reads the staff area.
-- =================================================================================================
create or replace function public.admin_ops_put_away_problems()
returns table (id bigint, at timestamptz, kind text, brand_id text, model_id text, put_away_at timestamptz, put_away_by text)
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_names boolean;
begin
  perform 1 from app_auth.require_staff('system', 'r');
  v_names := coalesce(app_auth.can_read('staff'), false);
  return query
    select a.id, a.at, a.kind, a.brand_id, a.model_id, d.dismissed_at, case when v_names then d.dismissed_by end
      from ops.anomalies a
      join ops.anomaly_dismissals d on d.anomaly_id = a.id
     where a.resolved_at is null
     order by a.at desc, a.id desc
     limit 200;
end $fn$;

comment on function public.admin_ops_put_away_problems() is
  'A7b: unusual activity that is still open and that somebody put away, for staff who read the system area at aal2. Who did only for a role that reads the staff area.';

-- =================================================================================================
-- 2. The three writes.
-- =================================================================================================
-- resolvedBy and resolvedByHand are the configurator server's own words for a row closed by hand.
create or replace function public.admin_solve_problem(p_id bigint, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_row ops.anomalies%rowtype;
begin
  perform 1 from app_auth.require_staff('overview', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_id is null then
    raise exception 'id is required' using errcode = '22023';
  end if;
  select a.* into v_row from ops.anomalies a where a.id = p_id for update;
  if not found then
    raise exception 'no such problem' using errcode = 'PT404';
  end if;
  if v_row.resolved_at is null then
    update ops.anomalies a
       set resolved_at = pg_catalog.now(),
           detail = case when pg_catalog.jsonb_typeof(a.detail) = 'object' then a.detail else '{}'::jsonb end
                    || pg_catalog.jsonb_build_object('resolvedByHand', true,
                         'resolvedBy', coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff'))
     where a.id = p_id;
    insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, before, after, trace_id, area)
    values (auth.uid()::text, 'problem.solved', pg_catalog.concat_ws(' ', v_row.kind, pg_catalog.concat_ws('/', v_row.brand_id, v_row.model_id)),
            auth.uid(), 'ops.anomalies', p_id::text, '{"solved":false}', '{"solved":true}',
            nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'system');
  end if;
  return pg_catalog.jsonb_build_object('id', p_id, 'changed', v_row.resolved_at is null);
end $fn$;

comment on function public.admin_solve_problem(bigint, text) is
  'A7b: closes one piece of unusual activity by hand and records who did, for staff who may change the overview area (the owner) at aal2.';

create or replace function public.admin_put_away_problems(p_ids bigint[], p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_done bigint[];
  v_n    integer;
begin
  perform 1 from app_auth.require_staff('overview', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if coalesce(pg_catalog.cardinality(p_ids), 0) not between 1 and 200 or pg_catalog.array_position(p_ids, null) is not null then
    raise exception 'ids must be 1 to 200 problem ids' using errcode = '22023';
  end if;
  with put as (
    insert into ops.anomaly_dismissals as d (anomaly_id, dismissed_by)
    select a.id, coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff')
      from ops.anomalies a where a.id = any (p_ids) and a.resolved_at is null
    on conflict (anomaly_id) do nothing
    returning d.anomaly_id)
  select pg_catalog.array_agg(p.anomaly_id order by p.anomaly_id) into v_done from put p;
  v_n := coalesce(pg_catalog.cardinality(v_done), 0);
  if v_n > 0 then
    insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, before, after, trace_id, area)
    values (auth.uid()::text, 'problems.put_away', v_n || case v_n when 1 then ' problem' else ' problems' end, auth.uid(), 'ops.anomalies',
            case v_n when 1 then v_done[1]::text end, '{"put_away":false}', pg_catalog.jsonb_build_object('put_away', true, 'ids', v_done),
            nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'system');
  end if;
  return pg_catalog.jsonb_build_object('put_away', v_n);
end $fn$;

comment on function public.admin_put_away_problems(bigint[], text) is
  'A7b: takes the open unusual activity named off everybody''s list and records who did, for staff who may change the overview area (the owner) at aal2.';

create or replace function public.admin_bring_back_problems(p_ids bigint[], p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_done bigint[];
  v_n    integer;
begin
  perform 1 from app_auth.require_staff('overview', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if coalesce(pg_catalog.cardinality(p_ids), 0) not between 1 and 200 or pg_catalog.array_position(p_ids, null) is not null then
    raise exception 'ids must be 1 to 200 problem ids' using errcode = '22023';
  end if;
  with back as (delete from ops.anomaly_dismissals d where d.anomaly_id = any (p_ids) returning d.anomaly_id)
  select pg_catalog.array_agg(b.anomaly_id order by b.anomaly_id) into v_done from back b;
  v_n := coalesce(pg_catalog.cardinality(v_done), 0);
  if v_n > 0 then
    insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, before, after, trace_id, area)
    values (auth.uid()::text, 'problems.brought_back', v_n || case v_n when 1 then ' problem' else ' problems' end, auth.uid(), 'ops.anomalies',
            case v_n when 1 then v_done[1]::text end, '{"put_away":true}', pg_catalog.jsonb_build_object('put_away', false, 'ids', v_done),
            nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'system');
  end if;
  return pg_catalog.jsonb_build_object('brought_back', v_n);
end $fn$;

comment on function public.admin_bring_back_problems(bigint[], text) is
  'A7b: puts unusual activity somebody put away back on the list and records who did, for staff who may change the overview area (the owner) at aal2.';

-- =================================================================================================
-- 3. Owners and EXECUTE, by name: authenticated only.
-- =================================================================================================
alter function public.admin_ops_put_away_problems()              owner to postgres;
alter function public.admin_solve_problem(bigint, text)          owner to postgres;
alter function public.admin_put_away_problems(bigint[], text)    owner to postgres;
alter function public.admin_bring_back_problems(bigint[], text)  owner to postgres;

revoke execute on function public.admin_ops_put_away_problems()              from public, anon, service_role;
revoke execute on function public.admin_solve_problem(bigint, text)          from public, anon, service_role;
revoke execute on function public.admin_put_away_problems(bigint[], text)    from public, anon, service_role;
revoke execute on function public.admin_bring_back_problems(bigint[], text)  from public, anon, service_role;
grant  execute on function public.admin_ops_put_away_problems()              to authenticated;
grant  execute on function public.admin_solve_problem(bigint, text)          to authenticated;
grant  execute on function public.admin_put_away_problems(bigint[], text)    to authenticated;
grant  execute on function public.admin_bring_back_problems(bigint[], text)  to authenticated;

-- =================================================================================================
-- 4. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad    text := '';
  v_bypass boolean;
  t        record;
  f        record;
begin
  -- 4a. postgres reaches the tables past row-level security, so no row is silently missing.
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  for t in
    select c.oid, w.rel, c.relowner, c.relrowsecurity, c.relforcerowsecurity, w.priv
      from (values ('ops.anomalies', 'SELECT'), ('ops.anomalies', 'UPDATE'), ('ops.anomaly_dismissals', 'SELECT'),
                   ('ops.anomaly_dismissals', 'INSERT'), ('ops.anomaly_dismissals', 'DELETE'), ('ops.audit_log', 'INSERT')) w(rel, priv)
      join pg_catalog.pg_class c on c.oid = w.rel::pg_catalog.regclass
  loop
    if not pg_catalog.has_table_privilege('postgres', t.oid, t.priv) then
      v_bad := v_bad || 'postgres lacks ' || t.priv || ' on ' || t.rel || '; ';
    end if;
    if t.relrowsecurity and not v_bypass and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.rel || ' would hide rows from postgres; ';
    end if;
  end loop;
  -- 4b. A change sets nothing else off.
  select v_bad || coalesce(string_agg(g.tgrelid::pg_catalog.regclass || ' has the trigger ' || g.tgname || '; ', ''), '') into v_bad
    from pg_catalog.pg_trigger g
   where g.tgrelid in ('ops.anomalies'::pg_catalog.regclass, 'ops.anomaly_dismissals'::pg_catalog.regclass) and not g.tgisinternal;
  -- 4c. Who may run the four, whose they are, and their search_path.
  for f in
    select p.oid, p.oid::pg_catalog.regprocedure::text as sig, p.prosecdef, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from pg_catalog.pg_proc p
     where p.oid in ('public.admin_ops_put_away_problems()'::pg_catalog.regprocedure,
                     'public.admin_solve_problem(bigint,text)'::pg_catalog.regprocedure,
                     'public.admin_put_away_problems(bigint[],text)'::pg_catalog.regprocedure,
                     'public.admin_bring_back_problems(bigint[],text)'::pg_catalog.regprocedure)
  loop
    if f.owner <> 'postgres' or not f.prosecdef or f.config <> 'search_path=""'
       or pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE')
       or not pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') then
      v_bad := v_bad || f.sig || ' has another owner, search_path or EXECUTE; ';
    end if;
  end loop;
  -- 4d. DB-1's assert still holds.
  select v_bad || coalesce(string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; '), '')
    into v_bad from app_auth.adopted_exposure();
  if v_bad <> '' then
    raise exception 'unusual activity: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 5. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('una.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('una.lock_timeout'), false);
