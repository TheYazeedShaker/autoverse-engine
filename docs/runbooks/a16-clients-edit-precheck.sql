-- Before merging supabase/migrations/20261231380000_clients_edit.sql (changing a client, its brands and its people):
-- what it expects of the live project. Read only: run it in the SQL editor. Every row must say ok = true. It returns
-- roles, counts and names of database objects, never a client's or a person's details. Nothing is changed.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'its functions aren''t there yet' as check_name, count(*) = 0 as ok,
         coalesce(string_agg(p.proname, ', '), 'none') as found
    from pg_proc p where (p.pronamespace = 'public'::regnamespace and p.proname in ('admin_client_to_edit', 'admin_add_client',
      'admin_update_client', 'admin_archive_client', 'admin_bring_back_client', 'admin_add_client_brand', 'admin_change_client_brand_market',
      'admin_take_off_client_brand', 'admin_set_brand_contact', 'admin_set_client_person_role', 'admin_remove_client_person',
      'client_people_invite', 'client_people_resend'))
      or (p.pronamespace = 'app_auth'::regnamespace and p.proname in ('client_history', 'client_locked', 'clean_fields', 'client_team_lock',
      'check_link_market', 'client_person_locked', 'last_client_owner'))
  union all
  select 2, 'the functions it calls are there', count(*) = 7, count(*) || ' of 7'
    from unnest(array['app_auth.require_staff(text,text)', 'app_auth.take_staff_write()', 'app_auth.audit_context(text)', 'app_auth.can_see_money()',
      'app_auth.text_without_money(text,boolean)', 'accounts.seats(uuid)', 'app_auth.adopted_exposure()']) f where to_regprocedure(f) is not null
  union all
  select 3, 'the tables have the columns it uses', count(*) = 35, count(*) || ' of 35'
    from information_schema.columns c
    join (values ('accounts', 'organisations', array['id', 'name', 'name_ar', 'kind', 'country', 'currency', 'billing_email', 'notes', 'status', 'updated_at']),
                 ('accounts', 'organisation_brands', array['org_id', 'brand_id', 'market', 'added_by']),
                 ('accounts', 'members', array['org_id', 'user_id', 'role', 'status', 'invited_by', 'invited_at', 'joined_at']),
                 ('ops', 'clients', array['brand_id', 'contact_name', 'contact_email', 'notes', 'updated_at', 'updated_by']),
                 ('accounts', 'cars', array['brand_id', 'model_id', 'live']),
                 ('accounts', 'configurator_access', array['org_id', 'brand_id', 'model_id']),
                 ('auth', 'users', array['id', 'email_confirmed_at'])) w(s, t, cols)
      on c.table_schema = w.s and c.table_name = w.t and c.column_name = any (w.cols)
  union all
  select 4, 'who may change clients: owner, operations and sales', string_agg(a.role::text, ', ' order by a.role::text) = 'ops, sales, superadmin',
         string_agg(a.role::text, ', ' order by a.role::text)
    from app_auth.role_area_access a where a.area = 'clients' and a.access = 'rw'
  union all
  select 5, 'the triggers it counts on are on', count(*) = 2, coalesce(string_agg(g.tgname, ', '), 'none')
    from pg_trigger g where g.tgenabled <> 'D' and ((g.tgrelid = 'accounts.organisations'::regclass and g.tgname = 'organisations_set_updated_at')
      or (g.tgrelid = 'accounts.organisation_brands'::regclass and g.tgname = 'organisation_brands_audit'))
  union all
  select 6, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres' from pg_roles r where r.rolname = 'postgres'
  union all
  select 7, 'the AI Studio takes the same lock for a team', coalesce(bool_and(p.prosrc like '%accounts.studio_team:%'), true),
         case count(*) when 0 then 'its team functions aren''t there: nothing to share a lock with' else count(*) || ' functions' end
    from pg_proc p where p.pronamespace = 'accounts'::regnamespace and p.proname in ('studio_team_invite', 'studio_team_set_role', 'studio_team_remove')
  union all
  select 8, 'for information: clients, archived ones, brands given, people in the AI Studio', true,
         (select count(*) from accounts.organisations where kind = 'client') || ', ' || (select count(*) from accounts.organisations where status = 'ended') || ', '
         || (select count(*) from accounts.organisation_brands) || ', ' || (select count(*) from accounts.members where status <> 'removed')
  union all
  select 9, 'for information: archived clients whose contract runs or who still have people', true,
         (select count(*) from accounts.organisations o where o.status = 'ended'
            and (exists (select 1 from accounts.subscriptions s where s.org_id = o.id and s.status not in ('ended', 'cancelled'))
              or exists (select 1 from accounts.members m where m.org_id = o.id and m.status <> 'removed')))::text
) x order by n;
rollback;
