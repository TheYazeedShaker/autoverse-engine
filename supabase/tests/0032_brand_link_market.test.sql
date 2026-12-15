-- 0032_brand_link_market.test.sql
-- Migration 20261214120000_brand_link_market.sql. Proves:
--   1. the table: the four existing columns unchanged, then market (nullable text, no default), and
--      its one check, the repo's, validated (then A10's brand_uuid, which this test drops again
--      before it applies the migration a second time);
--   2. the grants: as before the migration. service_role (the admin's and the Studio's server-side
--      role on the table) reads and writes every column, market included, through its table-level
--      grant; anon, authenticated and studio_app hold nothing on the table or on market; the one
--      policy is still organisation_brands_staff_read;
--   3. as service_role, a null market and valid markets save (insert and update), and GLOBAL,
--      internal, a and eg-1 are refused by the check, with the other reserved words, 13 letters,
--      the empty string, capitals, digits, spaces and a trailing newline;
--   4. the view, on a stand-in of the live accounts.studio_brands (CI has none: the baseline never
--      creates the Studio's objects, and 0027 §1 requires that): the migration adds market as the
--      fourth column; org_id, brand_id and brand_name keep their names, types, order and every
--      row's values; the owner (postgres), security_invoker=false and the grants (SELECT to
--      studio_app, nothing else) are unchanged; the view returns each link's market, read as
--      studio_app, which still can't read the table itself;
--   5. a second apply is a no-op, on the table and on the view (no catalogue row rewritten);
--   6. not blind: a view definition, owner, option or grant, a table column, grant or policy, a
--      check, or a studio schema without the view, that differs from the repo rolls the migration
--      back, with its own message.
-- Run from the repository root, as CI runs it: section 6 reads the migration with psql's \set.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role, studio_app;
create function test_helpers.try(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return '';
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;
grant execute on function test_helpers.try(text) to anon, authenticated, service_role, studio_app;

-- ---- 1. the table ----
do $$
declare got text;
begin
  select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod)
                    || case when a.attnotnull then ' not null' else '' end
                    || case when a.atthasdef then ' default' else '' end, ', ' order by a.attnum)
    into got
    from pg_attribute a
   where a.attrelid = 'accounts.organisation_brands'::regclass and a.attnum > 0 and not a.attisdropped;
  -- brand_uuid: A10 (20261216220000_catalogue_expand.sql), nullable with no default; dropped again
  -- after this section, so this file's migration re-applies to the shape it was written for.
  if got is distinct from 'org_id uuid not null, brand_id text not null, added_at timestamp with time zone not null default, added_by text, market text, brand_uuid uuid' then
    raise exception 'FAIL: accounts.organisation_brands columns: %', got;
  end if;

  select string_agg(k.conname || ' ' || pg_get_constraintdef(k.oid) || ' ' || k.convalidated::text, '; ' order by k.conname)
    into got
    from pg_constraint k
   where k.conrelid = 'accounts.organisation_brands'::regclass and k.contype = 'c';
  if got is distinct from
     'organisation_brands_market_ck CHECK (((market IS NULL) OR ((market ~ ''^[a-z]{2,12}$''::text) AND (market <> ALL (ARRAY[''internal''::text, ''company''::text, ''global''::text]))))) true'
     and got is distinct from
     'organisation_brands_market_ck CHECK (market IS NULL OR market ~ ''^[a-z]{2,12}$''::text AND (market <> ALL (ARRAY[''internal''::text, ''company''::text, ''global''::text]))) true' then
    raise exception 'FAIL: accounts.organisation_brands checks: %', got;
  end if;
  raise notice 'PASS: market is nullable text after the four existing columns, with the repo''s check';
end $$;

-- 20261214120000 checks organisation_brands against the columns it was written for (the baseline's
-- four, then market). A10 (20261216220000) added brand_uuid after it, so take that column away
-- here, inside this test's transaction (rolled back at the end), before sections 4 to 6 apply it again.
alter table accounts.organisation_brands drop column brand_uuid;

