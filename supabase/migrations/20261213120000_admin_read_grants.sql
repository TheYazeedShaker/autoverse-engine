-- 20261213120000_admin_read_grants.sql
-- The admin's reads as the signed-in person get the grants they need (hotfix before A4a).
--
-- Why. On the live project a public table is readable by authenticated only through a grant some
-- migration makes by name: its default privileges give anon and authenticated nothing. Supabase's
-- local stack, which CI starts, is different: its default privileges give anon and authenticated
-- every privilege on each new public table. The migrations were written and tested there, so they
-- only ever revoked the writes on public.profiles and public.brand_markets, and never granted the
-- read. On the live project the admin's guard is then refused its own profile row (permission
-- denied for table profiles: the staff_guard_refused / profile_lookup_failed log on
-- /sign-in/verify), and every sign-in ends on "something went wrong". The RLS policies were right
-- all along: the grant layer in front of them was closed.
--
-- What this does, in order:
--   0. a 1 s lock timeout, restored at the end (as in DB-1, DB-2 and brochures.model_ids);
--   1. SELECT on the six profiles columns the guard reads, to authenticated: the five it selects
--      (platform_role, brand_id, brand_role, active, display_name) and id, which it filters on
--      (apps/admin/lib/auth/staff.ts, ownProfile). profiles_self_read decides which rows: your own,
--      staff and bare profiles for the staff area, brand users' profiles for the clients area;
--   2. SELECT on brand_markets.market_code, the one column the market switcher reads, to
--      authenticated (apps/admin/lib/shell/markets.ts, readMarkets). brand_markets_staff_read,
--      _brand_read and _public_read decide which rows, as they always have;
--   3. EXECUTE, by name, on the five app_auth helpers those reads call as the reader, to
--      authenticated: staff_role() and staff_may(text, text), which staff_role_for (the admin's
--      third read, SECURITY INVOKER) calls; can_read(text), which profiles_self_read calls; and
--      is_autoverse_staff() and current_brand_id(), which the brand_markets policies call. Today
--      they hold it only through PUBLIC's default, the same kind of default that hid the missing
--      table grants; by name, the reads no longer depend on it. Each is SECURITY DEFINER and
--      answers only about the caller. Where PUBLIC still holds EXECUTE this changes nothing anyone
--      can do;
--   4. asserts, which only read, so applying this on a project that differs from the repo fails
--      and rolls back instead of opening something: the grants are there by name; nothing reaches
--      anon by column and authenticated holds nothing but SELECT by column; RLS is on and the
--      permissive read policies on both tables are exactly the repo's four (an extra one, put in
--      effect by this grant, could read across tenants); authenticated holds USAGE on public,
--      app_auth and auth and EXECUTE on auth.uid(), which the policies also need; and the DB-1
--      assert;
--   5. the setting from section 0 restored.
--
-- Column grants, not table grants: the policies decide the rows, the grant decides the columns.
-- profiles.created_at, and every brand_markets column but market_code (currency, locale, contact
-- details, allowed origins, lead cities and the rest), stay unreadable to authenticated. A column
-- an RLS policy names (brand_markets.brand_id and live) needs no grant: Postgres checks column
-- privileges on the query, not on the policy it adds.
--
-- Nothing is granted to anon. No policy is added, changed or dropped. No function is created or
-- changed, and nothing in the four adopted schemas is touched.
--
-- Safe to run twice: GRANT gives a privilege the role already holds without error or change, so a
-- second apply leaves every privilege as the first left it (supabase/tests/0031 applies it again
-- and compares).

