-- 20261231350000_turn_pictures.sql
-- The private bucket car-pictures (20261231150000) also takes a car's turn pictures: the ones the Interactions
-- tab shows its buttons on (A12). Each is made once and kept, so opening the page again costs nothing more.
--
--   app_auth.may_save_car_picture(text)   replaced: says yes to one more kind of name, for the same roles
--
-- The names it takes, and no other:
--   <brand key>.<model key>.webp                              the car's own picture, as before
--   turn/<brand key>.<model key>.<8 hex>.<number>.webp        one picture of its turn. The hex stands for the
--                                                             colour and trim it turns in, the number is 1 to 999
-- The two keys must be one real car's (public.configurator_cars), as before; they hold no dot and no slash, so
-- a name can't be read two ways.
--
-- NOT TOUCHED. The bucket (private, WebP, 200 KB), its three policies, who may see a picture, every other
-- bucket, and every table. Nobody may delete a picture, as before. Safe to run twice (supabase/tests/0075).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('turn.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('turn.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The rule. The role is asked first, so nobody else is told whether a car exists.
-- =================================================================================================
create or replace function app_auth.may_save_car_picture(p_name text)
returns boolean
language sql stable security definer set search_path = '' as $fn$
  select app_auth.can_write('catalogue')
     and exists (
       select 1 from public.configurator_cars c
        where c.brand_key || '.' || c.model_key || '.webp' = p_name
           or (p_name ~ '^turn/[A-Za-z0-9_-]{1,64}[.][A-Za-z0-9_-]{1,64}[.][0-9a-f]{8}[.][1-9][0-9]{0,2}[.]webp$'
               and pg_catalog.split_part(p_name, '.', 1) = 'turn/' || c.brand_key
               and pg_catalog.split_part(p_name, '.', 2) = c.model_key))
$fn$;

alter function app_auth.may_save_car_picture(text) owner to postgres;
revoke execute on function app_auth.may_save_car_picture(text) from public, anon, service_role;
grant  execute on function app_auth.may_save_car_picture(text) to authenticated;

-- =================================================================================================
-- 2. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad text := '';
  f     record;
begin
  if not exists (select 1 from storage.buckets b where b.id = 'car-pictures' and b.public is false
                    and b.file_size_limit = 204800 and b.allowed_mime_types = array['image/webp']) then
    v_bad := v_bad || 'the bucket isn''t private, WebP only and 200 KB; ';
  end if;
  if (select count(*) from pg_catalog.pg_policies x
       where x.schemaname = 'storage' and x.tablename = 'objects' and x.roles = array['authenticated']::name[]
         and ((x.policyname = 'car_pictures_see' and x.cmd = 'SELECT' and x.qual like '%may_see_car_picture%')
           or (x.policyname = 'car_pictures_add' and x.cmd = 'INSERT' and x.with_check like '%may_save_car_picture%')
           or (x.policyname = 'car_pictures_replace' and x.cmd = 'UPDATE' and x.qual like '%may_save_car_picture%'
               and x.with_check like '%may_save_car_picture%'))
         and coalesce(x.qual, x.with_check) like '%car-pictures%') <> 3 then
    v_bad := v_bad || 'the bucket''s three policies aren''t there as written; ';
  end if;
  select q.oid, q.prosecdef, pg_catalog.pg_get_userbyid(q.proowner) as owner,
         coalesce(pg_catalog.array_to_string(q.proconfig, ','), '') as config
    into strict f from pg_catalog.pg_proc q where q.oid = 'app_auth.may_save_car_picture(text)'::pg_catalog.regprocedure;
  if not pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE')
     or pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
     or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE') then
    v_bad := v_bad || 'EXECUTE is not authenticated only; ';
  end if;
  if f.owner <> 'postgres' or f.config <> 'search_path=""' or not f.prosecdef then
    v_bad := v_bad || 'the function is owned by ' || f.owner || ' with ' || f.config || '; ';
  end if;
  if v_bad <> '' then
    raise exception 'turn pictures: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 3. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('turn.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('turn.lock_timeout'), false);