-- ---- 2. the grants ----
do $$
declare bad text;
begin
  -- The admin's role on the table keeps its table-level grant, which reaches market.
  select string_agg(p, ', ') into bad from unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) p
   where not has_table_privilege('service_role', 'accounts.organisation_brands', p)
      or (p <> 'DELETE' and not has_column_privilege('service_role', 'accounts.organisation_brands', 'market', p));
  if bad is not null then raise exception 'FAIL: service_role lost % on accounts.organisation_brands', bad; end if;

  -- Nothing for the Data API roles or the Studio's role, on the table or on market.
  select string_agg(r || ' ' || p, ', ') into bad
    from unnest(array['anon', 'authenticated', 'studio_app']) r
   cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']
                     || case when current_setting('server_version_num')::int >= 170000
                             then array['MAINTAIN'] else array[]::text[] end) p
   where has_table_privilege(r, 'accounts.organisation_brands', p)
      or (p in ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES')
          and has_column_privilege(r, 'accounts.organisation_brands', 'market', p));
  if bad is not null then raise exception 'CRITICAL: accounts.organisation_brands is reachable: %', bad; end if;

  -- No column carries a grant of its own, market included.
  select string_agg(a.attname, ', ') into bad
    from pg_attribute a
   where a.attrelid = 'accounts.organisation_brands'::regclass and a.attnum > 0 and a.attacl is not null;
  if bad is not null then raise exception 'FAIL: column grants on accounts.organisation_brands: %', bad; end if;

  -- RLS on, and the one policy is still the staff read.
  if not (select relrowsecurity from pg_class where oid = 'accounts.organisation_brands'::regclass) then
    raise exception 'CRITICAL: RLS is off on accounts.organisation_brands';
  end if;
  select string_agg(polname, ', ' order by polname) into bad
    from pg_policy where polrelid = 'accounts.organisation_brands'::regclass;
  if bad is distinct from 'organisation_brands_staff_read' then
    raise exception 'CRITICAL: accounts.organisation_brands policies: %', bad;
  end if;
  raise notice 'PASS: the grants are as before: service_role reads and writes market, nobody else holds anything';
end $$;

-- ---- 3. what saves and what is refused, as service_role ----
insert into accounts.organisations (id, name) values
  ('00000000-0000-0000-0000-0000000032a1', 'test org 0032 a'),
  ('00000000-0000-0000-0000-0000000032a2', 'test org 0032 b');

set local role service_role;
do $$
declare msg text; bad text := '';
begin
  insert into accounts.organisation_brands (org_id, brand_id, added_by) values
    ('00000000-0000-0000-0000-0000000032a1', 'test-0032-null', 'test');
  insert into accounts.organisation_brands (org_id, brand_id, added_by, market) values
    ('00000000-0000-0000-0000-0000000032a1', 'test-0032-two', 'test', 'xq'),
    ('00000000-0000-0000-0000-0000000032a2', 'test-0032-twelve', 'test', 'abcdefghijkl'),
    ('00000000-0000-0000-0000-0000000032a2', 'x', 'test', 'xqz');
  update accounts.organisation_brands set market = 'zq' where brand_id = 'test-0032-null';
  update accounts.organisation_brands set market = null where brand_id = 'test-0032-null';
  if (select count(*) from accounts.organisation_brands where brand_id like 'test-0032-%' or brand_id = 'x') <> 4 then
    raise exception 'FAIL: the valid rows did not all save';
  end if;
  if (select market from accounts.organisation_brands where brand_id = 'test-0032-null') is not null then
    raise exception 'FAIL: a market could not be cleared back to null';
  end if;

  select string_agg(quote_literal(m) || ' -> ' || r, ', ') into bad
    from (select m, test_helpers.try(format(
                   'insert into accounts.organisation_brands (org_id, brand_id, market) values (%L, %L, %L)',
                   '00000000-0000-0000-0000-0000000032a1', 'test-0032-refused', m)) r
            from unnest(array['GLOBAL', 'internal', 'a', 'eg-1', 'global', 'company', 'Internal',
                              'abcdefghijklm', '', 'Xq', 'xq1', 'xq_z', 'x q', ' xq', 'xq ', E'xq\n']) m) t
   where r not like '23514 %organisation_brands_market_ck%';
  if bad is not null then raise exception 'FAIL: the check let a market through: %', bad; end if;

  msg := test_helpers.try($q$update accounts.organisation_brands set market = 'internal' where brand_id = 'test-0032-two'$q$);
  if msg not like '23514 %organisation_brands_market_ck%' then
    raise exception 'FAIL: an update to a reserved market was not refused: %', msg;
  end if;
  raise notice 'PASS: null and valid markets save; GLOBAL, internal, a, eg-1 and the rest are refused';