-- =================================================================================================
-- 0. Settings for this file. A lock not got within 1 s rolls the whole migration back.
-- =================================================================================================
select pg_catalog.set_config('admin_read_grants.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);

-- =================================================================================================
-- 1. The guard's read: its own profile row, five columns, filtered on id.
-- =================================================================================================
grant select (id, platform_role, brand_id, brand_role, active, display_name) on public.profiles to authenticated;

-- =================================================================================================
-- 2. The market switcher's read: every market code staff may see.
-- =================================================================================================
grant select (market_code) on public.brand_markets to authenticated;

-- =================================================================================================
-- 3. The helpers the reads call as the reader, by name.
-- =================================================================================================
grant execute on function
  app_auth.staff_role(),
  app_auth.staff_may(text, text),
  app_auth.can_read(text),
  app_auth.is_autoverse_staff(),
  app_auth.current_brand_id()
to authenticated;

-- =================================================================================================
-- 4. Asserts, reading only.
-- =================================================================================================
do $$
declare bad text;
begin
  -- The table grants are held by column, by name: a table-level SELECT (which the local stack's
  -- default privileges give, and the live project's do not) would hide a missing one. A GRANT the
  -- migration's role could not make only warns, so this is what catches it.
  select string_agg(w.tbl || '.' || w.col, ', ') into bad
    from (values
      ('profiles', 'id'), ('profiles', 'platform_role'), ('profiles', 'brand_id'),
      ('profiles', 'brand_role'), ('profiles', 'active'), ('profiles', 'display_name'),
      ('brand_markets', 'market_code')
    ) w(tbl, col)
   where not exists (
     select 1
       from pg_catalog.pg_attribute a
      cross join lateral pg_catalog.aclexplode(a.attacl) g
      where a.attrelid = ('public.' || w.tbl)::regclass
        and a.attname = w.col
        and g.grantee = 'authenticated'::regrole
        and g.privilege_type = 'SELECT'
        and not g.is_grantable
   );
  if bad is not null then
    raise exception 'admin read grants: authenticated lacks a by-column SELECT on %', bad;
  end if;

  -- The function grants, by name too: staff_role_for's from DB-2, and section 3's.
  select string_agg(f, ', ') into bad
    from unnest(array['public.staff_role_for(text, text)', 'app_auth.staff_role()',
                      'app_auth.staff_may(text, text)', 'app_auth.can_read(text)',
                      'app_auth.is_autoverse_staff()', 'app_auth.current_brand_id()']) f
   where not exists (
     select 1
       from pg_catalog.pg_proc p
      cross join lateral pg_catalog.aclexplode(p.proacl) g
      where p.oid = f::regprocedure
        and g.grantee = 'authenticated'::regrole
        and g.privilege_type = 'EXECUTE'
        and not g.is_grantable
   );
  if bad is not null then
    raise exception 'admin read grants: authenticated lacks a by-name EXECUTE on %', bad;
  end if;

  -- Nothing reaches anon by column on either table, and authenticated holds nothing but SELECT by
  -- column (no column-level INSERT, UPDATE or REFERENCES).
  select string_agg(c.relname || '.' || a.attname || ' ' || g.privilege_type || ' to ' || r.rolname, ', ')
    into bad
    from pg_catalog.pg_class c
    join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
   cross join lateral pg_catalog.aclexplode(a.attacl) g
    join pg_catalog.pg_roles r on r.oid = g.grantee
   where c.oid in ('public.profiles'::regclass, 'public.brand_markets'::regclass)
     and (r.rolname = 'anon' or (r.rolname = 'authenticated' and g.privilege_type <> 'SELECT'));
  if bad is not null then
    raise exception 'admin read grants: unexpected column privileges: %', bad;
  end if;

  -- RLS still decides the rows: on for both tables, and the permissive policies that apply to a
  -- read (FOR SELECT or FOR ALL) are exactly the repo's four. Until now no read reached these
  -- tables on the live project, so whatever policies it holds were never in effect; this grant
  -- puts every one of them in effect, and one more could read across tenants.
  select string_agg(t, ', ') into bad
    from unnest(array['public.profiles', 'public.brand_markets']) t
   where not (select c.relrowsecurity from pg_catalog.pg_class c where c.oid = t::regclass);
  if bad is not null then
    raise exception 'admin read grants: RLS is off on %', bad;
  end if;
  select string_agg(coalesce(have.pol, want.pol) || case when have.pol is null then ' (missing)' else ' (not in the repo)' end, ', ')
    into bad
    from (select c.relname || '.' || p.polname as pol
            from pg_catalog.pg_policy p
            join pg_catalog.pg_class c on c.oid = p.polrelid
           where p.polrelid in ('public.profiles'::regclass, 'public.brand_markets'::regclass)
             and p.polcmd in ('r', '*')
             and p.polpermissive) have
    full join (values ('profiles.profiles_self_read'),
                      ('brand_markets.brand_markets_staff_read'),
                      ('brand_markets.brand_markets_brand_read'),
                      ('brand_markets.brand_markets_public_read')) want(pol)
      on want.pol = have.pol
   where have.pol is null or want.pol is null;
  if bad is not null then
    raise exception 'admin read grants: the read policies differ from the repo: %', bad;
  end if;

  -- What else the reads need as the reader, which Supabase manages: USAGE on the three schemas
  -- (app_auth's is granted by name in 20260921151103_rls_hardening.sql) and EXECUTE on auth.uid().
  select string_agg(s, ', ') into bad
    from unnest(array['public', 'app_auth', 'auth']) s
   where not pg_catalog.has_schema_privilege('authenticated', s, 'USAGE');
  if bad is not null then
    raise exception 'admin read grants: authenticated lacks USAGE on schema %', bad;
  end if;
  if not pg_catalog.has_function_privilege('authenticated', 'auth.uid()', 'EXECUTE') then
    raise exception 'admin read grants: authenticated lacks EXECUTE on auth.uid()';
  end if;

  -- DB-1's assert, as every later migration runs it: nothing in the four adopted schemas is usable
  -- by anon or authenticated, and every table there has RLS.
  select string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; ')
    into bad from app_auth.adopted_exposure();
  if bad is not null then
    raise exception 'DB-1 assert, run by the admin read grants migration: the adopted schemas are exposed: %', bad;
  end if;
end $$;

-- =================================================================================================
-- 5. Restore the setting from section 0.
-- =================================================================================================
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('admin_read_grants.lock_timeout'), false);
