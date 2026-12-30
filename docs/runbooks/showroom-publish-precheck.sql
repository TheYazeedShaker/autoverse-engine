-- Before merging supabase/migrations/20261231310000_showroom_publish.sql (a showroom's own on and off, and its
-- frozen published copy): what it expects of the live project. Merge 20261231300000 first. Read only: run it in the
-- SQL editor. Every row must say ok = true. It returns counts and names of database objects, never a brand's name.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'the new tables and functions don''t exist yet' as check_name,
         to_regclass('public.showrooms') is null and to_regclass('public.showroom_versions') is null and count(*) = 0 as ok, count(*)::text as found
    from pg_proc p
   where (p.pronamespace = 'public'::regnamespace and p.proname in ('admin_showroom', 'admin_showroom_preview', 'admin_publish_showroom', 'admin_set_showroom'))
      or (p.pronamespace = 'app_auth'::regnamespace and p.proname in ('showroom_content', 'showroom_answer', 'require_showroom_publisher', 'check_showroom_cars'))
  union all
  -- Line endings don't count: a function pasted from Windows carries \r.
  select 2, 'the showroom''s read looks at markets (20261231300000 is applied)', count(*) = 1, count(*) || ' of 1'
    from pg_proc p where p.oid = to_regprocedure('public.showroom_catalog(text)') and md5(replace(p.prosrc, E'\r', '')) = 'b23b723e998daa39fc653de1e4b27dba'
  union all
  select 3, 'the functions it replaces or calls are the repository''s', count(*) = 8, count(*) || ' of 8 match'
    from (values
      ('app_auth.brand_markets_kept(uuid)', 'fb57eaad0c5bb74c57597ef9698daa7e'),
      ('app_auth.require_staff(text,text)', 'bf74750e2eacc0c10a0d6ffcf8ffe2d0'),
      ('app_auth.take_staff_write()', 'b1c322fbd41f9788c0c520578ef51426'),
      ('app_auth.audit_context(text)', 'a438d61e813cc4479f5f6b7e1e1b5ce5'),
      ('app_auth.audit_row()', '6ab89d0308a1b980ec1e50e513ec3600'),
      ('app_auth.forbid_mutation()', '23d4ea5a34f36666e28ec7c5c6017c40'),
      ('app_auth.browser_table_dml()', '63ca2d83936a0603b807e4721eab922b'),
      ('app_auth.purge_soft_deleted(interval)', '460b23a80e274387c44e3a9135c8c3fc')) v(sig, h)
    join pg_proc p on p.oid = to_regprocedure(v.sig) and md5(replace(p.prosrc, E'\r', '')) = v.h
  union all
  select 4, 'the owner and operations may change where cars are shown', count(*) = 2, count(*) || ' of 2'
    from app_auth.role_area_access c where c.area = 'distribution' and c.access = 'rw' and c.role in ('superadmin', 'ops')
  union all
  select 5, 'marketing, the owner and operations change brochures, and nobody else',
         array_agg(c.role::text order by c.role::text) = array['marketing', 'ops', 'superadmin'], string_agg(c.role::text, ', ' order by c.role::text)
    from app_auth.role_area_access c where c.area = 'brochures' and c.access = 'rw'
  union all
  select 6, 'nothing but the sample brand is visible today', count(*) filter (where b.slug <> 'demo') = 0,
         count(*) || ' live with an address, ' || count(*) filter (where b.slug <> 'demo') || ' not the sample brand'
    from public.brand_markets k join public.brands b on b.id = k.brand_id
   where k.live and b.status = 'live' and k.subdomain is not null
  union all
  select 7, 'no browser role can write a table', not exists (select 1 from app_auth.browser_table_dml()), 'public'
) x order by n;
rollback;
