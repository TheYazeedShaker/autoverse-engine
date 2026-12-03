-- 0000_diag_a2_temporary.test.sql
-- TEMPORARY diagnostic for PR #100 (A2). Removed in the next commit. Never merged.
-- Part 1: as ops, attempt the 0002 section 5 statements on the staff rows f1 (superadmin) and
-- f3 (read_only) and print, for each, the row count or the error; then, as postgres, print the
-- rows, to show whether anything changed.
-- Part 2: run every later test file without stopping at an error, so one CI run shows the first
-- failure in each.
\unset ON_ERROR_STOP

begin;
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000f1'),
  ('00000000-0000-0000-0000-0000000000f2'),
  ('00000000-0000-0000-0000-0000000000f3');
insert into public.brands (id, slug, name) values
  ('00000000-0000-0000-0000-00000000000a', 'brand-a', 'Brand A');
insert into public.profiles (id, brand_id, brand_role, platform_role, display_name) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', 'brand_admin', null, 'A'),
  ('00000000-0000-0000-0000-0000000000f1', null, null, 'superadmin', 'Super'),
  ('00000000-0000-0000-0000-0000000000f2', null, null, 'ops', 'Ops'),
  ('00000000-0000-0000-0000-0000000000f3', null, null, 'read_only', 'RO');

-- The same write path 0002 puts back for managers.
grant insert, update, delete on public.profiles to authenticated;
create policy diag_manager_update on public.profiles
  for update to authenticated using (app_auth.can_manage_tenancy()) with check (app_auth.can_manage_tenancy());
create policy diag_manager_delete on public.profiles
  for delete to authenticated using (app_auth.can_manage_tenancy());

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f2","role":"authenticated","aal":"aal2"}', true);
do $$
declare
  n int; vis int; stmt text;
  stmts constant text[] := array[
    $q$update public.profiles set platform_role = 'superadmin' where id = '00000000-0000-0000-0000-0000000000f3'$q$,
    $q$delete from public.profiles where id = '00000000-0000-0000-0000-0000000000f3'$q$,
    $q$update public.profiles set platform_role = 'ops' where id = '00000000-0000-0000-0000-0000000000f1'$q$,
    $q$update public.profiles set display_name = 'Totally the superadmin' where id = '00000000-0000-0000-0000-0000000000f1'$q$,
    $q$delete from public.profiles where id = '00000000-0000-0000-0000-0000000000f1'$q$,
    $q$update public.profiles set brand_role = 'brand_analyst' where id = '00000000-0000-0000-0000-0000000000a1'$q$
  ];
begin
  raise notice 'DIAG ops: can_manage_tenancy=% can_read(staff)=% can_read(clients)=% can_write(access)=%',
    app_auth.can_manage_tenancy(), app_auth.can_read('staff'), app_auth.can_read('clients'), app_auth.can_write('access');
  select count(*) into vis from public.profiles
   where id in ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000f3');
  raise notice 'DIAG ops: staff rows f1 and f3 visible to ops: %', vis;
  select count(*) into vis from public.profiles where id = '00000000-0000-0000-0000-0000000000a1';
  raise notice 'DIAG ops: brand row a1 visible to ops: %', vis;
  foreach stmt in array stmts loop
    begin
      execute stmt;
      get diagnostics n = row_count;
      raise notice 'DIAG ops: no error, rows affected = % :: %', n, stmt;
    exception when others then
      raise notice 'DIAG ops: error "%" :: %', sqlerrm, stmt;
    end;
  end loop;
end $$;

reset role;
do $$
declare r record;
begin
  for r in select id, platform_role, brand_role, display_name from public.profiles
            where id in ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000f3',
                         '00000000-0000-0000-0000-0000000000a1') order by id loop
    raise notice 'DIAG after, as postgres: % platform_role=% brand_role=% display_name=%',
      r.id, r.platform_role, r.brand_role, r.display_name;
  end loop;
end $$;
rollback;

\echo DIAG-SUITE 0003
\ir 0003_catalog.test.sql
\echo DIAG-SUITE 0004
\ir 0004_options_ledger.test.sql
\echo DIAG-SUITE 0005
\ir 0005_control_plane.test.sql
\echo DIAG-SUITE 0006
\ir 0006_theming.test.sql
\echo DIAG-SUITE 0007
\ir 0007_content.test.sql
\echo DIAG-SUITE 0008
\ir 0008_leads_events.test.sql
\echo DIAG-SUITE 0009
\ir 0009_capture_lead.test.sql
\echo DIAG-SUITE 0010
\ir 0010_jobs.test.sql
\echo DIAG-SUITE 0011
\ir 0011_job_leases.test.sql
\echo DIAG-SUITE 0012
\ir 0012_lead_submission_id.test.sql
\echo DIAG-SUITE 0013
\ir 0013_job_worker.test.sql
\echo DIAG-SUITE 0014
\ir 0014_caller_auth_foundation.test.sql
\echo DIAG-SUITE 0015
\ir 0015_worker_schedule_and_routing.test.sql
\echo DIAG-SUITE 0016
\ir 0016_public_capture_rpcs.test.sql
\echo DIAG-SUITE 0017
\ir 0017_lead_activities_brand_fk.test.sql
\echo DIAG-SUITE 0018
\ir 0018_event_payload_cap.test.sql
\echo DIAG-SUITE 0019
\ir 0019_trim_prices_price_amount.test.sql
\echo DIAG-SUITE 0020
\ir 0020_brand_markets_presentation.test.sql
\echo DIAG-SUITE 0021
\ir 0021_attribute_vocabulary.test.sql
\echo DIAG-SUITE 0022
\ir 0022_showroom_catalog_read.test.sql
\echo DIAG-SUITE 0023
\ir 0023_assets_one_master_per_view.test.sql
\echo DIAG-SUITE 0024
\ir 0024_brand_theme_logos.test.sql
\echo DIAG-SUITE 0025
\ir 0025_showroom_catalog_spec.test.sql
\echo DIAG-SUITE 0026
\ir 0026_consent_texts_and_capture_key.test.sql
\echo DIAG-SUITE 0027
\ir 0027_db1_baseline.test.sql
\echo DIAG-SUITE 0028
\ir 0028_db2_staff_identity_and_audit.test.sql
\echo DIAG-SUITE 0029
\ir 0029_db2_staff_profiles_runbook.test.sql
\echo DIAG-SUITE end
\set ON_ERROR_STOP on