end $$;
reset role;

-- ---- 4. the view, on a stand-in of the live one ----
-- The live view, exactly as the migration's before_sql: if the two ever differ, the \ir below
-- raises "differs from the repo". Its owner and grants as on the live project.
create view accounts.studio_brands as
 SELECT org_id,
    brand_id,
    COALESCE(( SELECT max(c.brand_name) AS max
           FROM accounts.cars c
          WHERE c.brand_id = b.brand_id), brand_id) AS brand_name
   FROM accounts.organisation_brands b;
alter view accounts.studio_brands owner to postgres;
alter view accounts.studio_brands set (security_invoker = false);
revoke all on accounts.studio_brands from public, anon, authenticated, service_role, studio_app;
grant select on accounts.studio_brands to studio_app;

create temp table t32_rows on commit drop as select * from accounts.studio_brands;
create temp table t32_view_state on commit drop as
  select c.relowner::regrole::text as owner, coalesce(c.reloptions::text, '-') as options,
         coalesce(c.relacl::text, 'default') as acl
    from pg_class c where c.oid = 'accounts.studio_brands'::regclass;

\ir ../migrations/20261214120000_brand_link_market.sql

do $$
declare got text; n int;
begin
  select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod), ', ' order by a.attnum) into got
    from pg_attribute a where a.attrelid = 'accounts.studio_brands'::regclass and a.attnum > 0;
  if got is distinct from 'org_id uuid, brand_id text, brand_name text, market text' then
    raise exception 'FAIL: accounts.studio_brands columns: %', got;
  end if;

  -- Same rows, same values in the three existing columns.
  select count(*) into n from t32_rows;
  if n < 4 then raise exception 'FAIL: the stand-in view shows only % rows', n; end if;
  select count(*) into n from (
    (select * from t32_rows except all select org_id, brand_id, brand_name from accounts.studio_brands)
    union all
    (select org_id, brand_id, brand_name from accounts.studio_brands except all select * from t32_rows)) d;
  if n <> 0 then raise exception 'FAIL: % rows of the existing columns changed', n; end if;

  -- Each link's market.
  select count(*) into n
    from accounts.studio_brands v
    join accounts.organisation_brands ob on ob.org_id = v.org_id and ob.brand_id = v.brand_id
   where v.market is distinct from ob.market;
  if n <> 0 then raise exception 'FAIL: % rows show the wrong market', n; end if;
  if (select market from accounts.studio_brands where brand_id = 'x') is distinct from 'xqz' then
    raise exception 'FAIL: a brand whose id holds no market did not get its stored market';
  end if;

  -- Owner, options and grants as they were.
  select count(*) into n from (
    select c.relowner::regrole::text, coalesce(c.reloptions::text, '-'), coalesce(c.relacl::text, 'default')
      from pg_class c where c.oid = 'accounts.studio_brands'::regclass
    except select * from t32_view_state) d;
  if n <> 0 then raise exception 'FAIL: the view''s owner, options or grants changed'; end if;
  raise notice 'PASS: the view keeps its three columns and rows, adds market, and keeps its owner and grants';
