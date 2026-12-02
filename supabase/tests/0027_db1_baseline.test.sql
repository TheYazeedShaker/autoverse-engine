-- 0027_db1_baseline.test.sql
-- Migration 20261202180000_db1_baseline.sql (ADR 0027, ADR 0032 the DB-1 part). Proves:
--   1. the AI Studio's objects are not in the baseline: no schema `studio`, nothing named studio_*;
--   2. the migration's own assert (app_auth.adopted_exposure) finds nothing, and does see a grant
--      or a table without RLS when one is made;
--   3. the policies on the adopted tables are exactly the pinned list, and every table has RLS on;
--   4. isolation per adopted table, each seeded with a row and with SELECT granted inside this
--      test (A1 grants nothing): no profile, a bare profile, aal1 staff, staff with no aal, a brand
--      user and empty claims read nothing;
--      aal2 staff read the staff-read tables and nothing else; anon is refused;
--   5. anon and authenticated (aal1 and aal2) are refused every function in the four schemas,
--      SECURITY DEFINER ones included;
--   6. the Studio contract, as a stand-in studio_app: exactly the H2 access, the three shared
--      functions keep their result shape, the other four and the shared tables are refused, and
--      the shared tables and view keep their columns;
--   7. an invoice is never deleted, a failed invoice burns no number, and a sent invoice's lines
--      are fixed.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role, studio_app;
create function test_helpers.try(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return '';
exception when others then
  return sqlerrm;
end $$;

-- ===== fixtures, seeded by the database owner =====
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000027a0'),  -- signed in, no profile
  ('00000000-0000-0000-0000-0000000027a1'),  -- bare profile
  ('00000000-0000-0000-0000-0000000027a2'),  -- ops staff
  ('00000000-0000-0000-0000-0000000027a3');  -- brand user
insert into public.brands (id, slug, name) values
  ('00000000-0000-0000-0000-0000000027bb', 'brand-27', 'Brand 27');
insert into public.profiles (id, brand_id, brand_role, platform_role) values
  ('00000000-0000-0000-0000-0000000027a1', null, null, null),
  ('00000000-0000-0000-0000-0000000027a2', null, null, 'ops'),
  ('00000000-0000-0000-0000-0000000027a3', '00000000-0000-0000-0000-0000000027bb', 'brand_admin', null);

insert into accounts.organisations (id, name) values
  ('00000000-0000-0000-0000-0000000027c1', 'Org 27');
insert into accounts.cars (brand_id, model_id) values ('brand-27', 'model-27');

-- ---- 1. the Studio's objects are not in the baseline ----
do $$
declare bad text;
begin
  if to_regnamespace('studio') is not null then
    raise exception 'CRITICAL: schema studio exists in CI (the baseline must never create it)';
  end if;
  select string_agg(n.nspname || '.' || c.relname, ', ') into bad
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('accounts', 'analytics', 'brochures', 'ops') and c.relname like 'studio\_%';
  if bad is not null then raise exception 'CRITICAL: the baseline created Studio relations: %', bad; end if;
  select string_agg(n.nspname || '.' || p.proname, ', ') into bad
    from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('accounts', 'analytics', 'brochures', 'ops') and p.proname like 'studio\_%';
  if bad is not null then raise exception 'CRITICAL: the baseline created Studio functions: %', bad; end if;
  raise notice 'PASS: no schema studio and no studio_* object in the baseline';
end $$;

-- ---- 2. the migration's assert, as a test ----
do $$
declare n int; bad text;
begin
  select count(*), string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; ')
    into n, bad from app_auth.adopted_exposure();
  if n <> 0 then raise exception 'CRITICAL: the adopted schemas are exposed: %', bad; end if;

  -- Negative controls: the assert must see a grant, a function grant and a table without RLS.
  grant select on accounts.organisations to authenticated;
  if not exists (select 1 from app_auth.adopted_exposure()
                  where finding = 'relation privilege' and object_name = 'organisations' and grantee = 'authenticated') then
    raise exception 'FAIL: the assert did not see SELECT granted to authenticated';
  end if;
  revoke select on accounts.organisations from authenticated;
  grant execute on function accounts.seats(uuid) to anon;
  if not exists (select 1 from app_auth.adopted_exposure()
                  where finding = 'function execute' and object_name = 'seats' and grantee = 'anon') then
    raise exception 'FAIL: the assert did not see EXECUTE granted to anon';
  end if;
  revoke execute on function accounts.seats(uuid) from anon;
  grant usage on schema ops to anon;
  if not exists (select 1 from app_auth.adopted_exposure()
                  where finding = 'schema privilege' and object_schema = 'ops' and grantee = 'anon') then
    raise exception 'FAIL: the assert did not see USAGE on a schema granted to anon';
  end if;
  revoke usage on schema ops from anon;
  alter default privileges for role postgres in schema ops grant select on tables to authenticated;
  if not exists (select 1 from app_auth.adopted_exposure()
                  where finding like '%default privilege%' and grantee = 'authenticated') then
    raise exception 'FAIL: the assert did not see a default privilege for authenticated';
  end if;
  alter default privileges for role postgres in schema ops revoke select on tables from authenticated;
  alter table ops.settings disable row level security;
  if not exists (select 1 from app_auth.adopted_exposure()
                  where finding = 'table without RLS' and object_name = 'settings') then
    raise exception 'FAIL: the assert did not see a table without RLS';
  end if;
  alter table ops.settings enable row level security;
  if exists (select 1 from app_auth.adopted_exposure()) then
    raise exception 'FAIL: the negative controls did not clean up';
  end if;
  raise notice 'PASS: the assert finds nothing, and sees a grant or a table without RLS';
end $$;

-- ---- 3. the policies on the adopted tables, pinned; RLS on every adopted table ----
do $$
declare got text; want text; bad text;
begin
  select string_agg(format('%s.%s %s %s %s %s %s %s', schemaname, tablename, policyname, permissive,
                           cmd, roles::text, qual, coalesce(with_check, '-')),
                    E'\n' order by schemaname collate "C", tablename collate "C", policyname collate "C")
    into got
    from pg_catalog.pg_policies
   where schemaname in ('accounts', 'analytics', 'brochures', 'ops');

  select string_agg(format('%s.%s %s_staff_read PERMISSIVE SELECT {authenticated} %s -', s, t, t,
                           '( SELECT app_auth.is_autoverse_staff() AS is_autoverse_staff)'),
                    E'\n' order by s collate "C", t collate "C")
    into want
    from (values
      ('accounts', 'cars'), ('accounts', 'configurator_access'), ('accounts', 'features'),
      ('accounts', 'members'), ('accounts', 'organisation_brands'),
      ('accounts', 'organisations'), ('accounts', 'overrides'), ('accounts', 'plan_features'),
      ('accounts', 'plans'), ('accounts', 'products'), ('accounts', 'staff'),
      ('analytics', 'daily_model_stats'),
      ('brochures', 'brand_kits'), ('brochures', 'brands'), ('brochures', 'design_events'),
      ('brochures', 'design_jobs'), ('brochures', 'design_versions'), ('brochures', 'model_assets'),
      ('brochures', 'model_content'), ('brochures', 'model_copy'), ('brochures', 'model_specs'),
      ('brochures', 'publish_history'), ('brochures', 'templates'),
      ('ops', 'ai_usage'), ('ops', 'alert_email_pause'), ('ops', 'alert_recipients'),
      ('ops', 'alert_sends'), ('ops', 'alerts'), ('ops', 'anomalies'), ('ops', 'anomaly_dismissals'),
      ('ops', 'audit_log'), ('ops', 'cdn_daily'), ('ops', 'cdn_log_cursor'), ('ops', 'clients'),
      ('ops', 'health_checks'), ('ops', 'model_state'), ('ops', 'settings'), ('ops', 'shared_configs'),
      ('ops', 'traffic_hourly')
    ) v(s, t);

  if got is distinct from want then
    raise exception E'CRITICAL: the policies on the adopted tables changed.\n--- got\n%\n--- want\n%', got, want;
  end if;

  -- No staff read, on purpose: key material, raw events, leads, money and invitation tokens.
  select string_agg(t, ', ') into bad
    from unnest(array['ops.frame_keys', 'analytics.events', 'ops.leads', 'accounts.invoices',
                      'accounts.invoice_lines', 'accounts.invoice_counters', 'accounts.payments',
                      'accounts.price_book', 'accounts.cost_entries', 'accounts.fx_rates',
                      'accounts.credit_packs', 'accounts.subscriptions', 'accounts.subscription_items',
                      'accounts.usage_ledger', 'accounts.invitations']) t
   where exists (select 1 from pg_catalog.pg_policies p where p.schemaname || '.' || p.tablename = t);
  if bad is not null then raise exception 'CRITICAL: a policy opened a table kept from staff: %', bad; end if;

  select string_agg(n.nspname || '.' || c.relname, ', ') into bad
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('accounts', 'analytics', 'brochures', 'ops') and c.relkind in ('r', 'p')
     and not c.relrowsecurity;
  if bad is not null then raise exception 'CRITICAL: adopted tables without RLS: %', bad; end if;
  raise notice 'PASS: the adopted tables carry exactly the pinned staff-read policies, and RLS is on';
end $$;

-- ---- 7. invoices: never deleted, no number burnt by a failed open, sent lines fixed ----
-- (run before section 4, so its rows are in the isolation counts)
do $$
declare first_ jsonb; second_ jsonb; msg text; inv uuid; pay bigint;
begin
  first_ := accounts.open_invoice('00000000-0000-0000-0000-0000000027c1', 'USD', '2099-01-15', null, null,
                                  null, 0, null, false, 'test', '[{"description":"Line","quantity":1,"unit_price":10}]');
  if first_ ->> 'number' <> 'NM-2099-0001' then raise exception 'FAIL: first invoice numbered %', first_ ->> 'number'; end if;

  msg := test_helpers.try($q$select accounts.open_invoice('00000000-0000-0000-0000-0000000027c1', 'USD',
      '2099-01-16', null, null, null, 0, null, false, 'test', '[{"description":"Line","kind":"bogus"}]')$q$);
  if msg = '' then raise exception 'FAIL: an invoice with an invalid line was opened'; end if;

  second_ := accounts.open_invoice('00000000-0000-0000-0000-0000000027c1', 'USD', '2099-01-17', null, null,
                                   null, 0, null, false, 'test', '[{"description":"Line","quantity":2,"unit_price":5}]');
  if second_ ->> 'number' <> 'NM-2099-0002' then
    raise exception 'CRITICAL: a failed invoice left a gap in the numbers (next was %)', second_ ->> 'number';
  end if;
  raise notice 'PASS: a failed invoice burns no number';

  inv := (first_ ->> 'id')::uuid;
  msg := test_helpers.try(format('delete from accounts.invoices where id = %L', inv));
  if msg not like '%is never deleted%' then raise exception 'CRITICAL: an invoice was deleted (%)', msg; end if;
  msg := test_helpers.try($q$insert into accounts.invoices (number, org_id)
                           values ('NM-2099-0002', '00000000-0000-0000-0000-0000000027c1')$q$);
  if msg not like '%invoices_number_key%' then raise exception 'CRITICAL: an invoice number was used twice (%)', msg; end if;

  update accounts.invoices set status = 'sent' where id = inv;
  msg := test_helpers.try(format($q$insert into accounts.invoice_lines (invoice_id, description) values (%L, 'Extra')$q$, inv));
  if msg not like '%not a draft%' then raise exception 'CRITICAL: a line was added to a sent invoice (%)', msg; end if;
  msg := test_helpers.try(format($q$delete from accounts.invoice_lines where invoice_id = %L$q$, inv));
  if msg not like '%not a draft%' then raise exception 'CRITICAL: a sent invoice''s line was deleted (%)', msg; end if;

  insert into accounts.payments (invoice_id, amount) values (inv, 10) returning id into pay;
  msg := test_helpers.try(format('delete from accounts.payments where id = %s', pay));
  if msg not like '%is never deleted%' then raise exception 'CRITICAL: a payment was deleted (%)', msg; end if;
  raise notice 'PASS: invoices and payments are never deleted, and a sent invoice''s lines are fixed';
end $$;

-- The service role cannot delete one either, even holding DELETE (granted here, inside this test):
-- the trigger fires for every role.
grant select, delete on accounts.invoices to service_role;
set local role service_role;
do $$
declare msg text;
begin
  msg := test_helpers.try($q$delete from accounts.invoices where number = 'NM-2099-0001'$q$);
  if msg not like '%is never deleted%' then
    raise exception 'CRITICAL: the service role deleted an invoice, or was refused for another reason (%)', msg;
  end if;
  raise notice 'PASS: the service role cannot delete an invoice (%)', msg;
end $$;
reset role;

-- ---- 5. no function in the four schemas is executable by anon or authenticated ----
do $$
declare bad text;
begin
  select string_agg(r || ' -> ' || p.oid::regprocedure::text, ', ') into bad
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   cross join unnest(array['public', 'anon', 'authenticated']) r
   where n.nspname in ('accounts', 'analytics', 'brochures', 'ops')
     and case when r = 'public'
              then exists (select 1 from pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) a
                            where a.grantee = 0 and a.privilege_type = 'EXECUTE')
              else pg_catalog.has_function_privilege(r, p.oid, 'EXECUTE') end;
  if bad is not null then raise exception 'CRITICAL: functions in the adopted schemas are executable: %', bad; end if;
  raise notice 'PASS: no function in the four schemas is executable by PUBLIC, anon or authenticated';
