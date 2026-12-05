-- 0028_db2_staff_identity_and_audit.test.sql
-- Migration 20261203120000_db2_staff_identity_and_audit.sql (ADR 0032 as amended 2026-12-03,
-- ADR 0031, D7 replaced by the owner's staff roles and access table, D9). Proves:
--   1. platform_role is exactly the ten roles;
--   2. accounts.staff_role_check takes the ten Nmesis ids and refuses anything else;
--   3. the role x area table matches the owner's table cell by cell, and a missing cell, a missing
--      role row or a bad value is refused;
--   4. the new tables are closed: no privilege for anon or authenticated, and RLS with no policy
--      even when a grant is simulated, for every persona;
--   5. the helpers, for every persona (no profile, inactive profile, aal1, missing aal, null aal,
--      empty claims, a brand user, and aal2 for each of the ten roles): staff_role, staff_may,
--      can_read and can_write for every area, is_autoverse_staff, can_manage_tenancy, and
--      public.staff_role_for; never null;
--   6. role_matrix(): every active aal2 staff member, nobody else;
--   7. can_see_money() per role, and a sample view that returns null amounts without it;
--   8. the Engine's lead, money, lead-routing and profile tables are area-aware for staff;
--   9. staff vs access in the profile guard (HR switches someone off and edits the record; only a
--      superadmin grants a role or creates staff; nobody raises their own role); and a refused
--      profile write raises even when RLS hides every row it targets, never changing 0 rows in
--      silence (a hidden row and a missing one get the same message), a refused role change raises
--      even when the statement also reaches a row the caller may change, a server write that
--      reaches no row is not refused, and neither is a brand delete whose SET NULL action on
--      profiles.brand_id reaches no profile;
--  10. accounts.staff -> profiles by trigger: only what changed is copied over, and the service role
--      (the Nmesis admin's path) cannot grant, restore, move or remove owner;
--  11. ops.audit_log: the new columns, append-only for every role (the service role included), the
--      Nmesis insert still works but cannot forge the new columns, one audit row per change, the
--      allow-lists, actor and trace id;
--  12. the change-log read: areas filter rows, amounts are blanked without money, rows with no
--      area are superadmin-only.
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

-- The SQLSTATE of a statement, '' if it succeeded.
create function test_helpers.state(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return '';
exception when others then
  return sqlstate;
end $$;

-- ===== fixtures, seeded by the database owner (the server) =====
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000028a0'),  -- signed in, no profile
  ('00000000-0000-0000-0000-0000000028a1'),  -- brand user
  ('00000000-0000-0000-0000-0000000028b0'),  -- superadmin
  ('00000000-0000-0000-0000-0000000028b1'),  -- ops
  ('00000000-0000-0000-0000-0000000028b2'),  -- sales
  ('00000000-0000-0000-0000-0000000028b3'),  -- finance
  ('00000000-0000-0000-0000-0000000028b4'),  -- artist
  ('00000000-0000-0000-0000-0000000028b5'),  -- tech
  ('00000000-0000-0000-0000-0000000028b6'),  -- advisor
  ('00000000-0000-0000-0000-0000000028b7'),  -- marketing
  ('00000000-0000-0000-0000-0000000028b8'),  -- hr
  ('00000000-0000-0000-0000-0000000028b9'),  -- read_only
  ('00000000-0000-0000-0000-0000000028c0'),  -- superadmin, switched off
  ('00000000-0000-0000-0000-0000000028d0'),  -- spare: staff / access cases
  ('00000000-0000-0000-0000-0000000028d1'),  -- spare: staff / access cases
  ('00000000-0000-0000-0000-0000000028e0'), ('00000000-0000-0000-0000-0000000028e1'),
  ('00000000-0000-0000-0000-0000000028e2'), ('00000000-0000-0000-0000-0000000028e3'),
  ('00000000-0000-0000-0000-0000000028e4'), ('00000000-0000-0000-0000-0000000028e5'),
  ('00000000-0000-0000-0000-0000000028e6'), ('00000000-0000-0000-0000-0000000028e7'),
  ('00000000-0000-0000-0000-0000000028e8'), ('00000000-0000-0000-0000-0000000028e9'),
  ('00000000-0000-0000-0000-0000000028f0');  -- staff row with an unknown role
insert into public.brands (id, slug, name) values
  ('00000000-0000-0000-0000-0000000028bb', 'brand-28', 'Brand 28');
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000028a1', '00000000-0000-0000-0000-0000000028bb', 'brand_admin', null, true, 'Brand person'),
  ('00000000-0000-0000-0000-0000000028b0', null, null, 'superadmin', true, 'Owner one'),
  ('00000000-0000-0000-0000-0000000028b1', null, null, 'ops',        true, 'Ops person'),
  ('00000000-0000-0000-0000-0000000028b2', null, null, 'sales',      true, null),
  ('00000000-0000-0000-0000-0000000028b3', null, null, 'finance',    true, null),
  ('00000000-0000-0000-0000-0000000028b4', null, null, 'artist',     true, null),
  ('00000000-0000-0000-0000-0000000028b5', null, null, 'tech',       true, null),
  ('00000000-0000-0000-0000-0000000028b6', null, null, 'advisor',    true, null),
  ('00000000-0000-0000-0000-0000000028b7', null, null, 'marketing',  true, null),
  ('00000000-0000-0000-0000-0000000028b8', null, null, 'hr',         true, null),
  ('00000000-0000-0000-0000-0000000028b9', null, null, 'read_only',  true, null),
  ('00000000-0000-0000-0000-0000000028c0', null, null, 'superadmin', false, null);

-- The owner's table (2026-12-03), typed here independently of the migration, cell by cell.
create table test_helpers.want_access (role text, area text, access text, primary key (role, area));
insert into test_helpers.want_access (role, area, access)
select r.role, m.area, case m.cells[r.n::int] when '-' then 'none' else m.cells[r.n::int] end
  from (values
    --               owner ops   sales fin   artist tech  advis mark  hr    viewer
    ('overview',     array['rw','r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r']),
    ('catalogue',    array['rw','rw','r', '-', 'rw','rw','r', 'r', '-', 'r']),
    ('brochures',    array['rw','rw','r', '-', 'r', 'r', 'r', 'rw','-', 'r']),
    ('distribution', array['rw','rw','r', '-', '-', 'rw','-', 'r', '-', 'r']),
    ('protection',   array['rw','r', '-', '-', '-', 'rw','-', '-', '-', '-']),
    ('leads',        array['rw','rw','r', '-', '-', '-', '-', 'r', '-', '-']),
    ('analytics',    array['rw','r', 'r', 'r', '-', 'r', 'r', 'r', '-', 'r']),
    ('clients',      array['rw','rw','rw','r', '-', '-', 'r', 'r', '-', 'r']),
    ('plans',        array['rw','r', 'r', 'r', '-', '-', 'r', 'r', '-', 'r']),
    ('prices',       array['rw','-', '-', 'rw','-', '-', 'r', '-', '-', '-']),
    ('finance',      array['rw','-', '-', 'rw','-', '-', 'r', '-', '-', '-']),
    ('changes',      array['r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r']),
    ('system',       array['rw','rw','-', '-', '-', 'rw','-', '-', '-', '-']),
    ('staff',        array['rw','-', '-', '-', '-', '-', '-', '-', 'rw','-']),
    ('access',       array['rw','-', '-', '-', '-', '-', '-', '-', '-', '-'])
  ) m(area, cells)
  cross join unnest(array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor',
                          'marketing', 'hr', 'read_only']) with ordinality r(role, n);

-- Every persona: its claims, and the role it should hold (null: not staff).
create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into test_helpers.personas (who, claims, role) values
  ('no profile',            '{"sub":"00000000-0000-0000-0000-0000000028a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin','{"sub":"00000000-0000-0000-0000-0000000028c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin',       '{"sub":"00000000-0000-0000-0000-0000000028b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal',    '{"sub":"00000000-0000-0000-0000-0000000028b0","role":"authenticated"}', null),
  ('superadmin, null aal',  '{"sub":"00000000-0000-0000-0000-0000000028b0","role":"authenticated","aal":null}', null),
  ('empty claims',          '{}', null),
  ('brand user',            '{"sub":"00000000-0000-0000-0000-0000000028a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin',            '{"sub":"00000000-0000-0000-0000-0000000028b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops',                   '{"sub":"00000000-0000-0000-0000-0000000028b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales',                 '{"sub":"00000000-0000-0000-0000-0000000028b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance',               '{"sub":"00000000-0000-0000-0000-0000000028b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist',                '{"sub":"00000000-0000-0000-0000-0000000028b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech',                  '{"sub":"00000000-0000-0000-0000-0000000028b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor',               '{"sub":"00000000-0000-0000-0000-0000000028b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing',             '{"sub":"00000000-0000-0000-0000-0000000028b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr',                    '{"sub":"00000000-0000-0000-0000-0000000028b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only',             '{"sub":"00000000-0000-0000-0000-0000000028b9","role":"authenticated","aal":"aal2"}', 'read_only');

create function test_helpers.claims(p_who text) returns text language sql stable as $$
  select claims from test_helpers.personas where who = p_who
$$;

grant select on test_helpers.want_access, test_helpers.personas to authenticated, anon;
grant execute on all functions in schema test_helpers to authenticated, anon, service_role;

-- ---- 1. platform_role is exactly the ten roles ----
do $$
declare got text;
begin
  select string_agg(e::text, ',') into got from unnest(enum_range(null::public.platform_role)) e;
  if got <> 'superadmin,ops,sales,finance,artist,tech,advisor,marketing,hr,read_only' then
    raise exception 'FAIL: platform_role is %', got;
  end if;
  if to_regtype('public.platform_role_before_db2') is not null then
    raise exception 'FAIL: the old platform_role type was left behind';
  end if;
  raise notice 'PASS: platform_role is the ten roles; content_editor and support are gone';
end $$;

-- ---- 2. accounts.staff_role_check: the ten Nmesis ids, nothing else ----
savepoint staff_check;
do $$
declare r text; msg text; i int := 0;
begin
  foreach r in array array['owner', 'ops', 'sales', 'finance', 'viewer', 'artist', 'tech', 'advisor', 'marketing', 'hr'] loop
    msg := test_helpers.try(format($q$insert into accounts.staff (user_id, name, role) values (%L, 'Test', %L)$q$,
                                   '00000000-0000-0000-0000-0000000028e' || i, r));
    if msg <> '' then raise exception 'FAIL: staff_role_check refused %: %', r, msg; end if;
    i := i + 1;
  end loop;
  foreach r in array array['support', 'content_editor', 'superadmin', 'read_only', 'Owner', 'x', ''] loop
    msg := test_helpers.try(format($q$insert into accounts.staff (user_id, name, role) values (%L, 'Test', %L)$q$,
                                   '00000000-0000-0000-0000-0000000028f0', r));
    if msg not like '%staff_role_check%' then
      raise exception 'CRITICAL: staff_role_check let % through (%)', quote_literal(r), coalesce(nullif(msg, ''), 'inserted');
    end if;
  end loop;
  raise notice 'PASS: staff_role_check takes the ten Nmesis ids and refuses anything else';
end $$;
rollback to savepoint staff_check;

-- ---- 3. the role x area table, cell by cell ----
do $$
declare bad text; n int;
begin
  select string_agg(coalesce(w.role, g.role::text) || ' x ' || coalesce(w.area, g.area) || ': want '
                    || coalesce(w.access, 'nothing') || ', got ' || coalesce(g.access, 'nothing'), '; ')
    into bad
    from test_helpers.want_access w
    full join app_auth.role_area_access g on g.role::text = w.role and g.area = w.area
   where g.access is distinct from w.access;
  if bad is not null then raise exception 'CRITICAL: the role x area table differs from the owner''s: %', bad; end if;

  select count(*) into n from app_auth.role_area_access;
  if n <> 150 then raise exception 'FAIL: % cells, want 150 (10 roles x 15 areas)', n; end if;

  select string_agg(r.role::text || '=' || r.nmesis_role, ',' order by r.sort) into bad from app_auth.staff_roles r;
  if bad <> 'superadmin=owner,ops=ops,sales=sales,finance=finance,artist=artist,tech=tech,advisor=advisor,marketing=marketing,hr=hr,read_only=viewer' then
    raise exception 'CRITICAL: the Nmesis role mapping is %', bad;
  end if;
  if exists (select 1 from app_auth.staff_roles where coalesce(label, '') = '' or coalesce(description, '') = '')
     or exists (select 1 from app_auth.staff_areas where coalesce(label, '') = '' or coalesce(current_pages, '') = '' or coalesce(new_pages, '') = '') then
    raise exception 'FAIL: a role or an area has no plain-word label';
  end if;
  raise notice 'PASS: the role x area table is the owner''s, cell by cell, with labels and the Nmesis mapping';
end $$;

-- A missing cell, a missing role row or a bad value is refused (the check is deferred to commit;
-- SET CONSTRAINTS ... IMMEDIATE fires it here).
do $$
declare msg text;
begin
  begin
    delete from app_auth.role_area_access where role = 'hr' and area = 'staff';
    set constraints app_auth.role_area_access_complete immediate;
    msg := '';
  exception when others then msg := sqlerrm;
  end;
  if msg not like 'every role needs an answer for every area%hr x staff%' then
    raise exception 'CRITICAL: a missing cell was accepted (%)', coalesce(nullif(msg, ''), 'no error');
  end if;
  set constraints all deferred;

  begin
    insert into app_auth.staff_areas (area, label, current_pages, new_pages, sort) values ('newarea', 'New', 'x', 'x', 99);
    set constraints app_auth.staff_areas_complete immediate;
    msg := '';
  exception when others then msg := sqlerrm;
  end;
  if msg not like 'every role needs an answer for every area%newarea%' then
    raise exception 'CRITICAL: an area with no answers was accepted (%)', coalesce(nullif(msg, ''), 'no error');
  end if;
  set constraints all deferred;

  begin
    delete from app_auth.role_area_access where role = 'artist';
    delete from app_auth.staff_roles where role = 'artist';
    set constraints app_auth.staff_roles_complete immediate;
    msg := '';
  exception when others then msg := sqlerrm;
  end;
  if msg not like 'every platform role needs a row%artist%' then
    raise exception 'CRITICAL: a role with no staff_roles row was accepted (%)', coalesce(nullif(msg, ''), 'no error');
  end if;
  set constraints all deferred;

  msg := test_helpers.try($q$update app_auth.role_area_access set access = 'w' where role = 'ops' and area = 'leads'$q$);
  if msg not like '%role_area_access_access_check%' then raise exception 'CRITICAL: access ''w'' was accepted (%)', msg; end if;
  msg := test_helpers.try($q$insert into app_auth.role_area_access (role, area, access) values ('ops', 'nowhere', 'r')$q$);
  if msg not like '%foreign key%' then raise exception 'CRITICAL: a cell for an unknown area was accepted (%)', msg; end if;
  raise notice 'PASS: a missing cell, a missing role row, a bad value or an unknown area is refused';
end $$;

-- ---- 4. the new tables are closed ----
do $$
declare bad text;
begin
  select string_agg(r || ' on ' || t, ', ') into bad
    from unnest(array['anon', 'authenticated']) r,
         unnest(array['app_auth.staff_areas', 'app_auth.staff_roles', 'app_auth.role_area_access',
                      'app_auth.audited_tables']) t
   where has_table_privilege(r, t, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER');
  if bad is not null then raise exception 'CRITICAL: the role tables are granted: %', bad; end if;
  select string_agg(c.relname, ', ') into bad
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'app_auth' and c.relname in ('staff_areas', 'staff_roles', 'role_area_access', 'audited_tables')
     and (not c.relrowsecurity or exists (select 1 from pg_policies p where p.schemaname = 'app_auth' and p.tablename = c.relname));
  if bad is not null then raise exception 'CRITICAL: a role table has RLS off or a policy: %', bad; end if;
  if has_table_privilege('authenticated', 'ops.audit_log', 'SELECT')
     or has_table_privilege('anon', 'ops.audit_log', 'SELECT') then
    raise exception 'CRITICAL: ops.audit_log is readable by table access (staff read it through read_audit_log)';
  end if;
  raise notice 'PASS: the role tables hold no grant and no policy, and ops.audit_log has no SELECT grant';
end $$;

-- Simulate a later grant: even then RLS returns nothing, for every persona.
savepoint simulated_grant;
grant select on app_auth.staff_areas, app_auth.staff_roles, app_auth.role_area_access, app_auth.audited_tables to authenticated;
set local role authenticated;
do $$
declare p record; t text; k bigint;
begin
  for p in select * from test_helpers.personas loop
    perform set_config('request.jwt.claims', p.claims, true);
    foreach t in array array['app_auth.staff_areas', 'app_auth.staff_roles', 'app_auth.role_area_access', 'app_auth.audited_tables'] loop
      execute format('select count(*) from %s', t) into k;
      if k <> 0 then raise exception 'CRITICAL: % reads % row(s) of % through a grant', p.who, k, t; end if;
    end loop;
  end loop;
  raise notice 'PASS: with SELECT granted, RLS still returns no role-table row to any persona';
end $$;
reset role;
rollback to savepoint simulated_grant;

-- ---- 5. the helpers, per persona ----
set local role authenticated;
do $$
declare p record; w record; got boolean; want boolean; role_got text; bad text := '';
begin
  for p in select * from test_helpers.personas loop
    perform set_config('request.jwt.claims', p.claims, true);

    role_got := app_auth.staff_role()::text;
    if role_got is distinct from p.role then
      raise exception 'CRITICAL: % has staff_role % (want %)', p.who, role_got, p.role;
    end if;
    if app_auth.is_autoverse_staff() is distinct from (p.role is not null) then
      raise exception 'CRITICAL: % is_autoverse_staff = % (want %)', p.who, app_auth.is_autoverse_staff(), p.role is not null;
    end if;
    if app_auth.can_manage_tenancy() is distinct from coalesce(p.role in ('superadmin', 'ops', 'sales'), false) then
      raise exception 'CRITICAL: % can_manage_tenancy = % (the clients area)', p.who, app_auth.can_manage_tenancy();
    end if;

    for w in select * from test_helpers.want_access loop
      -- read
      got := app_auth.can_read(w.area);
      want := p.role is not distinct from w.role and w.access in ('r', 'rw');
      if p.role is null then want := false; end if;
      if p.role is not null and p.role <> w.role then continue; end if;
      if got is distinct from want then
        raise exception 'CRITICAL: % can_read(%) = % (want %)', p.who, w.area, got, want;
      end if;
      if app_auth.staff_may(w.area, 'r') is distinct from want then
        raise exception 'CRITICAL: % staff_may(%, r) disagrees with can_read', p.who, w.area;
      end if;
      if public.staff_role_for(w.area, 'r') is distinct from (case when want then p.role end) then
        raise exception 'CRITICAL: % staff_role_for(%, r) = %', p.who, w.area, public.staff_role_for(w.area, 'r');
      end if;
      -- write
      got := app_auth.can_write(w.area);
      want := p.role is not null and w.access = 'rw';
      if got is distinct from want then
        raise exception 'CRITICAL: % can_write(%) = % (want %)', p.who, w.area, got, want;
      end if;
      if app_auth.staff_may(w.area, 'w') is distinct from want then
        raise exception 'CRITICAL: % staff_may(%, w) disagrees with can_write', p.who, w.area;
      end if;
      if public.staff_role_for(w.area, 'w') is distinct from (case when want then p.role end) then
        raise exception 'CRITICAL: % staff_role_for(%, w) = %', p.who, w.area, public.staff_role_for(w.area, 'w');
      end if;
    end loop;

    -- Unknown areas and access values are false, never null.
    if app_auth.can_read('nowhere') is distinct from false or app_auth.can_write(null) is distinct from false
       or app_auth.staff_may('overview', 'rw') is distinct from false or app_auth.staff_may('overview', null) is distinct from false
       or app_auth.staff_may('overview', 'R') is distinct from false or public.staff_role_for('nowhere', 'r') is not null then
      raise exception 'CRITICAL: % gets something other than false for an unknown area or access', p.who;
    end if;
  end loop;
  raise notice 'PASS: staff_role, staff_may, can_read, can_write, is_autoverse_staff, can_manage_tenancy and staff_role_for agree with the table for every persona';
end $$;

-- ---- 6. role_matrix(): every active aal2 staff member, nobody else ----
do $$
declare p record; n int; st text; bad int;
begin
  for p in select * from test_helpers.personas loop
    perform set_config('request.jwt.claims', p.claims, true);
    if p.role is null then
      st := test_helpers.state('select * from app_auth.role_matrix()');
      if st <> '42501' then raise exception 'CRITICAL: % read the role matrix (state %)', p.who, coalesce(nullif(st, ''), 'ok'); end if;
    else
      select count(*), count(*) filter (where coalesce(role_label, '') = '' or coalesce(area_label, '') = ''
                                           or coalesce(role_description, '') = '')
        into n, bad from app_auth.role_matrix();
      if n <> 150 or bad <> 0 then raise exception 'FAIL: % read % matrix rows (% without labels)', p.who, n, bad; end if;
      select count(*) into bad
        from app_auth.role_matrix() m
        join test_helpers.want_access w on w.role = m.role and w.area = m.area
       where w.access = m.access;
      if bad <> 150 then raise exception 'CRITICAL: role_matrix disagrees with the owner''s table for % (% of 150 match)', p.who, bad; end if;
    end if;
  end loop;
  raise notice 'PASS: role_matrix() returns the whole table, with labels, to every active aal2 staff member and to nobody else';
end $$;
reset role;

do $$
begin
  if has_function_privilege('anon', 'app_auth.role_matrix()', 'EXECUTE')
     or has_function_privilege('anon', 'public.staff_role_for(text, text)', 'EXECUTE')
     or has_function_privilege('anon', 'app_auth.read_audit_log(bigint, integer)', 'EXECUTE') then
    raise exception 'CRITICAL: anon can execute role_matrix, staff_role_for or read_audit_log';
  end if;
  if not has_function_privilege('authenticated', 'app_auth.role_matrix()', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.staff_role_for(text, text)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'app_auth.read_audit_log(bigint, integer)', 'EXECUTE') then
    raise exception 'FAIL: authenticated cannot execute role_matrix, staff_role_for or read_audit_log';
  end if;
  if exists (select 1 from pg_proc where oid = 'public.staff_role_for(text, text)'::regprocedure and prosecdef) then
    raise exception 'FAIL: public.staff_role_for should be SECURITY INVOKER';
  end if;
  raise notice 'PASS: anon executes none of the three; authenticated may (each checks the caller itself)';
end $$;

-- ---- 7. the money rule: can_see_money() per role, and a sample view ----
create table test_helpers.deals (id int primary key, client text not null, contract_value numeric);
insert into test_helpers.deals values (1, 'Client one', 120000), (2, 'Client two', 80000);
-- The pattern every later RPC or view that returns an amount follows: null without money.
create view test_helpers.deal_amounts as
  select d.id, d.client,
         case when (select app_auth.can_see_money()) then d.contract_value end as contract_value
    from test_helpers.deals d;
grant select on test_helpers.deal_amounts to authenticated;

set local role authenticated;
do $$
declare p record; want boolean; n_rows int; n_amounts int;
begin
  for p in select * from test_helpers.personas loop
    perform set_config('request.jwt.claims', p.claims, true);
    want := p.role in ('superadmin', 'finance', 'advisor');
    if want is null then want := false; end if;
    if app_auth.can_see_money() is distinct from want then
      raise exception 'CRITICAL: % can_see_money = % (want %)', p.who, app_auth.can_see_money(), want;
    end if;
    select count(*), count(contract_value) into n_rows, n_amounts from test_helpers.deal_amounts;
    if n_rows <> 2 then raise exception 'FAIL: % read % deal rows', p.who, n_rows; end if;
    if n_amounts <> (case when want then 2 else 0 end) then
      raise exception 'CRITICAL: % sees % amount(s) through the sample view (money: %)', p.who, n_amounts, want;
    end if;
  end loop;
  raise notice 'PASS: only superadmin, finance and advisor see money; the sample view returns null amounts to sales, read_only and everyone else';
end $$;
reset role;

-- ---- 8. the Engine's lead and money tables are area-aware for staff ----
do $$
declare got text; want text;
begin
  select string_agg(tablename || ' ' || policyname || ' ' || qual, E'\n' order by tablename collate "C", policyname collate "C") into got
    from pg_policies
   where schemaname = 'public' and policyname in ('leads_staff_read', 'lead_activities_staff_read', 'lead_dlq_staff_read',
                                                  'invoices_staff_read', 'subscriptions_staff_read');
  want := concat_ws(E'\n',
    'invoices invoices_staff_read ( SELECT app_auth.can_read(''finance''::text) AS can_read)',
    'lead_activities lead_activities_staff_read ( SELECT app_auth.can_write(''leads''::text) AS can_write)',
    'lead_dlq lead_dlq_staff_read ( SELECT app_auth.can_write(''leads''::text) AS can_write)',
    'leads leads_staff_read ( SELECT app_auth.can_write(''leads''::text) AS can_write)',
    'subscriptions subscriptions_staff_read ( SELECT app_auth.can_read(''finance''::text) AS can_read)');
  if got is distinct from want then
    raise exception E'CRITICAL: the lead and money staff-read policies changed.\n--- got\n%\n--- want\n%', got, want;
  end if;
  raise notice 'PASS: lead rows are staff-read by the roles that change leads, invoices and subscriptions by the finance area';
end $$;

insert into public.lead_dlq (source_payload, error_message, attempts) values
  ('{"full_name": "x", "phone": "x"}'::jsonb, 'test', 1);
set local role authenticated;
do $$
declare p record; n int;
begin
  for p in select * from test_helpers.personas loop
    perform set_config('request.jwt.claims', p.claims, true);
    select count(*) into n from public.lead_dlq;
    if coalesce(p.role in ('superadmin', 'ops'), false) then
      if n < 1 then raise exception 'FAIL: % cannot read lead dead letters', p.who; end if;
    elsif n <> 0 then
      raise exception 'CRITICAL: % reads % lead dead letter(s) holding personal data', p.who, n;
    end if;
  end loop;
  raise notice 'PASS: only superadmin and ops read raw lead rows; sales, marketing and the rest read none';
end $$;
reset role;

-- Lead routing goes with the raw lead rows; profiles by area (staff rows for the staff area, brand
-- users for the clients area), and everyone reads their own.
insert into public.brand_markets (brand_id, market_code, currency, locale, live, whatsapp_number, footer_description_en)
values ('00000000-0000-0000-0000-0000000028bb', 'EG', 'EGP', 'ar-EG', true, '+201000000000', 'Brand 28 Egypt');
insert into public.brand_market_private (brand_id, market_code, lead_routing_emails, lead_routing_webhook_url)
values ('00000000-0000-0000-0000-0000000028bb', 'EG', array['sales@brand-28.example'], 'https://hooks.brand-28.example/leads');
set local role authenticated;
do $$
declare p record; n int; sub uuid; want boolean;
begin
  for p in select * from test_helpers.personas loop
    perform set_config('request.jwt.claims', p.claims, true);
    sub := nullif(p.claims::jsonb ->> 'sub', '')::uuid;

    select count(*) into n from public.brand_market_private;
    want := coalesce(p.role in ('superadmin', 'ops'), false) or p.who = 'brand user';
    if (n > 0) is distinct from want then
      raise exception 'CRITICAL: % reads % lead-routing row(s) (want %)', p.who, n, case when want then 'some' else 'none' end;
    end if;

    select count(*) into n from public.profiles where id is distinct from sub and (brand_id is not null or brand_role is not null);
    want := exists (select 1 from test_helpers.want_access w where w.role = p.role and w.area = 'clients' and w.access in ('r', 'rw'));
    if (n > 0) is distinct from want then
      raise exception 'CRITICAL: % reads % brand user profile(s) (want %)', p.who, n, case when want then 'some' else 'none' end;
    end if;

    select count(*) into n from public.profiles where id is distinct from sub and brand_id is null and brand_role is null;
    want := exists (select 1 from test_helpers.want_access w where w.role = p.role and w.area = 'staff' and w.access in ('r', 'rw'));
    if (n > 0) is distinct from want then
      raise exception 'CRITICAL: % reads % other staff profile(s) (want %)', p.who, n, case when want then 'some' else 'none' end;
    end if;

    select count(*) into n from public.profiles where id = sub;
    if n <> (case when p.who in ('no profile', 'empty claims') then 0 else 1 end) then
      raise exception 'FAIL: % reads % of its own profile row(s)', p.who, n;
    end if;
  end loop;
  raise notice 'PASS: lead routing for the roles that change leads; profiles by the staff and clients areas, and your own';
end $$;
reset role;

-- ---- 9. staff vs access, in the profile guard ----
-- No table DML is granted to authenticated (ADR 0032 item 11), so this test opens a write path
-- inside its own transaction, with RLS wide open, so that nothing but the guard can refuse.
savepoint guard_cases;
grant insert, update, delete on public.profiles to authenticated;
create policy test_any_insert on public.profiles for insert to authenticated with check (true);
create policy test_any_read   on public.profiles for select to authenticated using (true);
create policy test_any_update on public.profiles for update to authenticated using (true) with check (true);
create policy test_any_delete on public.profiles for delete to authenticated using (true);
insert into public.profiles (id, platform_role) values ('00000000-0000-0000-0000-0000000028d1', 'artist');
set local role authenticated;

-- HR: switches someone off and back on, and edits the record; nothing else.
select set_config('request.jwt.claims', test_helpers.claims('hr'), true);
do $$
declare msg text;
begin
  msg := test_helpers.try($q$update public.profiles set active = false where id = '00000000-0000-0000-0000-0000000028d1'$q$);
  if msg <> '' then raise exception 'FAIL: HR could not switch a staff member off (%)', msg; end if;
  if (select active from public.profiles where id = '00000000-0000-0000-0000-0000000028d1') then
    raise exception 'FAIL: the switch-off did not stick';
  end if;
  msg := test_helpers.try($q$update public.profiles set active = true where id = '00000000-0000-0000-0000-0000000028d1'$q$);
  if msg <> '' then raise exception 'FAIL: HR could not switch a staff member back on (%)', msg; end if;
  msg := test_helpers.try($q$update public.profiles set display_name = 'Renamed' where id = '00000000-0000-0000-0000-0000000028d1'$q$);
  if msg <> '' then raise exception 'FAIL: HR could not edit a staff member''s record (%)', msg; end if;
  raise notice 'PASS: HR switches a staff member off and on, and edits the record';

  msg := test_helpers.try($q$update public.profiles set platform_role = 'finance' where id = '00000000-0000-0000-0000-0000000028d1'$q$);
  if msg not like 'not allowed: only a superadmin can grant or change a role%' then
    raise exception 'CRITICAL: HR changed a role (%)', coalesce(nullif(msg, ''), 'it changed');
  end if;
  msg := test_helpers.try($q$insert into public.profiles (id, platform_role) values ('00000000-0000-0000-0000-0000000028d0', 'artist')$q$);
  if msg not like 'not allowed: only a superadmin can grant a role%' then
    raise exception 'CRITICAL: HR created staff (%)', coalesce(nullif(msg, ''), 'it was created');
  end if;
  msg := test_helpers.try($q$insert into public.profiles (id) values ('00000000-0000-0000-0000-0000000028d0')$q$);
  if msg not like 'not allowed to create a profile for someone else%' then
    raise exception 'CRITICAL: HR invited someone (%)', coalesce(nullif(msg, ''), 'it was created');
  end if;
  msg := test_helpers.try($q$update public.profiles set active = false where id = '00000000-0000-0000-0000-0000000028b0'$q$);
  if msg not like 'not allowed: only a superadmin can modify a superadmin profile%' then
    raise exception 'CRITICAL: HR switched a superadmin off (%)', coalesce(nullif(msg, ''), 'it changed');
  end if;
  msg := test_helpers.try($q$update public.profiles set active = false where id = '00000000-0000-0000-0000-0000000028b8'$q$);
  if msg not like 'not allowed to switch yourself on or off%' then
    raise exception 'CRITICAL: HR switched itself off (%)', coalesce(nullif(msg, ''), 'it changed');
  end if;
  msg := test_helpers.try($q$update public.profiles set platform_role = 'superadmin' where id = '00000000-0000-0000-0000-0000000028b8'$q$);
  if msg not like 'not allowed to change your own%' then
    raise exception 'CRITICAL: HR raised its own role (%)', coalesce(nullif(msg, ''), 'it changed');
  end if;
  msg := test_helpers.try($q$update public.profiles set brand_role = 'brand_viewer' where id = '00000000-0000-0000-0000-0000000028a1'$q$);
  if msg not like 'not allowed: only a superadmin can grant or change a role%' then
    raise exception 'CRITICAL: HR changed a brand user''s role (%)', coalesce(nullif(msg, ''), 'it changed');
  end if;
  msg := test_helpers.try($q$delete from public.profiles where id = '00000000-0000-0000-0000-0000000028d1'$q$);
  if msg not like 'not allowed to delete this profile%' then
    raise exception 'CRITICAL: HR removed someone (%)', coalesce(nullif(msg, ''), 'it was deleted');
  end if;
  raise notice 'PASS: HR cannot change a role, create staff, invite, touch a superadmin, switch itself off, raise its own role or remove anyone';
end $$;

-- Every role but superadmin: no role change, no staff created, no own-role raise; and only HR
-- (and a superadmin) switches someone off.
do $$
declare p record; msg text;
begin
  for p in select * from test_helpers.personas where role is not null and role <> 'superadmin' loop
    perform set_config('request.jwt.claims', p.claims, true);
    msg := test_helpers.try($q$update public.profiles set platform_role = 'tech' where id = '00000000-0000-0000-0000-0000000028d1'$q$);
    if msg not like 'not allowed%' then raise exception 'CRITICAL: % changed a staff role (%)', p.who, coalesce(nullif(msg, ''), 'it changed'); end if;
    msg := test_helpers.try($q$insert into public.profiles (id, platform_role) values ('00000000-0000-0000-0000-0000000028d0', 'read_only')$q$);
    if msg not like 'not allowed%' then raise exception 'CRITICAL: % created staff (%)', p.who, coalesce(nullif(msg, ''), 'it was created'); end if;
    msg := test_helpers.try(format($q$update public.profiles set platform_role = 'superadmin' where id = %L$q$,
                                   (p.claims::jsonb ->> 'sub')));
    if msg not like 'not allowed to change your own%' then
      raise exception 'CRITICAL: % raised its own role (%)', p.who, coalesce(nullif(msg, ''), 'it changed');
    end if;
    msg := test_helpers.try($q$update public.profiles set active = false where id = '00000000-0000-0000-0000-0000000028d1'$q$);
    if p.role = 'hr' then
      if msg <> '' then raise exception 'FAIL: HR could not switch someone off (%)', msg; end if;
      perform test_helpers.try($q$update public.profiles set active = true where id = '00000000-0000-0000-0000-0000000028d1'$q$);
    elsif msg not like 'not allowed to switch this person on or off%' then
      raise exception 'CRITICAL: % switched someone off (%)', p.who, coalesce(nullif(msg, ''), 'it changed');
    end if;
    -- A value of its own per persona, so no attempt is a no-op that the guard never sees.
    msg := test_helpers.try(format($q$update public.profiles set display_name = %L where id = '00000000-0000-0000-0000-0000000028d1'$q$,
                                   'Edited by ' || p.who));
    if p.role = 'hr' then
      if msg <> '' then raise exception 'FAIL: HR could not edit a record (%)', msg; end if;
    elsif msg not like 'not allowed to edit this person''s record%' then
      raise exception 'CRITICAL: % edited someone else''s record (%)', p.who, coalesce(nullif(msg, ''), 'it changed');
    end if;
    -- Anyone may edit the rest of their own record.
    msg := test_helpers.try(format($q$update public.profiles set display_name = 'Me' where id = %L$q$, (p.claims::jsonb ->> 'sub')));
    if msg <> '' then raise exception 'FAIL: % could not edit its own name (%)', p.who, msg; end if;
  end loop;
  raise notice 'PASS: no role but superadmin changes a role, creates staff or raises its own; only HR switches someone off or edits their record';
end $$;

-- Superadmin: creates staff, changes a role, switches someone off, removes someone; never itself.
select set_config('request.jwt.claims', test_helpers.claims('superadmin'), true);
do $$
declare msg text;
begin
  msg := test_helpers.try($q$insert into public.profiles (id, platform_role) values ('00000000-0000-0000-0000-0000000028d0', 'artist')$q$);
  if msg <> '' then raise exception 'FAIL: a superadmin could not create staff (%)', msg; end if;
  msg := test_helpers.try($q$update public.profiles set platform_role = 'finance' where id = '00000000-0000-0000-0000-0000000028d0'$q$);
  if msg <> '' then raise exception 'FAIL: a superadmin could not change a role (%)', msg; end if;
  msg := test_helpers.try($q$update public.profiles set active = false where id = '00000000-0000-0000-0000-0000000028d0'$q$);
  if msg <> '' then raise exception 'FAIL: a superadmin could not switch someone off (%)', msg; end if;
  msg := test_helpers.try($q$update public.profiles set brand_role = 'brand_viewer' where id = '00000000-0000-0000-0000-0000000028a1'$q$);
  if msg <> '' then raise exception 'FAIL: a superadmin could not change a brand user''s role (%)', msg; end if;
  msg := test_helpers.try($q$delete from public.profiles where id = '00000000-0000-0000-0000-0000000028d0'$q$);
  if msg <> '' then raise exception 'FAIL: a superadmin could not remove someone (%)', msg; end if;

  msg := test_helpers.try($q$update public.profiles set platform_role = 'ops' where id = '00000000-0000-0000-0000-0000000028b0'$q$);
  if msg not like 'not allowed to change your own%' then raise exception 'CRITICAL: a superadmin changed its own role (%)', msg; end if;
  msg := test_helpers.try($q$update public.profiles set active = false where id = '00000000-0000-0000-0000-0000000028b0'$q$);
  if msg not like 'not allowed to switch yourself on or off%' then raise exception 'CRITICAL: a superadmin switched itself off (%)', msg; end if;
  msg := test_helpers.try($q$delete from public.profiles where id = '00000000-0000-0000-0000-0000000028b0'$q$);
  if msg not like 'not allowed to delete your own profile%' then raise exception 'CRITICAL: a superadmin removed itself (%)', msg; end if;
  raise notice 'PASS: a superadmin creates staff, changes roles, switches off and removes others, never itself';
end $$;

-- Not staff at all: an aal1 or switched-off superadmin, a brand user, someone with no profile.
do $$
declare p record; msg text;
begin
  for p in select * from test_helpers.personas where role is null and claims <> '{}' loop
    perform set_config('request.jwt.claims', p.claims, true);
    msg := test_helpers.try($q$insert into public.profiles (id, platform_role) values ('00000000-0000-0000-0000-0000000028d0', 'read_only')$q$);
    if msg not like 'not allowed%' then raise exception 'CRITICAL: % created staff (%)', p.who, coalesce(nullif(msg, ''), 'it was created'); end if;
    msg := test_helpers.try($q$update public.profiles set platform_role = 'tech' where id = '00000000-0000-0000-0000-0000000028d1'$q$);
    if msg not like 'not allowed%' then raise exception 'CRITICAL: % changed a role (%)', p.who, coalesce(nullif(msg, ''), 'it changed'); end if;
    msg := test_helpers.try($q$update public.profiles set active = false where id = '00000000-0000-0000-0000-0000000028d1'$q$);
    if msg not like 'not allowed%' then raise exception 'CRITICAL: % switched someone off (%)', p.who, coalesce(nullif(msg, ''), 'it changed'); end if;
  end loop;
  raise notice 'PASS: below aal2, switched off, a brand user or no profile: no role, no switch-off, no staff created';
end $$;
reset role;
rollback to savepoint guard_cases;

-- ---- 9b. a refused write raises, even on a row RLS hides ----
-- Here the real read policy decides what each persona sees (nothing is opened wide), so ops, say,
-- can't see a staff row. A write path is opened for this block only. A profile UPDATE or DELETE
-- that lets no row through the guard raises 'not allowed', the same for a hidden row and a
-- missing one; a row the guard sees raises its own message first.
savepoint hidden_cases;
grant update, delete on public.profiles to authenticated;
grant delete on public.brands to authenticated;
create policy test_any_update on public.profiles for update to authenticated using (true) with check (true);
create policy test_any_delete on public.profiles for delete to authenticated using (true);
create policy test_any_brand_delete on public.brands for delete to authenticated using (true);
insert into public.profiles (id, platform_role) values ('00000000-0000-0000-0000-0000000028d1', 'artist');
insert into public.brands (id, slug, name) values ('00000000-0000-0000-0000-0000000028be', 'brand-28-empty', 'Brand 28 empty');
set local role authenticated;

do $$
declare p record; msg text;
begin
  for p in select * from test_helpers.personas where role is distinct from 'superadmin' loop
    perform set_config('request.jwt.claims', p.claims, true);

    msg := test_helpers.try($q$update public.profiles set platform_role = 'tech' where id = '00000000-0000-0000-0000-0000000028d1'$q$);
    if msg not like 'not allowed%' then
      raise exception 'CRITICAL: % changed a staff role, or was refused in silence (%)', p.who, coalesce(nullif(msg, ''), 'no error');
    end if;
    msg := test_helpers.try($q$update public.profiles set brand_role = 'brand_viewer' where id = '00000000-0000-0000-0000-0000000028a1'$q$);
    if msg not like 'not allowed%' then
      raise exception 'CRITICAL: % changed a brand user''s role, or was refused in silence (%)', p.who, coalesce(nullif(msg, ''), 'no error');
    end if;
    msg := test_helpers.try($q$update public.profiles set display_name = 'Not the owner' where id = '00000000-0000-0000-0000-0000000028b0'$q$);
    if msg not like 'not allowed%' then
      raise exception 'CRITICAL: % edited a superadmin''s record, or was refused in silence (%)', p.who, coalesce(nullif(msg, ''), 'no error');
    end if;
    msg := test_helpers.try($q$delete from public.profiles where id = '00000000-0000-0000-0000-0000000028d1'$q$);
    if msg not like 'not allowed to delete this profile%' then
      raise exception 'CRITICAL: % removed someone, or was refused in silence (%)', p.who, coalesce(nullif(msg, ''), 'no error');
    end if;
    msg := test_helpers.try($q$update public.profiles set display_name = 'Nobody' where id = '00000000-0000-0000-0000-0000000028ff'$q$);
    if msg not like 'not allowed%' then
      raise exception 'FAIL: % changed a profile that does not exist without an error (%)', p.who, coalesce(nullif(msg, ''), 'no error');
    end if;

    -- Positive control: a write the guard lets through is not refused.
    if p.role is not null or p.who = 'brand user' then
      msg := test_helpers.try(format($q$update public.profiles set display_name = 'Me again' where id = %L$q$, (p.claims::jsonb ->> 'sub')));
      if msg <> '' then raise exception 'FAIL: % could not edit its own name (%)', p.who, msg; end if;
    end if;
  end loop;
  raise notice 'PASS: every refused profile write raises, on a row the caller sees, a row RLS hides and a missing row';
end $$;

-- Where RLS hides the row, the refusal is word for word the one for a missing row, so it doesn't
-- show that a hidden profile exists. And a refused role change raises even when the same
-- statement also reaches a row the caller may write (ops's own row, its role unchanged).
select set_config('request.jwt.claims', test_helpers.claims('ops'), true);
do $$
declare hidden_msg text; missing_msg text; msg text;
begin
  hidden_msg  := test_helpers.try($q$update public.profiles set display_name = 'X' where id = '00000000-0000-0000-0000-0000000028d1'$q$);
  missing_msg := test_helpers.try($q$update public.profiles set display_name = 'X' where id = '00000000-0000-0000-0000-0000000028ff'$q$);
  if hidden_msg is distinct from missing_msg or hidden_msg is distinct from 'not allowed: the change reached no profile you may change' then
    raise exception 'CRITICAL: an edit of a hidden profile and of a missing one are refused differently (% / %)', hidden_msg, missing_msg;
  end if;
  hidden_msg  := test_helpers.try($q$delete from public.profiles where id = '00000000-0000-0000-0000-0000000028d1'$q$);
  missing_msg := test_helpers.try($q$delete from public.profiles where id = '00000000-0000-0000-0000-0000000028ff'$q$);
  if hidden_msg is distinct from missing_msg or hidden_msg is distinct from 'not allowed to delete this profile: the delete reached no profile you may remove' then
    raise exception 'CRITICAL: a delete of a hidden profile and of a missing one are refused differently (% / %)', hidden_msg, missing_msg;
  end if;
  hidden_msg  := test_helpers.try($q$update public.profiles set platform_role = 'tech' where id = '00000000-0000-0000-0000-0000000028d1'$q$);
  missing_msg := test_helpers.try($q$update public.profiles set platform_role = 'tech' where id = '00000000-0000-0000-0000-0000000028ff'$q$);
  if hidden_msg is distinct from missing_msg or hidden_msg is distinct from 'not allowed: only a superadmin can grant or change a role' then
    raise exception 'CRITICAL: a role change on a hidden profile and on a missing one are refused differently (% / %)', hidden_msg, missing_msg;
  end if;

  msg := test_helpers.try($q$update public.profiles set platform_role = 'ops'
                          where id in ('00000000-0000-0000-0000-0000000028b1', '00000000-0000-0000-0000-0000000028d1')$q$);
  if msg is distinct from 'not allowed: only a superadmin can grant or change a role' then
    raise exception 'CRITICAL: a role change reaching a hidden row and ops''s own row was not refused (%)', coalesce(nullif(msg, ''), 'no error');
  end if;
  raise notice 'PASS: a hidden profile and a missing one are refused word for word alike; a role change with a visible row in it still raises';
end $$;

reset role;
do $$
begin
  -- The server (migrations, the SQL editor, the service role) is not checked: a write that
  -- reaches no row is not an error there.
  if test_helpers.try($q$update public.profiles set display_name = 'Nobody' where id = '00000000-0000-0000-0000-0000000028ff'$q$) <> ''
     or test_helpers.try($q$delete from public.profiles where id = '00000000-0000-0000-0000-0000000028ff'$q$) <> '' then
    raise exception 'FAIL: a server write that reached no profile was refused';
  end if;
  if (select platform_role::text from public.profiles where id = '00000000-0000-0000-0000-0000000028d1') is distinct from 'artist'
     or (select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000028b0') is distinct from 'Owner one'
     or (select brand_role::text from public.profiles where id = '00000000-0000-0000-0000-0000000028a1') is distinct from 'brand_admin' then
    raise exception 'CRITICAL: a refused write changed a profile';
  end if;
  raise notice 'PASS: no refused write changed a profile, and a server write that reaches no row is not refused';
end $$;
set local role authenticated;

-- A superadmin sees every profile: a missing one is still refused, a real change goes through, and
-- a brand delete whose SET NULL action on profiles.brand_id reaches no profile is not refused.
select set_config('request.jwt.claims', test_helpers.claims('superadmin'), true);
do $$
declare msg text;
begin
  msg := test_helpers.try($q$update public.profiles set display_name = 'Nobody' where id = '00000000-0000-0000-0000-0000000028ff'$q$);
  if msg not like 'not allowed%' then
    raise exception 'FAIL: a superadmin changed a profile that does not exist without an error (%)', coalesce(nullif(msg, ''), 'no error');
  end if;
  msg := test_helpers.try($q$delete from public.profiles where id = '00000000-0000-0000-0000-0000000028ff'$q$);
  if msg not like 'not allowed to delete this profile%' then
    raise exception 'FAIL: a superadmin removed a profile that does not exist without an error (%)', coalesce(nullif(msg, ''), 'no error');
  end if;
  msg := test_helpers.try($q$update public.profiles set platform_role = 'tech' where id = '00000000-0000-0000-0000-0000000028d1'$q$);
  if msg <> '' then raise exception 'FAIL: a superadmin could not change a role (%)', msg; end if;
  msg := test_helpers.try($q$delete from public.brands where id = '00000000-0000-0000-0000-0000000028be'$q$);
  if msg <> '' then raise exception 'FAIL: a brand delete was refused because its SET NULL action reached no profile (%)', msg; end if;
  if exists (select 1 from public.brands where id = '00000000-0000-0000-0000-0000000028be') then
    raise exception 'FAIL: the empty brand was not deleted';
  end if;
  raise notice 'PASS: a superadmin is refused only a missing profile; its own writes and a brand delete go through';
end $$;
reset role;
rollback to savepoint hidden_cases;

-- ---- 10. accounts.staff -> profiles, by trigger ----
savepoint sync_cases;
do $$
declare
  ids constant text[] := array['owner', 'ops', 'sales', 'finance', 'viewer', 'artist', 'tech', 'advisor', 'marketing', 'hr'];
  want constant text[] := array['superadmin', 'ops', 'sales', 'finance', 'read_only', 'artist', 'tech', 'advisor', 'marketing', 'hr'];
  i int; uid uuid; got record;
begin
  for i in 1 .. 10 loop
    uid := ('00000000-0000-0000-0000-0000000028e' || (i - 1))::uuid;
    insert into accounts.staff (user_id, name, role, active) values (uid, 'Staff ' || i, ids[i], i <> 3);
    select platform_role::text as role, active into got from public.profiles where id = uid;
    if not found then raise exception 'FAIL: no profile for the % staff row', ids[i]; end if;
    if got.role is distinct from want[i] or got.active is distinct from (i <> 3) then
      raise exception 'CRITICAL: the % staff row made a % profile, active % (want %, %)', ids[i], got.role, got.active, want[i], i <> 3;
    end if;
  end loop;

  uid := '00000000-0000-0000-0000-0000000028e0';
  update accounts.staff set role = 'viewer' where user_id = uid;
  if (select platform_role::text from public.profiles where id = uid) <> 'read_only' then
    raise exception 'CRITICAL: a role change in accounts.staff did not reach the profile';
  end if;
  update accounts.staff set active = false where user_id = uid;
  if (select active from public.profiles where id = uid) then
    raise exception 'CRITICAL: switching someone off in accounts.staff did not reach the profile';
  end if;
  update accounts.staff set active = true, name = 'Renamed' where user_id = uid;
  if not (select active from public.profiles where id = uid) then
    raise exception 'FAIL: switching someone back on in accounts.staff did not reach the profile';
  end if;
  delete from accounts.staff where user_id = uid;
  if (select active or platform_role is not null from public.profiles where id = uid) then
    raise exception 'CRITICAL: a deleted staff row left its profile active or holding a role';
  end if;
  update accounts.staff set user_id = '00000000-0000-0000-0000-0000000028d0' where user_id = '00000000-0000-0000-0000-0000000028e1';
  if (select active from public.profiles where id = '00000000-0000-0000-0000-0000000028e1') then
    raise exception 'CRITICAL: a moved staff row left the old profile active';
  end if;
  raise notice 'PASS: accounts.staff drives the profile: insert, role change, switch off and on, delete and a moved id';
end $$;

-- Only what changed is copied over: an unrelated edit of the staff row never undoes a switch-off
-- or a role change made on the profile.
do $$
declare
  e3 constant uuid := '00000000-0000-0000-0000-0000000028e3';  -- finance, on
  e4 constant uuid := '00000000-0000-0000-0000-0000000028e4';  -- viewer -> read_only, on
  got record;
begin
  update public.profiles set active = false where id = e4;
  update accounts.staff set name = 'Renamed four' where user_id = e4;
  if (select active from public.profiles where id = e4) then
    raise exception 'CRITICAL: an unrelated staff edit switched back on someone switched off on the profile';
  end if;
  update accounts.staff set role = 'marketing' where user_id = e4;
  select platform_role::text as role, active into got from public.profiles where id = e4;
  if got.role is distinct from 'marketing' or got.active then
    raise exception 'CRITICAL: a role change in accounts.staff gave %, active % (want marketing, still off)', got.role, got.active;
  end if;

  update public.profiles set platform_role = 'read_only' where id = e3;
  update accounts.staff set name = 'Renamed three' where user_id = e3;
  if (select platform_role::text from public.profiles where id = e3) is distinct from 'read_only' then
    raise exception 'CRITICAL: an unrelated staff edit restored a role lowered on the profile';
  end if;
  update accounts.staff set active = false where user_id = e3;
  update accounts.staff set active = true where user_id = e3;
  select platform_role::text as role, active into got from public.profiles where id = e3;
  if got.role is distinct from 'read_only' or not got.active then
    raise exception 'FAIL: switching off and on in accounts.staff gave %, active % (want read_only, on)', got.role, got.active;
  end if;
  raise notice 'PASS: only a changed role or on/off value is copied over; other edits leave the profile alone';
end $$;

-- Owner (superadmin) is granted, restored, moved or removed only by an owner in the SQL editor:
-- never through the service role, the Nmesis admin's real path. Switching an owner off, deleting
-- their staff row, and every other role change stay open to it.
insert into accounts.staff (user_id, name, role, active) values ('00000000-0000-0000-0000-0000000028d1', 'Owner two', 'owner', true);
set local role service_role;
do $$
declare
  d1 constant uuid := '00000000-0000-0000-0000-0000000028d1';
  msg text;
begin
  msg := test_helpers.try($q$insert into accounts.staff (user_id, name, role) values ('00000000-0000-0000-0000-0000000028e0', 'New owner', 'owner')$q$);
  if msg not like 'not allowed: owner is granted only by an owner%' then
    raise exception 'CRITICAL: the service role granted owner by insert (%)', coalesce(nullif(msg, ''), 'it was created');
  end if;
  msg := test_helpers.try($q$update accounts.staff set role = 'owner' where user_id = '00000000-0000-0000-0000-0000000028e5'$q$);
  if msg not like 'not allowed: owner is granted, restored, moved or removed%' then
    raise exception 'CRITICAL: the service role promoted a staff member to owner (%)', coalesce(nullif(msg, ''), 'it changed');
  end if;
  msg := test_helpers.try($q$update accounts.staff set role = 'ops' where user_id = '00000000-0000-0000-0000-0000000028d1'$q$);
  if msg not like 'not allowed: owner is granted, restored, moved or removed%' then
    raise exception 'CRITICAL: the service role demoted an owner (%)', coalesce(nullif(msg, ''), 'it changed');
  end if;
  msg := test_helpers.try($q$update accounts.staff set user_id = '00000000-0000-0000-0000-0000000028e0' where user_id = '00000000-0000-0000-0000-0000000028d1'$q$);
  if msg not like 'not allowed: owner is granted, restored, moved or removed%' then
    raise exception 'CRITICAL: the service role moved an owner''s staff row to someone else (%)', coalesce(nullif(msg, ''), 'it moved');
  end if;

  msg := test_helpers.try($q$update accounts.staff set name = 'Owner two, renamed' where user_id = '00000000-0000-0000-0000-0000000028d1'$q$);
  if msg <> '' then raise exception 'FAIL: the service role could not rename an owner (%)', msg; end if;
  msg := test_helpers.try($q$update accounts.staff set role = 'tech' where user_id = '00000000-0000-0000-0000-0000000028e5'$q$);
  if msg <> '' then raise exception 'FAIL: the service role could not change a non-owner role (%)', msg; end if;
  msg := test_helpers.try($q$update accounts.staff set active = false where user_id = '00000000-0000-0000-0000-0000000028d1'$q$);
  if msg <> '' then raise exception 'FAIL: the service role could not switch an owner off (%)', msg; end if;
  msg := test_helpers.try($q$update accounts.staff set active = true where user_id = '00000000-0000-0000-0000-0000000028d1'$q$);
  if msg not like 'not allowed: owner is granted, restored, moved or removed%' then
    raise exception 'CRITICAL: the service role switched an owner back on (%)', coalesce(nullif(msg, ''), 'it changed');
  end if;
  msg := test_helpers.try($q$delete from accounts.staff where user_id = '00000000-0000-0000-0000-0000000028d1'$q$);
  if msg <> '' then raise exception 'FAIL: the service role could not delete an owner''s staff row (%)', msg; end if;
end $$;
reset role;
do $$
declare got record;
begin
  select platform_role::text as role, active into got from public.profiles where id = '00000000-0000-0000-0000-0000000028d1';
  if got.role is not null or got.active then
    raise exception 'CRITICAL: a deleted owner''s staff row left the profile %, active %', got.role, got.active;
  end if;
  if (select platform_role::text from public.profiles where id = '00000000-0000-0000-0000-0000000028e5') is distinct from 'tech' then
    raise exception 'FAIL: the service role''s role change did not reach the profile';
  end if;
  if exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-0000000028e0' and platform_role is not null) then
    raise exception 'CRITICAL: a refused owner grant left a staff role behind';
  end if;
  raise notice 'PASS: the service role cannot grant, restore, move or remove owner; it can switch an owner off, delete, and change other roles';
end $$;

-- An unknown role id (only possible without the check) gives no role and an inactive profile.
alter table accounts.staff drop constraint staff_role_check;
insert into accounts.staff (user_id, name, role) values ('00000000-0000-0000-0000-0000000028f0', 'Unknown', 'emperor');
do $$
begin
  if exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-0000000028f0'
                                              and (platform_role is not null or active)) then
    raise exception 'CRITICAL: an unknown staff role gave a staff role or an active profile';
  end if;
  raise notice 'PASS: an unknown staff role gives no staff role and an inactive profile';
end $$;
rollback to savepoint sync_cases;

-- A staff row for a brand user is refused: a profile is staff or brand, never both.
do $$
declare msg text;
begin
  msg := test_helpers.try($q$insert into accounts.staff (user_id, name, role) values ('00000000-0000-0000-0000-0000000028a1', 'Brand', 'ops')$q$);
  if msg not like '%profiles_staff_or_brand%' then
    raise exception 'CRITICAL: a brand user became staff through accounts.staff (%)', coalesce(nullif(msg, ''), 'it was created');
  end if;
  msg := test_helpers.try($q$update public.profiles set platform_role = 'ops' where id = '00000000-0000-0000-0000-0000000028a1'$q$);
  if msg not like '%profiles_staff_or_brand%' then
    raise exception 'CRITICAL: a profile became staff and brand at once (%)', coalesce(nullif(msg, ''), 'it changed');
  end if;
  raise notice 'PASS: a profile is staff or brand, never both';
end $$;

-- ---- 11. ops.audit_log ----
do $$
declare bad text;
begin
  select string_agg(c, ', ') into bad
    from unnest(array['actor_id', 'entity_type', 'entity_id', 'before', 'after', 'trace_id', 'area']) c
   where not exists (select 1 from information_schema.columns i
                      where i.table_schema = 'ops' and i.table_name = 'audit_log' and i.column_name = c and i.is_nullable = 'YES');
  if bad is not null then raise exception 'FAIL: ops.audit_log lacks nullable column(s) %', bad; end if;

  -- No column named like a secret or personal data is recorded by value.
  select string_agg(t.entity_type || '.' || c, ', ') into bad
    from app_auth.audited_tables t, unnest(t.value_columns) c
   where c ~* '(key|secret|hash|vault|token|password|email|phone|name|address)' or c ~* '(^|_)ip(_|$)';
  if bad is not null then raise exception 'CRITICAL: an audited column is recorded by value but looks like a secret or personal data: %', bad; end if;

  -- Every table with the audit trigger has an allow-list, and the three are attached.
  select string_agg(c.oid::regclass::text, ', ') into bad
    from pg_trigger g join pg_class c on c.oid = g.tgrelid join pg_namespace n on n.oid = c.relnamespace
   where g.tgfoid = 'app_auth.audit_row()'::regprocedure
     and not exists (select 1 from app_auth.audited_tables a where a.entity_type = n.nspname || '.' || c.relname);
  if bad is not null then raise exception 'FAIL: audited without an allow-list: %', bad; end if;
  select string_agg(a.entity_type, ', ') into bad
    from app_auth.audited_tables a
   where not exists (select 1 from pg_trigger g join pg_class c on c.oid = g.tgrelid join pg_namespace n on n.oid = c.relnamespace
                      where g.tgfoid = 'app_auth.audit_row()'::regprocedure and n.nspname || '.' || c.relname = a.entity_type);
  if bad is not null then raise exception 'FAIL: allow-listed but not audited: %', bad; end if;
  raise notice 'PASS: the new columns are nullable; allow-lists hold no secret or personal data; the audit trigger and its allow-lists match';
end $$;

-- Append-only, for the owner ...
do $$
declare msg text; n bigint;
begin
  insert into ops.audit_log (actor, action, target) values ('test', 'test.append_only', 'x') returning id into n;
  msg := test_helpers.try(format('update ops.audit_log set action = %L where id = %s', 'rewritten', n));
  if msg not like 'ops.audit_log is append-only: update is refused%' then raise exception 'CRITICAL: an audit row was updated (%)', msg; end if;
  msg := test_helpers.try(format('delete from ops.audit_log where id = %s', n));
  if msg not like 'ops.audit_log is append-only: delete is refused%' then raise exception 'CRITICAL: an audit row was deleted (%)', msg; end if;
  msg := test_helpers.try('truncate ops.audit_log');
  if msg not like 'ops.audit_log is append-only: truncate is refused%' then raise exception 'CRITICAL: the audit log was truncated (%)', msg; end if;
  raise notice 'PASS: the owner cannot update, delete or truncate the audit log';
end $$;

-- ... and for the service role, which holds UPDATE and DELETE. The Nmesis admin's own insert (the
-- old columns only) keeps working.
set local role service_role;
do $$
declare msg text; n bigint;
begin
  insert into ops.audit_log (at, actor, action, target, details)
  values (now(), 'nmesis-admin', 'staff.update', 'someone', '{"field": "role"}') returning id into n;
  if n is null then raise exception 'FAIL: the Nmesis-style insert returned no id'; end if;
  msg := test_helpers.try(format('update ops.audit_log set details = null where id = %s', n));
  if msg not like 'ops.audit_log is append-only: update is refused%' then raise exception 'CRITICAL: the service role updated an audit row (%)', msg; end if;
  msg := test_helpers.try(format('delete from ops.audit_log where id = %s', n));
  if msg not like 'ops.audit_log is append-only: delete is refused%' then raise exception 'CRITICAL: the service role deleted an audit row (%)', msg; end if;
  raise notice 'PASS: the service role inserts like the Nmesis admin, and cannot update or delete';
end $$;

-- ... and cannot forge a row that looks like the audit trigger's: only app_auth.audit_row() fills
-- the new columns, so the service role's row has no actor id, entity, before, after, trace id or area.
insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, before, after, trace_id, area)
values ('forged', 'test.forged', 'x', '00000000-0000-0000-0000-0000000028b8', 'public.profiles',
        '00000000-0000-0000-0000-0000000028b8', '{"active": true}', '{"active": false}', 'forged-trace-0001', 'staff');
reset role;
do $$
declare r record;
begin
  select * into r from ops.audit_log where action = 'test.forged';
  if not found then raise exception 'FAIL: the service role''s insert did not land'; end if;
  if r.actor_id is not null or r.entity_type is not null or r.entity_id is not null or r.before is not null
     or r.after is not null or r.trace_id is not null or r.area is not null then
    raise exception 'CRITICAL: the service role wrote a change-log row that looks like the audit trigger''s';
  end if;
  if r.actor is distinct from 'forged' or r.target is distinct from 'x' then
    raise exception 'FAIL: the service role''s own columns were changed';
  end if;
  raise notice 'PASS: only the audit trigger fills the new columns; a service-role row has no area (superadmin-only)';
end $$;

-- One audit row per change, with the allow-list, the actor and the trace id.
do $$
declare
  before_id bigint; r record; n int;
  d0 constant uuid := '00000000-0000-0000-0000-0000000028d0';
begin
  select coalesce(max(id), 0) into before_id from ops.audit_log;

  -- As the server (this session, no JWT), with a job's actor and a trace id set transaction-local.
  perform set_config('request.jwt.claims', '{}', true);
  perform set_config('app.actor_id', '00000000-0000-0000-0000-0000000028b0', true);
  perform set_config('app.trace_id', 'trace-0028-abcdef', true);
  insert into public.profiles (id, platform_role, display_name) values (d0, 'artist', 'Private Name');
  update public.profiles set platform_role = 'tech' where id = d0;
  update public.profiles set platform_role = 'tech' where id = d0;            -- no change: no row
  perform set_config('app.trace_id', 'not a valid trace id!', true);
  update public.profiles set display_name = 'Another Private Name' where id = d0;
  perform set_config('app.actor_id', 'not-a-uuid', true);
  delete from public.profiles where id = d0;
  perform set_config('app.actor_id', '', true);
  perform set_config('app.trace_id', '', true);

  select count(*) into n from ops.audit_log where id > before_id and entity_type = 'public.profiles';
  if n <> 4 then raise exception 'FAIL: % profile audit rows for 4 changes', n; end if;

  for r in select * from ops.audit_log where id > before_id and entity_type = 'public.profiles' order by id loop
    if r.entity_id <> d0::text or r.target <> d0::text or r.area <> 'staff' then
      raise exception 'FAIL: audit row % has entity %, target %, area %', r.id, r.entity_id, r.target, r.area;
    end if;
    if coalesce(r.before::text, '') || coalesce(r.after::text, '') like '%Private Name%' then
      raise exception 'CRITICAL: a display name was recorded by value (row %)', r.id;
    end if;
  end loop;

  select * into r from ops.audit_log where id > before_id and entity_type = 'public.profiles' and action = 'insert';
  if r.after ->> 'platform_role' <> 'artist' or r.before is not null
     or not (r.after -> '_changed') ? 'display_name' then
    raise exception 'FAIL: the insert row is %, %', r.before, r.after;
  end if;
  if r.actor_id is distinct from '00000000-0000-0000-0000-0000000028b0'::uuid or r.actor <> '00000000-0000-0000-0000-0000000028b0' then
    raise exception 'CRITICAL: the server''s app.actor_id was not recorded (got %, %)', r.actor_id, r.actor;
  end if;
  if r.trace_id is distinct from 'trace-0028-abcdef' then raise exception 'FAIL: the trace id was not recorded (%)', r.trace_id; end if;

  select * into r from ops.audit_log where id > before_id and entity_type = 'public.profiles' and action = 'update'
   order by id limit 1;
  if r.before ->> 'platform_role' <> 'artist' or r.after ->> 'platform_role' <> 'tech' or r.after ? '_changed' then
    raise exception 'FAIL: the role-change row is %, %', r.before, r.after;
  end if;

  select * into r from ops.audit_log where id > before_id and entity_type = 'public.profiles' and action = 'update'
   order by id desc limit 1;
  if r.after -> '_changed' <> '["display_name"]'::jsonb then raise exception 'FAIL: the name-change row is %', r.after; end if;
  if r.trace_id is not null then raise exception 'CRITICAL: a malformed trace id was recorded (%)', r.trace_id; end if;

  select * into r from ops.audit_log where id > before_id and entity_type = 'public.profiles' and action = 'delete';
  if r.after is not null or r.before ->> 'platform_role' <> 'tech' then raise exception 'FAIL: the delete row is %, %', r.before, r.after; end if;
  if r.actor_id is not null or r.actor <> 'server' then
    raise exception 'CRITICAL: a malformed app.actor_id was recorded (got %, %)', r.actor_id, r.actor;
  end if;

  -- accounts.staff and the role x area table are audited too; the staff name is not by value.
  insert into accounts.staff (user_id, name, role) values (d0, 'Private Staff Name', 'tech');
  update accounts.staff set role = 'artist' where user_id = d0;
  delete from accounts.staff where user_id = d0;
  select count(*) into n from ops.audit_log where id > before_id and entity_type = 'accounts.staff' and area = 'staff' and entity_id = d0::text;
  if n <> 3 then raise exception 'FAIL: % accounts.staff audit rows for 3 changes', n; end if;
  if exists (select 1 from ops.audit_log where id > before_id and (before::text like '%Private Staff Name%' or after::text like '%Private Staff Name%')) then
    raise exception 'CRITICAL: a staff name was recorded by value';
  end if;
  -- The trigger's own profile writes are audited as well.
  select count(*) into n from ops.audit_log where id > before_id and entity_type = 'public.profiles' and entity_id = d0::text;
  if n < 6 then raise exception 'FAIL: the staff trigger''s profile writes were not audited (% rows)', n; end if;

  update app_auth.role_area_access set access = 'r' where role = 'sales' and area = 'clients';
  update app_auth.role_area_access set access = 'rw' where role = 'sales' and area = 'clients';
  select count(*) into n from ops.audit_log
   where id > before_id and entity_type = 'app_auth.role_area_access' and area = 'access' and entity_id = 'sales:clients';
  if n <> 2 then raise exception 'FAIL: % role x area audit rows for 2 changes', n; end if;
  raise notice 'PASS: one audit row per change on profiles, accounts.staff and the role x area table, with the allow-list, actor and trace id';
end $$;

-- A user's write records auth.uid() as the actor, and ignores app.actor_id.
savepoint user_actor;
grant update on public.profiles to authenticated;
create policy test_any_update on public.profiles for update to authenticated using (true) with check (true);
create policy test_any_read on public.profiles for select to authenticated using (true);
set local role authenticated;
select set_config('request.jwt.claims', test_helpers.claims('hr'), true);
select set_config('app.actor_id', '00000000-0000-0000-0000-0000000028b0', true);
update public.profiles set active = false where id = '00000000-0000-0000-0000-0000000028b9';
reset role;
do $$
declare r record;
begin
  select * into r from ops.audit_log where entity_type = 'public.profiles' and entity_id = '00000000-0000-0000-0000-0000000028b9'
   order by id desc limit 1;
  if r.actor_id is distinct from '00000000-0000-0000-0000-0000000028b8'::uuid then
    raise exception 'CRITICAL: a user''s write was recorded as actor % (want the caller)', r.actor_id;
  end if;
  if r.before ->> 'active' <> 'true' or r.after ->> 'active' <> 'false' then
    raise exception 'FAIL: the switch-off row is %, %', r.before, r.after;
  end if;
  raise notice 'PASS: a user''s write records auth.uid() as the actor, never app.actor_id';
end $$;
rollback to savepoint user_actor;

-- ---- 12. the change-log read ----
-- Two audited test tables with amounts: one in the clients area, one in finance.
create table test_helpers.ledger (id int primary key, total numeric, memo text);
insert into app_auth.audited_tables (entity_type, area, key_columns, value_columns, money_columns) values
  ('test_helpers.deals',  'clients', array['id'], array['id', 'contract_value'], array['contract_value']),
  ('test_helpers.ledger', 'finance', array['id'], array['id', 'total'],          array['total']);
create trigger deals_audit after insert or update or delete on test_helpers.deals
  for each row execute function app_auth.audit_row();
create trigger ledger_audit after insert or update or delete on test_helpers.ledger
  for each row execute function app_auth.audit_row();
update test_helpers.deals set contract_value = 125000 where id = 1;
insert into test_helpers.ledger values (1, 999, 'memo');
-- A Nmesis-style row: no area, so superadmin-only; its details may hold an amount.
insert into ops.audit_log (actor, action, target, details) values ('nmesis-admin', 'invoice.send', 'an invoice', '{"total": 500}');
-- A staff row and an access row.
update public.profiles set display_name = 'Switched off' where id = '00000000-0000-0000-0000-0000000028c0';
update app_auth.role_area_access set access = 'r' where role = 'tech' and area = 'system';
update app_auth.role_area_access set access = 'rw' where role = 'tech' and area = 'system';

set local role authenticated;
do $$
declare p record; n int; v_areas text[]; r record; v_money boolean; st text;
begin
  for p in select * from test_helpers.personas loop
    perform set_config('request.jwt.claims', p.claims, true);
    if p.role is null then
      st := test_helpers.state('select * from app_auth.read_audit_log()');
      if st <> '42501' then raise exception 'CRITICAL: % read the change log (state %)', p.who, coalesce(nullif(st, ''), 'ok'); end if;
      continue;
    end if;

    select array_agg(area) into v_areas from test_helpers.want_access where role = p.role and access in ('r', 'rw');
    v_money := p.role in ('superadmin', 'finance', 'advisor');

    -- Every row is in an area the reader can read; area-less rows only for a superadmin.
    select count(*) into n from app_auth.read_audit_log(null, 500) l
     where (l.area is null and p.role <> 'superadmin') or (l.area is not null and not l.area = any (v_areas));
    if n <> 0 then raise exception 'CRITICAL: % read % change-log row(s) outside its areas', p.who, n; end if;

    -- The positive side: what each one should see.
    select count(*) into n from app_auth.read_audit_log(null, 500) l where l.area is null;
    if (n > 0) is distinct from (p.role = 'superadmin') then raise exception 'CRITICAL: % sees % area-less row(s)', p.who, n; end if;
    select count(*) into n from app_auth.read_audit_log(null, 500) l where l.area = 'finance';
    if (n > 0) is distinct from ('finance' = any (v_areas)) then raise exception 'CRITICAL: % sees % finance row(s)', p.who, n; end if;
    select count(*) into n from app_auth.read_audit_log(null, 500) l where l.area = 'staff';
    if (n > 0) is distinct from ('staff' = any (v_areas)) then raise exception 'CRITICAL: % sees % staff row(s)', p.who, n; end if;
    select count(*) into n from app_auth.read_audit_log(null, 500) l where l.area = 'access';
    if (n > 0) is distinct from ('access' = any (v_areas)) then raise exception 'CRITICAL: % sees % access row(s)', p.who, n; end if;

    -- Amounts: kept with money, blanked (key kept, value null) without.
    for r in select * from app_auth.read_audit_log(null, 500) l where l.entity_type in ('test_helpers.deals', 'test_helpers.ledger') loop
      if v_money then
        if coalesce(r.after ->> 'contract_value', r.after ->> 'total') is null then
          raise exception 'FAIL: % (money) sees a blanked amount in row %', p.who, r.id;
        end if;
      else
        if coalesce(r.after ->> 'contract_value', r.after ->> 'total', r.before ->> 'contract_value', r.before ->> 'total') is not null then
          raise exception 'CRITICAL: % sees an amount in change-log row % (%)', p.who, r.id, r.after;
        end if;
        if not (r.after ? 'contract_value' or r.after ? 'total') then
          raise exception 'FAIL: % lost the amount''s key, not only its value, in row %', p.who, r.id;
        end if;
      end if;
    end loop;
    select count(*) into n from app_auth.read_audit_log(null, 500) l where l.details is not null and not v_money;
    if n <> 0 then raise exception 'CRITICAL: % sees details without money', p.who; end if;
  end loop;

  -- The two named in the brief.
  perform set_config('request.jwt.claims', test_helpers.claims('sales'), true);
  if exists (select 1 from app_auth.read_audit_log(null, 500) where area = 'finance') then
    raise exception 'CRITICAL: sales reads finance rows';
  end if;
  if not exists (select 1 from app_auth.read_audit_log(null, 500) where entity_type = 'test_helpers.deals' and after ? 'contract_value'
                                                                    and after ->> 'contract_value' is null) then
    raise exception 'FAIL: sales should see the clients row with its amount blanked';
  end if;
  perform set_config('request.jwt.claims', test_helpers.claims('hr'), true);
  if exists (select 1 from app_auth.read_audit_log(null, 500) where area is distinct from 'staff') then
    raise exception 'CRITICAL: HR reads rows outside the staff area';
  end if;
  if not exists (select 1 from app_auth.read_audit_log(null, 500) where area = 'staff') then
    raise exception 'FAIL: HR should read the staff rows';
  end if;

  -- Paging: newest first, p_before_id and the 500 cap.
  perform set_config('request.jwt.claims', test_helpers.claims('superadmin'), true);
  select count(*) into n from app_auth.read_audit_log(null, 100000);
  if n > 500 then raise exception 'FAIL: read_audit_log returned % rows (cap 500)', n; end if;
  select count(*) into n from app_auth.read_audit_log(null, 1);
  if n <> 1 then raise exception 'FAIL: p_limit 1 returned % rows', n; end if;
  if exists (select 1 from app_auth.read_audit_log((select max(id) from app_auth.read_audit_log(null, 1)), 500) l
              where l.id >= (select max(id) from app_auth.read_audit_log(null, 1))) then
    raise exception 'FAIL: p_before_id returned rows at or after it';
  end if;
  raise notice 'PASS: the change log filters by area, blanks amounts without money (sales: no finance rows, no amounts; HR: staff rows only), and area-less rows are superadmin-only';
end $$;
reset role;

rollback;
