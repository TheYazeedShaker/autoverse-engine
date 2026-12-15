-- 20261214120000_brand_link_market.sql
-- A market on each client company's brand link: accounts.organisation_brands.market, shown by the
-- AI Studio's accounts.studio_brands view.
--
-- Why. The Studio builds each client's address as /brands/<market>/<brand>. Today it reads the
-- market out of the brand id (the part after the last hyphen). A brand whose configurator id holds
-- no market can't get one without a new id, and so without losing its cars. The market is stored
-- on the link instead. Nothing sets a value here: every row starts null, and the owner sets each
-- one in the admin.
--
-- What this does, in order:
--   0. a 1 s lock timeout and an empty search_path, restored at the end (as in DB-1 and since);
--   1. accounts.organisation_brands, checked against the repo first (its columns; if market is
--      there already, its type and its check):
--      - adds the column market text, nullable, with no default;
--      - adds organisation_brands_market_ck: null, or 2 to 12 lowercase ASCII letters that are not
--        internal, company or global (the address's reserved words);
--      - grants nothing. The table's owner, grants and policies must be the live project's (below)
--        before the change, and everything about who may do what is compared before and after and
--        must be equal; market gets no column grant.
--        Whoever reads or writes the table by a table-level grant reads or writes market with it,
--        as with every other column;
--   2. accounts.studio_brands, one of the Studio's own views (ADR 0027), changed here on the
--      owner's instruction of 2026-12-14 (amendment in ADR 0027):
--      - where it exists, its definition, options, owner and grants are checked against the repo's
--        copy of the live view, below. Any difference rolls the whole migration back;
--      - CREATE OR REPLACE VIEW adds market as a fourth column, after org_id, brand_id and
--        brand_name, which keep their names, types and order. It keeps the view's owner, its
--        grants and anything built on it; the options are restated as they are;
--      - where it doesn't exist and neither does the studio schema (CI, Preview: the baseline never
--        creates the Studio's objects), there is nothing to change and the step is skipped. The
--        studio schema without this view is a project that differs from the repo: rolled back;
--   3. DB-1's assert, as every later migration runs it;
--   4. the helper dropped and the settings from section 0 restored.
--
-- Safe to run twice: a second apply finds market, its check and the new view definition, checks
-- them against the repo, and writes nothing (supabase/tests/0032 applies it again and compares).
--
-- Comparing definitions. Postgres keeps a view or a check as a parse tree, not as text. So the
-- repo's text is compiled into a temporary view (or table) and the two are printed back with
-- pg_get_viewdef (pg_get_constraintdef), under the same empty search_path: equal output means the
-- same definition, whatever the spacing of the text it was first written in.

-- =================================================================================================
-- 0. Settings for this file. A lock not got within 1 s rolls the whole migration back: the Studio
--    reads the view all the time, and CREATE OR REPLACE VIEW waits for those reads to finish.
-- =================================================================================================
select pg_catalog.set_config('brand_link_market.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('brand_link_market.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- Who may do what with a table or view, as one line of text: its owner, options, grants, RLS
-- switches, each column's grants (but market's, which is new), its policies, and the views built
-- on it. Sections 1 and 2 take it before and after their change and require the two to be equal.
-- Temporary: dropped in section 4, and gone with the session anyway.
create function pg_temp.brand_link_market_state(rel regclass) returns text
language sql stable as $fn$
  select pg_catalog.pg_get_userbyid(c.relowner)
         || ' | options ' || coalesce(c.reloptions::text, '-')
         || ' | acl ' || coalesce(c.relacl::text, 'default')
         || ' | rls ' || c.relrowsecurity::text || ' ' || c.relforcerowsecurity::text
         || ' | columns ' || coalesce((
              select pg_catalog.string_agg(a.attname::text || '=' || coalesce(a.attacl::text, '-'), ' ' order by a.attnum)
                from pg_catalog.pg_attribute a
               where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attname <> 'market'), '')
         || ' | policies ' || coalesce((
              select pg_catalog.string_agg(p.polname::text || ' ' || p.polcmd::text || ' ' || p.polpermissive::text
                                           || ' ' || p.polroles::text
                                           || ' ' || coalesce(pg_catalog.pg_get_expr(p.polqual, p.polrelid), '')
                                           || ' ' || coalesce(pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid), ''),
                                           ' ; ' order by p.polname)
                from pg_catalog.pg_policy p where p.polrelid = c.oid), '')
         || ' | dependants ' || coalesce((
              select pg_catalog.string_agg(distinct r.ev_class::regclass::text, ' ')
                from pg_catalog.pg_depend d
                join pg_catalog.pg_rewrite r on r.oid = d.objid
               where d.classid = 'pg_catalog.pg_rewrite'::regclass
                 and d.refclassid = 'pg_catalog.pg_class'::regclass
                 and d.refobjid = c.oid and r.ev_class <> c.oid), '')
    from pg_catalog.pg_class c
   where c.oid = rel
