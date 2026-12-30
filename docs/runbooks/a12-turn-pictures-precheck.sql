-- Before merging supabase/migrations/20261231350000_turn_pictures.sql: what it expects of the live project.
-- Read only: run it in the SQL editor. Every row must say ok = true. It names objects and roles, never a file.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'the pictures'' bucket is private, WebP only, 200 KB' as check_name, count(*) = 1 as ok, count(*)::text as found
    from storage.buckets b where b.id = 'car-pictures' and b.public is false and b.file_size_limit = 204800
     and b.allowed_mime_types = array['image/webp']
  union all
  select 2, 'its three policies ask the two rules', count(*) = 3, coalesce(string_agg(p.policyname, ', ' order by p.policyname), 'none')
    from pg_policies p
   where p.schemaname = 'storage' and p.tablename = 'objects' and p.roles = array['authenticated']::name[]
     and ((p.policyname = 'car_pictures_see' and p.qual like '%may_see_car_picture%')
       or (p.policyname = 'car_pictures_add' and p.with_check like '%may_save_car_picture%')
       or (p.policyname = 'car_pictures_replace' and p.qual like '%may_save_car_picture%' and p.with_check like '%may_save_car_picture%'))
  union all
  select 3, 'the rule it replaces is there, and not changed yet', coalesce(bool_and(p.prosecdef and p.prosrc not like '%turn/%'), false),
         count(*) || ' function'
    from pg_proc p where p.oid = to_regprocedure('app_auth.may_save_car_picture(text)')
  union all
  select 4, 'who may change the Catalogue', string_agg(a.role::text, ',' order by a.role::text) = 'artist,ops,superadmin,tech',
         string_agg(a.role::text, ',' order by a.role::text)
    from app_auth.role_area_access a where a.area = 'catalogue' and a.access = 'rw'
  union all
  select 5, 'every car''s ids fit a file name', count(*) = 0, count(*) || ' don''t'
    from public.configurator_cars c where c.brand_key !~ '^[A-Za-z0-9_-]{1,64}$' or c.model_key !~ '^[A-Za-z0-9_-]{1,64}$'
  union all
  select 6, 'no turn picture yet', count(*) = 0, count(*)::text
    from storage.objects o where o.bucket_id = 'car-pictures' and o.name like 'turn/%'
) x order by n;
rollback;
