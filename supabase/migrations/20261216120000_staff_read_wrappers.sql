-- 20261216120000_staff_read_wrappers.sql
-- A5 (DB-3): role-checked read wrappers over the analytics and ops RPCs. docs/merge-map/order.md
-- (A5; consumed by A6 Overview, A19b Analytics and monitoring, A17a the report), decisions D7 (the
-- role x area table and its rules), D8 and D24 (the admin reads rollups through role-checked
-- functions), ADR 0032 (aal2, areas). Builds on A4a's app_auth.require_staff without changing it.
--
-- Today the six read functions DB-1 adopted are callable only by their owner: DB-1 revoked EXECUTE
-- from PUBLIC, anon and authenticated, and the four schemas stay unexposed. This adds one public
-- wrapper per function, which the admin calls as the signed-in person at /rest/v1/rpc/<name>:
--
--   wrapper                                      wraps                          area
--   public.admin_analytics_brand_daily           analytics.brand_daily          analytics
--   public.admin_analytics_period_totals         analytics.period_totals        analytics
--   public.admin_analytics_hourly_opens          analytics.hourly_opens         analytics
--   public.admin_analytics_weekday_hour_opens    analytics.weekday_hour_opens   analytics
--   public.admin_ops_uptime                      ops.uptime_between             system
--   public.admin_ops_failing_streaks             ops.failing_streaks            system
--
-- Areas (D7's table): the analytics area is "Overview's insight cards and analytics", so the
-- Overview's KPI cards read through it too (owner, ops, sales, finance, tech, advisor, marketing,
-- viewer; not artist or hr). The system area is "Settings, alerts, monitoring" (owner, ops, tech).
-- None of the six returns an amount, a name, an email or a phone: counts, seconds, percentages,
-- brand and model ids, and per-period maps of colours, trims, devices, embedding sites, countries
-- and cities (aggregates, as DB-1 stores them). So no app_auth.can_see_money() test is needed.
--
-- Each wrapper, in this order: app_auth.require_staff(area, 'r') (aal2, an active staff profile,
-- a role whose area allows reading; every refusal 42501); then its arguments, each refused with
-- 22023 (HTTP 400); then the wrapped function, with no dynamic SQL, its rows returned exactly as
-- it returns them (same columns, same types), filtered to one brand (and model) when asked.
--   - dates: both required, finite, from <= to, within 2000-01-01..2100-12-31, and at most N days
--     inclusive: 400 for the daily rollups (brand_daily, period_totals; analytics.events and the
--     traffic are kept 400 days), 93 for the two that scan raw events (hourly_opens,
--     weekday_hour_opens), 120 for uptime (health checks are kept 120 days);
--   - brand (optional): a brand id that accounts.cars knows; model (optional, weekday_hour_opens
--     only): a model of that brand in accounts.cars, and only with a brand;
--   - min_fails (failing_streaks): 1 to 100.
-- STABLE, SECURITY DEFINER, owner postgres, search_path '', every name schema-qualified. They read
-- as their owner, so they need no table grant and DB-1's staff-read policies stay inert.
--
-- Left out on purpose: analytics.rollup_day and analytics.cleanup_old (the jobs that write and
-- delete; not reads), ops.set_updated_at (a trigger), the accounts schema's money functions
-- (A15/DB-6 wraps them with app_auth.can_see_money()), and the ops tables and views no function
-- reads today (alerts, anomalies, traffic, AI usage, uptime_30d): a new read is its page's DB PR.
--
-- What this does, in order:
--   0. a 1 s lock timeout and an empty search_path, restored at the end (as in DB-1 and since);
--   1. two argument checks in app_auth: check_read_range and check_car_filter;
--   2. the six wrappers;
--   3. owners and EXECUTE, by name: the wrappers to authenticated only, from PUBLIC, anon and
--      service_role revoked; the two checks to nobody but their owner;
--   4. asserts, which only read, so a project that differs from the repo fails and rolls back
--      instead of serving a wrong answer: postgres can execute the six wrapped functions and read
--      every table they read past row-level security; no new function is executable by anon or
--      service_role, and each is executable by authenticated exactly as above; DB-1's assert;
--   5. the settings from section 0 restored.
--
-- Additive only: no table, column, policy or existing function is created, changed or dropped,
-- and nothing in the four adopted schemas is touched. Safe to run twice: the functions are
-- replaced by identical ones and GRANT/REVOKE of what is already so changes nothing
-- (supabase/tests/0034 applies it again and compares).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('a5.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('a5.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The argument checks. Each raises 22023 with a message that names the rule, or returns.
-- =================================================================================================
-- A date range: both ends given, finite, from <= to, inside 2000-01-01..2100-12-31, and at most
-- p_max_days days counted inclusively.
create or replace function app_auth.check_read_range(p_from date, p_to date, p_max_days integer)
returns void
language plpgsql immutable set search_path = '' as $fn$
begin
  if p_max_days is null or p_max_days < 1 then
    raise exception 'check_read_range: max_days must be at least 1' using errcode = '22023';
  end if;
  if p_from is null or p_to is null then
    raise exception 'from and to are required' using errcode = '22023';
  end if;
  if not pg_catalog.isfinite(p_from) or not pg_catalog.isfinite(p_to)
     or p_from < date '2000-01-01' or p_to > date '2100-12-31' then
    raise exception 'from and to must be dates between 2000-01-01 and 2100-12-31' using errcode = '22023';
  end if;
  if p_from > p_to then
    raise exception 'from must not be after to' using errcode = '22023';
  end if;
  if p_to - p_from + 1 > p_max_days then
    raise exception 'the range is % days: at most % days', p_to - p_from + 1, p_max_days using errcode = '22023';
  end if;
end $fn$;

-- An optional brand (and model) filter: null for all, else a brand id accounts.cars knows, and a
-- model of that brand. A model without a brand is refused.
create or replace function app_auth.check_car_filter(p_brand text, p_model text)
returns void
language plpgsql stable set search_path = '' as $fn$
begin
  if p_model is not null and p_brand is null then
    raise exception 'a model filter needs its brand' using errcode = '22023';
  end if;
  if p_brand is not null then
    if pg_catalog.length(p_brand) not between 1 and 200
       or not exists (select 1 from accounts.cars c where c.brand_id = p_brand) then
      raise exception 'unknown brand' using errcode = '22023';
    end if;
  end if;
  if p_model is not null then
    if pg_catalog.length(p_model) not between 1 and 200
       or not exists (select 1 from accounts.cars c where c.brand_id = p_brand and c.model_id = p_model) then
      raise exception 'unknown model for this brand' using errcode = '22023';
    end if;
  end if;
end $fn$;

-- =================================================================================================
-- 2. The wrappers. The access check comes first, so a caller who may not read the area learns
--    nothing from the argument checks.
-- =================================================================================================

-- Opens, sessions, seen and used per brand per day, from the daily rollup (the Overview's KPI
-- cards and their trend). At most 400 days.
create or replace function public.admin_analytics_brand_daily(p_from date, p_to date, p_brand text default null)
returns table (brand_id text, day date, opens bigint, sessions bigint, seen bigint, used bigint)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('analytics', 'r');
  perform app_auth.check_read_range(p_from, p_to, 400);
  perform app_auth.check_car_filter(p_brand, null);
  return query
    select f.brand_id, f.day, f.opens, f.sessions, f.seen, f.used
      from analytics.brand_daily(p_from, p_to) f
     where p_brand is null or f.brand_id = p_brand;
end $fn$;

-- One row per brand and model for the period: totals, weighted averages and the summed maps
-- (colours, trims, devices, top sites, countries, cities). At most 400 days.
create or replace function public.admin_analytics_period_totals(p_from date, p_to date, p_brand text default null)
returns table (brand_id text, model_id text, opens bigint, sessions bigint, avg_seconds numeric,
               rotations bigint, interior_opens bigint, colours jsonb, trims jsonb, devices jsonb,
               top_sites jsonb, countries jsonb, cities jsonb, seen bigint, used bigint,
               used_avg_seconds numeric, used_timed_sessions bigint)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('analytics', 'r');
  perform app_auth.check_read_range(p_from, p_to, 400);
  perform app_auth.check_car_filter(p_brand, null);
  return query
    select f.brand_id, f.model_id, f.opens, f.sessions, f.avg_seconds, f.rotations, f.interior_opens,
           f.colours, f.trims, f.devices, f.top_sites, f.countries, f.cities, f.seen, f.used,
           f.used_avg_seconds, f.used_timed_sessions
      from analytics.period_totals(p_from, p_to) f
     where p_brand is null or f.brand_id = p_brand;
end $fn$;

-- Opens per local day, hour and weekday, per brand and model, from the raw events. At most 93 days.
create or replace function public.admin_analytics_hourly_opens(p_from date, p_to date, p_brand text default null)
returns table (day date, hour integer, dow integer, brand_id text, model_id text, opens bigint)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('analytics', 'r');
  perform app_auth.check_read_range(p_from, p_to, 93);
  perform app_auth.check_car_filter(p_brand, null);
  return query
    select f.day, f.hour, f.dow, f.brand_id, f.model_id, f.opens
      from analytics.hourly_opens(p_from, p_to) f
     where p_brand is null or f.brand_id = p_brand;
end $fn$;

-- Opens per weekday and hour (the heat map), for everything, one brand, or one model of it, from
-- the raw events. At most 93 days.
create or replace function public.admin_analytics_weekday_hour_opens(
  p_from date, p_to date, p_brand text default null, p_model text default null)
returns table (dow integer, hour integer, opens bigint)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('analytics', 'r');
  perform app_auth.check_read_range(p_from, p_to, 93);
  perform app_auth.check_car_filter(p_brand, p_model);
  return query
    select f.dow, f.hour, f.opens
      from analytics.weekday_hour_opens(p_from, p_to, p_brand, p_model) f;
end $fn$;

-- Picture-check uptime per brand and model between two local dates (monitoring). At most 120 days.
create or replace function public.admin_ops_uptime(p_from date, p_to date, p_brand text default null)
returns table (brand_id text, model_id text, checks bigint, ok bigint, percent numeric)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('system', 'r');
  perform app_auth.check_read_range(p_from, p_to, 120);
  perform app_auth.check_car_filter(p_brand, null);
  return query
    select f.brand_id, f.model_id, f.checks, f.ok, f.percent
      from ops.uptime_between(p_from, p_to) f
     where p_brand is null or f.brand_id = p_brand;
end $fn$;

-- The brand and model pairs whose last p_min_fails picture checks (in the last 7 days) all failed,
-- and since when (monitoring). p_min_fails 1 to 100.
create or replace function public.admin_ops_failing_streaks(p_min_fails integer, p_brand text default null)
returns table (brand_id text, model_id text, fails integer, since timestamptz)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('system', 'r');
  if p_min_fails is null or p_min_fails not between 1 and 100 then
    raise exception 'min_fails must be 1 to 100' using errcode = '22023';
  end if;
  perform app_auth.check_car_filter(p_brand, null);
  return query
    select f.brand_id, f.model_id, f.fails, f.since
      from ops.failing_streaks(p_min_fails) f
     where p_brand is null or f.brand_id = p_brand;
end $fn$;

-- =================================================================================================
-- 3. Owners and EXECUTE, by name. The wrappers: authenticated only. The checks: their owner only
--    (the wrappers run as it).
-- =================================================================================================
alter function app_auth.check_read_range(date, date, integer)                      owner to postgres;
alter function app_auth.check_car_filter(text, text)                               owner to postgres;
alter function public.admin_analytics_brand_daily(date, date, text)                owner to postgres;
alter function public.admin_analytics_period_totals(date, date, text)              owner to postgres;
alter function public.admin_analytics_hourly_opens(date, date, text)               owner to postgres;
alter function public.admin_analytics_weekday_hour_opens(date, date, text, text)   owner to postgres;
alter function public.admin_ops_uptime(date, date, text)                           owner to postgres;
alter function public.admin_ops_failing_streaks(integer, text)                     owner to postgres;

revoke execute on function app_auth.check_read_range(date, date, integer) from public, anon, authenticated, service_role;
revoke execute on function app_auth.check_car_filter(text, text)          from public, anon, authenticated, service_role;

revoke execute on function public.admin_analytics_brand_daily(date, date, text)              from public, anon, service_role;
revoke execute on function public.admin_analytics_period_totals(date, date, text)            from public, anon, service_role;
revoke execute on function public.admin_analytics_hourly_opens(date, date, text)             from public, anon, service_role;
revoke execute on function public.admin_analytics_weekday_hour_opens(date, date, text, text) from public, anon, service_role;
revoke execute on function public.admin_ops_uptime(date, date, text)                         from public, anon, service_role;
revoke execute on function public.admin_ops_failing_streaks(integer, text)                   from public, anon, service_role;
grant  execute on function public.admin_analytics_brand_daily(date, date, text)              to authenticated;
grant  execute on function public.admin_analytics_period_totals(date, date, text)            to authenticated;
grant  execute on function public.admin_analytics_hourly_opens(date, date, text)             to authenticated;
grant  execute on function public.admin_analytics_weekday_hour_opens(date, date, text, text) to authenticated;
grant  execute on function public.admin_ops_uptime(date, date, text)                         to authenticated;
grant  execute on function public.admin_ops_failing_streaks(integer, text)                   to authenticated;

-- =================================================================================================
-- 4. Asserts (read only).
-- =================================================================================================
-- 4a. The wrappers answer as postgres: it can execute the six wrapped functions and read every
--     table they read, and row-level security can't hide rows from it there (it is a superuser,
--     bypasses RLS, or owns the table without FORCE). Otherwise a wrapper would answer with fewer
--     rows than exist, so the migration fails instead.
do $$
declare
  v_bad    text := '';
  v_bypass boolean;
  f        text;
  t        record;
