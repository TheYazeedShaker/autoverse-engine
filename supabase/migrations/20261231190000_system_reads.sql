-- 20261231190000_system_reads.sql
-- What the System page needs and no public function gives yet (A7b; ADR 0032 and D7's table). Read only and
-- additive only: four functions the admin calls as the signed-in person, all for the area system.
--
--   public.admin_ops_open_problems     what the current admin calls unusual activity, still open now
--   public.admin_ops_uptime_daily      each configurator's picture checks, day by day
--   public.admin_ops_alert_settings    who gets alert emails, about what, and whether they are paused
--   public.admin_ngen_sign_ins         who signs in to N-Gen and from where, and what waits for an answer
--
-- EMAIL ADDRESSES ONLY FOR A ROLE THAT READS THE STAFF AREA. For the others an address, and the city a
-- person signed in from, is null, and `emails` in the answer is false. Names of clients only for a role that
-- reads the clients area; without it (tech) the id stays, and `names` is false. Never in an answer, for
-- anyone: a key, a setting's stored value as it is, a note, who changed what, or a source's hash.
--
-- NOT KNOWN HERE. The configurator server also sends alerts to an address kept in its own settings, and says
-- itself whether email is set up; the database has neither. N-Gen's two tables come from N-Gen's own setup
-- file (its section 9), so where they don't exist (a local or preview database) its answer is null, not empty.
--
-- No table, column, policy, trigger, row or existing function is created, changed or dropped, and no table is
-- granted. Safe to run twice (supabase/tests/0058).
-- To take it back: drop function public.admin_ops_open_problems(), public.admin_ops_uptime_daily(integer),
-- public.admin_ops_alert_settings(), public.admin_ngen_sign_ins(integer).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('syr.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('syr.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The reads.
-- =================================================================================================
-- Open and not put away by anybody, newest first, at most 200. `problems` is the server itself, with no car.
create or replace function public.admin_ops_open_problems()
returns table (id bigint, at timestamptz, kind text, brand_id text, model_id text)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('system', 'r');
  return query
    select a.id, a.at, a.kind, a.brand_id, a.model_id
      from ops.anomalies a
     where a.resolved_at is null
       and not exists (select 1 from ops.anomaly_dismissals d where d.anomaly_id = a.id)
     order by a.at desc, a.id desc
     limit 200;
end $fn$;

comment on function public.admin_ops_open_problems() is
  'A7b: unusual activity that is still open and that nobody put away, for staff who read the system area at aal2.';

-- The last p_days Cairo days, today included, 1 to 31: one row a car, its days oldest first in
-- days as {day, checks, ok}. A day with no check isn't there. One row a car keeps the answer under PostgREST's cap.
create or replace function public.admin_ops_uptime_daily(p_days integer default 14)
returns table (brand_id text, model_id text, days jsonb)
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_today date := (pg_catalog.now() at time zone 'Africa/Cairo')::date;
begin
  perform 1 from app_auth.require_staff('system', 'r');
  if p_days is null or p_days not between 1 and 31 then
    raise exception 'days must be 1 to 31' using errcode = '22023';
  end if;
  return query
    select d.brand_id, d.model_id,
           pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('day', d.day, 'checks', d.checks, 'ok', d.ok) order by d.day)
      from (select h.brand_id, h.model_id, (h.at at time zone 'Africa/Cairo')::date as day,
                   pg_catalog.count(*) as checks, pg_catalog.count(*) filter (where h.ok) as ok
              from ops.health_checks h
             where h.at >= ((v_today - p_days + 1)::timestamp at time zone 'Africa/Cairo')
               and h.at <  ((v_today + 1)::timestamp at time zone 'Africa/Cairo')
               and h.brand_id is not null and h.model_id is not null
             group by 1, 2, 3) d
     group by d.brand_id, d.model_id
     order by d.brand_id, d.model_id;
end $fn$;

comment on function public.admin_ops_uptime_daily(integer) is
  'A7b: each configurator''s picture checks by Cairo day, for staff who read the system area at aal2.';

-- {emails, paused, until, kinds, recipients}. The configurator server's own rules (its backend/alertSettings.js):
-- a pause whose day has passed (UTC) is over; an address on the list goes by its own switch; one that is only
-- in the older setting still gets everything. kinds has only the switches somebody has set: the rest are on.
create or replace function public.admin_ops_alert_settings()
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_emails  boolean;
  v_setting jsonb;
  v_pause   record;
  v_paused  boolean;
begin
  perform 1 from app_auth.require_staff('system', 'r');
  v_emails := coalesce(app_auth.can_read('staff'), false);
  select s.value into v_setting from ops.settings s where s.key = 'alerts';
  select p.paused, p.until into v_pause from ops.alert_email_pause p;
  v_paused := coalesce(v_pause.paused, false)
              and coalesce(v_pause.until >= (pg_catalog.now() at time zone 'UTC')::date, true);
  return pg_catalog.jsonb_build_object(
    'emails', v_emails,
    'paused', v_paused,
    'until', case when v_paused then v_pause.until end,
    'kinds', coalesce((
      select pg_catalog.jsonb_object_agg(k.key, k.value)
        from pg_catalog.jsonb_each(case when pg_catalog.jsonb_typeof(v_setting -> 'kinds') = 'object'
                                        then v_setting -> 'kinds' else '{}'::jsonb end) k
       where pg_catalog.jsonb_typeof(k.value) = 'boolean'), '{}'::jsonb),
    'recipients', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'address', case when v_emails then r.address end,
               'on', r.enabled, 'kinds', r.kinds, 'left', r.unsubscribed_at is not null) order by r.enabled desc, r.address)
        from (select a.address, a.enabled, a.kinds, a.unsubscribed_at from ops.alert_recipients a
              union all
              select distinct pg_catalog.lower(pg_catalog.btrim(o.address)), true, null::jsonb, null::timestamptz
                from pg_catalog.jsonb_array_elements_text(
                       case when pg_catalog.jsonb_typeof(v_setting -> 'recipients') = 'array'
                            then v_setting -> 'recipients' else '[]'::jsonb end) o(address)
               where o.address ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
                 and not exists (select 1 from ops.alert_recipients a
                                  where a.address = pg_catalog.lower(pg_catalog.btrim(o.address)))) r), '[]'::jsonb));
