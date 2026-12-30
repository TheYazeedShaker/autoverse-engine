-- 20261231170000_ngen_analytics.sql
-- One read for N-Gen's figures (A19b; ADR 0032 and D7's table), in the style of 20261230120000_analytics_gaps.sql.
-- Read only and additive only: one public function the admin calls as the signed-in person at
-- /rest/v1/rpc/admin_ngen_analytics.
--
--   public.admin_ngen_analytics   what was made in N-Gen, what didn't finish, each client's tokens   area analytics
--
-- THE FIGURES ARE NOT MADE HERE. accounts.studio_analytics(days) already answers for them: N-Gen's own
-- setup file makes it (section 10), only the service role may call it, and the current admin's Studio
-- analytics page reads it. This wrapper checks who asks, then passes on that answer with less in it. It
-- counts production only, and N-Gen's days are Cairo days, not the UTC days of the other figures.
--
-- WHO GETS WHAT. app_auth.require_staff('analytics', 'r') first (aal2, an active staff profile, a role whose
-- area allows reading; every refusal 42501), then the arguments (22023, HTTP 400). Then:
--   - cost (usd, plan_usd) and what a token is worth (token_usd) only for a role that may change finance:
--     owner and finance. For everyone else they are not in the answer at all, and money is false.
--   - names of clients and of their people only for a role that reads the clients area. Without it (tech) the
--     ids stay, so the counts still add up, and names is false.
-- Never in it: an email address, a prompt, a picture or a link. The balance is cut to four figures.
--
-- WITHOUT N-GEN'S FUNCTION (a preview database, a local one) the answer is null, not an error: no figures
-- are kept there.
--
-- No table, column, policy, trigger, row or existing function is created, changed or dropped, and nothing
-- is granted on accounts or studio. Safe to run twice (supabase/tests/0056 applies it again and compares).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('nga.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('nga.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The read.
-- =================================================================================================
-- The last p_days days, today included; one client with p_org_id (an unknown one has no rows).
create or replace function public.admin_ngen_analytics(p_days integer default 30, p_org_id uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_money boolean;
  v_names boolean;
  v_raw   jsonb;
  v_out   jsonb;
begin
  perform 1 from app_auth.require_staff('analytics', 'r');
  if p_days is null or p_days not between 1 and 120 then
    raise exception 'days must be 1 to 120' using errcode = '22023';
  end if;
  if pg_catalog.to_regprocedure('accounts.studio_analytics(integer)') is null then
    return null;
  end if;
  v_money := coalesce(app_auth.can_write('finance'), false);
  v_names := coalesce(app_auth.can_read('clients'), false);
  v_raw := accounts.studio_analytics(p_days);

  -- Each part names what it passes on, so a field N-Gen adds later isn't in the answer until it is added here.
  v_out := pg_catalog.jsonb_build_object(
    'days', v_raw -> 'days', 'money', v_money, 'names', v_names,
    'groups', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'day', g -> 'day', 'org', g -> 'org', 'actor', g -> 'actor', 'action', g -> 'action', 'tool', g -> 'tool',
               'size', g -> 'size', 'wide', g -> 'wide', 'car', g -> 'car', 'n', g -> 'n', 'tokens', g -> 'tokens')
             || case when v_money then pg_catalog.jsonb_build_object('usd', g -> 'usd', 'plan_usd', g -> 'plan_usd')
                     else '{}'::jsonb end)
        from pg_catalog.jsonb_array_elements(v_raw -> 'groups') g
       where p_org_id is null or g ->> 'org' = p_org_id::text), '[]'::jsonb),
    'failed', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'at', f -> 'at', 'org', f -> 'org', 'actor', f -> 'actor', 'action', f -> 'action', 'reason', f -> 'reason')
             order by f ->> 'at' desc)
        from pg_catalog.jsonb_array_elements(v_raw -> 'failed') f
       where p_org_id is null or f ->> 'org' = p_org_id::text), '[]'::jsonb),
    'clients', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'id', c -> 'id', 'name', case when v_names then c -> 'name' end, 'internal', c -> 'internal',
               'status', c -> 'status', 'ends', c -> 'ends', 'week', c -> 'week',
               'used', c #> '{balance,used}', 'left', c #> '{balance,total}', 'period_to', c #> '{balance,period_to}'))
        from pg_catalog.jsonb_array_elements(v_raw -> 'clients') c
       where p_org_id is null or c ->> 'id' = p_org_id::text), '[]'::jsonb));

  -- Only the people whose work is in this answer.
  v_out := v_out || pg_catalog.jsonb_build_object('people', case when v_names then coalesce((
      select pg_catalog.jsonb_object_agg(p.key, p.value)
        from pg_catalog.jsonb_each(v_raw -> 'people') p
       where p_org_id is null
          or p.key in (select x ->> 'actor' from pg_catalog.jsonb_array_elements((v_out -> 'groups') || (v_out -> 'failed')) x)
    ), '{}'::jsonb) else '{}'::jsonb end);
  if v_money then
    v_out := v_out || pg_catalog.jsonb_build_object('token_usd', v_raw -> 'token_usd');
  end if;
  return v_out;
