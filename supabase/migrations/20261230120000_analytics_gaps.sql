-- 20261230120000_analytics_gaps.sql
-- The Analytics page's three missing reads (A19b; docs/merge-map/order.md; ADR 0032 and D7's table), in
-- the style of A5's wrappers (20261216120000). Read only and additive only: three public functions the
-- admin calls as the signed-in person at /rest/v1/rpc/<name>.
--
--   public.admin_analytics_car_names     each car's own names, from accounts.cars       area analytics
--   public.admin_analytics_lead_counts   test-drive and price requests, counted         area analytics
--   public.admin_ops_traffic             requests, problems and page speed over time    area system
--
-- Each checks app_auth.require_staff(area, 'r') first (aal2, an active staff profile, a role whose area
-- allows reading; every refusal 42501), then its arguments (22023, HTTP 400).
--
-- WHY THESE AREAS. Names and counts are the Analytics area ("Overview's insight cards and analytics"):
-- a count says how many asked, never who. ops.leads holds names, phone numbers, emails and notes; the
-- function reads only its time, brand, car and kind, and the leads area still guards every row. Speed and
-- failed requests are the System area ("Settings, alerts, monitoring"), like the picture checks
-- (admin_ops_uptime) on the same page: owner, ops and tech.
--
-- DAYS ARE UTC, as in the current admin's own figures (its leads.countForPeriod and trafficHistory) and
-- the daily rollups on the same page. admin_legacy_leads, the list, uses Cairo days.
--
-- No table, column, policy, trigger, row or existing function is created, changed or dropped, and no
-- table is granted. Safe to run twice (supabase/tests/0047 applies it again and compares).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('gaps.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('gaps.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The three reads.
-- =================================================================================================
-- Every car's names as the current admin wrote them, live or not (a period can hold a car that has since
-- been taken down). A name nobody filled in is null, never ''.
create or replace function public.admin_analytics_car_names()
returns table (brand_id text, model_id text, brand_name text, model_name text, model_name_ar text)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('analytics', 'r');
  return query
    select c.brand_id, c.model_id, nullif(pg_catalog.btrim(c.brand_name), ''),
           nullif(pg_catalog.btrim(c.model_name), ''), nullif(pg_catalog.btrim(c.model_name_ar), '')
      from accounts.cars c
     order by c.brand_id, c.model_id;
end $fn$;

comment on function public.admin_analytics_car_names() is
  'A19b: brand and model names by id, for staff who read the analytics area at aal2.';

-- How many requests came from the configurators' own forms, per car and kind (test_drive or build_price).
-- source is 'legacy-configurator', as in admin_legacy_leads: when that form moves to public.leads, its
-- rows join under their own source. No row means none. At most 400 days.
create or replace function public.admin_analytics_lead_counts(p_from date, p_to date, p_brand text default null)
returns table (source text, brand_id text, model_id text, kind text, requests bigint)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('analytics', 'r');
  perform app_auth.check_read_range(p_from, p_to, 400);
  perform app_auth.check_car_filter(p_brand, null);
  return query
    select 'legacy-configurator'::text, l.brand_id, l.model_id, l.kind, pg_catalog.count(*)
      from ops.leads l
     where l.at >= (p_from::timestamp at time zone 'UTC')
       and l.at <  ((p_to + 1)::timestamp at time zone 'UTC')
       and (p_brand is null or l.brand_id = p_brand)
     group by l.brand_id, l.model_id, l.kind
     order by l.brand_id, l.model_id, l.kind;
end $fn$;

comment on function public.admin_analytics_lead_counts(date, date, text) is
  'A19b: counts of test-drive and price requests per car, with nothing about who asked, for staff who read the analytics area at aal2.';

-- The configurator server's traffic, for every brand together (it isn't recorded per brand): one row an
-- hour for one or two days, one row a day for more, oldest first. median_ms is the middle request, weighted
-- over a day by each hour's requests; slow_ms is the slowest 1 in 20, over a day its worst hour. An hour or
-- a day that wasn't recorded has no row, and a figure that wasn't is null, never 0. At most 400 days.
create or replace function public.admin_ops_traffic(p_from date, p_to date)
returns table (at timestamptz, requests bigint, problems bigint, opens bigint, median_ms integer, slow_ms integer)
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_grain text;
begin
  perform 1 from app_auth.require_staff('system', 'r');
  perform app_auth.check_read_range(p_from, p_to, 400);
  v_grain := case when p_to - p_from < 2 then 'hour' else 'day' end;
  return query
    select b.at,
           pg_catalog.sum(b.requests), pg_catalog.sum(b.problems), pg_catalog.sum(b.opens),
           case when v_grain = 'hour' then pg_catalog.max(b.median_ms)
                else pg_catalog.round(
                       pg_catalog.sum(b.median_ms::numeric * b.requests) filter (where b.requests > 0)
                       / nullif(pg_catalog.sum(b.requests) filter (where b.median_ms is not null and b.requests > 0), 0)
                     )::integer end,
           pg_catalog.max(b.slow_ms)
      from (select pg_catalog.date_trunc(v_grain, t.hour, 'UTC') as at,
                   t.requests, t.problems, t.opens, t.median_ms, t.slow_ms
              from ops.traffic_hourly t
             where t.hour >= (p_from::timestamp at time zone 'UTC')
               and t.hour <  ((p_to + 1)::timestamp at time zone 'UTC')) b
     group by b.at
     order by b.at;
