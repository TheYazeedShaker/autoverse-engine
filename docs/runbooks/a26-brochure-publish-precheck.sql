-- Before merging supabase/migrations/20261231500000_brochure_publish.sql (a brochure published and taken down from the
-- new admin): what it expects of the live project. Read only: run it in the SQL editor. Every row must say ok = true. It
-- returns roles, counts and names of database objects, never a brochure's words.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'its functions, its table and its column aren''t there yet' as check_name,
         count(*) = 0 and to_regclass('brochures.publish_requests') is null
           and not exists (select 1 from pg_attribute a where a.attrelid = to_regclass('brochures.published') and a.attname = 'offline') as ok,
         coalesce(string_agg(p.proname, ', '), 'none') as found
    from pg_proc p where (p.pronamespace = 'public'::regnamespace and p.proname in ('admin_brochure', 'admin_brochures_offline', 'admin_request_brochure_publish', 'admin_take_down_brochure'))
      or (p.pronamespace = 'app_auth'::regnamespace and p.proname in ('brochure_live_again', 'require_brochure_publisher', 'brochure_locked', 'brochure_requests_expired', 'brochure_agreed', 'brochure_history'))
      or (p.pronamespace = 'brochures'::regnamespace and p.proname in ('take_publish', 'finish_publish'))
  union all
  select 2, 'the functions it calls are there', count(*) = 5, count(*) || ' of 5'
    from unnest(array['app_auth.require_staff(text,text)', 'app_auth.take_staff_write()', 'app_auth.audit_context(text)', 'app_auth.readable_person_name(uuid)', 'app_auth.adopted_exposure()']) f
   where to_regprocedure(f) is not null
  union all
  select 3, 'the columns it reads and writes are there', count(*) = 28, count(*) || ' of 28'
    from (values ('brochures.published', array['brand_id', 'market', 'model_id', 'design', 'payload', 'at', 'by', 'taken_down_at', 'taken_down_by', 'updated_at']),
                 ('brochures.publish_history', array['id', 'brand_id', 'model_id', 'at', 'by', 'snapshot']), ('public.profiles', array['id', 'display_name']),
                 ('ops.audit_log', array['actor', 'action', 'target', 'actor_id', 'entity_type', 'entity_id', 'before', 'after', 'trace_id', 'area'])) w(rel, cols)
    cross join unnest(w.cols) c join pg_attribute a on a.attrelid = to_regclass(w.rel) and a.attname = c and not a.attisdropped
  union all
  select 4, 'the owner and operations may change brochures', string_agg(a.role || '=' || a.access, ', ' order by a.role::text) like '%ops=rw%superadmin=rw%',
         string_agg(a.role || '=' || a.access, ', ' order by a.role::text)
    from app_auth.role_area_access a where a.area = 'brochures' and a.access in ('r', 'rw')
  union all
  select 5, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres' from pg_roles r where r.rolname = 'postgres'
  union all
  select 6, 'the history numbers its own lines', count(*) = 1, coalesce(max(a.attidentity::text), 'none')
    from pg_attribute a where a.attrelid = 'brochures.publish_history'::regclass and a.attname = 'id' and a.attidentity <> ''
  union all
  select 7, 'nothing is exposed today', count(*) = 0, count(*) || ' findings' from app_auth.adopted_exposure()
  union all
  -- Not a reason to wait.
  select 8, 'for information: brochures with a row, and how many are live', true, count(*) || ', ' || count(*) filter (where p.taken_down_at is null) from brochures.published p
) checks order by n;
rollback;
