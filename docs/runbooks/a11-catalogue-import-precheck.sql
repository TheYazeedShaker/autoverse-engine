-- Before merging supabase/migrations/20261231110000_catalogue_import.sql (A11, the one-button import): what
-- it expects of the live project. Read only: run it in the SQL editor. Every row must say ok = true.
-- It returns counts and names of database objects, never a car's name or a price.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'its two tables and eleven functions don''t exist yet' as check_name,
         (select count(*) from pg_proc p join pg_namespace s on s.oid = p.pronamespace
           where (s.nspname, p.proname) in (('public', 'catalogue_import_snapshot'), ('public', 'catalogue_import_store'),
             ('public', 'admin_catalogue_links'), ('public', 'admin_catalogue_import'), ('public', 'admin_catalogue_import_check'), ('public', 'admin_catalogue_import_approve'),
             ('app_auth', 'catalogue_snapshot'), ('app_auth', 'apply_catalogue_plan'), ('app_auth', 'expect_plan_rows'),
             ('app_auth', 'require_owner'), ('app_auth', 'catalogue_import_abandoned')))
         + (to_regclass('public.catalogue_imports') is not null)::int + (to_regclass('public.configurator_cars') is not null)::int = 0 as ok,
         'none expected' as found
  union all
  -- Line endings don't count: a function pasted from Windows carries \r.
  select 2, 'the helpers it calls are the repository''s', count(*) = 7, count(*) || ' of 7 match'
    from (values
      ('app_auth.require_staff(text,text)', 'bf74750e2eacc0c10a0d6ffcf8ffe2d0'),
      ('app_auth.take_staff_write()', 'b1c322fbd41f9788c0c520578ef51426'),
      ('app_auth.audit_context(text)', 'a438d61e813cc4479f5f6b7e1e1b5ce5'),
      ('app_auth.audit_row()', '6ab89d0308a1b980ec1e50e513ec3600'),
      ('app_auth.readable_person_name(uuid)', '22d70fb5997ec903bfca8368537b8b17'),
      ('app_auth.set_updated_at()', '2087ee763cae5a840d5f9851ac4e1eb8'),
      ('app_auth.browser_table_dml()', '63ca2d83936a0603b807e4721eab922b')) v(sig, h)
    join pg_proc p on p.oid = to_regprocedure(v.sig) and md5(replace(p.prosrc, E'\r', '')) = v.h
  union all
  select 3, 'the thirteen tables it reads or writes are there', count(*) = 13, count(*) || ' of 13'
    from unnest(array['public.brands', 'public.brand_markets', 'public.models', 'public.trims', 'public.trim_prices', 'public.vocabulary_registry',
           'public.option_assignments', 'public.option_prices', 'public.configurator_configs', 'public.legacy_ids', 'public.jobs',
           'brochures.model_ids', 'ops.frame_keys']) t where to_regclass(t) is not null
  union all
  select 4, 'the showroom''s tables are there, whole or not at all', count(*) in (0, 8), count(*) || ' of 8'
    from unnest(array['markets', 'models', 'trims', 'options', 'option_rules', 'prices', 'settings', 'stock']) t where to_regclass('catalog.' || t) is not null
  union all
  select 5, 'postgres reads every one of them past row-level security', bool_and(r.rolbypassrls or r.rolsuper), 'role postgres'
    from pg_roles r where r.rolname = 'postgres'
  union all
  select 6, 'no browser role can write a table', count(*) = 0, count(*) || ' can' from app_auth.browser_table_dml()
  union all
  select 7, 'there is an owner to use it', count(*) > 0, count(*)::text from public.profiles p where p.platform_role = 'superadmin' and p.active
  union all
  select 8, 'for information: cars in the tables now', true, count(*)::text from public.models
) x order by n;
rollback;
