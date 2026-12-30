-- 20261231420000_staff_names_seen.sql
-- Every active staff member sees their colleagues' names (owner, 2026-12-30). Until now only the person themself
-- and who reads the staff area did, so everybody else read "a colleague" beside other people's work.
--
--   app_auth.readable_person_name(uuid)   replaced: a staff member's name for every active staff member at aal2
--
-- It is the one place the admin's reads take a name from: the change log, a lead's history, the saved versions of
-- a car's settings, the catalogue's imports. They give it in the same column as before, and null for no name.
--
-- A NAME AND NOTHING ELSE. No email, no role, and not whether somebody is switched off: a person who left keeps
-- their name on what they did. The staff list, its emails and the change log's own staff rows stay with who reads
-- the staff area; the profiles table's policies aren't touched.
-- NEVER A CLIENT'S PERSON. Brand people's names stay with who reads the clients area, as before; so does somebody
-- with neither a brand nor a role with who reads the staff area.
--
-- No table, column, policy, grant or row is changed. Safe to run twice (supabase/tests/0082).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('sns.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('sns.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The name. app_auth.staff_role() is the caller's role, only while they are active staff at aal2.
-- =================================================================================================
create or replace function app_auth.readable_person_name(p_id uuid)
returns text
language sql stable set search_path = '' as $fn$
  select nullif(pg_catalog.btrim(p.display_name), '')
    from public.profiles p
   where p.id = p_id
     and (p.id = auth.uid()
          or case when p.brand_id is not null or p.brand_role is not null then app_auth.can_read('clients')
                  when p.platform_role is not null then app_auth.staff_role() is not null
                  else app_auth.can_read('staff') end)
$fn$;
comment on function app_auth.readable_person_name(uuid) is
  'A person''s display name, or null: a staff member''s for every active staff member at aal2, a client''s person''s for who reads the clients area. Called by the admin''s reads only.';

alter function app_auth.readable_person_name(uuid) owner to postgres;
revoke execute on function app_auth.readable_person_name(uuid) from public, anon, authenticated, service_role;

-- =================================================================================================
-- 2. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad text := '';
  f     record;
begin
  select p.prosecdef, pg_catalog.pg_get_userbyid(p.proowner) as owner, coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
    into strict f from pg_catalog.pg_proc p where p.oid = 'app_auth.readable_person_name(uuid)'::pg_catalog.regprocedure;
  if f.owner <> 'postgres' or f.prosecdef or f.config <> 'search_path=""'
     or exists (select 1 from pg_catalog.unnest(array['anon', 'authenticated', 'service_role']) r
                 where pg_catalog.has_function_privilege(r, 'app_auth.readable_person_name(uuid)', 'EXECUTE')) then
    v_bad := v_bad || 'the function has another owner, search_path or EXECUTE; ';
  end if;
  -- The table's own rule stays the stricter one: a browser still can't list the staff.
  if (select pg_catalog.count(*) from pg_catalog.pg_policies p
       where p.schemaname = 'public' and p.tablename = 'profiles' and p.policyname = 'profiles_self_read' and p.qual like '%can_read(''staff''%') <> 1 then
    v_bad := v_bad || 'the profiles'' own policy isn''t as this repo has it; ';
  end if;
  if v_bad <> '' then
    raise exception 'staff names seen: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 3. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('sns.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('sns.lock_timeout'), false);
