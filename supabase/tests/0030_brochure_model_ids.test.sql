-- 0030_brochure_model_ids.test.sql
-- Migration 20261209120000_brochure_model_ids.sql. Proves:
--   1. applying the migration again is a no-op: no catalogue row of the table, its columns,
--      constraints, indexes, trigger or comments is written (and the check is not blind: a
--      drop-and-re-add of one constraint is caught);
--   2. the shape: RLS on with no policy, the four checks, the two indexes, and the updated_at
--      trigger on the existing ops.set_updated_at();
--   3. anon and authenticated (signed in with no profile, a bare profile, a brand user, and a
--      superadmin at aal1 and at aal2) hold no privilege on it and are refused every read and
--      write: as things stand; with schema usage granted inside this test (the table's own revoke
--      refuses); and with SELECT, INSERT, UPDATE and DELETE granted too (RLS with no policy shows
--      nothing, refuses the insert, and lets no update or delete reach a row); and the DB-1 assert
--      the migration runs sees a grant on this table, or its RLS switched off;
--   4. service_role reads, inserts, updates and deletes, and the trigger keeps updated_at honest;
--   5. the checks refuse a malformed row, and two rows may share one brochure id.
-- 0027_db1_baseline §3 and §4 cover this table too: they loop over every table in the four schemas
-- (the pinned policy list, and all seven personas against a seeded row).
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;
create function test_helpers.try(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return '';
exception when others then
  return sqlerrm;
end $$;

-- ---- 1. a second apply changes nothing ----
-- Every catalogue row that describes the table, with its xmin: a row written again (dropped and
-- re-created, altered, re-granted or re-commented) gets this transaction's xmin, or a new oid.
create temp view t30_fingerprint as
  select 'pg_class' as cat, c.oid::bigint as id, c.xmin::text as row_xmin,
         c.relname::text || ' ' || coalesce(c.relacl::text, '') || ' ' || c.relrowsecurity::text as detail
    from pg_catalog.pg_class c
   where c.oid = 'brochures.model_ids'::regclass
      or c.oid in (select i.indexrelid from pg_catalog.pg_index i where i.indrelid = 'brochures.model_ids'::regclass)
  union all
  select 'pg_attribute', a.attnum::bigint, a.xmin::text, a.attname::text
    from pg_catalog.pg_attribute a where a.attrelid = 'brochures.model_ids'::regclass
  union all
  select 'pg_constraint', k.oid::bigint, k.xmin::text, k.conname::text
    from pg_catalog.pg_constraint k where k.conrelid = 'brochures.model_ids'::regclass
  union all
  select 'pg_trigger', g.oid::bigint, g.xmin::text, g.tgname::text
    from pg_catalog.pg_trigger g where g.tgrelid = 'brochures.model_ids'::regclass
  union all
  select 'pg_description', d.objsubid::bigint, d.xmin::text, d.description
    from pg_catalog.pg_description d
   where d.objoid = 'brochures.model_ids'::regclass and d.classoid = 'pg_catalog.pg_class'::regclass;

create temp table t30_before on commit drop as select * from t30_fingerprint;

\ir ../migrations/20261209120000_brochure_model_ids.sql

do $$
declare bad text; n int;
begin
  select count(*) into n from t30_before;
  -- table + 2 indexes + the pkey index, 9 columns + system columns, 5 constraints, 1 trigger,
  -- 7 comments: well over 20 rows, so the comparison below is not vacuous.
  if n < 20 then raise exception 'FAIL: the fingerprint holds only % rows', n; end if;
  select string_agg(cat || ' ' || detail, ', ') into bad from (
    (select * from t30_before except select * from t30_fingerprint)
    union all
    (select * from t30_fingerprint except select * from t30_before)
  ) d;
  if bad is not null then
    raise exception 'CRITICAL: applying the migration again rewrote catalogue rows: %', bad;
  end if;
  raise notice 'PASS: applying the migration again is a no-op (% catalogue rows unchanged)', n;
end $$;

-- The fingerprint is not blind: dropping and re-adding one constraint (what the admin side's
-- script does on every run) is caught.
savepoint t30_control;
alter table brochures.model_ids drop constraint model_ids_json_ck;
alter table brochures.model_ids add constraint model_ids_json_ck
  check (jsonb_typeof(configurator_models) = 'array' and (trim_of is null or jsonb_typeof(trim_of) = 'object'));
do $$
begin
  if not exists (select * from t30_fingerprint except select * from t30_before) then
    raise exception 'FAIL: the no-op check did not see a constraint dropped and re-added';
  end if;
  raise notice 'PASS: the no-op check sees a constraint dropped and re-added';
end $$;
rollback to savepoint t30_control;

-- ---- 2. the shape ----
do $$
declare bad text;
begin
  if not (select c.relrowsecurity from pg_catalog.pg_class c where c.oid = 'brochures.model_ids'::regclass) then
    raise exception 'CRITICAL: RLS is off on brochures.model_ids';
  end if;
  if exists (select 1 from pg_catalog.pg_policy p where p.polrelid = 'brochures.model_ids'::regclass) then
    raise exception 'CRITICAL: brochures.model_ids has a policy (it must have none)';
  end if;
  select string_agg(x, ', ') into bad
    from unnest(array['model_ids_pkey', 'model_ids_shape_ck', 'model_ids_json_ck', 'model_ids_trim_of_ck',
                      'model_ids_trim_of_self_ck']) x
   where not exists (select 1 from pg_catalog.pg_constraint k
                      where k.conrelid = 'brochures.model_ids'::regclass and k.conname = x);
  if bad is not null then raise exception 'FAIL: constraints missing: %', bad; end if;
  -- The columns, pinned: the admin reads them by name and type, and a later apply never corrects them.
  select string_agg(coalesce(w.col, h.col) || ': want ' || coalesce(w.shape, 'none') || ', have ' || coalesce(h.shape, 'none'), '; ')
    into bad
    from (values
      ('admin_model_id',      'text not null'),
      ('brand_id',            'text not null'),
      ('brochure_model_id',   'text not null'),
      ('brochure_brand_id',   'text not null'),
      ('catalog_model_id',    'text not null'),
      ('configurator_models', 'jsonb not null default ''[]''::jsonb'),
      ('trim_of',             'jsonb'),
      ('updated_at',          'timestamp with time zone not null default now()'),
      ('updated_by',          'text')
    ) w(col, shape)
    full join (
      select a.attname::text as col,
             pg_catalog.format_type(a.atttypid, a.atttypmod)
               || case when a.attnotnull then ' not null' else '' end
               || coalesce(' default ' || pg_catalog.pg_get_expr(d.adbin, d.adrelid), '') as shape
        from pg_catalog.pg_attribute a
        left join pg_catalog.pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
       where a.attrelid = 'brochures.model_ids'::regclass and a.attnum > 0 and not a.attisdropped
    ) h on h.col = w.col
   where w.shape is distinct from h.shape;
  if bad is not null then raise exception 'FAIL: the columns differ: %', bad; end if;
  if (select string_agg(a.attname, ',' order by a.attnum) from pg_catalog.pg_index i
        join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
       where i.indrelid = 'brochures.model_ids'::regclass and i.indisprimary) is distinct from 'admin_model_id' then
    raise exception 'FAIL: the primary key is not admin_model_id';
  end if;
  if to_regclass('brochures.model_ids_brand_idx') is null or to_regclass('brochures.model_ids_brochure_idx') is null then
    raise exception 'FAIL: an index is missing';
  end if;
  if not exists (select 1 from pg_catalog.pg_trigger g
                  where g.tgrelid = 'brochures.model_ids'::regclass and g.tgname = 'model_ids_set_updated_at'
                    and g.tgfoid = 'ops.set_updated_at()'::regprocedure) then
    raise exception 'FAIL: the updated_at trigger is missing or not on ops.set_updated_at()';
  end if;
  raise notice 'PASS: RLS on, no policy, the four checks and the key, two indexes, the trigger on ops.set_updated_at()';
end $$;

-- ---- 3. anon and authenticated: no privilege, and refused at every layer ----
do $$
declare bad text;
begin
  select string_agg(r || ' ' || p, ', ') into bad
    from unnest(array['anon', 'authenticated']) r
   cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN']) p
   where pg_catalog.has_table_privilege(r, 'brochures.model_ids', p);
  if bad is not null then raise exception 'CRITICAL: privileges on brochures.model_ids: %', bad; end if;
  select string_agg(r, ', ') into bad
    from unnest(array['anon', 'authenticated']) r
   where pg_catalog.has_any_column_privilege(r, 'brochures.model_ids', 'SELECT, INSERT, UPDATE, REFERENCES');
  if bad is not null then raise exception 'CRITICAL: column privileges on brochures.model_ids for %', bad; end if;
  select string_agg(p, ', ') into bad
    from unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) p
   where not pg_catalog.has_table_privilege('service_role', 'brochures.model_ids', p);
  if bad is not null then raise exception 'FAIL: service_role lacks % on brochures.model_ids', bad; end if;
  raise notice 'PASS: anon and authenticated hold no privilege; service_role holds select, insert, update, delete';