$fn$;

-- Every grant on a table or view but its owner's own, as grantee:PRIVILEGE in order, then each
-- column grant as column/grantee:PRIVILEGE, with a * where it carries the grant option. The
-- owner's own entry is left out so the result doesn't depend on the Postgres version (17 adds
-- MAINTAIN to it). Sections 1 and 2 compare it with the live project's grants as the repo records
-- them.
create function pg_temp.brand_link_market_grants(rel regclass) returns text
language sql stable as $fn$
  select coalesce(pg_catalog.string_agg(g, ',' order by g), '-')
    from (select case when a.grantee = 0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee) end
                 || ':' || a.privilege_type || case when a.is_grantable then '*' else '' end as g
            from pg_catalog.pg_class c, pg_catalog.aclexplode(c.relacl) a
           where c.oid = rel and a.grantee <> c.relowner
          union all
          select t.attname::text || '/' || case when a.grantee = 0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee) end
                 || ':' || a.privilege_type || case when a.is_grantable then '*' else '' end
            from pg_catalog.pg_attribute t, pg_catalog.aclexplode(t.attacl) a
           where t.attrelid = rel and t.attnum > 0 and not t.attisdropped) x
$fn$;

-- =================================================================================================
-- 1. accounts.organisation_brands.market and its check.
-- =================================================================================================
do $table$
declare
  tbl constant regclass := 'accounts.organisation_brands'::regclass;
  -- The repo's check. Edit only with a new migration: the second apply compares against it.
  check_sql constant text :=
    $ck$market is null or (market ~ '^[a-z]{2,12}$' and market not in ('internal', 'company', 'global'))$ck$;
  cols text;
  want_def text;
  have_def text;
  acl_before text;
  acl_after text;
begin
  -- Lock the view first, where it exists. A Studio read locks the view, then the table behind it;
  -- taking the table first (ALTER TABLE) and the view second (CREATE OR REPLACE VIEW, section 2)
  -- would let such a read deadlock with this migration, and the read is the one Postgres would
  -- fail. Locking a view locks the tables it reads too (organisation_brands and cars), in that
  -- order, until commit. A lock not got within 1 s rolls the migration back (section 0).
  if pg_catalog.to_regclass('accounts.studio_brands') is not null then
    lock table accounts.studio_brands in access exclusive mode;
  end if;

  -- The columns are the repo's: the baseline's four, or those four and market (a second apply).
  select string_agg(a.attname || ' ' || pg_catalog.format_type(a.atttypid, a.atttypmod)
                    || case when a.attnotnull then ' not null' else '' end, ', ' order by a.attnum)
    into cols
    from pg_catalog.pg_attribute a
   where a.attrelid = tbl and a.attnum > 0 and not a.attisdropped;
  if cols is distinct from 'org_id uuid not null, brand_id text not null, added_at timestamp with time zone not null, added_by text'
     and cols is distinct from 'org_id uuid not null, brand_id text not null, added_at timestamp with time zone not null, added_by text, market text' then
    raise exception 'brand link market: accounts.organisation_brands differs from the repo: %', cols;
  end if;

  -- Who may do what with the table is the live project's, as the owner read it (2026-12-14): owner
  -- postgres; service_role SELECT, INSERT, UPDATE and DELETE, and no other grant on the table or a
  -- column; RLS on and not forced; one policy, organisation_brands_staff_read, permissive, FOR
  -- SELECT to authenticated. Anything more would reach market too.
  if pg_catalog.pg_get_userbyid((select c.relowner from pg_catalog.pg_class c where c.oid = tbl)) <> 'postgres'
     or pg_temp.brand_link_market_grants(tbl)
        is distinct from 'service_role:DELETE,service_role:INSERT,service_role:SELECT,service_role:UPDATE'
     or not (select c.relrowsecurity and not c.relforcerowsecurity from pg_catalog.pg_class c where c.oid = tbl)
     or (select pg_catalog.string_agg(p.polname::text || ' ' || p.polcmd::text || ' ' || p.polpermissive::text
                                      || ' ' || p.polroles::regrole[]::text, '; ' order by p.polname)
           from pg_catalog.pg_policy p where p.polrelid = tbl)
        is distinct from 'organisation_brands_staff_read r true {authenticated}' then
    raise exception 'brand link market: the grants or policies on accounts.organisation_brands differ from the repo: %',
      pg_temp.brand_link_market_grants(tbl);
  end if;
  acl_before := pg_temp.brand_link_market_state(tbl);

  -- The repo's check, printed back by Postgres from a temporary table that holds it.
  execute 'create temporary table brand_link_market_ck (market text, constraint organisation_brands_market_ck check ('
          || check_sql || '))';
  select pg_catalog.pg_get_constraintdef(k.oid) into want_def
    from pg_catalog.pg_constraint k
   where k.conrelid = 'pg_temp.brand_link_market_ck'::regclass and k.conname = 'organisation_brands_market_ck';
  drop table pg_temp.brand_link_market_ck;

  if cols not like '%, market text' then
    alter table accounts.organisation_brands add column market text;
  end if;

  select pg_catalog.pg_get_constraintdef(k.oid) into have_def
    from pg_catalog.pg_constraint k
   where k.conrelid = tbl and k.conname = 'organisation_brands_market_ck';
  if have_def is null then
    -- Every existing row has a null market, so the check holds for all of them.
    execute 'alter table accounts.organisation_brands add constraint organisation_brands_market_ck check ('
            || check_sql || ')';
  elsif have_def is distinct from want_def then
    raise exception 'brand link market: organisation_brands_market_ck differs from the repo: %', have_def;
  end if;

  -- After: market is a nullable text column with no default, and the one check on it is the
  -- repo's, validated.
  if exists (select 1 from pg_catalog.pg_attribute a
              where a.attrelid = tbl and a.attname = 'market'
                and (a.atttypid <> 'text'::regtype or a.attnotnull or a.atthasdef or a.attacl is not null)) then
    raise exception 'brand link market: market must be nullable text with no default and no column grant';
  end if;
  if (select count(*) from pg_catalog.pg_constraint k
       where k.conrelid = tbl and k.contype = 'c'
         and k.conkey @> array[(select a.attnum from pg_catalog.pg_attribute a
                                 where a.attrelid = tbl and a.attname = 'market')]) <> 1
     or not (select k.convalidated from pg_catalog.pg_constraint k
              where k.conrelid = tbl and k.conname = 'organisation_brands_market_ck') then
    raise exception 'brand link market: market must have exactly one check, the repo''s, validated';
  end if;

  -- Nobody gained or lost anything on the table.
  acl_after := pg_temp.brand_link_market_state(tbl);
  if acl_after is distinct from acl_before then
    raise exception 'brand link market: the grants or policies on accounts.organisation_brands changed: % -> %',
      acl_before, acl_after;
  end if;
