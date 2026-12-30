-- 20261231233000_settings_switch.sql
-- ops.new_admin_cars: which cars have their Setup and Interactions changed in the new admin. A row means the
-- new admin; no row means the current admin, as today. It is created empty, so nothing changes for any car.
--
-- The configurator server asks it at the moment of each save, once its own setting is on, and refuses a save
-- in the current admin for a car that has a row. It may only read it: no server and no browser can switch a
-- car. Today only the database's owner can; the new admin's own way comes with its Setup page, in its own PR.
--
-- The ids are the configurator's own (its file's folder and name), so a car with a configurator for each
-- country has a switch for each, and one configurator that serves two countries has one.
--
-- Each switch is recorded in the change log (area catalogue). While a car has a row, the recycle bin's purge
-- keeps it (app_auth.slug_rows_elsewhere finds this table by its columns).
--
-- Additive: one table, one trigger, one row of app_auth.audited_tables. No existing table, row, policy or
-- function is changed. Safe to run twice (supabase/tests/0063). To take it back while no car is switched:
-- drop table ops.new_admin_cars; delete from app_auth.audited_tables where entity_type = 'ops.new_admin_cars'.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('swc.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('swc.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The table, only where it doesn't exist.
-- =================================================================================================
insert into app_auth.audited_tables (entity_type, area, key_columns, value_columns) values
  ('ops.new_admin_cars', 'catalogue', array['brand_id', 'model_id'], array['brand_id', 'model_id', 'since'])
on conflict (entity_type) do nothing;

do $switch$
begin
  if pg_catalog.to_regclass('ops.new_admin_cars') is not null then
    raise notice 'ops.new_admin_cars exists: left exactly as it is';
    return;
  end if;

  create table ops.new_admin_cars (
    brand_id text not null,
    model_id text not null,
    since    timestamptz not null default pg_catalog.now(),
    constraint new_admin_cars_pkey primary key (brand_id, model_id),
    -- The only ids the configurator server opens a file for.
    constraint new_admin_cars_ids_check
      check (brand_id ~ '^[A-Za-z0-9_-]{1,64}$' and model_id ~ '^[A-Za-z0-9_-]{1,64}$')
  );
  comment on table ops.new_admin_cars is
    'A row for each car whose Setup and Interactions are changed in the new admin. No row: the current admin. The configurator server reads it at each save.';
  comment on column ops.new_admin_cars.brand_id is 'The configurator''s own brand id, as in ops.model_state.';
  comment on column ops.new_admin_cars.model_id is 'The configurator''s own model id, as in ops.model_state.';

  create trigger new_admin_cars_audit after insert or update or delete on ops.new_admin_cars
    for each row execute function app_auth.audit_row();

  -- Row-level security with no policy, nothing for the roles a browser holds, and reading only for the server.
  alter table ops.new_admin_cars enable row level security;
  revoke all on ops.new_admin_cars from public, anon, authenticated, service_role;
  grant select on ops.new_admin_cars to service_role;
end
$switch$;

-- =================================================================================================
-- 2. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad text;
begin
  if not (select c.relrowsecurity and c.relkind = 'r' and pg_catalog.pg_get_userbyid(c.relowner) = 'postgres'
            from pg_catalog.pg_class c where c.oid = 'ops.new_admin_cars'::pg_catalog.regclass)
     or exists (select 1 from pg_catalog.pg_policy p where p.polrelid = 'ops.new_admin_cars'::pg_catalog.regclass) then
    raise exception 'settings switch: the table isn''t postgres''s, or its row-level security isn''t on with no policy';
  end if;
  if not pg_catalog.has_table_privilege('service_role', 'ops.new_admin_cars', 'SELECT')
     or pg_catalog.has_table_privilege('service_role', 'ops.new_admin_cars', 'INSERT, UPDATE, DELETE, TRUNCATE') then
    raise exception 'settings switch: the server must read the table and never write it';
  end if;
  if (select pg_catalog.count(*) from pg_catalog.pg_trigger t
       where t.tgrelid = 'ops.new_admin_cars'::pg_catalog.regclass and t.tgname = 'new_admin_cars_audit' and t.tgenabled = 'O') <> 1 then
    raise exception 'settings switch: a switch would not be recorded';
  end if;
  select pg_catalog.string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; ')
    into v_bad from app_auth.adopted_exposure();
  if v_bad is not null then
    raise exception 'settings switch: the adopted schemas are exposed: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 3. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('swc.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('swc.lock_timeout'), false);
