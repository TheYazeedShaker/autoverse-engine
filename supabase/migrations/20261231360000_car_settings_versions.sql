-- 20261231360000_car_settings_versions.sql
-- What was saved for a car's Setup and Interactions in the new admin, version by version, so that "Put back" is
-- one press (docs: the setup editing plan, step 4; ADR 0032). The live settings stay the configurator server's
-- own file: this is the history and what waits to go live, never what a visitor reads.
--
--   public.car_settings_versions              NEW: the edited sections, a row for each save of each configurator
--   public.admin_save_car_settings            write: the next version
--   public.admin_mark_car_settings_live       write: the configurator server took it
--   public.admin_car_settings_versions        read: the versions, and one of them whole
--
-- EACH CONFIGURATOR HAS ITS OWN. A car with one for each country has two histories. One configurator that serves
-- two countries has one. public.configurator_configs and its functions, which keep versions of a car and not of
-- its configurators, are left as they are.
--
-- WHAT WAS LIVE BEFORE is kept too. A save names the live file it was based on, by the server's own fingerprint.
-- If no version went live as that file (the first save, or a change made elsewhere), the save must bring what the
-- file said, and that is kept first as a version of its own. So what a save replaces can always be put back.
--
-- NOBODY SAVES OVER SOMEBODY ELSE. A save names the newest version the person saw; if there is a newer one:
-- PT409. A version goes live only while it is the newest. The configurator server checks its file again itself.
--
-- WHO. The Catalogue's area: its readers read, those who may change it save. The database checks the shape of a
-- document only; what a setting may be is the configurator server's to check, as today.
--
-- Additive: one table, three functions, one trigger, one row of app_auth.audited_tables. Nothing existing is
-- changed. Nothing calls it yet. Safe to run twice (supabase/tests/0076).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('csv.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('csv.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The table.
-- =================================================================================================
create table if not exists public.car_settings_versions (
  id                  uuid        primary key default pg_catalog.gen_random_uuid(),
  configurator_car_id uuid        not null references public.configurator_cars (id) on delete cascade,
  version             integer     not null,
  source              text        not null,
  sections            jsonb       not null,
  based_on            text,
  created_by          uuid        not null,
  created_at          timestamptz not null default pg_catalog.clock_timestamp(),
  live_at             timestamptz,
  live_fingerprint    text,
  constraint car_settings_versions_key unique (configurator_car_id, version),
  constraint car_settings_versions_version_ck check (version >= 1),
  -- admin: saved here. found: what the live file said when it was first changed here.
  constraint car_settings_versions_source_ck check (source in ('admin', 'found')),
  constraint car_settings_versions_sections_ck check (pg_catalog.jsonb_typeof(sections) = 'object'),
  constraint car_settings_versions_live_ck check ((live_at is null) = (live_fingerprint is null)),
  constraint car_settings_versions_based_ck check ((source = 'admin') = (based_on is not null) and (source = 'admin' or live_at is not null))
);
alter table public.car_settings_versions enable row level security;
alter table public.car_settings_versions owner to postgres;
revoke all on table public.car_settings_versions from public, anon, authenticated, service_role;

comment on table public.car_settings_versions is
  'What was saved for each configurator''s Setup and Interactions in the new admin. The live settings are the configurator server''s own file. Read and written through functions only.';
comment on column public.car_settings_versions.based_on is 'The live file''s fingerprint when the change was made. Null for one that was found.';
comment on column public.car_settings_versions.live_fingerprint is 'The file''s fingerprint once this version was in it. Null: it never went live.';

-- The settings themselves are recorded by name only: they are kept here, whole.
insert into app_auth.audited_tables (entity_type, area, key_columns, value_columns) values
  ('public.car_settings_versions', 'catalogue', array['id'],
     array['id', 'configurator_car_id', 'version', 'source', 'created_by', 'created_at', 'live_at'])
on conflict (entity_type) do nothing;
do $trigger$
begin
  if not exists (select 1 from pg_catalog.pg_trigger
                  where tgrelid = 'public.car_settings_versions'::pg_catalog.regclass and tgname = 'car_settings_versions_audit') then
    create trigger car_settings_versions_audit after insert or update or delete on public.car_settings_versions
      for each row execute function app_auth.audit_row();
  end if;
end
$trigger$;

-- =================================================================================================
-- 2. Checks the functions share.
-- =================================================================================================
-- All seven sections, and no other: null for one the file doesn't have, so that putting it back removes it.
create or replace function app_auth.car_settings_sections_ok(p_sections jsonb)
returns boolean
language sql immutable set search_path = '' as $fn$
  select case when pg_catalog.jsonb_typeof(p_sections) = 'object' then
           (select pg_catalog.count(*) = 7 and pg_catalog.bool_and(coalesce(
                     pg_catalog.jsonb_typeof(s.value) in ('null', case s.key
                       when 'ui' then 'object' when 'defaults' then 'object' when 'dayNight' then 'object'
                       when 'interactionBase' then 'object' when 'lightings' then 'array'
                       when 'interactions' then 'array' when 'defaults_lighting' then 'string' end), false))
              from pg_catalog.jsonb_each(p_sections) s)
           and pg_catalog.octet_length(p_sections::text) <= 24000
         else false end
$fn$;
comment on function app_auth.car_settings_sections_ok(jsonb) is
  'Whether a document is the seven edited sections of a car''s settings, each of its own kind or null, at most 24,000 bytes.';

-- The configurator a call is about; `p_lock`: until the end, so two people's saves follow one another.
create or replace function app_auth.configurator_for_settings(p_brand_key text, p_model_key text, p_lock boolean)
returns uuid
language plpgsql volatile set search_path = '' as $fn$
declare
  v_id uuid;
begin
  if p_brand_key is null or p_model_key is null then
    raise exception 'brand_key and model_key are required' using errcode = '22023';
  end if;
  select c.id into v_id
    from public.configurator_cars c
    join public.models m on m.id = c.model_id and m.deleted_at is null
    join public.brands b on b.id = c.brand_id and b.deleted_at is null
   where c.brand_key = p_brand_key and c.model_key = p_model_key;
  if v_id is null then
    raise exception 'no such configurator' using errcode = 'PT404';
  end if;
  if p_lock then
    perform 1 from public.configurator_cars c where c.id = v_id for no key update;
  end if;
  return v_id;
end $fn$;
comment on function app_auth.configurator_for_settings(text, text, boolean) is
  'The configurator with today''s two ids, locked when asked. PT404 when there is none or its car is deleted.';

-- =================================================================================================
-- 3. Save. p_expected_version: the newest the person saw, 0 for none. p_live_sections: what the live file says,
--    needed when no version went live as p_based_on.
-- =================================================================================================
create or replace function public.admin_save_car_settings(
  p_brand_key text, p_model_key text, p_expected_version integer, p_based_on text, p_sections jsonb,
  p_live_sections jsonb default null, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_actor uuid;
  v_car   uuid;
  v_last  integer;
  v_found integer;
  v_new   record;
begin
  select s.user_id into v_actor from app_auth.require_staff('catalogue', 'w') s;
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_expected_version is null or p_expected_version < 0 then
    raise exception 'expected_version must be the newest version you saw, or 0' using errcode = '22023';
  end if;
  if p_based_on is null or p_based_on !~ '^[A-Za-z0-9:_-]{8,128}$' then
    raise exception 'based_on must be the live file''s fingerprint' using errcode = '22023';
  end if;
  if not app_auth.car_settings_sections_ok(p_sections) then
    raise exception 'sections must be the seven sections of a car''s settings' using errcode = '22023';
  end if;
  if p_live_sections is not null and not app_auth.car_settings_sections_ok(p_live_sections) then
    raise exception 'live_sections must be the seven sections of a car''s settings' using errcode = '22023';
  end if;

  v_car := app_auth.configurator_for_settings(p_brand_key, p_model_key, true);
  select coalesce(pg_catalog.max(v.version), 0) into v_last
    from public.car_settings_versions v where v.configurator_car_id = v_car;
  if v_last <> p_expected_version then
    raise exception 'somebody else saved this first: look at it again' using errcode = 'PT409';
  end if;
  if not exists (select 1 from public.car_settings_versions v
                  where v.configurator_car_id = v_car and v.live_fingerprint = p_based_on) then
    if p_live_sections is null then
      raise exception 'what is live now isn''t kept yet: live_sections is required' using errcode = '22023';
    end if;
    v_found := v_last + 1;
    insert into public.car_settings_versions (configurator_car_id, version, source, sections, created_by, live_at, live_fingerprint)
    values (v_car, v_found, 'found', p_live_sections, v_actor, pg_catalog.clock_timestamp(), p_based_on);
    v_last := v_found;
  end if;
  insert into public.car_settings_versions as v (configurator_car_id, version, source, sections, based_on, created_by)
  values (v_car, v_last + 1, 'admin', p_sections, p_based_on, v_actor)
  returning v.version, v.created_at into v_new;
  return pg_catalog.jsonb_build_object('version', v_new.version, 'created_at', v_new.created_at, 'found_version', v_found);
end $fn$;
comment on function public.admin_save_car_settings(text, text, integer, text, jsonb, jsonb, text) is
  'Keeps the next version of a configurator''s Setup and Interactions, not live yet, for staff who may change the catalogue area at aal2. PT409 when somebody else saved first.';

-- =================================================================================================
-- 4. It is live: said by the admin after the configurator server took it. Saying it again changes nothing.
-- =================================================================================================
create or replace function public.admin_mark_car_settings_live(
  p_brand_key text, p_model_key text, p_version integer, p_fingerprint text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_car uuid;
  v     public.car_settings_versions%rowtype;
begin
  perform 1 from app_auth.require_staff('catalogue', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_version is null or p_version < 1 then
    raise exception 'version is required' using errcode = '22023';
  end if;
  if p_fingerprint is null or p_fingerprint !~ '^[A-Za-z0-9:_-]{8,128}$' then
    raise exception 'fingerprint must be the live file''s' using errcode = '22023';
  end if;
  v_car := app_auth.configurator_for_settings(p_brand_key, p_model_key, true);
  select * into v from public.car_settings_versions x where x.configurator_car_id = v_car and x.version = p_version;
  if not found then
    raise exception 'no such version' using errcode = 'PT404';
  end if;
  if v.live_at is not null then
    if v.live_fingerprint <> p_fingerprint then
      raise exception 'this version is already live as another file' using errcode = 'PT409';
    end if;
  else
    if exists (select 1 from public.car_settings_versions x where x.configurator_car_id = v_car and x.version > p_version) then
      raise exception 'there is a newer version: look at it again' using errcode = 'PT409';
    end if;
    update public.car_settings_versions x set live_at = pg_catalog.clock_timestamp(), live_fingerprint = p_fingerprint
     where x.id = v.id returning * into v;
  end if;
  return pg_catalog.jsonb_build_object('version', v.version, 'live_at', v.live_at);
end $fn$;
comment on function public.admin_mark_car_settings_live(text, text, integer, text, text) is
  'Marks the newest version of a configurator''s settings live, for staff who may change the catalogue area at aal2. PT409 when there is a newer one.';

-- =================================================================================================
-- 5. Read: { versions: the newest 50, sections: those of p_version, or null }.
-- =================================================================================================
create or replace function public.admin_car_settings_versions(p_brand_key text, p_model_key text, p_version integer default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_car      uuid;
  v_sections jsonb;
begin
  perform 1 from app_auth.require_staff('catalogue', 'r');
  v_car := app_auth.configurator_for_settings(p_brand_key, p_model_key, false);
  if p_version is not null then
    select v.sections into v_sections from public.car_settings_versions v
     where v.configurator_car_id = v_car and v.version = p_version;
    if not found then
      raise exception 'no such version' using errcode = 'PT404';
    end if;
  end if;
  return pg_catalog.jsonb_build_object(
    'versions', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'version', v.version, 'source', v.source, 'created_at', v.created_at,
               'created_by', app_auth.readable_person_name(v.created_by),
               'live_at', v.live_at, 'live_fingerprint', v.live_fingerprint) order by v.version desc), '[]'::jsonb)
        from (select * from public.car_settings_versions x where x.configurator_car_id = v_car order by x.version desc limit 50) v),
    'sections', v_sections);
end $fn$;
comment on function public.admin_car_settings_versions(text, text, integer) is
  'The newest 50 versions of a configurator''s settings, and one of them whole, for staff who read the catalogue area at aal2.';

-- =================================================================================================
-- 6. Owners and EXECUTE, by name.
-- =================================================================================================
alter function app_auth.car_settings_sections_ok(jsonb) owner to postgres;
alter function app_auth.configurator_for_settings(text, text, boolean) owner to postgres;
alter function public.admin_save_car_settings(text, text, integer, text, jsonb, jsonb, text) owner to postgres;
alter function public.admin_mark_car_settings_live(text, text, integer, text, text) owner to postgres;
alter function public.admin_car_settings_versions(text, text, integer) owner to postgres;
revoke execute on function app_auth.car_settings_sections_ok(jsonb) from public, anon, authenticated, service_role;
revoke execute on function app_auth.configurator_for_settings(text, text, boolean) from public, anon, authenticated, service_role;
revoke execute on function public.admin_save_car_settings(text, text, integer, text, jsonb, jsonb, text) from public, anon, service_role;
revoke execute on function public.admin_mark_car_settings_live(text, text, integer, text, text) from public, anon, service_role;
revoke execute on function public.admin_car_settings_versions(text, text, integer) from public, anon, service_role;
grant  execute on function public.admin_save_car_settings(text, text, integer, text, jsonb, jsonb, text) to authenticated;
grant  execute on function public.admin_mark_car_settings_live(text, text, integer, text, text) to authenticated;
grant  execute on function public.admin_car_settings_versions(text, text, integer) to authenticated;

-- =================================================================================================
-- 7. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad text := '';
  f     record;
begin
  if not (select c.relrowsecurity and pg_catalog.pg_get_userbyid(c.relowner) = 'postgres'
            from pg_catalog.pg_class c where c.oid = 'public.car_settings_versions'::pg_catalog.regclass)
     or exists (select 1 from pg_catalog.pg_policy p where p.polrelid = 'public.car_settings_versions'::pg_catalog.regclass)
     or exists (select 1 from pg_catalog.unnest(array['anon', 'authenticated', 'service_role']) r
                 where pg_catalog.has_table_privilege(r, 'public.car_settings_versions', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')) then
    v_bad := v_bad || 'the table is open; ';
  end if;
  if not exists (select 1 from pg_catalog.pg_trigger t where t.tgrelid = 'public.car_settings_versions'::pg_catalog.regclass
                    and t.tgname = 'car_settings_versions_audit' and t.tgenabled = 'O') then
    v_bad := v_bad || 'a save would not be recorded; ';
  end if;
  for f in
    select p.oid, p.oid::pg_catalog.regprocedure::text as sig, p.prosecdef, w.staff, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from (values ('app_auth.car_settings_sections_ok(jsonb)', false),
                   ('app_auth.configurator_for_settings(text,text,boolean)', false),
                   ('public.admin_save_car_settings(text,text,integer,text,jsonb,jsonb,text)', true),
                   ('public.admin_mark_car_settings_live(text,text,integer,text,text)', true),
                   ('public.admin_car_settings_versions(text,text,integer)', true)) w(sig, staff)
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
    raise exception 'car settings versions: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 8. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('csv.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('csv.lock_timeout'), false);
