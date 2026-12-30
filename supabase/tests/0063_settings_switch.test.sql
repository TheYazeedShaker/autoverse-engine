-- 0063_settings_switch.test.sql
-- Migration 20261231233000_settings_switch.sql (which admin changes a car's Setup and Interactions). Runs with
-- either default privileges, like 0049.
-- Proves:
--   1. it starts empty: every car is the current admin's;
--   2. the server reads it and can't write it; anon and signed-in people can do neither;
--   3. only ids the configurator server opens a file for, one row a car;
--   4. switching on and back are both in the change log, under the Catalogue;
--   5. a switched car is found by the recycle bin's purge check, so it is kept;
--   6. another apply changes nothing and keeps the rows.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;
create function test_helpers.state(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return '';
exception when others then
  return sqlstate;
end $$;

do $$
declare
  who  text;
  stmt text;
  want text;
  got  text;
  n    bigint;
begin
  -- ---- 1 ----
  if (select count(*) from ops.new_admin_cars) <> 0 then
    raise exception 'FAIL: a car starts on the new admin';
  end if;

  -- ---- 4, first half ----
  select count(*) into n from ops.audit_log where entity_type = 'ops.new_admin_cars';
  insert into ops.new_admin_cars (brand_id, model_id) values ('brand-63', 'Model_63');
  if (select count(*) from ops.audit_log where entity_type = 'ops.new_admin_cars' and action = 'insert'
        and entity_id = 'brand-63:Model_63' and area = 'catalogue' and after ->> 'model_id' = 'Model_63') <> 1 then
    raise exception 'FAIL: switching a car isn''t in the change log';
  end if;

  -- ---- 2 ----
  foreach who in array array['anon', 'authenticated', 'service_role'] loop
    foreach stmt in array array[
      'select 1 from ops.new_admin_cars',
      $q$insert into ops.new_admin_cars (brand_id, model_id) values ('brand-63', 'other')$q$,
      'update ops.new_admin_cars set since = now()',
      'delete from ops.new_admin_cars',
      'truncate ops.new_admin_cars'] loop
      want := case when who = 'service_role' and stmt like 'select%' then '' else '42501' end;
      execute format('set local role %I', who);
      got := test_helpers.state(stmt);
      reset role;
      if got <> want then
        raise exception 'CRITICAL: % got "%" and not "%" for: %', who, got, want, stmt;
      end if;
    end loop;
  end loop;
  set local role service_role;
  select count(*) into n from ops.new_admin_cars where brand_id = 'brand-63' and model_id = 'Model_63';
  reset role;
  if n <> 1 then
    raise exception 'FAIL: the server can''t see the switched car';
  end if;

  -- ---- 3 ----
  foreach stmt in array array['../x', '', 'a b', 'a.b', repeat('a', 65)] loop
    if test_helpers.state(format('insert into ops.new_admin_cars (brand_id, model_id) values (%L, %L)', 'brand-63', stmt)) <> '23514'
       or test_helpers.state(format('insert into ops.new_admin_cars (brand_id, model_id) values (%L, %L)', stmt, 'm')) <> '23514' then
      raise exception 'FAIL: "%" was taken as an id', stmt;
    end if;
  end loop;
  if test_helpers.state($q$insert into ops.new_admin_cars (brand_id, model_id) values ('brand-63', 'Model_63')$q$) <> '23505' then
    raise exception 'FAIL: one car has two switches';
  end if;

  -- ---- 5 ----
  if app_auth.slug_rows_elsewhere('brand-63', 'Model_63') is not true or app_auth.slug_rows_elsewhere('brand-63') is not true then
    raise exception 'FAIL: the purge would delete a switched car';
  end if;
  raise notice 'PASS: empty at first, read by the server only, plain ids, recorded, kept by the purge';
end $$;

-- ---- 6. another apply ----
\ir ../migrations/20261231233000_settings_switch.sql

do $$
begin
  if (select count(*) from ops.new_admin_cars where brand_id = 'brand-63' and model_id = 'Model_63') <> 1
     or (select count(*) from app_auth.audited_tables where entity_type = 'ops.new_admin_cars') <> 1 then
    raise exception 'FAIL: another apply changed something';
  end if;
  -- ---- 4, second half ----
  delete from ops.new_admin_cars where brand_id = 'brand-63';
  if (select count(*) from ops.audit_log where entity_type = 'ops.new_admin_cars' and action = 'delete'
        and entity_id = 'brand-63:Model_63' and before ->> 'brand_id' = 'brand-63') <> 1 then
    raise exception 'FAIL: switching a car back isn''t in the change log';
  end if;
  raise notice 'PASS: another apply keeps the rows, and switching back is recorded';
end $$;

rollback;
