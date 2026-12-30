-- 20261231270000_ngen_sign_in_answers.sql
-- Step 2 of what the new admin can change, fourth part: N-Gen's sign-ins (A7b; ADR 0032, D7's table).
--
--   public.admin_mark_ngen_sign_in_fine   answers one question of public.admin_ngen_sign_ins with "it's fine"   system w
--   public.admin_set_ngen_countries       the countries a client is expected to sign in from                    system w
--
-- WHO. As in the current admin: owner, operations and tech. Each checks app_auth.require_staff first (every
-- refusal 42501), then its arguments (22023), then the row (PT404).
--
-- A QUESTION is every unanswered sign-in of one person, for one reason, from one country. It is named by what
-- the read gives everybody: its newest time, its reason and its country, so nobody needs the address. The
-- answer covers the sign-ins up to that time: one that arrives meanwhile is still asked about. N-Gen doesn't
-- ask again about that person and country for 30 days (its own setup file, section 9).
--
-- THE COUNTRIES take what was on the screen: PT409 if somebody else changed them. None takes the rule away, so
-- nothing is asked about that client.
--
-- THE HISTORY has the reason, the country and the client's id: never an address or a city.
--
-- N-GEN'S TWO TABLES come from N-Gen's own setup file, so where they don't exist (a local or preview database)
-- both answer PT404. No table, column, policy or grant is changed, and N-Gen and the current admin go on as
-- before. Nobody is signed out from here. Safe to run twice (supabase/tests/0067). To take it back: drop both.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('nsi.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('nsi.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. "It's fine."
-- =================================================================================================
create or replace function public.admin_mark_ngen_sign_in_fine(p_at timestamptz, p_flag text, p_country text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_emails text[];
  v_id     bigint;
  v_n      bigint;
begin
  perform 1 from app_auth.require_staff('system', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_at is null then
    raise exception 'at is required' using errcode = '22023';
  end if;
  if p_flag is null or p_flag not in ('country', 'many_refused', 'no_access') then
    raise exception 'flag must be country, many_refused or no_access' using errcode = '22023';
  end if;
  if p_country is not null and p_country !~ '^[A-Z]{2}$' then
    raise exception 'country must be a two-letter code or null' using errcode = '22023';
  end if;
  if pg_catalog.to_regclass('accounts.studio_sign_ins') is null or pg_catalog.to_regclass('accounts.studio_sign_in_countries') is null then
    raise exception 'N-Gen keeps no sign-ins here' using errcode = 'PT404';
  end if;
  -- Production only: N-Gen's test site writes to the same table. '' stands for a sign-in with no address.
  select pg_catalog.array_agg(distinct coalesce(s.email, '')), pg_catalog.max(s.id) into v_emails, v_id
    from accounts.studio_sign_ins s
   where s.environment = 'production' and s.at = p_at and s.flag = p_flag and s.country is not distinct from p_country;
  if v_id is null then
    raise exception 'no such sign-in' using errcode = 'PT404';
  end if;
  if pg_catalog.cardinality(v_emails) > 1 then
    raise exception 'two people signed in at that very moment: answer this one in N-Gen''s own list' using errcode = 'PT409';
  end if;
  update accounts.studio_sign_ins s
     set review = 'fine', reviewed_at = pg_catalog.now(), reviewed_by = coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff')
   where s.environment = 'production' and s.review is null and s.at <= p_at and s.flag = p_flag
     and s.country is not distinct from p_country and coalesce(s.email, '') = v_emails[1];
  get diagnostics v_n = row_count;
  if v_n > 0 then
    insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, after, trace_id, area)
    values (auth.uid()::text, 'ngen_sign_in.fine', p_flag, auth.uid(), 'accounts.studio_sign_ins', v_id::text,
            pg_catalog.jsonb_build_object('country', p_country, 'sign_ins', v_n), nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'system');
  end if;
  return pg_catalog.jsonb_build_object('answered', v_n);
end $fn$;

comment on function public.admin_mark_ngen_sign_in_fine(timestamptz, text, text, text) is
  'A7b: answers one question about N-Gen''s sign-ins with "it''s fine" and records who did, for staff who may change the system area at aal2.';

-- =================================================================================================
-- 2. The countries a client is expected to sign in from. p_expected: what the screen showed, none as an empty list.
-- =================================================================================================
create or replace function public.admin_set_ngen_countries(p_org_id uuid, p_countries text[], p_expected text[], p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_new text[];
  v_was text[];
begin
  perform 1 from app_auth.require_staff('system', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_org_id is null then
    raise exception 'organisation_id is required' using errcode = '22023';
  end if;
  if p_countries is null or pg_catalog.cardinality(p_countries) > 30
     or exists (select 1 from pg_catalog.unnest(p_countries) c where c is null or c !~ '^[A-Z]{2}$') then
    raise exception 'countries must be at most 30 two-letter codes' using errcode = '22023';
  end if;
  if p_expected is null then
    raise exception 'expected must be the countries on the screen' using errcode = '22023';
  end if;
  if pg_catalog.to_regclass('accounts.studio_sign_ins') is null or pg_catalog.to_regclass('accounts.studio_sign_in_countries') is null then
    raise exception 'N-Gen keeps no sign-ins here' using errcode = 'PT404';
  end if;
  -- Held to the end, so two people's changes to one client come one after the other.
  perform 1 from accounts.organisations o where o.id = p_org_id and o.kind = 'client' for no key update;
  if not found then
    raise exception 'no such client' using errcode = 'PT404';
  end if;
  v_new := array(select distinct c from pg_catalog.unnest(p_countries) c order by c);
  v_was := array(select distinct c from accounts.studio_sign_in_countries r, pg_catalog.unnest(r.countries) c
                  where r.org_id = p_org_id order by c);
  if v_was <> v_new then
    if v_was <> array(select distinct c from pg_catalog.unnest(p_expected) c order by c) then
      raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
    end if;
    if pg_catalog.cardinality(v_new) = 0 then
      delete from accounts.studio_sign_in_countries r where r.org_id = p_org_id;
    else
      insert into accounts.studio_sign_in_countries as r (org_id, countries, updated_by)
      values (p_org_id, v_new, coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff'))
      on conflict (org_id) do update set countries = excluded.countries, updated_by = excluded.updated_by, updated_at = pg_catalog.now();
    end if;
    insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, before, after, trace_id, area)
    values (auth.uid()::text, 'ngen_countries.changed', 'expected countries', auth.uid(), 'accounts.studio_sign_in_countries', p_org_id::text,
            pg_catalog.jsonb_build_object('countries', pg_catalog.array_to_string(v_was, ', ')),
            pg_catalog.jsonb_build_object('countries', pg_catalog.array_to_string(v_new, ', ')), nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'system');
  end if;
  return pg_catalog.jsonb_build_object('countries', v_new, 'changed', v_was <> v_new);
end $fn$;

comment on function public.admin_set_ngen_countries(uuid, text[], text[], text) is
  'A7b: the countries a client''s people are expected to sign in to N-Gen from, recorded, for staff who may change the system area at aal2. PT409 when somebody else changed them first.';

-- =================================================================================================
-- 3. Owners and EXECUTE, by name: authenticated only.
-- =================================================================================================
alter function public.admin_mark_ngen_sign_in_fine(timestamptz, text, text, text) owner to postgres;
alter function public.admin_set_ngen_countries(uuid, text[], text[], text)        owner to postgres;

revoke execute on function public.admin_mark_ngen_sign_in_fine(timestamptz, text, text, text) from public, anon, service_role;
revoke execute on function public.admin_set_ngen_countries(uuid, text[], text[], text)        from public, anon, service_role;
grant  execute on function public.admin_mark_ngen_sign_in_fine(timestamptz, text, text, text) to authenticated;
grant  execute on function public.admin_set_ngen_countries(uuid, text[], text[], text)        to authenticated;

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
      from (values ('accounts.organisations', 'SELECT'),
                   ('accounts.organisations', 'UPDATE'),
                   ('accounts.studio_sign_ins', 'SELECT'),
                   ('accounts.studio_sign_ins', 'UPDATE'),
                   ('accounts.studio_sign_in_countries', 'SELECT'),
                   ('accounts.studio_sign_in_countries', 'INSERT'),
                   ('accounts.studio_sign_in_countries', 'UPDATE'),
                   ('accounts.studio_sign_in_countries', 'DELETE'),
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
  -- 4b. A change sets nothing else off. N-Gen's tables may not be here.
  select v_bad || coalesce(string_agg(g.tgrelid::pg_catalog.regclass || ' has the trigger ' || g.tgname || '; ', ''), '') into v_bad
    from pg_catalog.pg_trigger g
   where g.tgrelid in (pg_catalog.to_regclass('accounts.studio_sign_ins'), pg_catalog.to_regclass('accounts.studio_sign_in_countries'))
     and not g.tgisinternal;
  -- 4c. Who may run them, whose they are, and their search_path.
  for f in
    select p.oid, p.oid::pg_catalog.regprocedure::text as sig, p.prosecdef, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from pg_catalog.pg_proc p
     where p.oid in ('public.admin_mark_ngen_sign_in_fine(timestamptz,text,text,text)'::pg_catalog.regprocedure,
                     'public.admin_set_ngen_countries(uuid,text[],text[],text)'::pg_catalog.regprocedure)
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
    raise exception 'N-Gen sign-ins: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 5. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('nsi.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('nsi.lock_timeout'), false);