end
$table$;

-- =================================================================================================
-- 2. accounts.studio_brands gets market as its fourth column.
-- =================================================================================================
do $view$
declare
  -- The live view, as pg_get_viewdef printed it (owner's read-only query on the live project,
  -- 2026-12-14), and the same with market added at the end. Only market is new: the three
  -- existing columns, the cars lookup and the security_invoker=false option are unchanged. Edit
  -- only with a new migration: the second apply compares against them.
  before_sql constant text := $sql$
 SELECT org_id,
    brand_id,
    COALESCE(( SELECT max(c.brand_name) AS max
           FROM accounts.cars c
          WHERE c.brand_id = b.brand_id), brand_id) AS brand_name
   FROM accounts.organisation_brands b;
$sql$;
  after_sql constant text := $sql$
 SELECT org_id,
    brand_id,
    COALESCE(( SELECT max(c.brand_name) AS max
           FROM accounts.cars c
          WHERE c.brand_id = b.brand_id), brand_id) AS brand_name,
    market
   FROM accounts.organisation_brands b;
$sql$;
  -- The live view's options (null: none) and owner. Restated as they are: CREATE OR REPLACE VIEW
  -- sets a view's options to exactly those it names.
  want_options constant text[] := array['security_invoker=false'];
  want_owner constant name := 'postgres';
  vw regclass := pg_catalog.to_regclass('accounts.studio_brands');
  have_def text;
  before_def text;
  after_def text;
  cols text;
  state_before text;
  state_after text;
