-- 20261231210000_view_reads.sql
-- What the current admin still shows and the new one can't read yet (A6, A15, A19b, A22; ADR 0032, D7's table).
-- Read only and additive only: five functions the admin calls as the signed-in person, and nothing else.
--
--   function                              area        what it reads on one call
--   public.admin_analytics_interiors      analytics   one car's events of the chosen days, by events_brand_model_at_idx
--   public.admin_analytics_live           analytics   the last 24 hours of events, by events_at_idx
--   public.admin_finance_aws_budget       finance     one row of ops.settings, by its key
--   public.admin_client_support_access    clients     N-Gen's own answer, once for each client
--   public.admin_client_limits            clients     accounts.entitlements once for each client, the live cars and members
--
-- NO PAGE LOAD READS ALL THE VISITS. analytics.events keeps 400 days of them. Which interior was opened is in no
-- daily figure, so that read is for one car at a time and at most 93 days. The live read never goes back further
-- than 24 hours, whoever asks.
--
-- COLOURS AND TRIMS NEED NOTHING NEW: public.admin_analytics_period_totals already returns both, from the daily
-- figures.
--
-- Each checks app_auth.require_staff(area, 'r') first (aal2, an active staff profile, a role whose area allows
-- reading; every refusal 42501), then its arguments (22023). Never in an answer: a visitor's session, a person's
-- name or address, an amount outside the finance area, the Amazon account.
--
-- THE CURRENT ADMIN AND N-GEN STAY THE ONLY WRITERS (D14). STABLE. No table, column, index, policy, trigger, row,
-- job or existing function is created, changed or dropped, and no table is granted. Safe to run twice
-- (supabase/tests/0060). To take it back: drop the five functions.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('vwr.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('vwr.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. Visitors.
-- =================================================================================================
-- Which interiors one car's visitors opened, most first. UTC days, as the daily figures have for colours and
-- trims, so today is in it too. interior is null for an opening that didn't say which.
create or replace function public.admin_analytics_interiors(p_from date, p_to date, p_brand text, p_model text)
returns table (interior text, opens bigint)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('analytics', 'r');
  perform app_auth.check_read_range(p_from, p_to, 93);
  if p_brand is null or p_model is null then
    raise exception 'brand and model are required' using errcode = '22023';
  end if;
  perform app_auth.check_car_filter(p_brand, p_model);
  return query
    select e.props ->> 'interior', count(*)
      from analytics.events e
     where e.brand_id = p_brand and e.model_id = p_model
       and e.at >= (p_from::timestamp at time zone 'UTC') and e.at < ((p_to + 1)::timestamp at time zone 'UTC')
       and e.kind = 'interior_opened'
     group by 1
     order by 2 desc, 1
     limit 100;
end $fn$;

comment on function public.admin_analytics_interiors(date, date, text, text) is
  'A19b: which interiors one car''s visitors opened, at most 93 UTC days, for staff who read the analytics area at aal2.';

-- Opens as they come in, by car: each of the last 60 minutes and each of the last 24 hours, the one now
-- included. A minute or an hour with none isn't there. newest is the last thing any visitor did in those 24
-- hours, so a quiet hour can be told from a server that stopped writing. The server's requests and errors
-- aren't here: it writes them once an hour (admin_ops_traffic).
create or replace function public.admin_analytics_live()
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_now    timestamptz := pg_catalog.now();
  v_hour   timestamptz := pg_catalog.date_trunc('minute', v_now) - interval '59 minutes';
  v_day    timestamptz := pg_catalog.date_trunc('hour', v_now, 'UTC') - interval '23 hours';
  v_out    jsonb;
begin
  perform 1 from app_auth.require_staff('analytics', 'r');
  with recent as materialized (
    select e.at, e.brand_id, e.model_id, e.kind = 'opened' as opened
      from analytics.events e
     where e.at >= v_day and e.at <= v_now
  ),
  counted as (
    select 'minutes' as part, pg_catalog.date_trunc('minute', r.at) as at, r.brand_id, r.model_id, count(*) as opens
      from recent r where r.opened and r.at >= v_hour group by 1, 2, 3, 4
    union all
    select 'hours', pg_catalog.date_trunc('hour', r.at, 'UTC'), r.brand_id, r.model_id, count(*)
      from recent r where r.opened group by 1, 2, 3, 4
  ),
  parts as (
    select c.part, pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'at', c.at, 'brand_id', c.brand_id, 'model_id', c.model_id, 'opens', c.opens)
             order by c.at, c.brand_id, c.model_id) as list
      from counted c group by c.part
  )
  select pg_catalog.jsonb_build_object(
           'now', v_now, 'minutes_from', v_hour, 'hours_from', v_day,
           'newest', (select pg_catalog.max(r.at) from recent r),
           'minutes', coalesce((select p.list from parts p where p.part = 'minutes'), '[]'::jsonb),
           'hours', coalesce((select p.list from parts p where p.part = 'hours'), '[]'::jsonb))
    into v_out;
  return v_out;
