-- Before merging the Brochures page's read (supabase/migrations/20261231150000_brochures_read.sql): what it
-- expects of the live project. Read only: run it in the SQL editor. Every row must say ok = true.
-- It returns counts and names of database objects, never a car's name or a brochure's content.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'admin_brochures doesn''t exist yet' as check_name, count(*) = 0 as ok, count(*)::text as found
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'admin_brochures'
  union all
  -- Line endings don't count: a function pasted from Windows carries \r.
  select 2, 'the helpers it calls are the repository''s', count(*) = 3, count(*) || ' of 3 match'
    from (values
      ('app_auth.require_staff(text,text)', 'bf74750e2eacc0c10a0d6ffcf8ffe2d0'),
      ('app_auth.browser_table_dml()', '63ca2d83936a0603b807e4721eab922b'),
      ('app_auth.adopted_exposure()', 'bda717eb6b92a9bed410aca0d8a409c0')) v(sig, h)
    join pg_proc p on p.oid = to_regprocedure(v.sig) and md5(replace(p.prosrc, E'\r', '')) = v.h
  union all
  select 3, 'the nine tables it reads are there, with row-level security on', count(*) = 9, count(*) || ' of 9'
    from unnest(array['public.brands', 'public.models', 'public.configurator_cars', 'brochures.published', 'brochures.model_ids',
           'brochures.model_copy', 'brochures.model_specs', 'brochures.model_assets', 'brochures.brand_kits']) t
    join pg_class c on c.oid = to_regclass(t) and c.relrowsecurity
  union all
  select 4, 'the columns it reads are there', count(*) = 39, count(*) || ' of 39'
    from (values ('public.configurator_cars', array['brand_id', 'model_id', 'brand_key', 'model_key', 'market_code', 'is_main']),
      ('brochures.published', array['brand_id', 'market', 'model_id', 'design', 'payload', 'at', 'taken_down_at']),
      ('brochures.model_ids', array['admin_model_id', 'brand_id', 'brochure_model_id', 'brochure_brand_id']),
      ('brochures.model_copy', array['brand_id', 'model_id', 'market', 'copy', 'display', 'updated_at']),
      ('brochures.model_specs', array['brand_id', 'model_id', 'figures', 'pending', 'updated_at']),
      ('brochures.model_assets', array['brand_id', 'model_id', 'photos', 'clips', 'updated_at']),
      ('brochures.brand_kits', array['brand_id', 'market', 'design']),
      ('public.models', array['id', 'brand_id', 'deleted_at'])) v(t, cols)
    cross join lateral unnest(v.cols) col
    join pg_attribute a on a.attrelid = to_regclass(v.t) and a.attname = col and not a.attisdropped
  union all
  select 5, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres'
    from pg_roles r where r.rolname = 'postgres'
  union all
  select 6, 'every role that reads the catalogue reads brochures', count(*) = 0, count(*) || ' don''t'
    from app_auth.role_area_access c where c.area = 'catalogue' and c.access in ('r', 'rw')
     and not exists (select 1 from app_auth.role_area_access b where b.role = c.role and b.area = 'brochures' and b.access in ('r', 'rw'))
  union all
  select 7, 'the brochures tables are closed, and no browser role can write a table',
         not exists (select 1 from app_auth.adopted_exposure()) and not exists (select 1 from app_auth.browser_table_dml()), 'adopted schemas and public'
  union all
  select 8, 'for information: brochures published, and cars with content now', true,
         (select count(*) from brochures.published where taken_down_at is null) || ' and ' || (select count(*) from brochures.model_copy)
) x order by n;
rollback;
