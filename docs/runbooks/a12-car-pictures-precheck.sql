-- Before merging supabase/migrations/20261231150000_car_pictures.sql: what it expects of the live project.
-- Read only: run it in the SQL editor. Every row must say ok = true. It names buckets and policies, never a file.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'no bucket called car-pictures yet' as check_name, count(*) = 0 as ok, count(*)::text as found
    from storage.buckets b where b.id = 'car-pictures' or b.name = 'car-pictures'
  union all
  select 2, 'files are closed unless a policy opens them', bool_and(c.relrowsecurity), 'row-level security on storage.objects'
    from pg_class c where c.oid = to_regclass('storage.objects')
  union all
  select 3, 'no policy opens every bucket at once', count(*) = 0, coalesce(string_agg(p.policyname, ', '), 'none')
    from pg_policies p
   where p.schemaname = 'storage' and p.tablename = 'objects' and p.permissive = 'PERMISSIVE'
     and p.roles && array['public', 'anon', 'authenticated']::name[]
     and coalesce(p.qual, '') || coalesce(p.with_check, '') not like '%bucket_id%'
  union all
  -- Supabase lets a migration add policies there without owning it. If it doesn't, the merge changes nothing.
  select 4, 'for information: who owns the files'' table', true, pg_get_userbyid(c.relowner)
    from pg_class c where c.oid = to_regclass('storage.objects')
  union all
  select 5, 'the two access checks and the cars'' table are there',
         to_regprocedure('app_auth.can_read(text)') is not null and to_regprocedure('app_auth.can_write(text)') is not null
           and to_regclass('public.configurator_cars') is not null, 'three objects'
  union all
  select 6, 'who may ' || w.what || ' the Catalogue', string_agg(a.role::text, ',' order by a.role::text) = w.roles, string_agg(a.role::text, ',' order by a.role::text)
    from (values ('open', array['r', 'rw'], 'advisor,artist,marketing,ops,read_only,sales,superadmin,tech'),
                 ('change', array['rw'], 'artist,ops,superadmin,tech')) w(what, access, roles)
    join app_auth.role_area_access a on a.area = 'catalogue' and a.access = any (w.access)
   group by w.what, w.roles
  union all
  select 7, 'every car''s ids fit a file name', count(*) = 0, count(*) || ' don''t'
    from public.configurator_cars c where c.brand_key !~ '^[A-Za-z0-9_-]{1,64}$' or c.model_key !~ '^[A-Za-z0-9_-]{1,64}$'
  union all
  select 8, 'for information: pictures there will be at most', true, count(*)::text from public.configurator_cars
) x order by n, check_name;
rollback;