end $fn$;

comment on function public.admin_ops_alert_settings() is
  'A7b: who gets alert emails, about what, and whether they are paused, for staff who read the system area at aal2. Addresses only for a role that reads the staff area.';

-- Production only: N-Gen's test site writes to the same table. Null where N-Gen's tables don't exist.
--   counts     the last p_days times 24 hours (1 to 90), by kind
--   questions  every flagged sign-in nobody has answered, whatever the period: one for each reason, person
--              and country, with how many there were and the newest one's facts; newest first, at most 100
--   sign_ins   the period's newest 200
--   clients    each client that hasn't ended, with the countries it is expected to sign in from
create or replace function public.admin_ngen_sign_ins(p_days integer default 7)
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_emails boolean;
  v_names  boolean;
  v_since  timestamptz := pg_catalog.now() - pg_catalog.make_interval(days => p_days);
begin
  perform 1 from app_auth.require_staff('system', 'r');
  if p_days is null or p_days not between 1 and 90 then
    raise exception 'days must be 1 to 90' using errcode = '22023';
  end if;
  if pg_catalog.to_regclass('accounts.studio_sign_ins') is null
     or pg_catalog.to_regclass('accounts.studio_sign_in_countries') is null then
    return null;
  end if;
  v_emails := coalesce(app_auth.can_read('staff'), false);
  v_names  := coalesce(app_auth.can_read('clients'), false);
  return pg_catalog.jsonb_build_object(
    'days', p_days, 'emails', v_emails, 'names', v_names,
    'counts', (
      select pg_catalog.jsonb_build_object(
               'signed_in', pg_catalog.count(*) filter (where s.kind = 'signed_in'),
               'seen',      pg_catalog.count(*) filter (where s.kind = 'seen'),
               'refused',   pg_catalog.count(*) filter (where s.kind = 'refused'),
               'no_access', pg_catalog.count(*) filter (where s.kind = 'no_access'))
        from accounts.studio_sign_ins s where s.environment = 'production' and s.at >= v_since),
    'questions', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'at', q.at, 'flag', q.flag, 'times', q.times, 'email', case when v_emails then q.email end,
               'known', q.user_id is not null, 'staff', q.staff, 'org_id', q.org_id,
               'org', case when v_names then o.name end, 'country', q.country,
               'city', case when v_emails then q.city end, 'device', q.device,
               'expected', coalesce(pg_catalog.to_jsonb(c.countries), '[]'::jsonb)) order by q.at desc, q.id desc)
        from (select * from (
                select s.*, pg_catalog.count(*) over same as times,
                       pg_catalog.row_number() over (partition by s.flag, s.email, s.country order by s.at desc, s.id desc) as place
                  from accounts.studio_sign_ins s
                 where s.environment = 'production' and s.flag is not null and s.review is null
                window same as (partition by s.flag, s.email, s.country)) x
               where x.place = 1 order by x.at desc, x.id desc limit 100) q
        left join accounts.organisations o on o.id = q.org_id
        left join accounts.studio_sign_in_countries c on c.org_id = q.org_id), '[]'::jsonb),
    'sign_ins', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'at', s.at, 'kind', s.kind, 'method', s.method, 'email', case when v_emails then s.email end,
               'known', s.user_id is not null, 'staff', s.staff, 'org_id', s.org_id,
               'org', case when v_names then o.name end, 'country', s.country,
               'city', case when v_emails then s.city end, 'device', s.device,
               'flag', s.flag, 'review', s.review) order by s.at desc, s.id desc)
        from (select * from accounts.studio_sign_ins n
               where n.environment = 'production' and n.at >= v_since
               order by n.at desc, n.id desc limit 200) s
        left join accounts.organisations o on o.id = s.org_id), '[]'::jsonb),
    'clients', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'id', o.id, 'name', case when v_names then o.name end,
               'countries', coalesce(pg_catalog.to_jsonb(c.countries), '[]'::jsonb)) order by case when v_names then o.name end, o.id)
        from accounts.organisations o
        left join accounts.studio_sign_in_countries c on c.org_id = o.id
       where o.kind = 'client' and o.status <> 'ended'), '[]'::jsonb));
