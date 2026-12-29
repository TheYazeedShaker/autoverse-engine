-- 20261231120000_analytics_car_markets.sql
-- Two reads for the figures' own area (A19b, A6; ADR 0032 and D7's table), in the style of
-- 20261230120000_analytics_gaps.sql. Read only and additive only: two public functions the admin calls as
-- the signed-in person at /rest/v1/rpc/<name>.
--
--   public.admin_analytics_cars        each configurator car's market and Catalogue car     area analytics
--   public.admin_analytics_car_daily   the daily figures by car, not only by brand          area analytics
--
-- WHY. Finance reads Analytics but not the Catalogue, and today a car's market is only in the Catalogue's
-- reads (admin_catalogue_links), so for finance no figure can follow the chosen market. The first gives
-- the analytics area what it needs and no more: ids, the market, and the brand's and car's names, which
-- the area already reads in admin_analytics_car_names. No price, address, document or publish state.
-- The second is analytics.brand_daily, one level down: the same table, the same sums, a line for each car,
-- so one car's days can be drawn.
--
-- Each checks app_auth.require_staff('analytics', 'r') first (aal2, an active staff profile, a role whose
-- area allows reading; every refusal 42501), then its arguments (22023, HTTP 400). Days are UTC.
--
-- No table, column, policy, trigger, row or existing function is created, changed or dropped, and no
-- table is granted. Safe to run twice (supabase/tests/0051 applies it again and compares).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('acm.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('acm.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The two reads.
-- =================================================================================================
-- One row for each car of the configurator, by its own ids there (the figures' brand_id and model_id). A
-- car sold in two markets has two. A deleted car or brand has none.
create or replace function public.admin_analytics_cars()
returns table (brand_key text, model_key text, market_code text, car_id uuid, car_name text, brand_slug text, brand_name text)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('analytics', 'r');
  return query
    select c.brand_key, c.model_key, c.market_code, m.id, m.name_en, b.slug, b.name
      from public.configurator_cars c
      join public.models m on m.id = c.model_id
      join public.brands b on b.id = c.brand_id
     where m.deleted_at is null and b.deleted_at is null
     order by c.brand_key, c.model_key;
end $fn$;

comment on function public.admin_analytics_cars() is
  'A19b: which market each configurator car is sold in and which Catalogue car it is, for staff who read the analytics area at aal2.';

-- analytics.brand_daily by car. A day a car wasn't opened has no row; seen is null where it wasn't
-- recorded. At most 400 days; the caller pages past the API's 1,000 rows, which is why the order is total.
create or replace function public.admin_analytics_car_daily(
  p_from date, p_to date, p_brand text default null, p_model text default null)
returns table (brand_id text, model_id text, day date, opens bigint, sessions bigint, seen bigint, used bigint)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('analytics', 'r');
  perform app_auth.check_read_range(p_from, p_to, 400);
  perform app_auth.check_car_filter(p_brand, p_model);
  return query
    select s.brand_id, s.model_id, s.day, coalesce(s.opens, 0)::bigint, coalesce(s.sessions, 0)::bigint,
           s.seen::bigint, coalesce(s.used, 0)::bigint
      from analytics.daily_model_stats s
     where s.day >= p_from and s.day <= p_to
       and (p_brand is null or s.brand_id = p_brand)
       and (p_model is null or s.model_id = p_model)
     order by s.brand_id, s.model_id, s.day;
end $fn$;

comment on function public.admin_analytics_car_daily(date, date, text, text) is
  'A19b: opens, sessions, seen and used per car per UTC day, for staff who read the analytics area at aal2.';

-- =================================================================================================
-- 2. Owners and EXECUTE, by name: authenticated only.
-- =================================================================================================
alter function public.admin_analytics_cars()                             owner to postgres;
alter function public.admin_analytics_car_daily(date, date, text, text) owner to postgres;

revoke execute on function public.admin_analytics_cars()                             from public, anon, service_role;
revoke execute on function public.admin_analytics_car_daily(date, date, text, text) from public, anon, service_role;
grant  execute on function public.admin_analytics_cars()                             to authenticated;
grant  execute on function public.admin_analytics_car_daily(date, date, text, text) to authenticated;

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
  -- 3a. postgres reads the tables past row-level security, so no row is silently missing.
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  for t in
    select c.oid, c.oid::pg_catalog.regclass::text as rel, c.relowner, c.relrowsecurity, c.relforcerowsecurity
      from pg_catalog.pg_class c
     where c.oid in ('public.configurator_cars'::pg_catalog.regclass, 'public.models'::pg_catalog.regclass,
                     'public.brands'::pg_catalog.regclass, 'analytics.daily_model_stats'::pg_catalog.regclass)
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
      ('public.configurator_cars', 'brand_key', 'text'), ('public.configurator_cars', 'model_key', 'text'),
      ('public.configurator_cars', 'market_code', 'text'), ('public.configurator_cars', 'model_id', 'uuid'),
      ('public.configurator_cars', 'brand_id', 'uuid'), ('public.models', 'name_en', 'text'),
      ('public.models', 'deleted_at', 'timestamp with time zone'), ('public.brands', 'slug', 'text'),
      ('public.brands', 'name', 'text'), ('public.brands', 'deleted_at', 'timestamp with time zone'),
      ('analytics.daily_model_stats', 'day', 'date'), ('analytics.daily_model_stats', 'brand_id', 'text'),
      ('analytics.daily_model_stats', 'model_id', 'text'), ('analytics.daily_model_stats', 'opens', 'integer'),
      ('analytics.daily_model_stats', 'sessions', 'integer'), ('analytics.daily_model_stats', 'seen', 'integer'),
      ('analytics.daily_model_stats', 'used', 'integer')) v(rel, col, typ)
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
      from (values ('public.admin_analytics_cars()'), ('public.admin_analytics_car_daily(date,date,text,text)')) v(sig)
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
    raise exception 'analytics car markets: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 4. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('acm.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('acm.lock_timeout'), false);