end $fn$;

comment on function public.admin_analytics_live() is
  'A6: opens by car for each of the last 60 minutes and 24 hours, for staff who read the analytics area at aal2.';

-- =================================================================================================
-- 2. Amazon's cost against its budget, for this month as Amazon last told the configurator server.
-- =================================================================================================
-- The current admin asks Amazon (each question costs money, so once a day, when somebody opens its costs) and
-- keeps the answer in ops.settings. This passes on the figures and when they were asked for; it never asks.
-- A figure Amazon didn't give is null. Null as a whole: nothing was ever kept. Every other part of the stored
-- answer (the reasons, the Amazon account, who asked) stays out.
create or replace function public.admin_finance_aws_budget()
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v jsonb;
  b jsonb;
  s jsonb;
begin
  perform 1 from app_auth.require_staff('finance', 'r');
  select t.value || pg_catalog.jsonb_build_object('at', coalesce(t.value ->> 'at', pg_catalog.to_jsonb(t.updated_at) #>> '{}')) into v
    from ops.settings t where t.key = 'cost_explorer' and pg_catalog.jsonb_typeof(t.value) = 'object';
  if v is null then
    return null;
  end if;
  b := case when v -> 'budget' -> 'available' = 'true'::jsonb then v -> 'budget' end;
  s := case when v -> 'services' -> 'available' = 'true'::jsonb then v -> 'services' end;
  return pg_catalog.jsonb_build_object(
    'at', v ->> 'at',
    'budget', case when b is not null then pg_catalog.jsonb_build_object(
      'currency', b ->> 'currency',
      'amount', case when pg_catalog.jsonb_typeof(b -> 'limit') = 'number' then b -> 'limit' end,
      'spent', case when pg_catalog.jsonb_typeof(b -> 'actual') = 'number' then b -> 'actual' end,
      'forecast', case when pg_catalog.jsonb_typeof(b -> 'forecast') = 'number' then b -> 'forecast' end) end,
    'month', case when s is not null then pg_catalog.jsonb_build_object(
      'currency', s ->> 'currency', 'from', s ->> 'from', 'to', s ->> 'to',
      'total', case when pg_catalog.jsonb_typeof(s -> 'total') = 'number' then s -> 'total' end) end);
end $fn$;

comment on function public.admin_finance_aws_budget() is
  'A22: Amazon''s budget, what is spent of it and its forecast, as last kept by the current admin, for staff who read the finance area at aal2. Null when nothing was kept.';

-- =================================================================================================
-- 3. Clients.
-- =================================================================================================
-- The clients that let our staff into their N-Gen right now, and until when. A client lets in our staff as a
-- whole, not one person. The answer is N-Gen's own (accounts.studio_support_access, from its setup file), so its
-- tables aren't read here. Null where N-Gen isn't set up (a preview or local database).
create or replace function public.admin_client_support_access()
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('clients', 'r');
  if pg_catalog.to_regprocedure('accounts.studio_support_access(uuid, uuid)') is null then
    return null;
  end if;
  return (
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('org_id', x.id, 'until', x.answer -> 'until')
                                         order by x.answer ->> 'until', x.id), '[]'::jsonb)
      from (select o.id, accounts.studio_support_access(o.id, auth.uid()) as answer
              from accounts.organisations o where o.kind = 'client') x
     where x.answer -> 'granted' = 'true'::jsonb);
end $fn$;

comment on function public.admin_client_support_access() is
  'A15: the clients that let our staff into their N-Gen now, and until when, for staff who read the clients area at aal2. Null where N-Gen isn''t set up.';

-- What each client uses of what its plan and exceptions allow (accounts.entitlements): cars that are live and
-- seats (people in N-Gen, invited ones too, as accounts.seats counts them). Past the limit is used > allowed. No
-- row without a number to hold it to: no plan, a contract that has ended, or no limit. The third limit, websites,
-- isn't here: a client's websites are in a file on the configurator server, not in the database.
create or replace function public.admin_client_limits()
returns table (org_id uuid, feature_key text, used bigint, allowed numeric)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('clients', 'r');
  return query
    select x.id, u.key, u.used, (x.ent -> 'features' ->> u.key)::numeric
      from (select o.id, accounts.entitlements(o.id) as ent
              from accounts.organisations o where o.kind = 'client') x
      cross join lateral (values
        ('configurator.cars_max', (select count(*) from accounts.cars c
                                     join accounts.organisation_brands b on b.brand_id = c.brand_id
                                    where b.org_id = x.id and c.live)),
        ('studio.seats', (select count(*) from accounts.members m
                           where m.org_id = x.id and m.status in ('active', 'invited')))) u(key, used)
     where x.ent ->> 'status' not in ('ended', 'cancelled')
       and pg_catalog.jsonb_typeof(x.ent -> 'features' -> u.key) = 'number'
     order by x.id, u.key;
end $fn$;

comment on function public.admin_client_limits() is
  'A15: live cars and N-Gen seats of each client against what its plan allows, for staff who read the clients area at aal2.';

