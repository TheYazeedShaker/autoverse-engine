-- 0044_brochures_published.test.sql
-- Migration 20261229120000_brochures_published.sql. Proves:
--   1. applying the migration again is a no-op: no catalogue row of the table, its columns,
--      constraints, indexes, trigger or comments is written, and no row of it is touched (and the
--      check is not blind: a drop-and-re-add of one constraint is caught);
--   2. the shape: the columns, the key, RLS on with no policy, the four checks, the index, and the
--      updated_at trigger on the existing ops.set_updated_at(); and it starts empty;
--   3. anon and authenticated (signed in with no profile, a bare profile, a brand user, and a
--      superadmin at aal1 and at aal2) hold no privilege on it and are refused every read and
--      write: as things stand; with schema usage granted inside this test (the table's own revoke
--      refuses); and with SELECT, INSERT, UPDATE and DELETE granted too (RLS with no policy shows
--      nothing, refuses the insert, and lets no update or delete reach a row); and the DB-1 assert
--      the migration runs sees a grant on this table, or its RLS switched off;
--   4. service_role publishes, reads, takes down and publishes again on the same key, and can't
--      delete or truncate; the trigger keeps updated_at honest;
--   5. the checks refuse a malformed row, and two brands may publish one model id;
--   6. a line can still be written in brochures.publish_history beside it.
-- 0027_db1_baseline §3 and §4 cover this table too: they loop over every table in the four schemas.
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
create temp view t44_fingerprint as
  select 'pg_class' as cat, c.oid::bigint as id, c.xmin::text as row_xmin,
         c.relname::text || ' ' || coalesce(c.relacl::text, '') || ' ' || c.relrowsecurity::text as detail
    from pg_catalog.pg_class c
   where c.oid = 'brochures.published'::regclass
      or c.oid in (select i.indexrelid from pg_catalog.pg_index i where i.indrelid = 'brochures.published'::regclass)
  union all
  select 'pg_attribute', a.attnum::bigint, a.xmin::text, a.attname::text
    from pg_catalog.pg_attribute a where a.attrelid = 'brochures.published'::regclass
  union all
  select 'pg_constraint', k.oid::bigint, k.xmin::text, k.conname::text
    from pg_catalog.pg_constraint k where k.conrelid = 'brochures.published'::regclass
  union all
  select 'pg_trigger', g.oid::bigint, g.xmin::text, g.tgname::text
    from pg_catalog.pg_trigger g where g.tgrelid = 'brochures.published'::regclass
  union all
  select 'pg_description', d.objsubid::bigint, d.xmin::text, d.description
    from pg_catalog.pg_description d
   where d.objoid = 'brochures.published'::regclass and d.classoid = 'pg_catalog.pg_class'::regclass;

create temp table t44_before on commit drop as select * from t44_fingerprint;

\ir ../migrations/20261229120000_brochures_published.sql

do $$
declare bad text; n int;
begin
  select count(*) into n from t44_before;
  -- table + 1 index + the pkey index, 10 columns + system columns, 5 constraints, 1 trigger,
  -- 9 comments: well over 20 rows, so the comparison below is not vacuous.
  if n < 20 then raise exception 'FAIL: the fingerprint holds only % rows', n; end if;
  select string_agg(cat || ' ' || detail, ', ') into bad from (
    (select * from t44_before except select * from t44_fingerprint)
    union all
    (select * from t44_fingerprint except select * from t44_before)
  ) d;
  if bad is not null then
    raise exception 'CRITICAL: applying the migration again rewrote catalogue rows: %', bad;
  end if;
  raise notice 'PASS: applying the migration again is a no-op (% catalogue rows unchanged)', n;
end $$;

-- The fingerprint is not blind: dropping and re-adding one constraint (what the admin side's
-- script does on every run) is caught.
savepoint t44_control;
alter table brochures.published drop constraint published_down_ck;
alter table brochures.published add constraint published_down_ck check (taken_down_at is null or taken_down_at >= at);
do $$
begin
  if not exists (select * from t44_fingerprint except select * from t44_before) then
    raise exception 'FAIL: the no-op check did not see a constraint dropped and re-added';
  end if;
  raise notice 'PASS: the no-op check sees a constraint dropped and re-added';