end $$;

-- ===== simulate a later grant (A1 grants nothing): schema usage and SELECT on every adopted table,
-- so what refuses below is EXECUTE and RLS, not a missing schema privilege =====
grant usage on schema accounts, analytics, brochures, ops to authenticated;
do $$
declare t record;
begin
  for t in select n.nspname, c.relname from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
            where n.nspname in ('accounts', 'analytics', 'brochures', 'ops') and c.relkind in ('r', 'p') loop
    execute format('grant select on %I.%I to authenticated', t.nspname, t.relname);
  end loop;
end $$;

-- ===== one row in every adopted table, so no isolation check below is vacuous =====
-- Dummy rows need the FK, CHECK and exclusion constraints and the user triggers out of the way.
-- All of that happens inside this savepoint, rolled back right after section 4; the simulated
-- grants above were made before it and stay.
savepoint seed_all;
do $$
declare t record; c record; k bigint; cols text[]; vals text[]; expr text;
begin
  for c in select n.nspname, r.relname, con.conname
             from pg_catalog.pg_constraint con
             join pg_catalog.pg_class r on r.oid = con.conrelid
             join pg_catalog.pg_namespace n on n.oid = r.relnamespace
            where n.nspname in ('accounts', 'analytics', 'brochures', 'ops')
              and con.contype in ('f', 'c', 'x') loop
    execute format('alter table %I.%I drop constraint %I', c.nspname, c.relname, c.conname);
  end loop;

  for t in select n.nspname, r.relname, r.oid
             from pg_catalog.pg_class r join pg_catalog.pg_namespace n on n.oid = r.relnamespace
            where n.nspname in ('accounts', 'analytics', 'brochures', 'ops') and r.relkind in ('r', 'p') loop
    execute format('select count(*) from %I.%I', t.nspname, t.relname) into k;
    continue when k > 0;
    execute format('alter table %I.%I disable trigger user', t.nspname, t.relname);
    cols := '{}'; vals := '{}';
    for c in select a.attname, ty.oid as typ, ty.typname, ty.typcategory, ty.typtype,
                    pg_catalog.format_type(a.atttypid, a.atttypmod) as typ_sql
               from pg_catalog.pg_attribute a join pg_catalog.pg_type ty on ty.oid = a.atttypid
              where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped and a.attnotnull
                and a.attidentity = '' and a.attgenerated = ''
              order by a.attnum loop
      expr := case
        when c.typcategory = 'A' or c.typname in ('json', 'jsonb') then quote_literal('{}')
        when c.typname = 'uuid' then 'gen_random_uuid()'
        when c.typname = 'bytea' then 'pg_catalog.decode(''00'', ''hex'')'
        when c.typcategory = 'B' then 'true'
        when c.typcategory = 'N' then '0'
        when c.typcategory = 'D' then 'now()'
        when c.typcategory = 'T' then quote_literal('1 day')
        when c.typcategory = 'S' then quote_literal('x')
        when c.typcategory = 'I' then quote_literal('127.0.0.1')
        when c.typtype = 'e' then quote_literal((select e.enumlabel from pg_catalog.pg_enum e
                                                  where e.enumtypid = c.typ order by e.enumsortorder limit 1))
      end;
      if expr is null then
        raise exception 'FAIL: no dummy value for %.%.% (type %); extend the seeding', t.nspname, t.relname, c.attname, c.typ_sql;
      end if;
      cols := cols || quote_ident(c.attname);
      vals := vals || format('cast(%s as %s)', expr, c.typ_sql);
    end loop;
    if cardinality(cols) = 0 then
      execute format('insert into %I.%I default values', t.nspname, t.relname);
    else
      execute format('insert into %I.%I (%s) values (%s)', t.nspname, t.relname,
                     array_to_string(cols, ', '), array_to_string(vals, ', '));
    end if;
  end loop;