-- =================================================================================================
-- 4. Owners and EXECUTE, by name: authenticated only.
-- =================================================================================================
alter function public.admin_analytics_interiors(date, date, text, text) owner to postgres;
alter function public.admin_analytics_live()                            owner to postgres;
alter function public.admin_finance_aws_budget()                        owner to postgres;
alter function public.admin_client_support_access()                     owner to postgres;
alter function public.admin_client_limits()                             owner to postgres;

revoke execute on function public.admin_analytics_interiors(date, date, text, text) from public, anon, service_role;
revoke execute on function public.admin_analytics_live()                            from public, anon, service_role;
revoke execute on function public.admin_finance_aws_budget()                        from public, anon, service_role;
revoke execute on function public.admin_client_support_access()                     from public, anon, service_role;
revoke execute on function public.admin_client_limits()                             from public, anon, service_role;
grant  execute on function public.admin_analytics_interiors(date, date, text, text) to authenticated;
grant  execute on function public.admin_analytics_live()                            to authenticated;
grant  execute on function public.admin_finance_aws_budget()                        to authenticated;
grant  execute on function public.admin_client_support_access()                     to authenticated;
grant  execute on function public.admin_client_limits()                             to authenticated;

-- =================================================================================================
-- 5. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  t record;
  f record;
  v_bypass boolean;
  v_seen integer := 0;
  v_fn pg_catalog.oid := pg_catalog.to_regprocedure('accounts.studio_support_access(uuid, uuid)');
  v_bad text := '';
begin
  -- 5a. postgres reads every table past row-level security, so no row is silently missing.
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  for t in
    select n as name, c.oid, c.relowner, c.relrowsecurity, c.relforcerowsecurity
      from pg_catalog.unnest(array['analytics.events', 'ops.settings', 'accounts.organisations', 'accounts.organisation_brands',
             'accounts.cars', 'accounts.members']) n
      left join pg_catalog.pg_class c on c.oid = pg_catalog.to_regclass(n)
  loop
    if t.oid is null or not pg_catalog.has_table_privilege('postgres', t.oid, 'SELECT') then
      v_bad := v_bad || 'postgres can''t read ' || t.name || '; ';
    elsif t.relrowsecurity and not v_bypass and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.name || ' would hide rows from postgres; ';
    end if;
  end loop;
  -- 5b. The two indexes that keep the visitor reads small.
  if (select count(*) from pg_catalog.pg_index i
       where i.indrelid = pg_catalog.to_regclass('analytics.events') and i.indisvalid and i.indpred is null
         and pg_catalog.pg_get_indexdef(i.indexrelid) ~ ' USING btree \((at|brand_id, model_id, at)\)$') < 2 then
    v_bad := v_bad || 'analytics.events has no index on at, or none on brand_id, model_id, at; ';
  end if;
  -- 5c. N-Gen's answer, where it is set up: postgres may ask, and a browser role may not.
  if v_fn is not null then
    if not pg_catalog.has_function_privilege('postgres', v_fn, 'EXECUTE') then
      v_bad := v_bad || 'postgres can''t call accounts.studio_support_access; ';
    end if;
    if pg_catalog.has_function_privilege('anon', v_fn, 'EXECUTE') or pg_catalog.has_function_privilege('authenticated', v_fn, 'EXECUTE') then
      v_bad := v_bad || 'accounts.studio_support_access can be called without this check; ';
    end if;
    if (select p.prorettype <> 'jsonb'::pg_catalog.regtype or p.proretset from pg_catalog.pg_proc p where p.oid = v_fn) then
      v_bad := v_bad || 'accounts.studio_support_access doesn''t return one jsonb; ';
    end if;
  end if;
  -- 5d. Who may run them, whose they are, their search_path, and that they only read.
  for f in
    select p.oid, p.proname, p.prosecdef, pg_catalog.pg_get_userbyid(p.proowner) as owner, p.provolatile,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from pg_catalog.pg_proc p
     where p.oid in ('public.admin_analytics_interiors(date, date, text, text)'::pg_catalog.regprocedure,
                     'public.admin_analytics_live()'::pg_catalog.regprocedure, 'public.admin_finance_aws_budget()'::pg_catalog.regprocedure,
                     'public.admin_client_support_access()'::pg_catalog.regprocedure, 'public.admin_client_limits()'::pg_catalog.regprocedure)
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
  if v_seen <> 5 then
    v_bad := v_bad || v_seen || ' of 5 functions; ';
  end if;
  -- 5e. The adopted tables are still closed, and no browser role may write a table.
  if exists (select 1 from app_auth.adopted_exposure()) then
    v_bad := v_bad || 'the adopted schemas are exposed; ';
  end if;
  if exists (select 1 from app_auth.browser_table_dml()) then
    v_bad := v_bad || 'a browser role can write a table; ';
  end if;
  if v_bad <> '' then
    raise exception 'view reads: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 6. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('vwr.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('vwr.lock_timeout'), false);