begin
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  foreach f in array array['analytics.brand_daily(date,date)', 'analytics.period_totals(date,date)',
                           'analytics.hourly_opens(date,date)', 'analytics.weekday_hour_opens(date,date,text,text)',
                           'ops.uptime_between(date,date)', 'ops.failing_streaks(integer)'] loop
    if pg_catalog.to_regprocedure(f) is null then
      v_bad := v_bad || f || ' is missing; ';
    elsif not pg_catalog.has_function_privilege('postgres', f, 'EXECUTE') then
      v_bad := v_bad || 'postgres can''t execute ' || f || '; ';
    end if;
  end loop;
  for t in
    select c.oid, c.oid::pg_catalog.regclass::text as rel, c.relowner, c.relrowsecurity, c.relforcerowsecurity
      from pg_catalog.pg_class c
     where c.oid in ('analytics.daily_model_stats'::pg_catalog.regclass, 'analytics.events'::pg_catalog.regclass,
                     'ops.health_checks'::pg_catalog.regclass, 'accounts.cars'::pg_catalog.regclass)
  loop
    if not pg_catalog.has_table_privilege('postgres', t.oid, 'SELECT') then
      v_bad := v_bad || 'postgres can''t read ' || t.rel || '; ';
    end if;
    if t.relrowsecurity and not v_bypass
       and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.rel || ' would hide rows from postgres; ';
    end if;
  end loop;
  if v_bad <> '' then
    raise exception 'A5: the wrappers can''t answer as postgres: %', v_bad;
  end if;