end $$;

-- The DB-1 assert the migration runs sees this table: a grant to authenticated, or RLS off.
savepoint t30_assert;
do $$
begin
  grant select on brochures.model_ids to authenticated;
  if not exists (select 1 from app_auth.adopted_exposure()
                  where finding = 'relation privilege' and object_schema = 'brochures'
                    and object_name = 'model_ids' and grantee = 'authenticated') then
    raise exception 'FAIL: the DB-1 assert did not see SELECT on brochures.model_ids granted to authenticated';
  end if;
  revoke select on brochures.model_ids from authenticated;
  alter table brochures.model_ids disable row level security;
  if not exists (select 1 from app_auth.adopted_exposure()
                  where finding = 'table without RLS' and object_schema = 'brochures' and object_name = 'model_ids') then
    raise exception 'FAIL: the DB-1 assert did not see RLS switched off on brochures.model_ids';
  end if;
  raise notice 'PASS: the DB-1 assert sees a grant on brochures.model_ids and its RLS switched off';
end $$;
rollback to savepoint t30_assert;

-- Fixtures, seeded by the database owner: a signed-in user with no profile, a bare profile, a brand
-- user, a superadmin, and one row, so a read that returns nothing proves something.
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000030a0'),
  ('00000000-0000-0000-0000-0000000030a1'),
  ('00000000-0000-0000-0000-0000000030a2'),
  ('00000000-0000-0000-0000-0000000030a3');