begin
  if vw is null then
    if pg_catalog.to_regnamespace('studio') is not null then
      raise exception 'brand link market: the studio schema exists but accounts.studio_brands does not (the project differs from the repo)';
    end if;
    raise notice 'brand link market: no accounts.studio_brands here (no Studio objects: CI or Preview), nothing to change';
    return;
  end if;
  if (select c.relkind from pg_catalog.pg_class c where c.oid = vw) <> 'v' then
    raise exception 'brand link market: accounts.studio_brands is not a view';
  end if;

  -- Who may do what with the view, and what is built on it, before.
  state_before := pg_temp.brand_link_market_state(vw);

  -- The repo's two definitions, printed back by Postgres from temporary views.
  execute 'create temporary view brand_link_market_before as ' || before_sql;
  execute 'create temporary view brand_link_market_after as ' || after_sql;
  before_def := pg_catalog.pg_get_viewdef('pg_temp.brand_link_market_before'::regclass);
  after_def := pg_catalog.pg_get_viewdef('pg_temp.brand_link_market_after'::regclass);
  drop view pg_temp.brand_link_market_after;
  drop view pg_temp.brand_link_market_before;
  have_def := pg_catalog.pg_get_viewdef(vw);

  if pg_catalog.pg_get_userbyid((select c.relowner from pg_catalog.pg_class c where c.oid = vw)) is distinct from want_owner
     or (select c.reloptions from pg_catalog.pg_class c where c.oid = vw) is distinct from want_options then
    raise exception 'brand link market: accounts.studio_brands''s owner or options differ from the repo: %', state_before;
  end if;
  -- Its grants are the live project's: SELECT to studio_app, the Studio's role, and nothing else on
  -- the view or a column. The view is on the Studio's closed list, so DB-1's assert (section 3)
  -- skips it: this is its only check, and anything more would reach market too.
  if pg_temp.brand_link_market_grants(vw) is distinct from 'studio_app:SELECT' then
    raise exception 'brand link market: accounts.studio_brands''s grants differ from the repo: %',
      pg_temp.brand_link_market_grants(vw);
  end if;

  if have_def = after_def then
    raise notice 'brand link market: accounts.studio_brands already has market, nothing to change';
  elsif have_def = before_def then
    select string_agg(a.attname || ' ' || pg_catalog.format_type(a.atttypid, a.atttypmod), ', ' order by a.attnum)
      into cols
      from pg_catalog.pg_attribute a where a.attrelid = vw and a.attnum > 0;
    if cols is distinct from 'org_id uuid, brand_id text, brand_name text' then
      raise exception 'brand link market: accounts.studio_brands''s columns differ from the repo: %', cols;
    end if;
    if want_options is null then
      execute 'create or replace view accounts.studio_brands as ' || after_sql;
    else
      execute 'create or replace view accounts.studio_brands with ('
              || pg_catalog.array_to_string(want_options, ', ') || ') as ' || after_sql;
    end if;
  else
    raise exception 'brand link market: accounts.studio_brands differs from the repo: %', have_def;
  end if;

  -- After: the repo's new definition; the three columns as they were and market fourth; the same
  -- owner, options, grants and dependants; market with no column grant.
  if pg_catalog.pg_get_viewdef(vw) is distinct from after_def then
    raise exception 'brand link market: accounts.studio_brands is not the repo''s new definition';
  end if;
  select string_agg(a.attname || ' ' || pg_catalog.format_type(a.atttypid, a.atttypmod), ', ' order by a.attnum)
    into cols
    from pg_catalog.pg_attribute a where a.attrelid = vw and a.attnum > 0;
  if cols is distinct from 'org_id uuid, brand_id text, brand_name text, market text' then
    raise exception 'brand link market: accounts.studio_brands''s columns are not the repo''s: %', cols;
  end if;
  if exists (select 1 from pg_catalog.pg_attribute a
              where a.attrelid = vw and a.attname = 'market' and a.attacl is not null) then
    raise exception 'brand link market: accounts.studio_brands.market has a column grant';
  end if;
  state_after := pg_temp.brand_link_market_state(vw);
  if state_after is distinct from state_before then
    raise exception 'brand link market: accounts.studio_brands''s owner, options, grants or dependants changed: % -> %',
      state_before, state_after;
  end if;
end
$view$;

-- =================================================================================================
-- 3. DB-1's assert, as every later migration runs it: nothing in the four adopted schemas is usable
--    by anon or authenticated, and every table there has RLS. It skips the Studio's objects, so
--    accounts.studio_brands is checked by section 2 alone.
-- =================================================================================================
do $assert$
declare bad text;
begin
  select string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; ')
    into bad from app_auth.adopted_exposure();
  if bad is not null then
    raise exception 'DB-1 assert, run by the brand link market migration: the adopted schemas are exposed: %', bad;
  end if;
end
$assert$;

-- =================================================================================================
-- 4. Drop the helper and restore the settings from section 0.
-- =================================================================================================
drop function pg_temp.brand_link_market_grants(regclass);
drop function pg_temp.brand_link_market_state(regclass);
select pg_catalog.set_config('search_path', pg_catalog.current_setting('brand_link_market.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('brand_link_market.lock_timeout'), false);