end $$;

-- 4b. No new function is executable by anon or service_role (directly, through PUBLIC or through a
--     role membership); the wrappers are executable by authenticated, the checks are not; each is
--     owned by postgres and runs with an empty search_path.
do $$
declare
  v_bad text := '';
  f     record;
begin
  for f in
    select v.sig, v.want_auth, p.oid, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from (values
        ('app_auth.check_read_range(date,date,integer)',                    false),
        ('app_auth.check_car_filter(text,text)',                            false),
        ('public.admin_analytics_brand_daily(date,date,text)',              true),
        ('public.admin_analytics_period_totals(date,date,text)',            true),
        ('public.admin_analytics_hourly_opens(date,date,text)',             true),
        ('public.admin_analytics_weekday_hour_opens(date,date,text,text)',  true),
        ('public.admin_ops_uptime(date,date,text)',                         true),
        ('public.admin_ops_failing_streaks(integer,text)',                  true)
      ) v(sig, want_auth)
      join pg_catalog.pg_proc p on p.oid = v.sig::pg_catalog.regprocedure
  loop
    if pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE') then
      v_bad := v_bad || 'anon can execute ' || f.sig || '; ';
    end if;
    if pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE') then
      v_bad := v_bad || 'service_role can execute ' || f.sig || '; ';
    end if;
    if pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') is distinct from f.want_auth then
      v_bad := v_bad || 'authenticated EXECUTE on ' || f.sig || ' is not ' || f.want_auth || '; ';
    end if;
    if f.owner <> 'postgres' then
      v_bad := v_bad || f.sig || ' is owned by ' || f.owner || '; ';
    end if;
    if f.config <> 'search_path=""' then
      v_bad := v_bad || f.sig || ' runs with ' || f.config || '; ';
    end if;
  end loop;
  if v_bad <> '' then
    raise exception 'A5: the new functions are not as this migration says: %', v_bad;
  end if;
  raise notice 'A5: six read wrappers, EXECUTE to authenticated only; anon and service_role can execute no new function';
end $$;

-- 4c. DB-1's assert still holds: nothing in the four adopted schemas is usable by anon or
--     authenticated.
do $$
declare bad text;
begin
  select string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; ')
    into bad from app_auth.adopted_exposure();
  if bad is not null then
    raise exception 'A5: the adopted schemas are exposed: %', bad;
  end if;
end $$;

-- =================================================================================================
-- 5. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('a5.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('a5.lock_timeout'), false);