insert into public.brands (id, slug, name) values
  ('00000000-0000-0000-0000-0000000030bb', 'brand-30', 'Brand 30');
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000030a1', null, null, 'superadmin', true, null),
  ('00000000-0000-0000-0000-0000000030a2', null, null, null, true, null),
  ('00000000-0000-0000-0000-0000000030a3', '00000000-0000-0000-0000-0000000030bb', 'brand_admin', null, true, null);
insert into brochures.model_ids (admin_model_id, brand_id, brochure_model_id, brochure_brand_id, catalog_model_id,
                                 configurator_models)
values ('suv-a', 'brand-30', 'suv-a', 'brand-30-mkt', 'suv-a', '["suv-a"]');

-- One persona's attempts at every read and write. `layer` says what should refuse them:
--   schema: no usage on brochures (as things stand);
--   table:  usage granted, the table's own revoke refuses;
--   rls:    usage and the four rights granted, RLS (no policy) shows nothing and lets nothing in.
create function test_helpers.t30_probe(who text, layer text) returns void language plpgsql as $$
declare k bigint; want text; stmt text;
begin
  want := case layer when 'schema' then '%permission denied for schema brochures%'
                     when 'table'  then '%permission denied for table model_ids%' end;

  begin
    execute 'select count(*) from brochures.model_ids' into k;
    if layer <> 'rls' then raise exception 'CRITICAL: % read brochures.model_ids (layer %)', who, layer; end if;
    if k <> 0 then raise exception 'CRITICAL: % reads % row(s) of brochures.model_ids', who, k; end if;
  exception when insufficient_privilege then
    if layer = 'rls' or sqlerrm not like want then
      raise exception 'FAIL: % refused SELECT for another reason (layer %): %', who, layer, sqlerrm;
    end if;
  end;

  begin
    execute $q$insert into brochures.model_ids (admin_model_id, brand_id, brochure_model_id, brochure_brand_id,
                                                catalog_model_id) values ('probe', 'probe', 'probe', 'probe', 'probe')$q$;
    raise exception 'CRITICAL: % inserted into brochures.model_ids (layer %)', who, layer;
  exception when insufficient_privilege then
    if sqlerrm not like coalesce(want, '%row-level security%') then
      raise exception 'FAIL: % refused INSERT for another reason (layer %): %', who, layer, sqlerrm;
    end if;
  end;

  foreach stmt in array array['update brochures.model_ids set updated_by = ''probe''', 'delete from brochures.model_ids'] loop
    begin
      execute stmt;
      get diagnostics k = row_count;
      if layer <> 'rls' then raise exception 'CRITICAL: % ran "%" (layer %)', who, stmt, layer; end if;
      if k <> 0 then raise exception 'CRITICAL: % reached % row(s) with "%"', who, k, stmt; end if;
    exception when insufficient_privilege then
      if layer = 'rls' or sqlerrm not like want then
        raise exception 'FAIL: % refused "%" for another reason (layer %): %', who, stmt, layer, sqlerrm;
      end if;
    end;
  end loop;