end $fn$;

comment on function public.admin_ngen_sign_ins(integer) is
  'A7b: N-Gen''s sign-ins, what waits for an answer, and each client''s expected countries, for staff who read the system area at aal2. Addresses and cities only for a role that reads staff, client names only for one that reads clients. Null where N-Gen''s tables don''t exist.';

-- =================================================================================================
-- 2. Owners and EXECUTE, by name: authenticated only.
-- =================================================================================================
alter function public.admin_ops_open_problems()        owner to postgres;
alter function public.admin_ops_uptime_daily(integer)  owner to postgres;
alter function public.admin_ops_alert_settings()       owner to postgres;
alter function public.admin_ngen_sign_ins(integer)     owner to postgres;

revoke execute on function public.admin_ops_open_problems()        from public, anon, service_role;
revoke execute on function public.admin_ops_uptime_daily(integer)  from public, anon, service_role;
revoke execute on function public.admin_ops_alert_settings()       from public, anon, service_role;
revoke execute on function public.admin_ngen_sign_ins(integer)     from public, anon, service_role;
grant  execute on function public.admin_ops_open_problems()        to authenticated;
grant  execute on function public.admin_ops_uptime_daily(integer)  to authenticated;
grant  execute on function public.admin_ops_alert_settings()       to authenticated;
grant  execute on function public.admin_ngen_sign_ins(integer)     to authenticated;

-- =================================================================================================
-- 3. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  t record;
  f record;
  v_bypass boolean;
  v_seen integer := 0;
  v_bad text := '';
begin
  -- 3a. postgres reads every table past row-level security, so no row is silently missing. N-Gen's two may not exist.
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  for t in
    select n as name, c.oid, c.relowner, c.relrowsecurity, c.relforcerowsecurity
      from pg_catalog.unnest(array['ops.anomalies', 'ops.anomaly_dismissals', 'ops.health_checks', 'ops.settings', 'ops.alert_recipients',
             'ops.alert_email_pause', 'accounts.organisations', 'accounts.studio_sign_ins', 'accounts.studio_sign_in_countries']) n
      left join pg_catalog.pg_class c on c.oid = pg_catalog.to_regclass(n)
  loop
    if t.oid is null then
      if t.name not like 'accounts.studio%' then v_bad := v_bad || t.name || ' is missing; '; end if;
    elsif not t.relrowsecurity then
      v_bad := v_bad || 'row-level security is off on ' || t.name || '; ';
    elsif not v_bypass and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.name || ' would hide rows from postgres; ';
    end if;
  end loop;
  -- 3b. Who may run them, whose they are, their search_path, and that they only read.
  for f in
    select p.oid, p.proname, p.prosecdef, pg_catalog.pg_get_userbyid(p.proowner) as owner, p.provolatile,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from pg_catalog.pg_proc p
     where p.oid in ('public.admin_ops_open_problems()'::pg_catalog.regprocedure, 'public.admin_ops_uptime_daily(integer)'::pg_catalog.regprocedure,
                     'public.admin_ops_alert_settings()'::pg_catalog.regprocedure, 'public.admin_ngen_sign_ins(integer)'::pg_catalog.regprocedure)
  loop
    v_seen := v_seen + 1;
    if pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE') or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE')
       or not pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') then
      v_bad := v_bad || 'the wrong roles can execute ' || f.proname || '; ';
    end if;
    if f.owner <> 'postgres' or f.config <> 'search_path=""' or f.provolatile <> 's' or not f.prosecdef then
      v_bad := v_bad || f.proname || ' is owned by ' || f.owner || ', ' || f.provolatile || ', with ' || f.config || '; ';
    end if;
  end loop;
  if v_seen <> 4 then
    v_bad := v_bad || v_seen || ' of 4 functions; ';
  end if;
  -- 3c. The adopted tables are still closed, and no browser role may write a table.
  if exists (select 1 from app_auth.adopted_exposure()) then
    v_bad := v_bad || 'the adopted schemas are exposed; ';
  end if;
  if exists (select 1 from app_auth.browser_table_dml()) then
    v_bad := v_bad || 'a browser role can write a table; ';
  end if;
  if v_bad <> '' then
    raise exception 'system reads: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 4. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('syr.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('syr.lock_timeout'), false);