end $$;
rollback to savepoint t44_control;

-- ---- 2. the shape ----
do $$
declare bad text;
begin
  if not (select c.relrowsecurity from pg_catalog.pg_class c where c.oid = 'brochures.published'::regclass) then
    raise exception 'CRITICAL: RLS is off on brochures.published';
  end if;
  if exists (select 1 from pg_catalog.pg_policy p where p.polrelid = 'brochures.published'::regclass) then
    raise exception 'CRITICAL: brochures.published has a policy (it must have none)';
  end if;
  select string_agg(x, ', ') into bad
    from unnest(array['published_pkey', 'published_shape_ck', 'published_payload_ck', 'published_size_ck',
                      'published_down_ck']) x
   where not exists (select 1 from pg_catalog.pg_constraint k
                      where k.conrelid = 'brochures.published'::regclass and k.conname = x);
  if bad is not null then raise exception 'FAIL: constraints missing: %', bad; end if;
  -- The columns, pinned: the admin reads them by name and type, and a later apply never corrects them.
  select string_agg(coalesce(w.col, h.col) || ': want ' || coalesce(w.shape, 'none') || ', have ' || coalesce(h.shape, 'none'), '; ')
    into bad
    from (values
      ('brand_id',      'text not null'),
      ('market',        'text not null'),
      ('model_id',      'text not null'),
      ('design',        'text not null'),
      ('payload',       'jsonb not null'),
      ('at',            'timestamp with time zone not null'),
      ('by',            'text'),
      ('taken_down_at', 'timestamp with time zone'),
      ('taken_down_by', 'text'),
      ('updated_at',    'timestamp with time zone not null default now()'),
      ('offline',       'boolean not null default false')   -- 20261231500000_brochure_publish.sql
    ) w(col, shape)
    full join (
      select a.attname::text as col,
             pg_catalog.format_type(a.atttypid, a.atttypmod)
               || case when a.attnotnull then ' not null' else '' end
               || coalesce(' default ' || pg_catalog.pg_get_expr(d.adbin, d.adrelid), '') as shape
        from pg_catalog.pg_attribute a
        left join pg_catalog.pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
       where a.attrelid = 'brochures.published'::regclass and a.attnum > 0 and not a.attisdropped
    ) h on h.col = w.col
   where w.shape is distinct from h.shape;
  if bad is not null then raise exception 'FAIL: the columns differ: %', bad; end if;
  if (select string_agg(a.attname, ',' order by a.attnum) from pg_catalog.pg_index i
        join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
       where i.indrelid = 'brochures.published'::regclass and i.indisprimary) is distinct from 'brand_id,market,model_id' then
    raise exception 'FAIL: the primary key is not (brand_id, market, model_id)';
  end if;
  if to_regclass('brochures.published_model_idx') is null then
    raise exception 'FAIL: an index is missing';
  end if;
  if not exists (select 1 from pg_catalog.pg_trigger g
                  where g.tgrelid = 'brochures.published'::regclass and g.tgname = 'published_set_updated_at'
                    and g.tgfoid = 'ops.set_updated_at()'::regprocedure) then
    raise exception 'FAIL: the updated_at trigger is missing or not on ops.set_updated_at()';
  end if;
  if exists (select 1 from brochures.published) then raise exception 'FAIL: the table does not start empty'; end if;
  raise notice 'PASS: empty, RLS on, no policy, the four checks and the key, the index, the trigger on ops.set_updated_at()';
end $$;