end $$;

-- The live view's grants, exactly: its owner postgres, SELECT to studio_app, nothing else, and
-- security_invoker=false, so the Studio reads market as the view's owner with no new grant.
do $$
declare bad text;
begin
  if (select relowner::regrole::text from pg_class where oid = 'accounts.studio_brands'::regclass) <> 'postgres'
     or (select reloptions from pg_class where oid = 'accounts.studio_brands'::regclass)
        is distinct from array['security_invoker=false'] then
    raise exception 'FAIL: the view''s owner or options are not the live project''s';
  end if;
  if not has_table_privilege('studio_app', 'accounts.studio_brands', 'SELECT') then
    raise exception 'CRITICAL: studio_app lost SELECT on accounts.studio_brands (the Studio would break)';
  end if;
  select string_agg(r || ' ' || p, ', ') into bad
    from unnest(array['anon', 'authenticated', 'service_role', 'studio_app']) r
   cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']
                     || case when current_setting('server_version_num')::int >= 170000
                             then array['MAINTAIN'] else array[]::text[] end) p
   where has_table_privilege(r, 'accounts.studio_brands', p)
     and not (r = 'studio_app' and p = 'SELECT');
  if bad is not null then raise exception 'CRITICAL: accounts.studio_brands grants more than the live project: %', bad; end if;
  if exists (select 1 from pg_attribute where attrelid = 'accounts.studio_brands'::regclass and attacl is not null) then
    raise exception 'FAIL: a column of accounts.studio_brands has its own grant';
  end if;
  raise notice 'PASS: the view''s owner, option and grants are the live project''s';
end $$;

-- The Studio's role reads the new column, with no grant on the table behind it.
set local role studio_app;
do $$
declare msg text;
begin
  msg := test_helpers.try('select market from accounts.studio_brands');
  if msg <> '' then raise exception 'CRITICAL: studio_app cannot read studio_brands.market: %', msg; end if;
  msg := test_helpers.try('select market from accounts.organisation_brands');
  if msg not like '42501 %' then raise exception 'CRITICAL: studio_app reached the table itself: %', msg; end if;
  raise notice 'PASS: studio_app reads market through the view, and not the table';
end $$;
reset role;

-- ---- 5. a second apply writes nothing ----
create temp view t32_fingerprint as
  select 'pg_class' as cat, c.oid::bigint as id, c.xmin::text as row_xmin, c.relname::text || ' ' || coalesce(c.relacl::text, '') as detail
    from pg_class c where c.oid in ('accounts.organisation_brands'::regclass, 'accounts.studio_brands'::regclass)
  union all
  select 'pg_attribute', a.attrelid::bigint * 1000 + a.attnum, a.xmin::text, a.attname::text
    from pg_attribute a where a.attrelid in ('accounts.organisation_brands'::regclass, 'accounts.studio_brands'::regclass)
  union all
  select 'pg_constraint', k.oid::bigint, k.xmin::text, k.conname::text
    from pg_constraint k where k.conrelid = 'accounts.organisation_brands'::regclass
  union all
  select 'pg_rewrite', r.oid::bigint, r.xmin::text, r.rulename::text
    from pg_rewrite r where r.ev_class = 'accounts.studio_brands'::regclass
  union all
  select 'pg_policy', p.oid::bigint, p.xmin::text, p.polname::text
    from pg_policy p where p.polrelid = 'accounts.organisation_brands'::regclass;
create temp table t32_before on commit drop as select * from t32_fingerprint;

\ir ../migrations/20261214120000_brand_link_market.sql