end $$;
grant execute on function test_helpers.t30_probe(text, text) to anon, authenticated;

create temp table t30_personas on commit drop as
  select * from (values
    ('signed in, no profile', '{"sub":"00000000-0000-0000-0000-0000000030a0","role":"authenticated","aal":"aal2"}'),
    ('bare profile',          '{"sub":"00000000-0000-0000-0000-0000000030a2","role":"authenticated","aal":"aal2"}'),
    ('brand user',            '{"sub":"00000000-0000-0000-0000-0000000030a3","role":"authenticated","aal":"aal2"}'),
    ('aal1 superadmin',       '{"sub":"00000000-0000-0000-0000-0000000030a1","role":"authenticated","aal":"aal1"}'),
    ('aal2 superadmin',       '{"sub":"00000000-0000-0000-0000-0000000030a1","role":"authenticated","aal":"aal2"}')
  ) v(who, claims);
grant select on t30_personas to authenticated;

-- 3a. As things stand.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select test_helpers.t30_probe('anon', 'schema');
reset role;
set local role authenticated;
do $$
declare p record;
begin
  for p in select * from t30_personas loop
    perform set_config('request.jwt.claims', p.claims, true);
    perform test_helpers.t30_probe(p.who, 'schema');
  end loop;
end $$;
reset role;

-- 3b. Schema usage granted (inside this test only): the table's own revoke refuses.
grant usage on schema brochures to anon, authenticated;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select test_helpers.t30_probe('anon', 'table');
reset role;
set local role authenticated;
do $$
declare p record;
begin
  for p in select * from t30_personas loop
    perform set_config('request.jwt.claims', p.claims, true);
    perform test_helpers.t30_probe(p.who, 'table');
  end loop;
end $$;
reset role;

-- 3c. The four rights granted as well (inside this test only): RLS with no policy denies.
grant select, insert, update, delete on brochures.model_ids to anon, authenticated;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select test_helpers.t30_probe('anon', 'rls');
reset role;
set local role authenticated;
do $$
declare p record;
begin
  for p in select * from t30_personas loop
    perform set_config('request.jwt.claims', p.claims, true);
    perform test_helpers.t30_probe(p.who, 'rls');
  end loop;
end $$;
reset role;
revoke select, insert, update, delete on brochures.model_ids from anon, authenticated;
revoke usage on schema brochures from anon, authenticated;

