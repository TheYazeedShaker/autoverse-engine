-- 20261229110000_staff_accounts.sql
-- What the admin's Users page (A7b) still misses. ADR 0032 (items 3, 10, 12, 14 and the amendment's
-- rule 4), ADR 0031, docs/merge-map/decisions.md D7 to D9. Three functions, nothing else:
--
--   public.staff_admin_change_role   changes one person's staff role      owner only   (staff-admin)
--   public.admin_staff_accounts      email, last active, invite status    area staff   (read only)
--   public.admin_role_matrix         what each role can see               any staff    (read only)
--
-- 1. CHANGE ROLE. app_auth.require_superadmin() first (aal2, active, the role superadmin itself), then
--    the write limit and the audit context, as staff-admin's other functions (20261217090000). Refused:
--    a role that isn't one of the ten (22023); someone who isn't staff, a brand user, or a missing
--    person, all with one message (PT404); yourself, the last active owner, or the role they already
--    have (PT409).
--    TWO OWNERS AT THE SAME MOMENT. The caller's, the person's and every active owner's profile are
--    locked first, always in id order, so two calls wait for each other instead of crossing. After the
--    wait the caller is checked again and the owners are counted again, so an owner who was demoted
--    or switched off meanwhile changes nothing, and one active owner always stays. staff_admin_apply's
--    switch_off locks the same rows: against it one of the two waits, or Postgres stops one.
--    Where they have a row in accounts.staff (still the source of staff status, ADR 0032 item 6) its
--    role changes too, so the Nmesis admin agrees; its sync trigger then finds the profile right.
--    The new role applies on their next request: every staff check reads it from the profile.
--    AUDIT: one staff_admin.change_role entry, with the old role in before and the new one in after,
--    the caller (auth.uid()) as actor, area access. As with every change to these tables, A2's trigger
--    also records the changed row itself.
-- 2. STAFF ACCOUNTS. ADR 0032 (item 10 and the amendment): personal data is read by area, and a
--    person's staff record under the staff area. So emails go to the roles that read staff (owner and
--    HR today) and to nobody else. From the sign-in accounts it returns the email, when they were last
--    active (their last sign-in, or a later refresh of a session they still have) and whether the
--    invite is still pending (they have never signed in, resend's own rule). Staff only: never a brand
--    user or a person with no staff role.
-- 3. ROLE MATRIX. app_auth.role_matrix() as it is, without its three internal columns. Its own check
--    decides: any active staff member at aal2.
--
-- No table, column, policy, trigger, row or existing function is created, changed or dropped, and no
-- table is granted. Safe to run twice (supabase/tests/0043 applies it again and compares).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('a7c.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('a7c.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. Change one person's role.
-- =================================================================================================
create or replace function public.staff_admin_change_role(p_user_id uuid, p_role text,
                                                          p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_caller uuid := app_auth.require_superadmin();
  v_trace  text;
  v_new    record;
  v_target record;
begin
  perform app_auth.take_staff_write();
  v_trace := app_auth.audit_context(p_trace_id);

  if p_user_id is null then
    raise exception 'user id is required' using errcode = '22023';
  end if;
  select r.role, r.nmesis_role into v_new from app_auth.staff_roles r where r.role::text = p_role;
  if not found then
    raise exception 'role must be one of the staff roles' using errcode = '22023';
  end if;

  -- Everyone the decision depends on, in one order. Then who is asking, again: they may have waited
  -- here while someone changed them.
  perform 1
     from public.profiles p
    where p.id in (v_caller, p_user_id) or (p.platform_role = 'superadmin' and p.active)
    order by p.id
      for update;
  perform app_auth.require_superadmin();

  select p.platform_role as role, p.active into v_target
    from public.profiles p
   where p.id = p_user_id and p.brand_id is null and p.brand_role is null and p.platform_role is not null;
  if not found then
    raise exception 'no such staff member' using errcode = 'PT404';
  end if;
  -- The last active owner first, so it is refused with its own reason even for yourself.
  if v_target.role = 'superadmin' and v_target.active and v_new.role <> 'superadmin'
     and not exists (select 1 from public.profiles p
                      where p.platform_role = 'superadmin' and p.active and p.id <> p_user_id) then
    raise exception 'this is the last active owner (superadmin): make someone else an owner first'
      using errcode = 'PT409';
  end if;
  if p_user_id = v_caller then
    raise exception 'you can''t do this to your own account' using errcode = 'PT409';
  end if;
  if v_target.role = v_new.role then
    raise exception 'this person already has this role' using errcode = 'PT409';
  end if;

  update public.profiles p set platform_role = v_new.role where p.id = p_user_id;
  update accounts.staff s set role = v_new.nmesis_role
   where s.user_id = p_user_id and s.role is distinct from v_new.nmesis_role;

  insert into ops.audit_log
    (actor, action, target, actor_id, entity_type, entity_id, before, after, trace_id, area)
  values
    (v_caller::text, 'staff_admin.change_role', p_user_id::text, v_caller, 'auth.users', p_user_id::text,
     pg_catalog.jsonb_build_object('role', v_target.role), pg_catalog.jsonb_build_object('role', v_new.role),
     v_trace, 'access');

  return pg_catalog.jsonb_build_object('user_id', p_user_id, 'role', v_new.role,
                                       'previous_role', v_target.role, 'active', v_target.active);
end $fn$;

comment on function public.staff_admin_change_role(uuid, text, text) is
  'A7b, ADR 0032: an owner at aal2 changes one staff member''s role; never their own, never the last active owner''s. Called by staff-admin.';

-- =================================================================================================
-- 2. The sign-in accounts of the staff, for the staff area.
-- =================================================================================================
create or replace function public.admin_staff_accounts()
returns table (user_id uuid, email text, last_active_at timestamptz, invite_status text)
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_seen jsonb;  -- user id to the last time one of their sessions was refreshed
begin
  perform 1 from app_auth.require_staff('staff', 'r');
  -- Auth's own table: absent, or without this column, in a bare database. refreshed_at is UTC with no zone.
  if exists (select 1 from pg_catalog.pg_attribute a
              where a.attrelid = pg_catalog.to_regclass('auth.sessions') and a.attname = 'refreshed_at'
                and a.atttypid = 'pg_catalog.timestamp'::pg_catalog.regtype and not a.attisdropped) then
    execute $q$
      select pg_catalog.jsonb_object_agg(x.user_id, x.seen)
        from (select s.user_id, max(s.refreshed_at) at time zone 'UTC' as seen
                from auth.sessions s join public.profiles p on p.id = s.user_id
               where p.platform_role is not null and s.refreshed_at is not null
               group by s.user_id) x $q$ into v_seen;
  end if;
  return query
    select p.id, u.email::text,
           greatest(u.last_sign_in_at, (v_seen ->> p.id::text)::timestamptz),
           case when u.last_sign_in_at is null then 'pending' else 'accepted' end
      from public.profiles p
      join auth.users u on u.id = p.id
     where p.platform_role is not null and p.brand_id is null and p.brand_role is null
     order by p.id;
end $fn$;

comment on function public.admin_staff_accounts() is
  'A7b, ADR 0032: each staff member''s email, last activity and invite status, for staff who read the staff area at aal2.';

-- =================================================================================================
-- 3. What each role can see.
-- =================================================================================================
create or replace function public.admin_role_matrix()
returns table (role text, role_label text, role_description text, area text, area_label text, access text)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  -- Refuses anyone but an active staff member at aal2 (42501). In its order: roles, then areas.
  return query
    select m.role, m.role_label, m.role_description, m.area, m.area_label, m.access
      from app_auth.role_matrix() m;
end $fn$;

comment on function public.admin_role_matrix() is
  'A7b, ADR 0032: app_auth.role_matrix() for the admin, read only.';

-- =================================================================================================
-- 4. Owners and EXECUTE, by name: authenticated only.
-- =================================================================================================
alter function public.staff_admin_change_role(uuid, text, text) owner to postgres;
alter function public.admin_staff_accounts()                    owner to postgres;
alter function public.admin_role_matrix()                       owner to postgres;

revoke execute on function public.staff_admin_change_role(uuid, text, text) from public, anon, service_role;
revoke execute on function public.admin_staff_accounts() from public, anon, service_role;
revoke execute on function public.admin_role_matrix() from public, anon, service_role;
grant execute on function public.staff_admin_change_role(uuid, text, text) to authenticated;
grant execute on function public.admin_staff_accounts() to authenticated;
grant execute on function public.admin_role_matrix() to authenticated;

-- =================================================================================================
-- 5. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad text := '';
  f     record;
begin
  if not pg_catalog.has_column_privilege('postgres', 'auth.users', 'email', 'SELECT')
     or not pg_catalog.has_column_privilege('postgres', 'auth.users', 'last_sign_in_at', 'SELECT') then
    v_bad := v_bad || 'postgres can''t read auth.users; ';
  end if;
  if pg_catalog.to_regclass('auth.sessions') is not null
     and not pg_catalog.has_table_privilege('postgres', 'auth.sessions', 'SELECT') then
    v_bad := v_bad || 'postgres can''t read auth.sessions; ';
  end if;
  for f in
    select p.oid, p.oid::pg_catalog.regprocedure::text as sig, p.prosecdef,
           pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from pg_catalog.pg_proc p
     where p.oid in ('public.staff_admin_change_role(uuid,text,text)'::pg_catalog.regprocedure,
                     'public.admin_staff_accounts()'::pg_catalog.regprocedure,
                     'public.admin_role_matrix()'::pg_catalog.regprocedure)
  loop
    if pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE')
       or not pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE')
       or not f.prosecdef or f.owner <> 'postgres' or f.config <> 'search_path=""' then
      v_bad := v_bad || f.sig || ' has the wrong owner, settings or EXECUTE; ';
    end if;
  end loop;
  -- DB-1's assert still holds.
  select v_bad || coalesce(string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; '), '')
    into v_bad from app_auth.adopted_exposure();
  if v_bad <> '' then
    raise exception 'A7b: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 6. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('a7c.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('a7c.lock_timeout'), false);
