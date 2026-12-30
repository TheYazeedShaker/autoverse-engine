-- 20261231330000_ngen_sign_out.sql
-- The last answer to N-Gen's sign-ins that only the current admin could give (A7b; ADR 0032, D7's table).
--
--   public.admin_sign_out_ngen_person   answers "who is this, from that country?" by ending the person's sessions   system w
--
-- WHO. As in the current admin: owner, operations and tech. app_auth.require_staff first (every refusal 42501),
-- then the arguments (22023), then the row (PT404).
--
-- WHOM. A client's person, never one of ours: the sign-in must have an account and a client, and N-Gen's own
-- accounts.studio_sign_out checks it again. It ends every session of that person, everywhere; they can sign in
-- again unless they are also removed from the company, so the page says that before.
--
-- WHICH QUESTION. Named as public.admin_mark_ngen_sign_in_fine names it: by its newest time and its country, so
-- nobody needs the address. Only a sign-in from another country is answered this way, as today. The sign-ins up
-- to that time are marked; one that arrives meanwhile is still asked about. A question somebody has already
-- answered signs nobody out.
--
-- THE HISTORY has the country and how many sign-ins and sessions: never an address, a city or the person's id.
--
-- N-GEN'S TABLES AND FUNCTION come from its own setup file (section 9), so where they don't exist (a local or
-- preview database) the answer is PT404. No table, column, policy, grant or function of N-Gen's is changed, and
-- N-Gen and the current admin go on as before. Safe to run twice (supabase/tests/0073).
-- To take it back: drop public.admin_sign_out_ngen_person.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('nso.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('nso.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. "Sign out."
-- =================================================================================================
create or replace function public.admin_sign_out_ngen_person(p_at timestamptz, p_country text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_row   record;
  v_n     bigint;
  v_ended integer := 0;
begin
  perform 1 from app_auth.require_staff('system', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_at is null then
    raise exception 'at is required' using errcode = '22023';
  end if;
  if p_country is null or p_country !~ '^[A-Z]{2}$' then
    raise exception 'country must be a two-letter code' using errcode = '22023';
  end if;
  if pg_catalog.to_regclass('accounts.studio_sign_ins') is null or pg_catalog.to_regprocedure('accounts.studio_sign_out(uuid)') is null then
    raise exception 'N-Gen keeps no sign-ins here' using errcode = 'PT404';
  end if;
  -- Production only: N-Gen's test site writes to the same table.
  select pg_catalog.count(distinct coalesce(s.email, '')) as people, pg_catalog.count(distinct s.user_id) as accounts,
         pg_catalog.max(s.id) as id, pg_catalog.max(s.email) as email, (pg_catalog.array_agg(s.user_id))[1] as user_id,
         pg_catalog.bool_or(s.staff or s.user_id is null or s.org_id is null) as not_theirs
    into v_row
    from accounts.studio_sign_ins s
   where s.environment = 'production' and s.at = p_at and s.flag = 'country' and s.country = p_country;
  if v_row.id is null then
    raise exception 'no such sign-in' using errcode = 'PT404';
  end if;
  if v_row.people > 1 or v_row.accounts > 1 then
    raise exception 'two people signed in at that very moment: answer this one in the current admin' using errcode = 'PT409';
  end if;
  if v_row.not_theirs then
    raise exception 'only a client''s person can be signed out from here' using errcode = '22023';
  end if;
  update accounts.studio_sign_ins s
     set review = 'signed_out', reviewed_at = pg_catalog.now(), reviewed_by = coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff')
   where s.environment = 'production' and s.review is null and s.at <= p_at and s.flag = 'country'
     and s.country = p_country and s.user_id = v_row.user_id and coalesce(s.email, '') = coalesce(v_row.email, '');
  get diagnostics v_n = row_count;
  if v_n > 0 then
    v_ended := accounts.studio_sign_out(v_row.user_id);
    insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, after, trace_id, area)
    values (auth.uid()::text, 'ngen_person.signed_out', 'country', auth.uid(), 'accounts.studio_sign_ins', v_row.id::text,
            pg_catalog.jsonb_build_object('country', p_country, 'sign_ins', v_n, 'sessions', v_ended),
            nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'system');
  end if;
  return pg_catalog.jsonb_build_object('answered', v_n, 'sessions', v_ended);
end $fn$;

comment on function public.admin_sign_out_ngen_person(timestamptz, text, text) is
  'A7b: ends every N-Gen session of a client''s person who signed in from another country, and records who did, for staff who may change the system area at aal2.';

-- =================================================================================================
-- 2. Owner and EXECUTE, by name: authenticated only.
-- =================================================================================================
alter function public.admin_sign_out_ngen_person(timestamptz, text, text) owner to postgres;
revoke execute on function public.admin_sign_out_ngen_person(timestamptz, text, text) from public, anon, service_role;
grant  execute on function public.admin_sign_out_ngen_person(timestamptz, text, text) to authenticated;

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
  -- 3a. postgres reaches the tables past row-level security, so no row is silently missing.
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  for t in
    select c.oid, w.rel, c.relowner, c.relrowsecurity, c.relforcerowsecurity, w.priv
      from (values ('accounts.studio_sign_ins', 'SELECT'),
                   ('accounts.studio_sign_ins', 'UPDATE'),
                   ('ops.audit_log', 'INSERT')) w(rel, priv)
      join pg_catalog.pg_class c on c.oid = pg_catalog.to_regclass(w.rel)
  loop
    if not pg_catalog.has_table_privilege('postgres', t.oid, t.priv) then
      v_bad := v_bad || 'postgres lacks ' || t.priv || ' on ' || t.rel || '; ';
    end if;
    if t.relrowsecurity and not v_bypass and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.rel || ' would hide rows from postgres; ';
    end if;
  end loop;
  -- 3b. N-Gen's own function, where it is: postgres may run it, and no browser role may.
  if pg_catalog.to_regprocedure('accounts.studio_sign_out(uuid)') is not null then
    if not pg_catalog.has_function_privilege('postgres', 'accounts.studio_sign_out(uuid)', 'EXECUTE') then
      v_bad := v_bad || 'postgres can''t run accounts.studio_sign_out; ';
    end if;
    if pg_catalog.has_function_privilege('anon', 'accounts.studio_sign_out(uuid)', 'EXECUTE')
       or pg_catalog.has_function_privilege('authenticated', 'accounts.studio_sign_out(uuid)', 'EXECUTE') then
      v_bad := v_bad || 'a browser role can run accounts.studio_sign_out; ';
    end if;
  end if;
  -- 3c. Who may run it, whose it is, and its search_path.
  for f in
    select p.oid, p.oid::pg_catalog.regprocedure::text as sig, p.prosecdef, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from pg_catalog.pg_proc p
     where p.oid = 'public.admin_sign_out_ngen_person(timestamptz,text,text)'::pg_catalog.regprocedure
  loop
    if f.owner <> 'postgres' or not f.prosecdef or f.config <> 'search_path=""'
       or pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE')
       or not pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') then
      v_bad := v_bad || f.sig || ' has another owner, search_path or EXECUTE; ';
    end if;
  end loop;
  -- 3d. DB-1's assert still holds.
  select v_bad || coalesce(string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; '), '')
    into v_bad from app_auth.adopted_exposure();
  if v_bad <> '' then
    raise exception 'N-Gen sign-out: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 4. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('nso.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('nso.lock_timeout'), false);
