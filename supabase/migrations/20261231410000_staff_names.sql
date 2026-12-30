-- 20261231410000_staff_names.sql
-- A staff member's own name (owner, 2026-12-30). Until now only an invite could give one, so most have none,
-- and the pages that say who did something can't.
--
--   public.admin_own_profile        read: the signed-in person's own name, email and last sign-in, and the name the
--                                   current admin has for them, to suggest while they have none here
--   public.admin_set_own_name       write: one's own name. Every active staff member at aal2; only their own row
--   public.admin_set_staff_name     write: another staff member's. Area staff, "change": owner and HR today
--
-- A NAME is 1 to 120 characters on one line, as an invite's, and never an invisible mark that turns the writing
-- direction, which could make it read as another. It can be changed, not taken away.
--
-- AN OWNER'S NAME is changed by an owner only: the profile guard lets nobody else touch an owner's profile.
-- Brand people aren't staff: here they aren't found.
--
-- WHO SEES A NAME is as before (app_auth.readable_person_name): the person, and who reads the staff area.
-- The change log has who changed whose name and when, never the name (app_auth.audited_tables).
--
-- THE CURRENT ADMIN'S NAMES (accounts.staff, by the same sign-in account) are only suggested, never copied.
-- Rows that already say "a member of staff" keep saying it: they were written without a name.
--
-- Additive: four functions. No table, column, policy, trigger or row is created, changed or dropped, and no table
-- is granted. Safe to run twice (supabase/tests/0081).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('snm.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('snm.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The name as it is kept, or null for one that can't be a name.
-- =================================================================================================
create or replace function app_auth.person_name(p_name text)
returns text
language sql immutable set search_path = '' as $fn$
  select n.name from (select pg_catalog.btrim(p_name, U&' \00A0\3000') as name) n
   where pg_catalog.length(n.name) between 1 and 120
     and n.name !~ '[[:cntrl:]]'
     and n.name !~ U&'[\2028-\202E\2066-\2069\200B\FEFF]'
     -- Something to read: not marks and spaces alone.
     and n.name ~ '[^[:space:][:punct:]]'
$fn$;
comment on function app_auth.person_name(text) is
  'A person''s name without the spaces around it, or null when it isn''t 1 to 120 readable characters on one line.';

-- =================================================================================================
-- 2. One's own profile.
-- =================================================================================================
create or replace function public.admin_own_profile()
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_id     uuid;
  v_answer jsonb;
begin
  -- Every role reads the overview, so this is every active staff member at aal2.
  select s.user_id into v_id from app_auth.require_staff('overview', 'r') s;
  select pg_catalog.jsonb_build_object(
           'name', p.display_name,
           'suggested_name', case when p.display_name is null then (
              select app_auth.person_name(a.name) from accounts.staff a
               -- The current admin writes the start of the id for a person it was given no name for.
               where a.user_id = p.id and a.name <> pg_catalog.left(p.id::text, 8)) end,
           'email', u.email,
           'last_sign_in_at', u.last_sign_in_at)
    into v_answer
    from public.profiles p join auth.users u on u.id = p.id
   where p.id = v_id;
  return v_answer;
end $fn$;
comment on function public.admin_own_profile() is
  'The signed-in staff member''s own name, email and last sign-in, and the current admin''s name for them while they have none, at aal2.';

create or replace function public.admin_set_own_name(p_name text, p_expected_name text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_id   uuid;
  v_name text := app_auth.person_name(p_name);
  v_was  text;
begin
  select s.user_id into v_id from app_auth.require_staff('overview', 'r') s;
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if v_name is null then
    raise exception 'name must be 1 to 120 characters, on one line' using errcode = '22023';
  end if;
  select p.display_name into v_was from public.profiles p where p.id = v_id for update;
  if v_was is distinct from p_expected_name then
    raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
  end if;
  update public.profiles p set display_name = v_name where p.id = v_id and p.display_name is distinct from v_name;
  return pg_catalog.jsonb_build_object('name', v_name);
end $fn$;
comment on function public.admin_set_own_name(text, text, text) is
  'Sets the signed-in staff member''s own name, for every active staff member at aal2. PT409 when it isn''t p_expected_name any more.';

-- =================================================================================================
-- 3. Somebody else's.
-- =================================================================================================
create or replace function public.admin_set_staff_name(p_user_id uuid, p_name text, p_expected_name text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_role public.platform_role;
  v_name text := app_auth.person_name(p_name);
  p      record;
begin
  select s.role into v_role from app_auth.require_staff('staff', 'w') s;
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_user_id is null then
    raise exception 'user_id is required' using errcode = '22023';
  end if;
  if v_name is null then
    raise exception 'name must be 1 to 120 characters, on one line' using errcode = '22023';
  end if;
  -- Staff only. The same message for a brand user, somebody without a role and nobody.
  select x.platform_role, x.display_name into p from public.profiles x
   where x.id = p_user_id and x.brand_id is null and x.brand_role is null and x.platform_role is not null for update;
  if not found then
    raise exception 'no such staff member' using errcode = 'PT404';
  end if;
  if p.platform_role = 'superadmin' and v_role <> 'superadmin' then
    raise exception 'only an owner can change an owner''s name' using errcode = 'PT409';
  end if;
  if p.display_name is distinct from p_expected_name then
    raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
  end if;
  update public.profiles x set display_name = v_name where x.id = p_user_id and x.display_name is distinct from v_name;
  return pg_catalog.jsonb_build_object('user_id', p_user_id, 'name', v_name);
end $fn$;
comment on function public.admin_set_staff_name(uuid, text, text, text) is
  'Sets another staff member''s name, for staff who may change the staff area at aal2; an owner''s only by an owner. PT409 when it isn''t p_expected_name any more.';

-- =================================================================================================
-- 4. Owners and EXECUTE, by name.
-- =================================================================================================
alter function app_auth.person_name(text) owner to postgres;
alter function public.admin_own_profile() owner to postgres;
alter function public.admin_set_own_name(text, text, text) owner to postgres;
alter function public.admin_set_staff_name(uuid, text, text, text) owner to postgres;
revoke execute on function app_auth.person_name(text) from public, anon, authenticated, service_role;
revoke execute on function public.admin_own_profile() from public, anon, service_role;
revoke execute on function public.admin_set_own_name(text, text, text) from public, anon, service_role;
revoke execute on function public.admin_set_staff_name(uuid, text, text, text) from public, anon, service_role;
grant  execute on function public.admin_own_profile() to authenticated;
grant  execute on function public.admin_set_own_name(text, text, text) to authenticated;
grant  execute on function public.admin_set_staff_name(uuid, text, text, text) to authenticated;

-- =================================================================================================
-- 5. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad text := '';
  v_n   integer;
  f     record;
begin
  -- "Every active staff member" holds only while every role reads the overview.
  select pg_catalog.count(*) into v_n from pg_catalog.unnest(pg_catalog.enum_range(null::public.platform_role)) r
   where not exists (select 1 from app_auth.role_area_access a where a.role = r and a.area = 'overview' and a.access in ('r', 'rw'));
  if v_n > 0 then
    v_bad := v_bad || v_n || ' role(s) can''t read the overview; ';
  end if;
  if exists (select 1 from app_auth.audited_tables a where a.entity_type = 'public.profiles' and 'display_name' = any (a.value_columns))
     or not exists (select 1 from app_auth.audited_tables a where a.entity_type = 'public.profiles') then
    v_bad := v_bad || 'a name would be written into the change log, or its change not at all; ';
  end if;
  for f in
    select p.oid, p.oid::pg_catalog.regprocedure::text as sig, p.prosecdef, w.staff, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from (values ('app_auth.person_name(text)', false),
                   ('public.admin_own_profile()', true),
                   ('public.admin_set_own_name(text,text,text)', true),
                   ('public.admin_set_staff_name(uuid,text,text,text)', true)) w(sig, staff)
      join pg_catalog.pg_proc p on p.oid = w.sig::pg_catalog.regprocedure
  loop
    if f.owner <> 'postgres' or f.prosecdef <> f.staff or f.config <> 'search_path=""'
       or pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') <> f.staff then
      v_bad := v_bad || f.sig || ' has another owner, search_path or EXECUTE; ';
    end if;
  end loop;
  select v_bad || coalesce(string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; '), '')
    into v_bad from app_auth.adopted_exposure();
  if v_bad <> '' then
    raise exception 'staff names: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 6. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('snm.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('snm.lock_timeout'), false);
