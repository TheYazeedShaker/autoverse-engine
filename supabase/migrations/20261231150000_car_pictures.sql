-- 20261231150000_car_pictures.sql
-- Where the new admin keeps one small picture of each car (A12; ADR 0032 and D7's table). Private: a
-- picture is seen only by signed-in staff who may open the Catalogue. It is made once, from the car's
-- first view in the configurator, when somebody who may change the Catalogue asks. Nothing runs by itself.
--
--   bucket car-pictures                      private, WebP only, at most 200 KB a file
--   app_auth.may_see_car_picture(text)       the Catalogue's readers
--   app_auth.may_save_car_picture(text)      those who may change it, and only a car's own file
--   three policies on storage.objects        see, add, replace; nobody deletes
--
-- A file is "<brand key>.<model key>.webp", the configurator's own ids (public.configurator_cars), so each
-- market side of a car has its own. Those ids hold letters, digits, - and _ only, so the name can't be read
-- two ways. The admin uses the person's own token: no service key, and Storage records who saved each one.
--
-- NOT TOUCHED. The configurator's frames, their keys and its public pages, and every other bucket: each
-- policy names this bucket. No table, column or existing function is created, changed or dropped, and no
-- row but this bucket's. It adds no picture. Safe to run twice (supabase/tests/0054).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('pics.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('pics.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The bucket. An existing one of this name is put back to these settings, never left public.
-- =================================================================================================
insert into storage.buckets as b (id, name, public, file_size_limit, allowed_mime_types)
  values ('car-pictures', 'car-pictures', false, 204800, array['image/webp'])
  on conflict (id) do update
    set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types
  where (b.public, b.file_size_limit, b.allowed_mime_types)
        is distinct from (excluded.public, excluded.file_size_limit, excluded.allowed_mime_types);

-- =================================================================================================
-- 2. Who may. can_read() and can_write() hold the rule: aal2, an active staff profile, a role whose
--    Catalogue area allows it. A policy runs as the signed-in person, who can't read configurator_cars,
--    so these run as their owner and answer only yes or no.
-- =================================================================================================
create or replace function app_auth.may_see_car_picture(p_name text)
returns boolean
language sql stable security definer set search_path = '' as $fn$
  select p_name is not null and app_auth.can_read('catalogue')
$fn$;

create or replace function app_auth.may_save_car_picture(p_name text)
returns boolean
language sql stable security definer set search_path = '' as $fn$
  select app_auth.can_write('catalogue')
     and exists (select 1 from public.configurator_cars c where c.brand_key || '.' || c.model_key || '.webp' = p_name)
$fn$;

alter function app_auth.may_see_car_picture(text)  owner to postgres;
alter function app_auth.may_save_car_picture(text) owner to postgres;
revoke execute on function app_auth.may_see_car_picture(text)  from public, anon, service_role;
revoke execute on function app_auth.may_save_car_picture(text) from public, anon, service_role;
grant  execute on function app_auth.may_see_car_picture(text)  to authenticated;
grant  execute on function app_auth.may_save_car_picture(text) to authenticated;

-- =================================================================================================
-- 3. The policies. Replacing a picture needs all three.
-- =================================================================================================
do $policies$
begin
  if not exists (select 1 from pg_catalog.pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'car_pictures_see') then
    create policy car_pictures_see on storage.objects for select to authenticated
      using (bucket_id = 'car-pictures' and app_auth.may_see_car_picture(name));
  end if;
  if not exists (select 1 from pg_catalog.pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'car_pictures_add') then
    create policy car_pictures_add on storage.objects for insert to authenticated
      with check (bucket_id = 'car-pictures' and app_auth.may_save_car_picture(name));
  end if;
  if not exists (select 1 from pg_catalog.pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'car_pictures_replace') then
    create policy car_pictures_replace on storage.objects for update to authenticated
      using (bucket_id = 'car-pictures' and app_auth.may_save_car_picture(name))
      with check (bucket_id = 'car-pictures' and app_auth.may_save_car_picture(name));
  end if;
end
$policies$;

-- =================================================================================================
-- 4. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad text := '';
  p     record;
  f     record;
begin
  if not exists (select 1 from storage.buckets b where b.id = 'car-pictures' and b.public is false) then
    v_bad := v_bad || 'the bucket is missing or public; ';
  end if;
  if not (select c.relrowsecurity from pg_catalog.pg_class c where c.oid = 'storage.objects'::pg_catalog.regclass) then
    v_bad := v_bad || 'storage.objects has no row-level security; ';
  end if;
  -- A policy that names no bucket opens every bucket, this one too.
  for p in
    select x.policyname from pg_catalog.pg_policies x
     where x.schemaname = 'storage' and x.tablename = 'objects' and x.permissive = 'PERMISSIVE'
       and x.roles && array['public', 'anon', 'authenticated']::name[]
       and coalesce(x.qual, '') || coalesce(x.with_check, '') not like '%bucket_id%'
  loop
    v_bad := v_bad || 'the policy ' || p.policyname || ' covers every bucket; ';
  end loop;
  if (select count(*) from pg_catalog.pg_policies x
       where x.schemaname = 'storage' and x.tablename = 'objects' and x.roles = array['authenticated']::name[]
         and x.policyname in ('car_pictures_see', 'car_pictures_add', 'car_pictures_replace')
         and coalesce(x.qual, x.with_check) like '%car-pictures%') <> 3 then
    v_bad := v_bad || 'the three policies aren''t there as written; ';
  end if;
  for f in
    select v.sig, q.oid, q.prosecdef, pg_catalog.pg_get_userbyid(q.proowner) as owner,
           coalesce(pg_catalog.array_to_string(q.proconfig, ','), '') as config
      from (values ('app_auth.may_see_car_picture(text)'), ('app_auth.may_save_car_picture(text)')) v(sig)
      join pg_catalog.pg_proc q on q.oid = v.sig::pg_catalog.regprocedure
  loop
    if not pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE') then
      v_bad := v_bad || 'EXECUTE on ' || f.sig || ' is not authenticated only; ';
    end if;
    if f.owner <> 'postgres' or f.config <> 'search_path=""' or not f.prosecdef then
      v_bad := v_bad || f.sig || ' is owned by ' || f.owner || ' with ' || f.config || '; ';
    end if;
  end loop;
  if v_bad <> '' then
    raise exception 'car pictures: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 5. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('pics.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('pics.lock_timeout'), false);