-- ---- 3. anon and authenticated: no privilege, and refused at every layer ----
do $$
declare bad text;
begin
  select string_agg(r || ' ' || p, ', ') into bad
    from unnest(array['anon', 'authenticated']) r
   cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN']) p
   where pg_catalog.has_table_privilege(r, 'brochures.published', p);
  if bad is not null then raise exception 'CRITICAL: privileges on brochures.published: %', bad; end if;
  select string_agg(r, ', ') into bad
    from unnest(array['anon', 'authenticated']) r
   where pg_catalog.has_any_column_privilege(r, 'brochures.published', 'SELECT, INSERT, UPDATE, REFERENCES');
  if bad is not null then raise exception 'CRITICAL: column privileges on brochures.published for %', bad; end if;
  select string_agg(p, ', ') into bad
    from unnest(array['SELECT', 'INSERT', 'UPDATE']) p
   where not pg_catalog.has_table_privilege('service_role', 'brochures.published', p);
  if bad is not null then raise exception 'FAIL: service_role lacks % on brochures.published', bad; end if;
  select string_agg(p, ', ') into bad
    from unnest(array['DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN']) p
   where pg_catalog.has_table_privilege('service_role', 'brochures.published', p);
  if bad is not null then raise exception 'CRITICAL: service_role holds % on brochures.published', bad; end if;
  raise notice 'PASS: anon and authenticated hold no privilege; service_role holds select, insert and update, and no more';
end $$;

-- The DB-1 assert the migration runs sees this table: a grant to authenticated, or RLS off.
savepoint t44_assert;
do $$
begin
  grant select on brochures.published to authenticated;
  if not exists (select 1 from app_auth.adopted_exposure()
                  where finding = 'relation privilege' and object_schema = 'brochures'
                    and object_name = 'published' and grantee = 'authenticated') then
    raise exception 'FAIL: the DB-1 assert did not see SELECT on brochures.published granted to authenticated';
  end if;
  revoke select on brochures.published from authenticated;
  alter table brochures.published disable row level security;
  if not exists (select 1 from app_auth.adopted_exposure()
                  where finding = 'table without RLS' and object_schema = 'brochures' and object_name = 'published') then
    raise exception 'FAIL: the DB-1 assert did not see RLS switched off on brochures.published';
  end if;
  raise notice 'PASS: the DB-1 assert sees a grant on brochures.published and its RLS switched off';
end $$;
rollback to savepoint t44_assert;

-- Fixtures, seeded by the database owner: a signed-in user with no profile, a bare profile, a brand
-- user, a superadmin, and one row, so a read that returns nothing proves something.
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000044a0'),
  ('00000000-0000-0000-0000-0000000044a1'),
  ('00000000-0000-0000-0000-0000000044a2'),
  ('00000000-0000-0000-0000-0000000044a3');
insert into public.brands (id, slug, name) values
  ('00000000-0000-0000-0000-0000000044bb', 'brand-44', 'Brand 44');
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000044a1', null, null, 'superadmin', true, null),
  ('00000000-0000-0000-0000-0000000044a2', null, null, null, true, null),
  ('00000000-0000-0000-0000-0000000044a3', '00000000-0000-0000-0000-0000000044bb', 'brand_admin', null, true, null);
insert into brochures.published (brand_id, market, model_id, design, payload, at)
values ('brand-44', 'AE', 'suv-a', 'demo-v1', '{"design":"demo-v1"}', '2026-01-01');

-- One persona's attempts at every read and write. `layer` says what should refuse them:
--   schema: no usage on brochures (as things stand);
--   table:  usage granted, the table's own revoke refuses;
--   rls:    usage and the four rights granted, RLS (no policy) shows nothing and lets nothing in.
create function test_helpers.t44_probe(who text, layer text) returns void language plpgsql as $$
declare k bigint; want text; stmt text;
begin
  want := case layer when 'schema' then '%permission denied for schema brochures%'
                     when 'table'  then '%permission denied for table published%' end;

  begin
    execute 'select count(*) from brochures.published' into k;
    if layer <> 'rls' then raise exception 'CRITICAL: % read brochures.published (layer %)', who, layer; end if;
    if k <> 0 then raise exception 'CRITICAL: % reads % row(s) of brochures.published', who, k; end if;
  exception when insufficient_privilege then
    if layer = 'rls' or sqlerrm not like want then
      raise exception 'FAIL: % refused SELECT for another reason (layer %): %', who, layer, sqlerrm;
    end if;
  end;

  begin
    execute $q$insert into brochures.published (brand_id, market, model_id, design, payload, at)
               values ('probe', 'AE', 'probe', 'probe', '{"design":"probe"}', now())$q$;
    raise exception 'CRITICAL: % inserted into brochures.published (layer %)', who, layer;
  exception when insufficient_privilege then
    if sqlerrm not like coalesce(want, '%row-level security%') then
      raise exception 'FAIL: % refused INSERT for another reason (layer %): %', who, layer, sqlerrm;
    end if;
  end;

  foreach stmt in array array['update brochures.published set by = ''probe''', 'delete from brochures.published'] loop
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
grant execute on function test_helpers.t44_probe(text, text) to anon, authenticated;