do $$
declare bad text; n int;
begin
  select count(*) into n from t32_before;
  if n < 20 then raise exception 'FAIL: the fingerprint holds only % rows', n; end if;
  select string_agg(cat || ' ' || detail, ', ') into bad from (
    (select * from t32_before except select * from t32_fingerprint)
    union all
    (select * from t32_fingerprint except select * from t32_before)) d;
  if bad is not null then
    raise exception 'CRITICAL: applying the migration again rewrote catalogue rows: %', bad;
  end if;
  raise notice 'PASS: applying the migration again is a no-op (% catalogue rows unchanged)', n;
end $$;

-- The fingerprint is not blind: replacing the view with its own definition is caught.
savepoint t32_fingerprint_control;
do $$
declare bad text;
begin
  execute 'create or replace view accounts.studio_brands as ' || pg_get_viewdef('accounts.studio_brands'::regclass);
  select string_agg(cat || ' ' || detail, ', ') into bad from (
    (select * from t32_before except select * from t32_fingerprint)
    union all
    (select * from t32_fingerprint except select * from t32_before)) d;
  if bad is null then
    raise exception 'FAIL: the fingerprint did not see the view replaced (the no-op check is blind)';
  end if;
  raise notice 'PASS: control: the fingerprint sees a view replaced with its own definition';
end $$;
rollback to savepoint t32_fingerprint_control;
-- The fingerprint view names studio_brands, so it would hold the drops below.
drop view t32_fingerprint;

-- ---- 6. a project that differs from the repo rolls back ----
\set t32_migration `cat supabase/migrations/20261214120000_brand_link_market.sql`
create temp table t32_migration on commit drop as select :'t32_migration'::text as body;

do $$
declare body text := (select body from t32_migration);
declare msg text;
begin
  if body not like '-- 20261214120000_brand_link_market.sql%' then
    raise exception 'FAIL: could not read the migration (run this test from the repository root)';
  end if;

  -- The repo's own state passes (so the failures below are the differences, not the harness).
  msg := test_helpers.try(body);
  if msg <> '' then raise exception 'FAIL: the migration, run as text, failed on the repo''s state: %', msg; end if;
  raise notice 'PASS: control: the migration passes on the repo''s state';
end $$;

savepoint t32_view_differs;
drop view accounts.studio_brands;
create view accounts.studio_brands with (security_invoker = false) as
  select ob.org_id, ob.brand_id, upper(ob.brand_id) as brand_name from accounts.organisation_brands ob;
revoke all on accounts.studio_brands from public, anon, authenticated, service_role, studio_app;
grant select on accounts.studio_brands to studio_app;
do $$
declare msg text := test_helpers.try((select body from t32_migration));
begin
  if msg not like '%brand link market: accounts.studio_brands differs from the repo%' then
    raise exception 'CRITICAL: a view that differs from the repo was not refused: %', msg;
  end if;
  if (select count(*) from pg_attribute where attrelid = 'accounts.studio_brands'::regclass and attnum > 0) <> 3 then
    raise exception 'CRITICAL: the refused migration changed the view anyway';
  end if;
  raise notice 'PASS: a view that differs from the repo rolls the migration back';
end $$;
rollback to savepoint t32_view_differs;

savepoint t32_owner_differs;
-- CI's postgres is not a superuser: it may give an object to a role only if that role may create
-- in its schema. Undone by the rollback below.
grant create on schema accounts to service_role;
alter view accounts.studio_brands owner to service_role;
do $$
declare msg text := test_helpers.try((select body from t32_migration));
begin
  if msg not like '%brand link market: accounts.studio_brands''s owner or options differ from the repo%' then
    raise exception 'CRITICAL: a view owned by another role was not refused: %', msg;
  end if;
  raise notice 'PASS: a view with another owner rolls the migration back';
end $$;
rollback to savepoint t32_owner_differs;

