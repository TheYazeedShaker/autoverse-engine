-- 20261231180000_finance_exceptions.sql
-- The Finance page's one missing read (A22; D7, D14; ADR 0032), in the style of A15's reads, which give
-- the page everything else. Read only and additive only: one function the admin calls as the signed-in
-- person, and nothing else.
--
--   public.admin_finance_exceptions    the clients' exceptions that run out soon           area finance
--
-- An exception (accounts.overrides) gives one client something its plan doesn't, or takes it away. After
-- its last day it stops counting by itself (accounts.entitlements), so somebody has to know before. Until
-- now it could be read only one client at a time (admin_client).
--
-- It checks app_auth.require_staff('finance', 'r') first (aal2, an active staff profile, a role whose area
-- allows reading; every refusal 42501), then its argument (22023). The finance area is read by the money
-- roles alone (owner, finance, advisor), so the reason comes whole, amounts and all. Who made the exception
-- is not returned. Today is the day in Cairo, as everywhere in accounts.
--
-- THE CURRENT ADMIN STAYS THE ONLY WRITER (D14). STABLE. No table, column, policy, trigger, row or existing
-- function is created, changed or dropped, and no table is granted. Safe to run twice (supabase/tests/0057).
-- To take it back: drop function public.admin_finance_exceptions(integer).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('a22.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('a22.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The read: soonest first, from today to p_days days ahead, both included. Our own organisations are
--    left out, and so is an exception with no last day.
-- =================================================================================================
create or replace function public.admin_finance_exceptions(p_days integer default 60)
returns table (org_id uuid, org_name text, feature_key text, feature_label text, feature_kind text,
               value jsonb, reason text, expires_on date)
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_today date := (pg_catalog.now() at time zone 'Africa/Cairo')::date;
begin
  perform 1 from app_auth.require_staff('finance', 'r');
  if p_days is null or p_days not between 0 and 400 then
    raise exception 'days must be 0 to 400' using errcode = '22023';
  end if;
  return query
    select v.org_id, o.name, v.feature_key, f.label, f.kind, v.value, v.reason, v.expires_on
      from accounts.overrides v
      join accounts.organisations o on o.id = v.org_id
      left join accounts.features f on f.key = v.feature_key
     where o.kind = 'client' and v.expires_on between v_today and v_today + p_days
     order by v.expires_on, o.name, v.feature_key;
end $fn$;

comment on function public.admin_finance_exceptions(integer) is
  'A22: the clients'' exceptions that run out within some days, soonest first, for staff who read the finance area at aal2.';

-- =================================================================================================
-- 2. Owner and EXECUTE, by name: authenticated only.
-- =================================================================================================
alter function public.admin_finance_exceptions(integer) owner to postgres;
revoke execute on function public.admin_finance_exceptions(integer) from public, anon, service_role;
grant  execute on function public.admin_finance_exceptions(integer) to authenticated;

-- =================================================================================================
-- 3. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  t record;
  f record;
  v_bypass boolean;
  v_bad text := '';
begin
  -- 3a. postgres reads every table past row-level security, so no row is silently missing.
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  for t in
    select c.oid, c.oid::pg_catalog.regclass::text as rel, c.relowner, c.relrowsecurity, c.relforcerowsecurity
      from pg_catalog.unnest(array['accounts.overrides', 'accounts.organisations', 'accounts.features']) n
      join pg_catalog.pg_class c on c.oid = n::pg_catalog.regclass
  loop
    if not pg_catalog.has_table_privilege('postgres', t.oid, 'SELECT') then
      v_bad := v_bad || 'postgres can''t read ' || t.rel || '; ';
    end if;
    if t.relrowsecurity and not v_bypass and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.rel || ' would hide rows from postgres; ';
    end if;
  end loop;
  -- 3b. Who may run it, whose it is, its search_path, and that it only reads.
  select p.oid, p.prosecdef, pg_catalog.pg_get_userbyid(p.proowner) as owner, p.provolatile,
         coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
    into f from pg_catalog.pg_proc p where p.oid = 'public.admin_finance_exceptions(integer)'::pg_catalog.regprocedure;
  if pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE') or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE')
     or not pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') then
    v_bad := v_bad || 'the wrong roles can execute admin_finance_exceptions; ';
  end if;
  if f.owner <> 'postgres' or f.config <> 'search_path=""' or f.provolatile <> 's' or not f.prosecdef then
    v_bad := v_bad || 'admin_finance_exceptions is owned by ' || f.owner || ', ' || f.provolatile || ', with ' || f.config || '; ';
  end if;
  -- 3c. The adopted schemas are still closed, and no browser role may write a table.
  if exists (select 1 from app_auth.adopted_exposure()) then
    v_bad := v_bad || 'the adopted schemas are exposed; ';
  end if;
  if exists (select 1 from app_auth.browser_table_dml()) then
    v_bad := v_bad || 'a browser role can write a table; ';
  end if;
  if v_bad <> '' then
    raise exception 'A22: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 4. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('a22.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('a22.lock_timeout'), false);