end $fn$;

comment on function public.admin_ngen_analytics(integer, uuid) is
  'A19b: N-Gen''s figures from accounts.studio_analytics, for staff who read the analytics area at aal2. Cost only for a role that may change finance; names only for one that reads clients. Null where N-Gen''s function is not there.';

-- =================================================================================================
-- 2. Owner and EXECUTE, by name: authenticated only.
-- =================================================================================================
alter function public.admin_ngen_analytics(integer, uuid) owner to postgres;

revoke execute on function public.admin_ngen_analytics(integer, uuid) from public, anon, service_role;
grant  execute on function public.admin_ngen_analytics(integer, uuid) to authenticated;

-- =================================================================================================
-- 3. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad text := '';
  v_fn  pg_catalog.oid := pg_catalog.to_regprocedure('accounts.studio_analytics(integer)');
  f     record;
begin
  -- 3a. Where N-Gen's function is there, postgres may call it and no signed-in person may.
  if v_fn is not null then
    if not pg_catalog.has_function_privilege('postgres', v_fn, 'EXECUTE') then
      v_bad := v_bad || 'postgres can''t call accounts.studio_analytics; ';
    end if;
    if pg_catalog.has_function_privilege('anon', v_fn, 'EXECUTE')
       or pg_catalog.has_function_privilege('authenticated', v_fn, 'EXECUTE') then
      v_bad := v_bad || 'accounts.studio_analytics can be called without this check; ';
    end if;
    if (select p.prorettype <> 'jsonb'::pg_catalog.regtype or p.proretset from pg_catalog.pg_proc p where p.oid = v_fn) then
      v_bad := v_bad || 'accounts.studio_analytics doesn''t return one jsonb; ';
    end if;
  end if;
  -- 3b. Who may run the new function, whose it is, and its search_path.
  select p.oid, pg_catalog.pg_get_userbyid(p.proowner) as owner,
         coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
    into f from pg_catalog.pg_proc p
   where p.oid = 'public.admin_ngen_analytics(integer,uuid)'::pg_catalog.regprocedure;
  if pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
     or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE')
     or not pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') then
    v_bad := v_bad || 'EXECUTE on admin_ngen_analytics is not authenticated only; ';
  end if;
  if f.owner <> 'postgres' or f.config <> 'search_path=""' then
    v_bad := v_bad || 'admin_ngen_analytics is owned by ' || f.owner || ' with ' || f.config || '; ';
  end if;
  -- 3c. DB-1's assert still holds.
  select v_bad || coalesce(string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; '), '')
    into v_bad from app_auth.adopted_exposure();
  if v_bad <> '' then
    raise exception 'ngen analytics: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 4. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('nga.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('nga.lock_timeout'), false);