end $fn$;

comment on function public.admin_ops_traffic(date, date) is
  'A19b: the configurator server''s requests, problems and speed per hour or day, for staff who read the system area at aal2.';

-- =================================================================================================
-- 2. Owners and EXECUTE, by name: authenticated only.
-- =================================================================================================
alter function public.admin_analytics_car_names()                       owner to postgres;
alter function public.admin_analytics_lead_counts(date, date, text)     owner to postgres;
alter function public.admin_ops_traffic(date, date)                     owner to postgres;

revoke execute on function public.admin_analytics_car_names()                   from public, anon, service_role;
revoke execute on function public.admin_analytics_lead_counts(date, date, text) from public, anon, service_role;
revoke execute on function public.admin_ops_traffic(date, date)                 from public, anon, service_role;
grant  execute on function public.admin_analytics_car_names()                   to authenticated;
grant  execute on function public.admin_analytics_lead_counts(date, date, text) to authenticated;
grant  execute on function public.admin_ops_traffic(date, date)                 to authenticated;

-- =================================================================================================
-- 3. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad    text := '';
  v_bypass boolean;
  t        record;
  f        record;
begin
  -- 3a. postgres reads the three tables past row-level security, so no row is silently missing.
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  for t in
    select c.oid, c.oid::pg_catalog.regclass::text as rel, c.relowner, c.relrowsecurity, c.relforcerowsecurity
      from pg_catalog.pg_class c
     where c.oid in ('accounts.cars'::pg_catalog.regclass, 'ops.leads'::pg_catalog.regclass,
                     'ops.traffic_hourly'::pg_catalog.regclass)
  loop
    if not pg_catalog.has_table_privilege('postgres', t.oid, 'SELECT') then
      v_bad := v_bad || 'postgres can''t read ' || t.rel || '; ';
    end if;
    if t.relrowsecurity and not v_bypass
       and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.rel || ' would hide rows from postgres; ';
    end if;
  end loop;
  -- 3b. The columns they read, with the types they return (a function's body isn't checked when it is made).
  for t in
    select v.rel, v.col, v.typ from (values
      ('accounts.cars', 'brand_id', 'text'), ('accounts.cars', 'model_id', 'text'), ('accounts.cars', 'brand_name', 'text'),
      ('accounts.cars', 'model_name', 'text'), ('accounts.cars', 'model_name_ar', 'text'),
      ('ops.leads', 'at', 'timestamp with time zone'), ('ops.leads', 'brand_id', 'text'), ('ops.leads', 'model_id', 'text'),
      ('ops.leads', 'kind', 'text'),
      ('ops.traffic_hourly', 'hour', 'timestamp with time zone'), ('ops.traffic_hourly', 'requests', 'integer'),
      ('ops.traffic_hourly', 'problems', 'integer'), ('ops.traffic_hourly', 'opens', 'integer'),
      ('ops.traffic_hourly', 'median_ms', 'integer'), ('ops.traffic_hourly', 'slow_ms', 'integer')) v(rel, col, typ)
     where not exists (select 1 from pg_catalog.pg_attribute a
                        where a.attrelid = v.rel::pg_catalog.regclass and a.attname = v.col and not a.attisdropped
                          and pg_catalog.format_type(a.atttypid, null) = v.typ)
  loop
    v_bad := v_bad || t.rel || '.' || t.col || ' is not ' || t.typ || '; ';
  end loop;
  -- 3c. Who may run the new functions, whose they are, and their search_path.
  for f in
    select p.oid, v.sig, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from (values ('public.admin_analytics_car_names()'), ('public.admin_analytics_lead_counts(date,date,text)'),
                   ('public.admin_ops_traffic(date,date)')) v(sig)
      join pg_catalog.pg_proc p on p.oid = v.sig::pg_catalog.regprocedure
  loop
    if pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE')
       or not pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') then
      v_bad := v_bad || 'EXECUTE on ' || f.sig || ' is not authenticated only; ';
    end if;
    if f.owner <> 'postgres' or f.config <> 'search_path=""' then
      v_bad := v_bad || f.sig || ' is owned by ' || f.owner || ' with ' || f.config || '; ';
    end if;
  end loop;
  -- 3d. DB-1's assert still holds.
  select v_bad || coalesce(string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; '), '')
    into v_bad from app_auth.adopted_exposure();
  if v_bad <> '' then
    raise exception 'analytics gaps: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 4. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('gaps.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('gaps.lock_timeout'), false);