create temp table t44_personas on commit drop as
  select * from (values
    ('signed in, no profile', '{"sub":"00000000-0000-0000-0000-0000000044a0","role":"authenticated","aal":"aal2"}'),
    ('bare profile',          '{"sub":"00000000-0000-0000-0000-0000000044a2","role":"authenticated","aal":"aal2"}'),
    ('brand user',            '{"sub":"00000000-0000-0000-0000-0000000044a3","role":"authenticated","aal":"aal2"}'),
    ('aal1 superadmin',       '{"sub":"00000000-0000-0000-0000-0000000044a1","role":"authenticated","aal":"aal1"}'),
    ('aal2 superadmin',       '{"sub":"00000000-0000-0000-0000-0000000044a1","role":"authenticated","aal":"aal2"}')
  ) v(who, claims);
grant select on t44_personas to authenticated;

-- 3a. As things stand.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select test_helpers.t44_probe('anon', 'schema');
reset role;
set local role authenticated;
do $$
declare p record;
begin
  for p in select * from t44_personas loop
    perform set_config('request.jwt.claims', p.claims, true);
    perform test_helpers.t44_probe(p.who, 'schema');
  end loop;
end $$;
reset role;

-- 3b. Schema usage granted (inside this test only): the table's own revoke refuses.
grant usage on schema brochures to anon, authenticated;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select test_helpers.t44_probe('anon', 'table');
reset role;
set local role authenticated;
do $$
declare p record;
begin
  for p in select * from t44_personas loop
    perform set_config('request.jwt.claims', p.claims, true);
    perform test_helpers.t44_probe(p.who, 'table');
  end loop;
end $$;
reset role;

-- 3c. The four rights granted as well (inside this test only): RLS with no policy denies.
grant select, insert, update, delete on brochures.published to anon, authenticated;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select test_helpers.t44_probe('anon', 'rls');
reset role;
set local role authenticated;
do $$
declare p record;
begin
  for p in select * from t44_personas loop
    perform set_config('request.jwt.claims', p.claims, true);
    perform test_helpers.t44_probe(p.who, 'rls');
  end loop;
end $$;
reset role;
revoke select, insert, update, delete on brochures.published from anon, authenticated;
revoke usage on schema brochures from anon, authenticated;

do $$
begin
  if (select count(*) from brochures.published) <> 1
     or (select by from brochures.published where model_id = 'suv-a') is not null then
    raise exception 'CRITICAL: a refused persona changed brochures.published';
  end if;
  raise notice 'PASS: anon and authenticated (no profile, bare profile, brand user, aal1 and aal2 superadmin) are refused every read and write, at every layer';
end $$;