end $$;

-- The rows each table holds, as the owner sees them, and whether staff may read it.
create temp table t27_rows on commit drop as
  select n.nspname::text as nsp, c.relname::text as rel, 0::bigint as n,
         exists (select 1 from pg_catalog.pg_policies p
                  where p.schemaname = n.nspname and p.tablename = c.relname
                    and p.policyname = c.relname || '_staff_read') as staff_read
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('accounts', 'analytics', 'brochures', 'ops') and c.relkind in ('r', 'p');
do $$
declare t record; k bigint;
begin
  for t in select * from t27_rows loop
    execute format('select count(*) from %I.%I', t.nsp, t.rel) into k;
    update t27_rows set n = k where nsp = t.nsp and rel = t.rel;
  end loop;
  -- Non-vacuous: every adopted table holds a row.
  if exists (select 1 from t27_rows where n = 0) then
    raise exception 'FAIL: adopted tables left empty, so their isolation check would prove nothing: %',
      (select string_agg(nsp || '.' || rel, ', ') from t27_rows where n = 0);
  end if;
end $$;
grant select on t27_rows to authenticated;

-- ---- 4. isolation per adopted table, per persona ----
set local role authenticated;
do $$
declare p record; t record; k bigint; want bigint;
begin
  for p in select * from (values
      ('no profile',    '{"sub":"00000000-0000-0000-0000-0000000027a0","role":"authenticated","aal":"aal2"}', false),
      ('bare profile',  '{"sub":"00000000-0000-0000-0000-0000000027a1","role":"authenticated","aal":"aal2"}', false),
      ('aal1 staff',    '{"sub":"00000000-0000-0000-0000-0000000027a2","role":"authenticated","aal":"aal1"}', false),
      ('staff, no aal', '{"sub":"00000000-0000-0000-0000-0000000027a2","role":"authenticated"}', false),
      ('brand user',    '{"sub":"00000000-0000-0000-0000-0000000027a3","role":"authenticated","aal":"aal2"}', false),
      ('empty claims',  '{}', false),
      ('aal2 staff',    '{"sub":"00000000-0000-0000-0000-0000000027a2","role":"authenticated","aal":"aal2"}', true)
    ) v(who, claims, staff)
  loop
    perform set_config('request.jwt.claims', p.claims, true);
    for t in select * from t27_rows loop
      execute format('select count(*) from %I.%I', t.nsp, t.rel) into k;
      want := case when p.staff and t.staff_read then t.n else 0 end;
      if k > want then
        raise exception 'CRITICAL: % reads % row(s) of %.% (want %)', p.who, k, t.nsp, t.rel, want;
      elsif k < want then
        raise exception 'FAIL: % reads % row(s) of %.% (want %)', p.who, k, t.nsp, t.rel, want;
      end if;
    end loop;
  end loop;
  raise notice 'PASS: only aal2 staff read the adopted tables, and only the staff-read ones';