do $$
begin
  if (select count(*) from brochures.model_ids) <> 1
     or (select updated_by from brochures.model_ids where admin_model_id = 'suv-a') is not null then
    raise exception 'CRITICAL: a refused persona changed brochures.model_ids';
  end if;
  raise notice 'PASS: anon and authenticated (no profile, bare profile, brand user, aal1 and aal2 superadmin) are refused every read and write, at every layer';
end $$;

-- ---- 4. service_role reads and writes it, and the trigger sets updated_at ----
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
do $$
declare k bigint; t timestamptz;
begin
  -- One car sold as two versions: two rows, one brochure id (the case the table exists for).
  insert into brochures.model_ids (admin_model_id, brand_id, brochure_model_id, brochure_brand_id, catalog_model_id,
                                   configurator_models, trim_of, updated_at)
  values ('suv-b-ev', 'brand-30', 'suv-b', 'brand-30-mkt', 'suv-b', '["suv-b-ev","suv-b-phev"]',
          '{"model":"suv-b","trim":"ev"}', '2000-01-01'),
         ('suv-b-phev', 'brand-30', 'suv-b', 'brand-30-mkt', 'suv-b', '["suv-b-ev","suv-b-phev"]',
          '{"model":"suv-b","trim":"phev"}', '2000-01-01');
  select count(*) into k from brochures.model_ids;
  if k <> 3 then raise exception 'FAIL: service_role reads % row(s) (want 3)', k; end if;

  update brochures.model_ids set updated_by = 'test' where admin_model_id = 'suv-b-ev';
  get diagnostics k = row_count;
  if k <> 1 then raise exception 'FAIL: service_role updated % row(s) (want 1)', k; end if;
  select updated_at into t from brochures.model_ids where admin_model_id = 'suv-b-ev';
  if t <> now() then raise exception 'FAIL: the trigger did not set updated_at (got %)', t; end if;

  delete from brochures.model_ids where admin_model_id = 'suv-b-phev';
  get diagnostics k = row_count;
  if k <> 1 then raise exception 'FAIL: service_role deleted % row(s) (want 1)', k; end if;
  raise notice 'PASS: service_role reads, inserts, updates and deletes; updated_at follows every update';
end $$;
reset role;

-- ---- 5. the checks ----
do $$
declare msg text; c record;
begin
  for c in select * from (values
      ('an id that is not an id', 'model_ids_shape_ck',
       $q$insert into brochures.model_ids (admin_model_id, brand_id, brochure_model_id, brochure_brand_id, catalog_model_id)
          values ('Not An Id', 'brand-30', 'x1', 'brand-30-mkt', 'x1')$q$),
      ('configurator_models not an array', 'model_ids_json_ck',
       $q$insert into brochures.model_ids (admin_model_id, brand_id, brochure_model_id, brochure_brand_id, catalog_model_id,
          configurator_models) values ('x2', 'brand-30', 'x2', 'brand-30-mkt', 'x2', '{}')$q$),
      ('a trim with no trim id', 'model_ids_trim_of_ck',
       $q$insert into brochures.model_ids (admin_model_id, brand_id, brochure_model_id, brochure_brand_id, catalog_model_id,
          trim_of) values ('x3', 'brand-30', 'x3', 'brand-30-mkt', 'x3', '{"model":"x3"}')$q$),
      ('a trim of another brochure', 'model_ids_trim_of_self_ck',
       $q$insert into brochures.model_ids (admin_model_id, brand_id, brochure_model_id, brochure_brand_id, catalog_model_id,
          trim_of) values ('x4', 'brand-30', 'x4', 'brand-30-mkt', 'x4', '{"model":"other","trim":"ev"}')$q$)
    ) v(what, con, stmt) loop
    msg := test_helpers.try(c.stmt);
    if msg not like '%' || c.con || '%' then
      raise exception 'FAIL: % was not refused by % (%)', c.what, c.con, coalesce(nullif(msg, ''), 'accepted');
    end if;
  end loop;
  raise notice 'PASS: the checks refuse a malformed id, a non-array, half a trim and a trim of another brochure';
end $$;

rollback;