-- ---- 4. service_role publishes, takes down and publishes again; it can't delete ----
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
do $$
declare k bigint; t timestamptz; stmt text; msg text;
begin
  -- What the admin's Publish sends: an upsert on the key.
  for i in 1..2 loop
    insert into brochures.published (brand_id, market, model_id, design, payload, at, by, taken_down_at, taken_down_by, updated_at)
    values ('brand-44', 'AE', 'suv-b', 'demo-v1', jsonb_build_object('design', 'demo-v1', 'n', i), now(), 'owner', null, null, '2000-01-01')
    on conflict (brand_id, market, model_id) do update
      set design = excluded.design, payload = excluded.payload, at = excluded.at, by = excluded.by,
          taken_down_at = excluded.taken_down_at, taken_down_by = excluded.taken_down_by;
    if i = 1 then
      -- Taken down in between: the row stays, out of what the showcase asks for.
      update brochures.published set taken_down_at = now(), taken_down_by = 'owner' where model_id = 'suv-b';
      get diagnostics k = row_count;
      if k <> 1 then raise exception 'FAIL: service_role took down % row(s) (want 1)', k; end if;
      select updated_at into t from brochures.published where model_id = 'suv-b';
      if t <> now() then raise exception 'FAIL: the trigger did not set updated_at (got %)', t; end if;
      if exists (select 1 from brochures.published where model_id = 'suv-b' and market = 'AE' and taken_down_at is null) then
        raise exception 'FAIL: a page taken down is still in what the showcase asks for';
      end if;
    end if;
  end loop;
  select count(*) into k from brochures.published where model_id = 'suv-b' and market = 'AE' and taken_down_at is null and payload ->> 'n' = '2';
  if k <> 1 then raise exception 'FAIL: publishing again left % live row(s) (want 1)', k; end if;

  foreach stmt in array array['delete from brochures.published', 'truncate brochures.published'] loop
    msg := '';
    begin
      execute stmt;
    exception when insufficient_privilege then msg := sqlerrm;
    end;
    if msg not like '%permission denied for table published%' then
      raise exception 'CRITICAL: service_role ran "%" (%)', stmt, msg;
    end if;
  end loop;
  raise notice 'PASS: service_role publishes, takes down and publishes again on one row, and can''t delete or truncate';

  -- 6. The history line that goes with a publish still goes in.
  insert into brochures.publish_history (brand_id, model_id, at, by, snapshot)
  values ('brand-44', 'suv-b', now(), 'owner', '{"market":"AE","design":"demo-v1","payload":{}}');
  raise notice 'PASS: brochures.publish_history takes a line beside it';
end $$;
reset role;

-- ---- 5. the checks ----
do $$
declare msg text; c record;
begin
  for c in select * from (values
      ('a model id that is not an id', 'published_shape_ck',
       $q$insert into brochures.published (brand_id, market, model_id, design, payload, at)
          values ('brand-44', 'AE', 'Not An Id', 'd1', '{"design":"d1"}', now())$q$),
      ('a market that is not two capitals', 'published_shape_ck',
       $q$insert into brochures.published (brand_id, market, model_id, design, payload, at)
          values ('brand-44', 'uae', 'x1', 'd1', '{"design":"d1"}', now())$q$),
      ('a payload that is a list', 'published_payload_ck',
       $q$insert into brochures.published (brand_id, market, model_id, design, payload, at)
          values ('brand-44', 'AE', 'x2', 'd1', '[]', now())$q$),
      ('a payload in another design', 'published_payload_ck',
       $q$insert into brochures.published (brand_id, market, model_id, design, payload, at)
          values ('brand-44', 'AE', 'x3', 'd1', '{"design":"d2"}', now())$q$),
      ('a payload with no design', 'published_payload_ck',
       $q$insert into brochures.published (brand_id, market, model_id, design, payload, at)
          values ('brand-44', 'AE', 'x4', 'd1', '{}', now())$q$),
      ('a payload over 2 MB', 'published_size_ck',
       $q$insert into brochures.published (brand_id, market, model_id, design, payload, at)
          values ('brand-44', 'AE', 'x5', 'd1', jsonb_build_object('design', 'd1', 'x', repeat('x', 2097152)), now())$q$),
      ('taken down before it was published', 'published_down_ck',
       $q$insert into brochures.published (brand_id, market, model_id, design, payload, at, taken_down_at)
          values ('brand-44', 'AE', 'x6', 'd1', '{"design":"d1"}', now(), now() - interval '1 day')$q$)
    ) v(what, con, stmt) loop
    msg := test_helpers.try(c.stmt);
    if msg not like '%' || c.con || '%' then
      raise exception 'FAIL: % was not refused by % (%)', c.what, c.con, coalesce(nullif(msg, ''), 'accepted');
    end if;
  end loop;

  -- One model id under two brands is two rows: the showcase tells them apart, not the key.
  msg := test_helpers.try($q$insert into brochures.published (brand_id, market, model_id, design, payload, at)
                             values ('brand-45', 'AE', 'suv-a', 'demo-v1', '{"design":"demo-v1"}', now())$q$);
  if msg <> '' then raise exception 'FAIL: a second brand could not publish the same model id: %', msg; end if;
  raise notice 'PASS: the checks refuse seven malformed rows, and two brands may share a model id';
end $$;

rollback;