savepoint t32_options_differ;
alter view accounts.studio_brands reset (security_invoker);
do $$
declare msg text := test_helpers.try((select body from t32_migration));
begin
  if msg not like '%brand link market: accounts.studio_brands''s owner or options differ from the repo%' then
    raise exception 'CRITICAL: a view without security_invoker=false was not refused: %', msg;
  end if;
  raise notice 'PASS: a view with other options rolls the migration back';
end $$;
rollback to savepoint t32_options_differ;

savepoint t32_view_grants_differ;
grant select on accounts.studio_brands to authenticated;
do $$
declare msg text := test_helpers.try((select body from t32_migration));
begin
  if msg not like '%brand link market: accounts.studio_brands''s grants differ from the repo%' then
    raise exception 'CRITICAL: a view readable by authenticated was not refused: %', msg;
  end if;
  raise notice 'PASS: a view with more grants than the live project rolls the migration back';
end $$;
rollback to savepoint t32_view_grants_differ;

savepoint t32_view_column_grant;
grant select (market) on accounts.studio_brands to service_role;
do $$
declare msg text := test_helpers.try((select body from t32_migration));
begin
  if msg not like '%brand link market: accounts.studio_brands''s grants differ from the repo%' then
    raise exception 'CRITICAL: a column grant on the view was not refused: %', msg;
  end if;
  raise notice 'PASS: a column grant on the view rolls the migration back';
end $$;
rollback to savepoint t32_view_column_grant;

savepoint t32_table_grants_differ;
grant select on accounts.organisation_brands to studio_app;
do $$
declare msg text := test_helpers.try((select body from t32_migration));
begin
  if msg not like '%brand link market: the grants or policies on accounts.organisation_brands differ from the repo%' then
    raise exception 'CRITICAL: a table readable by studio_app was not refused: %', msg;
  end if;
  raise notice 'PASS: a table with more grants than the live project rolls the migration back';
end $$;
rollback to savepoint t32_table_grants_differ;

savepoint t32_policy_differs;
create policy t32_extra_read on accounts.organisation_brands for select to authenticated using (true);
do $$
declare msg text := test_helpers.try((select body from t32_migration));
begin
  if msg not like '%brand link market: the grants or policies on accounts.organisation_brands differ from the repo%' then
    raise exception 'CRITICAL: an extra read policy was not refused: %', msg;
  end if;
  raise notice 'PASS: a table with another policy rolls the migration back';
end $$;
rollback to savepoint t32_policy_differs;

savepoint t32_check_differs;
alter table accounts.organisation_brands drop constraint organisation_brands_market_ck;
alter table accounts.organisation_brands add constraint organisation_brands_market_ck check (market is null or market ~ '^[a-z-]{1,20}$');
do $$
declare msg text := test_helpers.try((select body from t32_migration));
begin
  if msg not like '%brand link market: organisation_brands_market_ck differs from the repo%' then
    raise exception 'CRITICAL: a check that differs from the repo was not refused: %', msg;
  end if;
  raise notice 'PASS: a check that differs from the repo rolls the migration back';
end $$;
rollback to savepoint t32_check_differs;

savepoint t32_view_missing;
drop view accounts.studio_brands;
create schema if not exists studio;
do $$
declare msg text := test_helpers.try((select body from t32_migration));
begin
  if msg not like '%brand link market: the studio schema exists but accounts.studio_brands does not%' then
    raise exception 'CRITICAL: a Studio project without the view was not refused: %', msg;
  end if;
  raise notice 'PASS: the studio schema without the view rolls the migration back';
end $$;
rollback to savepoint t32_view_missing;

savepoint t32_column_differs;
alter table accounts.organisation_brands add column t32_extra text;
do $$
declare msg text := test_helpers.try((select body from t32_migration));
begin
  if msg not like '%brand link market: accounts.organisation_brands differs from the repo%' then
    raise exception 'CRITICAL: a table that differs from the repo was not refused: %', msg;
  end if;
  raise notice 'PASS: a table that differs from the repo rolls the migration back';
end $$;
rollback to savepoint t32_column_differs;

rollback;