end $$;

-- The dummy rows, dropped constraints and disabled triggers go; the simulated grants stay.
reset role;
rollback to savepoint seed_all;
set local role authenticated;

-- ---- 5b. authenticated, aal1 and aal2, is refused every function in the four schemas ----
-- Each argument is a sub-select, not a constant: the planner folds a strict function called with
-- a constant null to null without ever checking EXECUTE.
do $$
declare claim text; f record; msg text;
begin
  foreach claim in array array[
    '{"sub":"00000000-0000-0000-0000-0000000027a2","role":"authenticated","aal":"aal1"}',
    '{"sub":"00000000-0000-0000-0000-0000000027a2","role":"authenticated","aal":"aal2"}'] loop
    perform set_config('request.jwt.claims', claim, true);
    for f in select n.nspname, p.proname, p.prosecdef,
                    (select coalesce(string_agg('(select null::' || pg_catalog.format_type(a, null) || ')', ', '), '')
                       from unnest(p.proargtypes::oid[]) a) as args
               from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
              where n.nspname in ('accounts', 'analytics', 'brochures', 'ops') loop
      msg := test_helpers.try(format('select %I.%I(%s)', f.nspname, f.proname, f.args));
      if msg not like 'permission denied for function%' then
        raise exception 'CRITICAL: authenticated (%) was not refused %.% (security definer: %): %',
          claim, f.nspname, f.proname, f.prosecdef, coalesce(nullif(msg, ''), 'it ran');
      end if;
    end loop;
  end loop;
  raise notice 'PASS: authenticated, aal1 or aal2, is refused every function in the four schemas';
