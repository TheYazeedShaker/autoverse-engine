-- 20261216200000_staff_admin.sql
-- A7a: the database side of the staff-admin edge function (services/staff-admin). ADR 0032 items
-- 3 and 14, ADR 0031, docs/merge-map/decisions.md D6 to D9. Builds on A2's objects (profiles,
-- app_auth.staff_may, app_auth.audit_row, ops.audit_log) and A4a's helpers (require_staff,
-- take_staff_write, audit_context) without changing them.
--
-- staff-admin is superadmin only. It holds the service role, but only for the Auth admin calls the
-- database can't make (sending an invite, deleting a TOTP factor). Everything else runs here, under
-- the CALLER's JWT, so the profile guard and the audit trigger see the real caller (ADR 0032 item
-- 14: staff-admin writes profiles only through the user-JWT RPC path):
--   1. app_auth.require_superadmin(): A4a's require_staff('access', 'w') (signed in at aal2, an
--      active staff profile, a role that may change the access area), and the role must be
--      superadmin itself, whatever the table says about the access area later. Returns the
--      caller's id. Every function below calls it first;
--   2. public.staff_admin_caller(): the edge function's gate. It returns the caller's id only when
--      require_superadmin passes, and raises 42501 otherwise. The function makes no service-role
--      call before this answers;
--   3. public.staff_admin_invite(user_id, role, display_name, trace_id): after Auth has sent the
--      invite, gives the invited user's profile its staff role (active). Only for someone who has
--      never signed in and is not a brand user, so it can't be used to change a working account's
--      role. Calling it again for the same pending invite updates it;
--   4. public.staff_admin_apply(action, user_id, trace_id), for one person who is staff (a profile
--      with no brand), never the caller:
--      - resend: checks they have a staff role and have never signed in, and returns their email
--        to the function, which asks Auth to send the invite again;
--      - switch_off: profiles.active = false (and accounts.staff.active = false where they have a
--        row, as that table is still the source of staff status until A7b), and signs them out
--        everywhere: their sessions and refresh tokens are deleted. Refused for the last active
--        superadmin. Their access ends at once, as every staff helper checks active (ADR 0032
--        item 3); an access token they still hold can't do anything a staff check guards;
--      - switch_on: the reverse, for someone with a staff role. Sessions stay signed out;
--      - reset_totp: the checks only; the function then deletes their TOTP factors through Auth;
--      - sign_out: signs them out everywhere (the function calls it after reset_totp);
--   5. app_auth.revoke_sessions(user_id): the sign-out. Auth's admin API signs a user out only with
--      that user's own token, and a ban leaves their sessions in place, so the sessions and refresh
--      tokens are deleted here (as deleting the user would);
--   6. app_auth.staff_admin_audit(action, user_id, after): one ops.audit_log row per call, with
--      the caller (auth.uid(), never an argument) as actor, entity auth.users, area access, the
--      trace id, and only ids, roles, on/off and counts (never an email or a name). The profile
--      and accounts.staff changes are recorded by A2's audit trigger as well.
--
-- Each public function: require_superadmin, then take_staff_write (the per-user write limit; not
-- the gate, which writes nothing), then audit_context(trace_id), then its checks and writes, all in
-- one transaction. Refusals: 42501 (not a superadmin), 22023 (a bad argument), PT404 (no such
-- staff member), PT409 (yourself, the last superadmin, already signed in, a brand user).
--
-- Grants: EXECUTE on the three public functions to authenticated, by name; revoked from PUBLIC,
-- anon and service_role. The app_auth helpers: EXECUTE revoked from everyone. No table, view or
-- policy is created or changed, and nothing is granted on a table.
--
-- Safe to run twice: only functions, replaced by identical ones, and their grants.
-- supabase/tests/0036 applies it a second time and compares.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('a7a.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('a7a.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. require_superadmin: the one access decision for staff-admin.
-- =================================================================================================
create or replace function app_auth.require_superadmin()
returns uuid
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_uid  uuid;
  v_role public.platform_role;
begin
  -- Raises 42501, saying which check failed, for no user, below aal2, no or a switched-off profile,
  -- not staff, or a role that can't change the access area.
  select s.user_id, s.role into v_uid, v_role from app_auth.require_staff('access', 'w') s;
  if v_role is distinct from 'superadmin' then
    raise exception 'not allowed: only an owner (superadmin) can manage staff accounts'
      using errcode = '42501';
  end if;
  return v_uid;
end $fn$;

-- =================================================================================================
-- 2. The gate the edge function calls before anything else.
-- =================================================================================================
create or replace function public.staff_admin_caller()
returns uuid
language plpgsql stable security definer set search_path = '' as $fn$
begin
  return app_auth.require_superadmin();
end $fn$;

-- =================================================================================================
-- 5. The sign-out: every session and refresh token of the user, deleted. Returns how many sessions
--    went. A table Auth hasn't created (a bare database) is skipped; one this function's owner may
--    not delete from fails the whole call, so nothing is half done.
-- =================================================================================================
create or replace function app_auth.revoke_sessions(p_user_id uuid)
returns integer
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_sessions integer := 0;
begin
  if p_user_id is null then
    raise exception 'revoke_sessions: user id is required' using errcode = '22023';
  end if;
  if pg_catalog.to_regclass('auth.sessions') is not null then
    -- Their refresh tokens go with them (auth.refresh_tokens.session_id cascades).
    delete from auth.sessions s where s.user_id = p_user_id;
    get diagnostics v_sessions = row_count;
  end if;
  if pg_catalog.to_regclass('auth.refresh_tokens') is not null then
    -- Tokens issued before sessions existed carry no session.
    delete from auth.refresh_tokens r where r.user_id = p_user_id::text;
  end if;
  return v_sessions;
end $fn$;

-- =================================================================================================
-- 6. One audit row per staff-admin call. The actor is the verified caller (auth.uid()); the trace
--    id is the one audit_context set. `after` holds ids, roles, on/off and counts only.
--    Runs as its owner (postgres), so A2's insert trigger keeps the new columns.
-- =================================================================================================
create or replace function app_auth.staff_admin_audit(p_action text, p_user_id uuid, p_after jsonb)
returns void
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_actor uuid := auth.uid();
  v_trace text := nullif(pg_catalog.current_setting('app.trace_id', true), '');
begin
  if v_actor is null then
    raise exception 'not allowed: a staff-admin change needs its actor' using errcode = '42501';
  end if;
  if v_trace is not null and v_trace !~ '^[A-Za-z0-9-]{8,64}$' then
    v_trace := null;
  end if;
  insert into ops.audit_log
    (actor, action, target, actor_id, entity_type, entity_id, before, after, trace_id, area)
  values
    (v_actor::text, 'staff_admin.' || p_action, p_user_id::text, v_actor, 'auth.users',
     p_user_id::text, null, p_after, v_trace, 'access');
end $fn$;

-- =================================================================================================
-- 3. The invite's profile. Auth has already created the user and sent the email; this gives the
--    profile its staff role, active, so the person is staff from their first sign-in at aal2.
-- =================================================================================================
create or replace function public.staff_admin_invite(p_user_id uuid, p_role text,
                                                     p_display_name text default null,
                                                     p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_caller  uuid := app_auth.require_superadmin();
  v_role    public.platform_role;
  v_name    text := nullif(pg_catalog.btrim(p_display_name), '');
  v_user    record;
  v_profile record;
  v_row     jsonb;
begin
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);

  if p_user_id is null then
    raise exception 'user id is required' using errcode = '22023';
  end if;
  select r.role into v_role from app_auth.staff_roles r where r.role::text = p_role;
  if v_role is null then
    raise exception 'role must be one of the staff roles' using errcode = '22023';
  end if;
  if v_name is not null and (pg_catalog.length(v_name) > 120 or v_name ~ '[[:cntrl:]]') then
    raise exception 'display name must be at most 120 characters, on one line' using errcode = '22023';
  end if;
  if p_user_id = v_caller then
    raise exception 'you can''t invite yourself' using errcode = 'PT409';
  end if;

  select u.id, u.last_sign_in_at into v_user from auth.users u where u.id = p_user_id;
  if not found then
    raise exception 'no such user' using errcode = 'PT404';
  end if;
  if v_user.last_sign_in_at is not null then
    raise exception 'this person has already signed in: change their role on the Users page instead'
      using errcode = 'PT409';
  end if;
  select p.brand_id, p.brand_role into v_profile from public.profiles p where p.id = p_user_id for update;
  if found and (v_profile.brand_id is not null or v_profile.brand_role is not null) then
    raise exception 'this person is a brand user, not staff' using errcode = 'PT409';
  end if;

  -- One statement. The profile guard sees the caller (a superadmin) and the audit trigger records
  -- the insert or update with the caller as actor.
  insert into public.profiles as p (id, platform_role, active, display_name)
  values (p_user_id, v_role, true, v_name)
  on conflict (id) do update
     set platform_role = excluded.platform_role,
         active        = true,
         display_name  = coalesce(excluded.display_name, p.display_name)
  returning pg_catalog.jsonb_build_object('user_id', p.id, 'role', p.platform_role, 'active', p.active)
    into v_row;

  perform app_auth.staff_admin_audit('invite', p_user_id,
    pg_catalog.jsonb_build_object('role', v_role, 'active', true));
  return v_row;
end $fn$;

-- =================================================================================================
-- 4. The other actions, on one staff member who isn't the caller.
-- =================================================================================================
create or replace function public.staff_admin_apply(p_action text, p_user_id uuid,
                                                    p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_caller   uuid := app_auth.require_superadmin();
  v_target   record;
  v_user     record;
  v_sessions integer;
  v_result   jsonb;
begin
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);

  if p_action is null
     or p_action not in ('resend', 'switch_off', 'switch_on', 'reset_totp', 'sign_out') then
    raise exception 'action must be resend, switch_off, switch_on, reset_totp or sign_out'
      using errcode = '22023';
  end if;
  if p_user_id is null then
    raise exception 'user id is required' using errcode = '22023';
  end if;

  -- Staff only: a profile with no brand. The same message for a brand user and a missing one.
  select p.id, p.platform_role, p.active into v_target
    from public.profiles p
   where p.id = p_user_id and p.brand_id is null and p.brand_role is null
     for update;
  if not found then
    raise exception 'no such staff member' using errcode = 'PT404';
  end if;

  -- The last active owner first, so it is refused with its own reason even for yourself.
  if p_action = 'switch_off' and v_target.platform_role = 'superadmin' and v_target.active then
    perform 1 from public.profiles p where p.platform_role = 'superadmin' and p.active for update;
    if not exists (select 1 from public.profiles p
                    where p.platform_role = 'superadmin' and p.active and p.id <> p_user_id) then
      raise exception 'this is the last active owner (superadmin): switch someone else on as owner first'
        using errcode = 'PT409';
    end if;
  end if;
  if p_user_id = v_caller then
    raise exception 'you can''t do this to your own account' using errcode = 'PT409';
  end if;

  if p_action = 'resend' then
    select u.email, u.last_sign_in_at into v_user from auth.users u where u.id = p_user_id;
    if not found or v_target.platform_role is null then
      raise exception 'no such staff member' using errcode = 'PT404';
    end if;
    if v_user.last_sign_in_at is not null then
      raise exception 'this person has already accepted the invite and signed in' using errcode = 'PT409';
    end if;
    if v_user.email is null then
      raise exception 'this person has no email address to send the invite to' using errcode = 'PT409';
    end if;
    perform app_auth.staff_admin_audit('resend', p_user_id,
      pg_catalog.jsonb_build_object('role', v_target.platform_role));
    -- The email goes to the edge function only, for Auth's invite call.
    return pg_catalog.jsonb_build_object('user_id', p_user_id, 'action', p_action, 'email', v_user.email);
  end if;

  if p_action = 'switch_off' then
    if v_target.active then
      update public.profiles p set active = false where p.id = p_user_id;
    end if;
    -- accounts.staff is still the source of staff status (ADR 0032 item 6): switched off there
    -- too, so the old admin agrees. Its sync trigger finds the profile already off.
    update accounts.staff s set active = false where s.user_id = p_user_id and s.active;
    v_sessions := app_auth.revoke_sessions(p_user_id);
    v_result := pg_catalog.jsonb_build_object('role', v_target.platform_role, 'active', false,
                                              'sessions_revoked', v_sessions);
  elsif p_action = 'switch_on' then
    if v_target.platform_role is null then
      raise exception 'this person has no staff role: invite them with a role instead' using errcode = 'PT409';
    end if;
    if not v_target.active then
      update public.profiles p set active = true where p.id = p_user_id;
    end if;
    update accounts.staff s set active = true where s.user_id = p_user_id and not s.active;
    v_result := pg_catalog.jsonb_build_object('role', v_target.platform_role, 'active', true);
  elsif p_action = 'reset_totp' then
    -- The function deletes the factors through Auth next, then calls sign_out.
    v_result := pg_catalog.jsonb_build_object('role', v_target.platform_role);
  else -- sign_out
    v_sessions := app_auth.revoke_sessions(p_user_id);
    v_result := pg_catalog.jsonb_build_object('sessions_revoked', v_sessions);
  end if;

  perform app_auth.staff_admin_audit(p_action, p_user_id, v_result);
  return v_result || pg_catalog.jsonb_build_object('user_id', p_user_id, 'action', p_action);
end $fn$;

-- =================================================================================================
-- 7. Grants, by name. The three public functions to authenticated only; the helpers to nobody.
-- =================================================================================================
alter function app_auth.require_superadmin() owner to postgres;
alter function app_auth.revoke_sessions(uuid) owner to postgres;
alter function app_auth.staff_admin_audit(text, uuid, jsonb) owner to postgres;
alter function public.staff_admin_caller() owner to postgres;
alter function public.staff_admin_invite(uuid, text, text, text) owner to postgres;
alter function public.staff_admin_apply(text, uuid, text) owner to postgres;

revoke execute on function app_auth.require_superadmin() from public, anon, authenticated, service_role;
revoke execute on function app_auth.revoke_sessions(uuid) from public, anon, authenticated, service_role;
revoke execute on function app_auth.staff_admin_audit(text, uuid, jsonb) from public, anon, authenticated, service_role;

revoke execute on function public.staff_admin_caller() from public, anon, service_role;
revoke execute on function public.staff_admin_invite(uuid, text, text, text) from public, anon, service_role;
revoke execute on function public.staff_admin_apply(text, uuid, text) from public, anon, service_role;
grant execute on function public.staff_admin_caller() to authenticated;
grant execute on function public.staff_admin_invite(uuid, text, text, text) to authenticated;
grant execute on function public.staff_admin_apply(text, uuid, text) to authenticated;

-- =================================================================================================
-- 8. DB-1's assert still holds, then the settings from section 0 are restored.
-- =================================================================================================
do $$
declare bad text;
begin
  select string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; ')
    into bad from app_auth.adopted_exposure();
  if bad is not null then
    raise exception 'A7a: the adopted schemas are exposed: %', bad;
  end if;
  raise notice 'A7a: staff-admin''s three functions, EXECUTE to authenticated only; its helpers to nobody';
end $$;

select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('a7a.lock_timeout'), false);
select pg_catalog.set_config('search_path', pg_catalog.current_setting('a7a.search_path'), false);
