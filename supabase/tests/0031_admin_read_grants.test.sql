-- 0031_admin_read_grants.test.sql
-- Migration 20261213120000_admin_read_grants.sql. The admin's reads as the signed-in person, run
-- against every migration with the live project's table privileges on the two tables they read
-- (section 0). Proves:
--   0. the live project's table privileges on public.profiles and public.brand_markets are
--      modelled: anon and authenticated lose the table-level privileges the local stack's default
--      privileges gave them, and keep every grant a migration made by column;
--   1. the guard's read (apps/admin/lib/auth/staff.ts, ownProfile), exactly as PostgREST runs it:
--      every person reads their own row, at aal1 (the TOTP step, /sign-in/verify, where the live
--      sign-in failed) and at aal2, switched off or not; signed in with no profile reads no row and
--      no error;
--   2. another person's row is refused unless the reader's area allows it (profiles_self_read):
--      staff and bare profiles for the staff area, brand users' profiles for the clients area,
--      nothing below aal2 or switched off;
--   3. the market switcher's read (apps/admin/lib/shell/markets.ts, readMarkets): active staff at
--      aal2 read every market, live or not; RLS is unchanged for everyone else (a brand user reads
--      their own brand's markets only; below aal2 or switched off, the live ones);
--   4. the grants are narrow: a column the admin does not read, a filter on one, and every write
--      are refused at the grant layer;
--   5. staff_role_for, the admin's third read, answers as before, and authenticated holds what the
--      three reads need: EXECUTE by name on the function and on every app_auth helper it and the
--      policies call (not through PUBLIC's default, which the live project may not keep), and
--      USAGE on public, app_auth and auth and EXECUTE on auth.uid();
--   6. anon reads nothing: both tables and the function are refused at the grant layer;
--   7. applying the migration again changes no privilege, no policy and no setting (and the check
--      sees a change: it is not blind);
--   8. the test is not blind: with the migration's grants taken away (main, on the live project),
--      the guard's read and the market switcher's read are refused with the live error.
-- 0028 covers profiles_self_read at the RLS layer for every role; this covers the grant layer in
-- front of it, which 0028 could not see (the local stack's defaults granted it).
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data and no privilege change persists.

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
grant execute on function test_helpers.try(text) to anon, authenticated;

-- ---- 0. the live project's privileges ----
-- CI's database is Supabase's local stack, whose default privileges in public give anon and
-- authenticated every privilege on each new table. The live project's give them nothing: there a
-- table is readable only through a grant a migration makes by name. That difference is why the A2
-- and A3 tests passed while the live admin was refused. So, inside this transaction, the two tables
-- get the live project's privileges: every table-level privilege anon and authenticated hold on
-- them goes (no migration grants one by name: the local stack's defaults gave them all), and every
-- column-level grant stays (only a migration's GRANT ... (columns) makes one). A table-level REVOKE
-- takes the column grants with it, so they are saved first and put back.
-- The model covers these two tables only, and assumes no migration grants a table-level privilege
-- on them by name (none does): such a grant would be stripped here and hidden from section 4. Grant
-- by column. Making CI's whole database start with the live project's default privileges is a
-- follow-up for the CI job, not something a test can do.
create temp table t31_table_grants on commit drop as
  select c.relname::text as tbl, g.privilege_type, r.rolname::text as grantee
    from pg_catalog.pg_class c
   cross join lateral pg_catalog.aclexplode(c.relacl) g
    join pg_catalog.pg_roles r on r.oid = g.grantee
   where c.oid in ('public.profiles'::regclass, 'public.brand_markets'::regclass)
     and r.rolname in ('anon', 'authenticated');

create temp table t31_column_grants on commit drop as
  select c.relname::text as tbl, a.attname::text as col, g.privilege_type, r.rolname::text as grantee
    from pg_catalog.pg_class c
    join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
   cross join lateral pg_catalog.aclexplode(a.attacl) g
    join pg_catalog.pg_roles r on r.oid = g.grantee
   where c.oid in ('public.profiles'::regclass, 'public.brand_markets'::regclass)
     and r.rolname in ('anon', 'authenticated');

revoke all on public.profiles, public.brand_markets from anon, authenticated;

do $$
declare g record; bad text; kept int; removed text;
begin
  for g in select * from t31_column_grants loop
    execute format('grant %s (%I) on public.%I to %I', g.privilege_type, g.col, g.tbl, g.grantee);
  end loop;

  select string_agg(c.relname || ' ' || x.privilege_type || ' to ' || r.rolname, ', ') into bad
    from pg_catalog.pg_class c
   cross join lateral pg_catalog.aclexplode(c.relacl) x
    join pg_catalog.pg_roles r on r.oid = x.grantee
   where c.oid in ('public.profiles'::regclass, 'public.brand_markets'::regclass)
     and r.rolname in ('anon', 'authenticated');
  if bad is not null then raise exception 'FAIL: the live model left table-level privileges: %', bad; end if;

  select count(*) into kept
    from pg_catalog.pg_attribute a
   cross join lateral pg_catalog.aclexplode(a.attacl) x
    join pg_catalog.pg_roles r on r.oid = x.grantee
   where a.attrelid in ('public.profiles'::regclass, 'public.brand_markets'::regclass)
     and r.rolname in ('anon', 'authenticated');
  if kept <> (select count(*) from t31_column_grants) then
    raise exception 'FAIL: the live model lost column grants (% kept of %)', kept, (select count(*) from t31_column_grants);
  end if;

  select string_agg(tbl || ' ' || privilege_type || ' to ' || grantee, ', ' order by tbl, grantee, privilege_type)
    into removed from t31_table_grants;
  raise notice 'PASS: the live model: table-level privileges taken away: %; column grants kept: %',
    coalesce(removed, 'none'), kept;
end $$;

-- Fixtures, seeded by the database owner. Staff: an artist (no staff or clients area), HR (the
-- staff area), sales (the clients area), HR switched off; a bare profile; two brand users of two
-- brands; and someone signed in with no profile. Three markets, one of them not live.
create function test_helpers.t31_id(who text) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-0000000031' || who)::uuid
$$;
create function test_helpers.t31_claims(who text, aal text) returns text language sql immutable as $$
  select pg_catalog.json_build_object('sub', test_helpers.t31_id(who), 'role', 'authenticated', 'aal', aal)::text
$$;
grant execute on function test_helpers.t31_id(text), test_helpers.t31_claims(text, text) to anon, authenticated;

insert into auth.users (id)
select test_helpers.t31_id(w) from unnest(array['a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7']) w;
insert into public.brands (id, slug, name) values
  (test_helpers.t31_id('bb'), 'brand-31', 'Brand 31'),
  (test_helpers.t31_id('bc'), 'brand-31b', 'Brand 31b');
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  (test_helpers.t31_id('a1'), null, null, 'artist', true, 'Artist 31'),
  (test_helpers.t31_id('a2'), null, null, 'hr', true, 'HR 31'),
  (test_helpers.t31_id('a3'), null, null, 'sales', true, 'Sales 31'),
  (test_helpers.t31_id('a4'), test_helpers.t31_id('bb'), 'brand_admin', null, true, 'Brand user 31'),
  (test_helpers.t31_id('a5'), null, null, null, true, 'Bare 31'),
  (test_helpers.t31_id('a6'), null, null, 'hr', false, 'HR off 31'),
  (test_helpers.t31_id('a7'), test_helpers.t31_id('bc'), 'brand_admin', null, true, 'Brand user 31b');
insert into public.brand_markets (brand_id, market_code, currency, locale, live) values
  (test_helpers.t31_id('bb'), 'EG', 'EGP', 'ar-EG', true),
  (test_helpers.t31_id('bb'), 'SA', 'SAR', 'ar-SA', false),
  (test_helpers.t31_id('bc'), 'AE', 'AED', 'ar-AE', true);

-- The admin's two table reads, with the same columns, filter and limit as PostgREST runs them for
-- it, as whoever calls them:
--   ownProfile:  GET /rest/v1/profiles?select=platform_role,brand_id,brand_role,active,display_name
--                &id=eq.<id>&limit=1
--   readMarkets: GET /rest/v1/brand_markets?select=market_code&limit=1000
-- Each returns its rows as jsonb, or {"error": <message>} when the database refuses.
create function test_helpers.t31_guard_read(claims text, target uuid) returns jsonb language plpgsql as $$
declare out jsonb;
begin
  perform pg_catalog.set_config('request.jwt.claims', claims, true);
  select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) into out
    from (select platform_role, brand_id, brand_role, active, display_name
            from public.profiles where id = target limit 1) s;
  return out;
exception when others then
  return jsonb_build_object('error', sqlerrm);
end $$;
create function test_helpers.t31_markets_read(claims text) returns jsonb language plpgsql as $$
declare out jsonb;
begin
  perform pg_catalog.set_config('request.jwt.claims', claims, true);
  select coalesce(jsonb_agg(s.market_code order by s.market_code), '[]'::jsonb) into out
    from (select market_code from public.brand_markets limit 1000) s;
  return out;
exception when others then
  return jsonb_build_object('error', sqlerrm);
end $$;
grant execute on function test_helpers.t31_guard_read(text, uuid), test_helpers.t31_markets_read(text)
  to anon, authenticated;

-- ---- 1 and 2. the guard's read: own row, and another person's ----
-- `want` is what the database owner sees of the target's row when the reader should see it, and
-- no row when not.
create temp table t31_profile_cases on commit drop as
  select v.what, test_helpers.t31_claims(v.caller, v.aal) as claims, test_helpers.t31_id(v.target) as target,
         v.sees,
         case when v.sees then (
           select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb)
             from (select platform_role, brand_id, brand_role, active, display_name
                     from public.profiles where id = test_helpers.t31_id(v.target)) s)
         else '[]'::jsonb end as want
    from (values
      -- 1. their own row
      ('artist at aal1 (the TOTP step), own row',        'a1', 'aal1', 'a1', true),
      ('artist at aal2, own row',                        'a1', 'aal2', 'a1', true),
      ('HR at aal2, own row',                            'a2', 'aal2', 'a2', true),
      ('sales at aal2, own row',                         'a3', 'aal2', 'a3', true),
      ('brand user at aal2, own row',                    'a4', 'aal2', 'a4', true),
      ('bare profile at aal2, own row',                  'a5', 'aal2', 'a5', true),
      ('switched-off HR at aal1, own row',               'a6', 'aal1', 'a6', true),
      ('switched-off HR at aal2, own row',               'a6', 'aal2', 'a6', true),
      ('signed in with no profile, own id (no row)',     'a0', 'aal2', 'a0', false),
      -- 2. another person's row
      ('artist at aal2 -> HR (no staff area)',           'a1', 'aal2', 'a2', false),
      ('artist at aal2 -> bare profile (no staff area)', 'a1', 'aal2', 'a5', false),
      ('artist at aal2 -> brand user (no clients area)', 'a1', 'aal2', 'a4', false),
      ('artist at aal1 -> HR',                           'a1', 'aal1', 'a2', false),
      ('HR at aal2 -> artist (staff area)',              'a2', 'aal2', 'a1', true),
      ('HR at aal2 -> bare profile (staff area)',        'a2', 'aal2', 'a5', true),
      ('HR at aal2 -> brand user (no clients area)',     'a2', 'aal2', 'a4', false),
      ('HR at aal1 -> artist (below aal2)',              'a2', 'aal1', 'a1', false),
      ('switched-off HR at aal2 -> artist',              'a6', 'aal2', 'a1', false),
      ('sales at aal2 -> brand user (clients area)',     'a3', 'aal2', 'a4', true),
      ('sales at aal2 -> artist (no staff area)',        'a3', 'aal2', 'a1', false),
      ('brand user at aal2 -> artist',                   'a4', 'aal2', 'a1', false),
      ('brand user at aal2 -> other brand''s user',      'a4', 'aal2', 'a7', false),
      ('signed in with no profile -> artist',            'a0', 'aal2', 'a1', false)
    ) v(what, caller, aal, target, sees);
grant select on t31_profile_cases to authenticated;

do $$
begin
  if exists (select 1 from t31_profile_cases where sees and want = '[]'::jsonb) then
    raise exception 'FAIL: a case that should see a row has no fixture row';
  end if;
end $$;

set local role authenticated;
do $$
declare c record; got jsonb; failed text := ''; leaked text := '';
begin
  for c in select * from t31_profile_cases loop
    got := test_helpers.t31_guard_read(c.claims, c.target);
    if got is distinct from c.want then
      if not c.sees and jsonb_typeof(got) = 'array' then
        leaked := leaked || E'\n  ' || c.what || ': ' || got::text;
      else
        failed := failed || E'\n  ' || c.what || ': ' || coalesce(got ->> 'error', got::text);
      end if;
    end if;
  end loop;
  if leaked <> '' then raise exception 'CRITICAL: a profile row the reader''s area does not allow was read:%', leaked; end if;
  if failed <> '' then raise exception 'FAIL: the guard''s profile read is refused or wrong:%', failed; end if;
  raise notice 'PASS: the guard''s read: own row for everyone with a profile (aal1 and aal2, switched off too), no row and no error without one; another person''s row only through the staff or clients area at aal2';
end $$;
reset role;

-- ---- 3. the market switcher's read ----
create temp table t31_market_cases on commit drop as
  select v.what, test_helpers.t31_claims(v.caller, v.aal) as claims,
         (select coalesce(jsonb_agg(m.market_code order by m.market_code), '[]'::jsonb)
            from public.brand_markets m
           where case v.sees when 'all'   then true
                             when 'live'  then m.live
                             when 'brand' then m.brand_id = test_helpers.t31_id('bb') end) as want
    from (values
      ('artist at aal2 (staff: every market)',             'a1', 'aal2', 'all'),
      ('HR at aal2 (staff: every market)',                 'a2', 'aal2', 'all'),
      ('sales at aal2 (staff: every market)',              'a3', 'aal2', 'all'),
      ('artist at aal1 (unchanged: live markets only)',    'a1', 'aal1', 'live'),
      ('switched-off HR at aal2 (unchanged: live only)',   'a6', 'aal2', 'live'),
      ('signed in, no profile (unchanged: live only)',     'a0', 'aal2', 'live'),
      ('brand user at aal2 (unchanged: own brand only)',   'a4', 'aal2', 'brand')
    ) v(what, caller, aal, sees);
grant select on t31_market_cases to authenticated;

do $$
begin
  -- Not vacuous: staff see a market the others don't (SA is not live), and the brand user's set is
  -- not everyone's.
  if not exists (select 1 from t31_market_cases where what like 'artist at aal2%' and want @> '["SA"]'::jsonb)
     or exists (select 1 from t31_market_cases where what like '%live%' and want @> '["SA"]'::jsonb)
     or exists (select 1 from t31_market_cases where what like 'brand user%' and want @> '["AE"]'::jsonb) then
    raise exception 'FAIL: the market fixtures do not tell the cases apart';
  end if;
end $$;

set local role authenticated;
do $$
declare c record; got jsonb; bad text := '';
begin
  for c in select * from t31_market_cases loop
    got := test_helpers.t31_markets_read(c.claims);
    if got is distinct from c.want then
      bad := bad || E'\n  ' || c.what || ': want ' || c.want::text || ', got ' || coalesce(got ->> 'error', got::text);
    end if;
  end loop;
  if bad <> '' then raise exception 'FAIL: the market switcher''s read is refused or wrong:%', bad; end if;
  raise notice 'PASS: the market switcher''s read: active staff at aal2 read every market, live or not; below aal2, switched off, or a brand user, RLS as before';
end $$;
reset role;

-- ---- 4. the grants are narrow ----
set local role authenticated;
select pg_catalog.set_config('request.jwt.claims', test_helpers.t31_claims('a2', 'aal2'), true);
do $$
declare c record; msg text; bad text := '';
begin
  for c in select * from (values
      ('profiles.created_at',                'profiles',
       format('select created_at from public.profiles where id = %L', test_helpers.t31_id('a2'))),
      ('every profiles column',              'profiles',
       format('select * from public.profiles where id = %L', test_helpers.t31_id('a2'))),
      ('a profile update',                   'profiles',
       format('update public.profiles set display_name = %L where id = %L', 'x', test_helpers.t31_id('a2'))),
      ('a profile insert',                   'profiles',
       format('insert into public.profiles (id) values (%L)', test_helpers.t31_id('a0'))),
      ('a profile delete',                   'profiles',
       format('delete from public.profiles where id = %L', test_helpers.t31_id('a5'))),
      ('brand_markets.currency',             'brand_markets', 'select currency from public.brand_markets'),
      ('every brand_markets column',         'brand_markets', 'select * from public.brand_markets'),
      ('a filter on brand_markets.live',     'brand_markets', 'select market_code from public.brand_markets where live'),
      ('a filter on brand_markets.brand_id', 'brand_markets',
       format('select market_code from public.brand_markets where brand_id = %L', test_helpers.t31_id('bb'))),
      ('a market update',                    'brand_markets', 'update public.brand_markets set live = true'),
      ('a market insert',                    'brand_markets',
       format('insert into public.brand_markets (brand_id, market_code, currency, locale) values (%L, %L, %L, %L)',
              test_helpers.t31_id('bc'), 'KW', 'KWD', 'ar-KW'))
    ) v(what, tbl, stmt) loop
    msg := test_helpers.try(c.stmt);
    if msg not like '%permission denied for table ' || c.tbl || '%' then
      bad := bad || E'\n  ' || c.what || ': ' || coalesce(nullif(msg, ''), 'allowed');
    end if;
  end loop;
  if bad <> '' then raise exception 'CRITICAL: authenticated reaches more than the admin reads:%', bad; end if;
  raise notice 'PASS: authenticated is refused every other column, a filter on one, and every write, at the grant layer';
end $$;
reset role;

-- ---- 5. staff_role_for, and what the three reads need ----
do $$
declare bad text;
begin
  select string_agg(s, ', ') into bad
    from unnest(array['public', 'app_auth', 'auth']) s
   where not pg_catalog.has_schema_privilege('authenticated', s, 'USAGE');
  if bad is not null then raise exception 'FAIL: authenticated lacks USAGE on %', bad; end if;
  -- The guard's function, the helpers it calls, and those the two tables' read policies call. Each
  -- is called as the reader (the helpers then run as their owner), so each needs EXECUTE for
  -- authenticated, and by name: here PUBLIC's default EXECUTE would hide a missing grant, as the
  -- local stack's default table privileges hid the missing SELECT.
  select string_agg(f, ', ') into bad
    from unnest(array['public.staff_role_for(text, text)', 'app_auth.staff_may(text, text)',
                      'app_auth.staff_role()', 'app_auth.can_read(text)', 'app_auth.is_autoverse_staff()',
                      'app_auth.current_brand_id()']) f
   where not exists (select 1 from pg_catalog.pg_proc p
                      cross join lateral pg_catalog.aclexplode(p.proacl) g
                      where p.oid = f::regprocedure and g.grantee = 'authenticated'::regrole
                        and g.privilege_type = 'EXECUTE');
  if bad is not null then raise exception 'FAIL: authenticated lacks a by-name EXECUTE on %', bad; end if;
  if not pg_catalog.has_function_privilege('authenticated', 'auth.uid()', 'EXECUTE') then
    raise exception 'FAIL: authenticated lacks EXECUTE on auth.uid()';
  end if;
  if pg_catalog.has_function_privilege('anon', 'public.staff_role_for(text, text)', 'EXECUTE') then
    raise exception 'CRITICAL: anon holds EXECUTE on public.staff_role_for';
  end if;
  raise notice 'PASS: authenticated holds USAGE on public, app_auth and auth, EXECUTE on auth.uid(), and EXECUTE by name on staff_role_for and every app_auth helper the reads call; anon does not hold staff_role_for';
end $$;

set local role authenticated;
do $$
declare bad text := ''; got text; c record;
begin
  for c in select * from (values
      ('artist at aal2, catalogue w', 'a1', 'aal2', 'catalogue', 'w', 'artist'),
      ('artist at aal2, finance r',   'a1', 'aal2', 'finance',   'r', null),
      ('artist at aal1, catalogue r', 'a1', 'aal1', 'catalogue', 'r', null),
      ('HR at aal2, staff w',         'a2', 'aal2', 'staff',     'w', 'hr'),
      ('switched-off HR, staff r',    'a6', 'aal2', 'staff',     'r', null),
      ('brand user, overview r',      'a4', 'aal2', 'overview',  'r', null)
    ) v(what, caller, aal, area, access, want) loop
    perform pg_catalog.set_config('request.jwt.claims', test_helpers.t31_claims(c.caller, c.aal), true);
    begin
      got := public.staff_role_for(c.area, c.access);
    exception when others then
      got := 'error: ' || sqlerrm;
    end;
    if got is distinct from c.want then
      bad := bad || E'\n  ' || c.what || ': want ' || coalesce(c.want, 'null') || ', got ' || coalesce(got, 'null');
    end if;
  end loop;
  if bad <> '' then raise exception 'FAIL: staff_role_for answers wrongly:%', bad; end if;
  raise notice 'PASS: staff_role_for answers the caller''s role only where the area allows it, at aal2, while active';
end $$;
reset role;

-- ---- 6. anon reads nothing ----
set local role anon;
do $$
declare got jsonb; msg text; bad text := '';
begin
  got := test_helpers.t31_guard_read('{"role":"anon"}', test_helpers.t31_id('a1'));
  if coalesce(got ->> 'error', '') not like '%permission denied for table profiles%' then
    bad := bad || E'\n  the guard''s read: ' || got::text;
  end if;
  got := test_helpers.t31_markets_read('{"role":"anon"}');
  if coalesce(got ->> 'error', '') not like '%permission denied for table brand_markets%' then
    bad := bad || E'\n  the market switcher''s read: ' || got::text;
  end if;
  msg := test_helpers.try('select count(*) from public.profiles');
  if msg not like '%permission denied for table profiles%' then
    bad := bad || E'\n  count(*) on profiles: ' || coalesce(nullif(msg, ''), 'allowed');
  end if;
  msg := test_helpers.try('select count(*) from public.brand_markets');
  if msg not like '%permission denied for table brand_markets%' then
    bad := bad || E'\n  count(*) on brand_markets: ' || coalesce(nullif(msg, ''), 'allowed');
  end if;
  msg := test_helpers.try($q$select public.staff_role_for('overview', 'r')$q$);
  if msg not like '%permission denied for function staff_role_for%' then
    bad := bad || E'\n  staff_role_for: ' || coalesce(nullif(msg, ''), 'allowed');
  end if;
  if bad <> '' then raise exception 'CRITICAL: anon is not refused:%', bad; end if;
  raise notice 'PASS: anon is refused profiles, brand_markets and staff_role_for at the grant layer';
end $$;
reset role;

-- ---- 7. a second apply changes nothing ----
-- CI's database applied the migration once, with every other one; this applies it again. The
-- privileges on both tables (table and column level) and on the six functions, the tables'
-- policies and RLS, and lock_timeout must be exactly as before. This compares content, not xmin as
-- 0030 does: GRANT rewrites a catalogue row even when the privilege is already held, with the
-- same ACL, so an xmin fingerprint would call a harmless second apply a change.
create temp view t31_state as
  select 'table acl' as what, c.relname::text || ' ' || coalesce(c.relacl::text, '') || ' rls ' || c.relrowsecurity::text as detail
    from pg_catalog.pg_class c
   where c.oid in ('public.profiles'::regclass, 'public.brand_markets'::regclass)
  union all
  select 'column acl', a.attrelid::regclass::text || '.' || a.attname || ' ' || a.attacl::text
    from pg_catalog.pg_attribute a
   where a.attrelid in ('public.profiles'::regclass, 'public.brand_markets'::regclass) and a.attacl is not null
  union all
  select 'policy', p.polrelid::regclass::text || '.' || p.polname || ' ' || p.polcmd::text || ' ' || p.polroles::text
                   || ' ' || coalesce(pg_catalog.pg_get_expr(p.polqual, p.polrelid), '')
    from pg_catalog.pg_policy p
   where p.polrelid in ('public.profiles'::regclass, 'public.brand_markets'::regclass)
  union all
  select 'function acl', p.oid::regprocedure::text || ' ' || coalesce(p.proacl::text, '')
    from pg_catalog.pg_proc p
   where p.oid in ('public.staff_role_for(text, text)'::regprocedure, 'app_auth.staff_role()'::regprocedure,
                   'app_auth.staff_may(text, text)'::regprocedure, 'app_auth.can_read(text)'::regprocedure,
                   'app_auth.is_autoverse_staff()'::regprocedure, 'app_auth.current_brand_id()'::regprocedure)
  union all
  select 'setting', 'lock_timeout ' || pg_catalog.current_setting('lock_timeout');

create temp table t31_before on commit drop as select * from t31_state;

\ir ../migrations/20261213120000_admin_read_grants.sql

do $$
declare bad text; n int;
begin
  select count(*) into n from t31_before;
  -- 2 tables, 7 column ACLs, 4 policies, 6 functions, 1 setting.
  if n < 20 then raise exception 'FAIL: the state holds only % rows', n; end if;
  select string_agg(what || ' ' || detail, '; ') into bad from (
    (select * from t31_before except select * from t31_state)
    union all
    (select * from t31_state except select * from t31_before)
  ) d;
  if bad is not null then
    raise exception 'CRITICAL: applying the migration again changed privileges, policies or settings: %', bad;
  end if;
  raise notice 'PASS: applying the migration again is a no-op (% privilege, policy and setting rows unchanged)', n;
end $$;

-- The comparison is not blind: one more column granted is seen.
savepoint t31_state_control;
grant select (created_at) on public.profiles to authenticated;
do $$
begin
  if not exists (select * from t31_state except select * from t31_before) then
    raise exception 'FAIL: the no-op check did not see a column grant added';
  end if;
  raise notice 'PASS: the no-op check sees a column grant added';
end $$;
rollback to savepoint t31_state_control;

-- ---- 8. not blind: without the migration's grants, the live failure ----
savepoint t31_control;
revoke select (id, platform_role, brand_id, brand_role, active, display_name) on public.profiles from authenticated;
revoke select (market_code) on public.brand_markets from authenticated;
set local role authenticated;
do $$
declare got jsonb;
begin
  got := test_helpers.t31_guard_read(test_helpers.t31_claims('a1', 'aal1'), test_helpers.t31_id('a1'));
  if coalesce(got ->> 'error', '') not like '%permission denied for table profiles%' then
    raise exception 'FAIL: without the grants the guard''s read was not refused: %', got;
  end if;
  got := test_helpers.t31_markets_read(test_helpers.t31_claims('a1', 'aal2'));
  if coalesce(got ->> 'error', '') not like '%permission denied for table brand_markets%' then
    raise exception 'FAIL: without the grants the market switcher''s read was not refused: %', got;
  end if;
  raise notice 'PASS: not blind: without the grants both reads are refused (permission denied), as on the live project before this migration';
end $$;
reset role;
rollback to savepoint t31_control;

rollback;