end $$;
reset role;

-- ---- anon: no schema usage, no table, no function ----
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare msg text;
begin
  msg := test_helpers.try('select count(*) from accounts.organisations');
  if msg not like 'permission denied%' then raise exception 'CRITICAL: anon read an adopted table (%)', msg; end if;
  msg := test_helpers.try($q$select accounts.entitlements('00000000-0000-0000-0000-0000000027c1')$q$);
  if msg not like 'permission denied%' then raise exception 'CRITICAL: anon called a shared function (%)', msg; end if;
  raise notice 'PASS: anon is refused the adopted schemas';
end $$;
reset role;
revoke usage on schema accounts, analytics, brochures, ops from authenticated;

-- ---- 6. the Studio contract, as the stand-in studio_app ----
do $$
declare bad text;
begin
  -- Exactly the H2 access: USAGE on accounts, EXECUTE on the three shared functions, nothing else.
  if not has_schema_privilege('studio_app', 'accounts', 'USAGE') then
    raise exception 'CRITICAL: studio_app lost USAGE on accounts (the Studio would break)';
  end if;
  select string_agg(s, ', ') into bad from unnest(array['analytics', 'brochures', 'ops']) s
   where has_schema_privilege('studio_app', s, 'USAGE');
  if bad is not null then raise exception 'CRITICAL: studio_app has USAGE on %', bad; end if;
  select string_agg(s, ', ') into bad from unnest(array['accounts', 'analytics', 'brochures', 'ops']) s
   where has_schema_privilege('studio_app', s, 'CREATE');
  if bad is not null then raise exception 'CRITICAL: studio_app may create objects in %', bad; end if;

  select string_agg(p.oid::regprocedure::text, ', ') into bad
    from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('accounts', 'analytics', 'brochures', 'ops')
     and has_function_privilege('studio_app', p.oid, 'EXECUTE')
     and p.oid::regprocedure::text not in (
       'accounts.credits_balance(uuid)',
       'accounts.entitlements(uuid)',
       'accounts.record_usage(uuid,text,text,numeric,text,numeric,text,jsonb)');
  if bad is not null then raise exception 'CRITICAL: studio_app may execute %', bad; end if;
  select string_agg(f, ', ') into bad
    from unnest(array['accounts.credits_balance(uuid)', 'accounts.entitlements(uuid)',
                      'accounts.record_usage(uuid,text,text,numeric,text,numeric,text,jsonb)']) f
   where to_regprocedure(f) is null or not has_function_privilege('studio_app', f, 'EXECUTE');
  if bad is not null then raise exception 'CRITICAL: studio_app cannot execute a shared function: %', bad; end if;

  select string_agg(n.nspname || '.' || c.relname, ', ') into bad
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('accounts', 'analytics', 'brochures', 'ops')
     and case when c.relkind = 'S'
              then has_sequence_privilege('studio_app', c.oid, 'USAGE, SELECT, UPDATE')
              when c.relkind in ('r', 'p', 'v', 'm', 'f')
              then has_table_privilege('studio_app', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
                   or has_any_column_privilege('studio_app', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
              else false end;
  if bad is not null then raise exception 'CRITICAL: studio_app holds a privilege on %', bad; end if;

  -- The shared functions keep their signatures and result types.
  select string_agg(f || ' returns ' || coalesce(pg_catalog.pg_get_function_result(to_regprocedure(f)), 'MISSING'), ', ')
    into bad
    from (values
      ('accounts.credits_balance(uuid)', 'jsonb'),
      ('accounts.entitlements(uuid)', 'jsonb'),
      ('accounts.record_usage(uuid,text,text,numeric,text,numeric,text,jsonb)', 'numeric'),
      ('accounts.seats(uuid)', 'jsonb'),
      ('accounts.save_member(uuid,uuid,text,text,text)', 'jsonb'),
      ('accounts.user_for_email(text)', 'uuid'),
      ('accounts.org_for_brand(text)', 'uuid')) v(f, r)
   where pg_catalog.pg_get_function_result(to_regprocedure(f)) is distinct from r;
  if bad is not null then raise exception 'CRITICAL: a shared function changed: %', bad; end if;

  -- The shared tables and view keep their columns, in order.
  select string_agg(format('%s: %s', t, got), '; ') into bad
    from (
      select v.t, v.want,
             (select string_agg(c.column_name || ' ' || c.data_type, ', ' order by c.ordinal_position)
                from information_schema.columns c
               where c.table_schema || '.' || c.table_name = v.t) as got
        from (values
          ('accounts.members',
           'org_id uuid, user_id uuid, role text, status text, invited_by text, invited_at timestamp with time zone, joined_at timestamp with time zone'),
          ('accounts.usage_ledger',
           'id bigint, at timestamp with time zone, org_id uuid, product_key text, feature_key text, actor text, quantity numeric, unit text, credits numeric, pack_id bigint, provider text, provider_cost_usd numeric, ref text, details jsonb'),
          ('accounts.cars',
           'brand_id text, model_id text, brand_name text, model_name text, model_name_ar text, configurator_url text, live boolean, updated_at timestamp with time zone'),
          ('accounts.people',
           'kind text, org_id uuid, user_id uuid, email text, name text, role text, status text, invited_at timestamp with time zone, joined_at timestamp with time zone, last_sign_in_at timestamp with time zone, active boolean')
        ) v(t, want)
    ) x
   where x.got is distinct from x.want;
  if bad is not null then raise exception 'CRITICAL: a shared table or view changed its columns: %', bad; end if;
  raise notice 'PASS: studio_app has exactly the H2 access, and the shared objects keep their shape';
end $$;

set local role studio_app;
do $$
declare doc jsonb; keys text; got numeric; msg text;
begin
  doc := accounts.entitlements('00000000-0000-0000-0000-0000000027c1');
  select string_agg(k, ',' order by k collate "C") into keys from jsonb_object_keys(doc) k;
  if keys is distinct from 'ends_on,features,legacy,managed,org,org_name,plan_id,plan_name,starts_on,status' then
    raise exception 'CRITICAL: entitlements() changed shape for an organisation with no plan: %', keys;
  end if;

  doc := accounts.credits_balance('00000000-0000-0000-0000-0000000027c1');
  select string_agg(k, ',' order by k collate "C") into keys from jsonb_object_keys(doc) k;
  if keys is distinct from 'monthly,monthly_left,packs,period_from,period_to,total,used' then
    raise exception 'CRITICAL: credits_balance() changed shape: %', keys;
  end if;

  got := accounts.record_usage('00000000-0000-0000-0000-0000000027c1', '00000000-0000-0000-0000-0000000027a2',
                               'studio.test_action', 0, 'own key', null, 'test:db1:00000001', '{}');
  if got is distinct from 0 then raise exception 'CRITICAL: record_usage() returned % for a free action', got; end if;
  msg := test_helpers.try($q$select accounts.record_usage('00000000-0000-0000-0000-0000000027c1',
      '00000000-0000-0000-0000-0000000027a2', 'not.studio', 0, 'own key', null, 'test:db1:00000002', '{}')$q$);
  if msg not like 'record_usage: the feature must be%' then
    raise exception 'CRITICAL: record_usage() accepted a non-studio feature (%)', msg;
  end if;

  msg := test_helpers.try($q$select accounts.seats('00000000-0000-0000-0000-0000000027c1')$q$);
  if msg not like 'permission denied for function%' then raise exception 'CRITICAL: studio_app called seats() (%)', msg; end if;
  msg := test_helpers.try($q$select accounts.save_member(null, null, null, null, null)$q$);
  if msg not like 'permission denied for function%' then raise exception 'CRITICAL: studio_app called save_member() (%)', msg; end if;
  msg := test_helpers.try($q$select accounts.user_for_email('nobody@example.invalid')$q$);
  if msg not like 'permission denied for function%' then raise exception 'CRITICAL: studio_app called user_for_email() (%)', msg; end if;
  msg := test_helpers.try($q$select accounts.org_for_brand('brand-27')$q$);
  if msg not like 'permission denied for function%' then raise exception 'CRITICAL: studio_app called org_for_brand() (%)', msg; end if;

  msg := test_helpers.try('select count(*) from accounts.members');
  if msg not like 'permission denied%' then raise exception 'CRITICAL: studio_app read accounts.members (%)', msg; end if;
  msg := test_helpers.try('select count(*) from accounts.usage_ledger');
  if msg not like 'permission denied%' then raise exception 'CRITICAL: studio_app read accounts.usage_ledger (%)', msg; end if;
  msg := test_helpers.try('select count(*) from accounts.cars');
  if msg not like 'permission denied%' then raise exception 'CRITICAL: studio_app read accounts.cars (%)', msg; end if;
  msg := test_helpers.try('select count(*) from accounts.people');
  if msg not like 'permission denied%' then raise exception 'CRITICAL: studio_app read accounts.people (%)', msg; end if;
  msg := test_helpers.try('select count(*) from ops.settings');
  if msg not like 'permission denied%' then raise exception 'CRITICAL: studio_app reached schema ops (%)', msg; end if;
  raise notice 'PASS: as studio_app the shared functions keep their shape and everything else is refused';
end $$;
reset role;

do $$
begin
  if not exists (select 1 from accounts.usage_ledger
                  where ref = 'test:db1:00000001' and feature_key = 'studio.test_action' and credits = 0) then
    raise exception 'FAIL: record_usage() did not write the ledger row';
  end if;
  raise notice 'PASS: record_usage() wrote its ledger row';
end $$;

rollback;
