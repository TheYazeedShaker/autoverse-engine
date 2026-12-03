-- 20261203120000_db2_staff_identity_and_audit.sql
-- DB-2 (A2): staff identity and audit. ADR 0032 (amended 2026-12-03), ADR 0031, and
-- docs/merge-map/decisions.md D7 (replaced by the owner's staff roles and access table,
-- 2026-12-03) and D9.
--
-- What this changes, in order:
--   0. a 1 s lock timeout, restored at the end (as in DB-1);
--   1. platform_role takes the ten roles; content_editor and support go (the migration refuses
--      if a profile still holds one);
--   2. accounts.staff_role_check allows the five new Nmesis role ids: no column and no row. The
--      table also gets the two triggers the owner asked for (sections 7 and 9: the profile sync
--      and the audit trigger);
--   3. profiles.active, and a profile is staff or brand, never both;
--   4. the role x area table, seeded from the owner's table, with a check that every role has an
--      answer for every area;
--   5. the helpers: staff_role(), staff_may(), can_read(), can_write(), can_see_money(), with
--      is_autoverse_staff() and can_manage_tenancy() rebuilt on them; role_matrix(); and
--      public.staff_role_for(), which requireStaff calls;
--   6. the profile guard: staff vs access, and a profile write under a user's JWT that reaches no
--      row raises instead of changing 0 rows in silence;
--   7. accounts.staff -> profiles by trigger, until A7b;
--   8. the Engine's lead, lead-routing, profile and money tables become area-aware for staff;
--   9. ops.audit_log: new columns, append-only, the generic audit trigger with its per-table
--      allow-lists, and the staff read function;
--  10. the DB-1 assert again, then the settings from section 0 are restored.
--
-- Nothing here grants table DML to anon or authenticated, touches a Studio object or studio_app,
-- or changes a DB-1 grant.

-- =================================================================================================
-- 0. Settings for this file. A lock not got within 1 s rolls the whole migration back.
-- =================================================================================================
select pg_catalog.set_config('db2.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);

-- =================================================================================================
-- 1. The ten roles. A new type, not ALTER TYPE ... ADD VALUE: a value added that way can't be
--    used in the same transaction, and the old values have to go. Refuses if a profile still holds
--    content_editor or support (neither is used by any code or row; the owner's table drops them).
-- =================================================================================================
do $$
begin
  if exists (select 1 from public.profiles where platform_role::text in ('content_editor', 'support')) then
    raise exception 'DB-2: a profile still holds content_editor or support. Give it one of the ten roles first';
  end if;
end $$;

alter type public.platform_role rename to platform_role_before_db2;
create type public.platform_role as enum (
  'superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only'
);
alter table public.profiles
  alter column platform_role type public.platform_role using platform_role::text::public.platform_role;
drop type public.platform_role_before_db2;

-- =================================================================================================
-- 2. accounts.staff takes the new role ids, so the Nmesis admin can assign them now (owner,
--    2026-12-03). The Nmesis ids map to the Engine's roles in app_auth.staff_roles (section 4).
-- =================================================================================================
alter table accounts.staff
  drop constraint staff_role_check,
  add constraint staff_role_check check ((role = any (array['owner'::text, 'ops'::text, 'sales'::text,
    'finance'::text, 'viewer'::text, 'artist'::text, 'tech'::text, 'advisor'::text, 'marketing'::text,
    'hr'::text])));

-- =================================================================================================
-- 3. Switching someone off (ADR 0032 item 3), and staff or brand, never both (item 4).
-- =================================================================================================
alter table public.profiles add column active boolean not null default true;
alter table public.profiles add constraint profiles_staff_or_brand
  check (platform_role is null or (brand_id is null and brand_role is null));

-- =================================================================================================
-- 4. The role x area table (ADR 0032 decision 10, as amended). Three small tables in app_auth,
--    which PostgREST does not expose. No grants and RLS on with no policy: they are read only
--    through the SECURITY DEFINER helpers and role_matrix() below.
-- =================================================================================================
create table app_auth.staff_areas (
  area          text primary key check (area ~ '^[a-z]+$'),
  label         text not null,
  current_pages text not null,
  new_pages     text not null,
  sort          smallint not null unique
);

create table app_auth.staff_roles (
  role        public.platform_role primary key,
  nmesis_role text not null unique,
  label       text not null,
  description text not null,
  sort        smallint not null unique
);

create table app_auth.role_area_access (
  role   public.platform_role not null references app_auth.staff_roles (role),
  area   text not null references app_auth.staff_areas (area),
  access text not null check (access in ('rw', 'r', 'none')),
  primary key (role, area)
);

alter table app_auth.staff_areas      enable row level security;
alter table app_auth.staff_roles      enable row level security;
alter table app_auth.role_area_access enable row level security;
revoke all on app_auth.staff_areas, app_auth.staff_roles, app_auth.role_area_access
  from public, anon, authenticated, service_role;

insert into app_auth.staff_areas (area, label, current_pages, new_pages, sort) values
  ('overview',     'Overview',         'Overview',                                                    'Overview',                                1),
  ('catalogue',    'Catalogue',        'Configuration, Models (uploads, frames, assets, catalogue)', 'Catalog I/II, Media',                     2),
  ('brochures',    'Brochures',        'Brochures',                                                   'Brochure admin',                          3),
  ('distribution', 'Where it''s shown', 'Where it''s shown, Blocked sites',                          'Brands: Where it''s shown, Blocked sites', 4),
  ('protection',   'Protection',       'Protection',                                                  'Frame keys',                              5),
  ('leads',        'Leads',            'Test-drive requests',                                         'Leads',                                   6),
  ('analytics',    'Analytics',        'Overview''s insight cards and analytics',                    'Analytics',                               7),
  ('clients',      'Clients',          'Clients (incl. people, Studio, contract details)',            'Brands',                                  8),
  ('plans',        'Plans',            'Plans (what each plan includes)',                             'Plans',                                   9),
  ('prices',       'Prices',           'Price book, plan prices, a client''s exceptions, credits sold', 'Price book',                           10),
  ('finance',      'Finance',          'Finance (revenue, invoices, costs, margin)',                  'Finance I/II',                           11),
  ('changes',      'Changes',          'Changes',                                                     'Audit trail',                            12),
  ('system',       'System',           'Settings, alerts, monitoring',                                'System, Monitoring, Tech stats',         13),
  ('staff',        'Staff',            'Staff list (people records, switch someone off)',             'Users',                                  14),
  ('access',       'Access',           'Who gets which role; invites',                                'Users: roles, invites',                  15);

insert into app_auth.staff_roles (role, nmesis_role, label, description, sort) values
  ('superadmin', 'owner',     'Owner',      'Owners (keep to 1-2 people)',                       1),
  ('ops',        'ops',       'Operations', 'Operations',                                        2),
  ('sales',      'sales',     'Sales',      'Sales',                                             3),
  ('finance',    'finance',   'Finance',    'Finance',                                           4),
  ('artist',     'artist',    'Artist',     'Modelers and animators (cars and configurators)',  5),
  ('tech',       'tech',      'Tech',       'Developers',                                        6),
  ('advisor',    'advisor',   'Advisor',    'Business advisors',                                 7),
  ('marketing',  'marketing', 'Marketing',  'Marketing',                                         8),
  ('hr',         'hr',        'HR',         'HR',                                                9),
  ('read_only',  'viewer',    'Viewer',     'Read-only',                                        10);

-- The owner's table, row for row. Columns: owner, ops, sales, finance, artist, tech, advisor,
-- marketing, hr, viewer. 'rw' read and change, 'r' read only, '-' no access.
insert into app_auth.role_area_access (role, area, access)
select r.role, m.area, case m.cells[r.n::int] when '-' then 'none' else m.cells[r.n::int] end
  from (values
    ('overview',     array['rw', 'r',  'r',  'r',  'r',  'r',  'r',  'r',  'r',  'r' ]),
    ('catalogue',    array['rw', 'rw', 'r',  '-',  'rw', 'rw', 'r',  'r',  '-',  'r' ]),
    ('brochures',    array['rw', 'rw', 'r',  '-',  'r',  'r',  'r',  'rw', '-',  'r' ]),
    ('distribution', array['rw', 'rw', 'r',  '-',  '-',  'rw', '-',  'r',  '-',  'r' ]),
    ('protection',   array['rw', 'r',  '-',  '-',  '-',  'rw', '-',  '-',  '-',  '-' ]),
    ('leads',        array['rw', 'rw', 'r',  '-',  '-',  '-',  '-',  'r',  '-',  '-' ]),
    ('analytics',    array['rw', 'r',  'r',  'r',  '-',  'r',  'r',  'r',  '-',  'r' ]),
    ('clients',      array['rw', 'rw', 'rw', 'r',  '-',  '-',  'r',  'r',  '-',  'r' ]),
    ('plans',        array['rw', 'r',  'r',  'r',  '-',  '-',  'r',  'r',  '-',  'r' ]),
    ('prices',       array['rw', '-',  '-',  'rw', '-',  '-',  'r',  '-',  '-',  '-' ]),
    ('finance',      array['rw', '-',  '-',  'rw', '-',  '-',  'r',  '-',  '-',  '-' ]),
    ('changes',      array['r',  'r',  'r',  'r',  'r',  'r',  'r',  'r',  'r',  'r' ]),
    ('system',       array['rw', 'rw', '-',  '-',  '-',  'rw', '-',  '-',  '-',  '-' ]),
    ('staff',        array['rw', '-',  '-',  '-',  '-',  '-',  '-',  '-',  'rw', '-' ]),
    ('access',       array['rw', '-',  '-',  '-',  '-',  '-',  '-',  '-',  '-',  '-' ])
  ) m(area, cells)
  cross join unnest(array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor',
                          'marketing', 'hr', 'read_only']::public.platform_role[]) with ordinality r(role, n);

-- No missing cell can mean "no" by accident: at commit, every role needs a row in staff_roles and
-- an answer for every area. Deferred, so an area and its ten answers can be added together.
create or replace function app_auth.check_role_area_complete()
returns trigger language plpgsql security definer set search_path = '' as $fn$
declare missing text;
begin
  select string_agg(e::text, ', ') into missing
    from unnest(pg_catalog.enum_range(null::public.platform_role)) e
   where not exists (select 1 from app_auth.staff_roles r where r.role = e);
  if missing is not null then
    raise exception 'every platform role needs a row in app_auth.staff_roles; missing: %', missing;
  end if;
  select string_agg(r.role::text || ' x ' || a.area, ', ' order by r.sort, a.sort) into missing
    from app_auth.staff_roles r cross join app_auth.staff_areas a
   where not exists (select 1 from app_auth.role_area_access x where x.role = r.role and x.area = a.area);
  if missing is not null then
    raise exception 'every role needs an answer for every area; missing: %', missing;
  end if;
  return null;
end $fn$;
revoke execute on function app_auth.check_role_area_complete() from public, anon, authenticated;

create constraint trigger role_area_access_complete
  after insert or update or delete on app_auth.role_area_access
  deferrable initially deferred for each row execute function app_auth.check_role_area_complete();
create constraint trigger staff_areas_complete
  after insert or update or delete on app_auth.staff_areas
  deferrable initially deferred for each row execute function app_auth.check_role_area_complete();
create constraint trigger staff_roles_complete
  after insert or update or delete on app_auth.staff_roles
  deferrable initially deferred for each row execute function app_auth.check_role_area_complete();

-- =================================================================================================
-- 5. The helpers. Staff means: a verified token at aal2, an active profile, a staff role. Every
--    staff helper goes through staff_role(). Each returns false, never null; a missing aal is
--    never aal2; an unknown area or access is false.
-- =================================================================================================

-- The caller's role when the caller is an active staff member at aal2, else null.
create or replace function app_auth.staff_role()
returns public.platform_role language sql stable security definer set search_path = '' as $fn$
  select p.platform_role
    from public.profiles p
   where p.id = auth.uid()
     and p.active
     and p.platform_role is not null
     and (auth.jwt() ->> 'aal') = 'aal2'
$fn$;

-- May the caller read ('r') or change ('w') this area?
create or replace function app_auth.staff_may(p_area text, p_access text)
returns boolean language sql stable security definer set search_path = '' as $fn$
  select coalesce((
    select case p_access
             when 'r' then x.access in ('r', 'rw')
             when 'w' then x.access = 'rw'
           end
      from app_auth.role_area_access x
     where x.role = app_auth.staff_role() and x.area = p_area
  ), false)
$fn$;

create or replace function app_auth.can_read(p_area text)
returns boolean language sql stable security definer set search_path = '' as $fn$
  select app_auth.staff_may(p_area, 'r')
$fn$;

create or replace function app_auth.can_write(p_area text)
returns boolean language sql stable security definer set search_path = '' as $fn$
  select app_auth.staff_may(p_area, 'w')
$fn$;

-- The money rule (owner, 2026-12-03): an amount is shown and sent only to someone who can read
-- finance or prices. Every RPC or view that returns an amount calls this and returns null
-- otherwise; the change log blanks amounts with it too.
create or replace function app_auth.can_see_money()
returns boolean language sql stable security definer set search_path = '' as $fn$
  select app_auth.staff_may('finance', 'r') or app_auth.staff_may('prices', 'r')
$fn$;

-- Rebuilt on staff_role(): aal2, active, a staff role.
create or replace function app_auth.is_autoverse_staff()
returns boolean language sql stable security definer set search_path = '' as $fn$
  select app_auth.staff_role() is not null
$fn$;

-- Kept for the policies and tests that name it: may the caller change brands (the clients area)?
-- New code names its area with can_write(area) instead.
create or replace function app_auth.can_manage_tenancy()
returns boolean language sql stable security definer set search_path = '' as $fn$
  select app_auth.staff_may('clients', 'w')
$fn$;

-- What each role can see, for the admin (owner, 2026-12-03): every role x area cell with the
-- plain-word labels. Read-only; any active staff member at aal2.
create or replace function app_auth.role_matrix()
returns table (role text, nmesis_role text, role_label text, role_description text,
               area text, area_label text, current_pages text, new_pages text, access text)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  if app_auth.is_autoverse_staff() is not true then
    raise exception 'not allowed: only an active staff member at aal2 can read the role matrix'
      using errcode = '42501';
  end if;
  return query
    select r.role::text, r.nmesis_role, r.label, r.description,
           a.area, a.label, a.current_pages, a.new_pages, x.access
      from app_auth.role_area_access x
      join app_auth.staff_roles r on r.role = x.role
      join app_auth.staff_areas a on a.area = x.area
     order by r.sort, a.sort;
end $fn$;
revoke execute on function app_auth.role_matrix() from public, anon;
grant  execute on function app_auth.role_matrix() to authenticated;

-- requireStaff's question (services/shared/staff.ts), asked as the user: the caller's role if
-- they may read ('r') or change ('w') the area, else null. It answers only about the caller.
-- SECURITY INVOKER: the helpers it calls are the ones that look past RLS.
create or replace function public.staff_role_for(p_area text, p_access text)
returns text language sql stable set search_path = '' as $fn$
  select case when app_auth.staff_may(p_area, p_access) then app_auth.staff_role()::text end
$fn$;
revoke execute on function public.staff_role_for(text, text) from public, anon;
grant  execute on function public.staff_role_for(text, text) to authenticated;

-- =================================================================================================
-- 6. The profile guard: staff vs access (owner, 2026-12-03, rule 4). Under the user's JWT:
--    - granting any role (platform_role, brand_id, brand_role), or creating a profile for someone
--      else, needs the access area (only a superadmin), and only a superadmin grants, revokes or
--      touches superadmin;
--    - switching someone on or off, and the rest of their record, needs the staff area for staff
--      and bare profiles (HR or a superadmin) and the clients area for brand users;
--    - nobody changes their own role or switches themself off; anyone may edit the rest of their
--      own record;
--    - a superadmin's row is off-limits to everyone but a superadmin;
--    - a delete needs the access area, never on yourself.
--    Below aal2, or switched off, the caller holds no staff role (staff_role() is null).
--    The server (the service role, migrations) passes, as before: that is the accounts.staff
--    trigger's path in section 7.
-- =================================================================================================
create or replace function app_auth.guard_profile_privileges()
returns trigger language plpgsql security definer set search_path = '' as $fn$
declare
  trust       text := app_auth.request_trust(session_user::text, current_setting('role', true));
  caller      uuid := auth.uid();
  caller_role public.platform_role := app_auth.staff_role();
  person_area text;
  role_cols   constant text[] := array['platform_role', 'brand_id', 'brand_role'];
begin
  if trust = 'server' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if trust = 'signup' then
    if tg_op = 'INSERT' and new.brand_id is null and new.brand_role is null
       and new.platform_role is null then
      return new;
    end if;
    raise exception 'not allowed: sign-up may only create a bare profile (no tenant, no roles)';
  end if;

  -- trust = 'user'
  if caller is null then
    raise exception 'not allowed: anonymous callers cannot write profiles';
  end if;

  -- Every row let through below is recorded for section 6b's statement check. INSERT too: an
  -- INSERT ... ON CONFLICT DO UPDATE (or a MERGE) also runs the UPDATE statement triggers.
  if tg_op = 'INSERT' then
    if new.id = caller then
      -- Your own bare profile only: no tenant, no roles.
      if new.brand_id is not null or new.brand_role is not null or new.platform_role is not null then
        raise exception 'not allowed to set brand_id / brand_role / platform_role';
      end if;
      perform pg_catalog.set_config('app_auth.profile_write', 'row passed', true);
      return new;
    end if;
    -- Someone else's profile is an invite or a grant: the access area.
    if not app_auth.staff_may('access', 'w') then
      if new.brand_id is not null or new.brand_role is not null or new.platform_role is not null then
        raise exception 'not allowed: only a superadmin can grant a role';
      end if;
      raise exception 'not allowed to create a profile for someone else';
    end if;
    if new.platform_role = 'superadmin' and caller_role is distinct from 'superadmin' then
      raise exception 'not allowed: only a superadmin can grant superadmin';
    end if;
    perform pg_catalog.set_config('app_auth.profile_write', 'row passed', true);
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.id = caller then
      raise exception 'not allowed to delete your own profile';
    end if;
    if old.platform_role = 'superadmin' and caller_role is distinct from 'superadmin' then
      raise exception 'not allowed: only a superadmin can remove a superadmin';
    end if;
    if not app_auth.staff_may('access', 'w') then
      raise exception 'not allowed to delete this profile: only a superadmin can remove someone';
    end if;
    perform pg_catalog.set_config('app_auth.profile_write', 'row passed', true);
    return old;
  end if;

  -- UPDATE
  if new.id is distinct from old.id then
    raise exception 'not allowed to change a profile id';
  end if;

  if old.platform_role = 'superadmin' and caller_role is distinct from 'superadmin' then
    raise exception 'not allowed: only a superadmin can modify a superadmin profile';
  end if;

  if new.platform_role is distinct from old.platform_role
     or new.brand_id   is distinct from old.brand_id
     or new.brand_role is distinct from old.brand_role then
    if old.id = caller then
      raise exception 'not allowed to change your own brand_id / brand_role / platform_role';
    end if;
    if not app_auth.staff_may('access', 'w') then
      raise exception 'not allowed: only a superadmin can grant or change a role';
    end if;
    if caller_role is distinct from 'superadmin'
       and (old.platform_role = 'superadmin' or new.platform_role = 'superadmin') then
      raise exception 'not allowed: only a superadmin can grant, revoke or modify superadmin';
    end if;
  end if;

  person_area := case when old.brand_id is not null or old.brand_role is not null then 'clients' else 'staff' end;

  if new.active is distinct from old.active then
    if old.id = caller then
      raise exception 'not allowed to switch yourself on or off';
    end if;
    if not app_auth.staff_may(person_area, 'w') then
      raise exception 'not allowed to switch this person on or off';
    end if;
  end if;

  if old.id is distinct from caller
     and (pg_catalog.to_jsonb(new) - role_cols - 'active') is distinct from (pg_catalog.to_jsonb(old) - role_cols - 'active')
     and not app_auth.staff_may(person_area, 'w') then
    raise exception 'not allowed to edit this person''s record';
  end if;

  perform pg_catalog.set_config('app_auth.profile_write', 'row passed', true);
  return new;
end
$fn$;
revoke execute on function app_auth.guard_profile_privileges() from public, anon, authenticated;

-- =================================================================================================
-- 6b. A refused write raises; it never changes 0 rows in silence. RLS hides from a caller every
--     profile they can't read (ops, say, can't read the staff area), and an UPDATE or DELETE that
--     matches only hidden rows changes 0 rows without an error: the row guard above never sees
--     them. Any row a caller can't read is one they may not write, so:
--     - a statement trigger before each profile UPDATE or DELETE marks it 'checking' when it runs
--       under a user's JWT at the top level (a query, or the body of an RPC), and 'not checked'
--       for the server, for sign-up, and for a statement run by another trigger, such as the
--       SET NULL action of profiles.brand_id when a brand is deleted (RLS does not apply there,
--       so the row guard sees every row);
--     - the row guard marks 'row passed' for each row it lets through;
--     - after the statement, a role write (one that names platform_role, brand_id or
--       brand_role) raises unless the caller has the access area, so a refused role change
--       raises even when the statement also reached a row it could change;
--     - after the statement, an UPDATE or DELETE that let no row through raises.
--     A row the guard does see raises its own, more precise message first. Where RLS hides the
--     rows, the message is the same whether the target is hidden or doesn't exist, so it tells
--     nobody that a hidden profile exists. The mark is a transaction-local setting: this reports
--     refusals, while RLS and the row guard stay what protects the rows. Not caught: a record
--     edit or switch-off that reaches both a row it may change and a hidden one (the hidden one is
--     skipped); a query that writes profiles from two places at once (a writable CTE), which
--     shares one mark; and, by the 0-row check, a write run by another trigger (the role check
--     skips one only until the guard lets one of its rows through).
-- =================================================================================================
create or replace function app_auth.profile_write_begin()
returns trigger language plpgsql security definer set search_path = '' as $fn$
begin
  perform pg_catalog.set_config('app_auth.profile_write',
    case when pg_catalog.pg_trigger_depth() = 1
          and app_auth.request_trust(session_user::text, pg_catalog.current_setting('role', true)) = 'user'
         then 'checking' else 'not checked' end,
    true);
  return null;
end $fn$;
revoke execute on function app_auth.profile_write_begin() from public, anon, authenticated;

-- Only a superadmin writes a role column at all. Named to fire before profiles_write_end.
create or replace function app_auth.profile_role_write_check()
returns trigger language plpgsql security definer set search_path = '' as $fn$
begin
  if pg_catalog.current_setting('app_auth.profile_write', true) in ('checking', 'row passed')
     and not app_auth.staff_may('access', 'w') then
    raise exception 'not allowed: only a superadmin can grant or change a role';
  end if;
  return null;
end $fn$;
revoke execute on function app_auth.profile_role_write_check() from public, anon, authenticated;

create or replace function app_auth.profile_write_end()
returns trigger language plpgsql security definer set search_path = '' as $fn$
begin
  if pg_catalog.current_setting('app_auth.profile_write', true) = 'checking' then
    if tg_op = 'DELETE' then
      raise exception 'not allowed to delete this profile: the delete reached no profile you may remove';
    end if;
    raise exception 'not allowed: the change reached no profile you may change';
  end if;
  return null;
end $fn$;
revoke execute on function app_auth.profile_write_end() from public, anon, authenticated;

create trigger profiles_write_begin before update or delete on public.profiles
  for each statement execute function app_auth.profile_write_begin();
create trigger profiles_role_write_check after update of platform_role, brand_id, brand_role on public.profiles
  for each statement execute function app_auth.profile_role_write_check();
create trigger profiles_write_end after update or delete on public.profiles
  for each statement execute function app_auth.profile_write_end();

-- =================================================================================================
-- 7. accounts.staff stays the one source of staff status until A7b (ADR 0032 item 6).
--    - A new staff row (or one whose user has no profile yet) gives the profile with the same auth
--      id the mapped role and the same active value. An unknown role id gives no staff role and an
--      inactive profile.
--    - Any other update copies over only what changed: a role change sets the role, an on/off
--      change sets active. So an edit of a name or a note never undoes a switch-off or a role
--      change made on the profile.
--    - A deleted staff row, or a moved user_id, switches the old profile off and takes its role.
--    - Owner (superadmin) is granted, restored, moved or taken away only by an owner, so never
--      through the service role: that key is the Nmesis admin's and every edge function's, and the
--      database cannot tell who is behind it (owner, 2026-12-03, rule 4). An owner does it in the
--      SQL editor. Switching an owner off, or deleting their staff row, stays open to it: that only
--      removes power.
--    A privilege path: it maps only through app_auth.staff_roles, it lives in app_auth, and EXECUTE
--    is revoked. Its writes arrive with the writer's trust (the service role or postgres), which
--    the guard lets through.
-- =================================================================================================
create or replace function app_auth.sync_staff_profile()
returns trigger language plpgsql security definer set search_path = '' as $fn$
declare
  v_by_service boolean := coalesce(pg_catalog.current_setting('role', true), '') = 'service_role';
  v_old_role   public.platform_role;
  v_role       public.platform_role;
  v_moved      boolean := false;
  v_on         boolean;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    select r.role into v_old_role from app_auth.staff_roles r where r.nmesis_role = old.role;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    select r.role into v_role from app_auth.staff_roles r where r.nmesis_role = new.role;
  end if;
  if tg_op = 'UPDATE' then
    v_moved := new.user_id is distinct from old.user_id;
  end if;

  if v_by_service then
    if tg_op = 'INSERT' and v_role = 'superadmin' then
      raise exception 'not allowed: owner is granted only by an owner in the SQL editor, not through the service role';
    end if;
    if tg_op = 'UPDATE' and (v_role = 'superadmin' or v_old_role = 'superadmin')
       and (v_moved or v_role is distinct from v_old_role
            or (coalesce(new.active, false) and not coalesce(old.active, false))) then
      raise exception 'not allowed: owner is granted, restored, moved or removed only by an owner in the SQL editor, not through the service role';
    end if;
  end if;

  -- When the auth user itself is being deleted, the profile goes with it (both cascade), so there
  -- is nothing to switch off.
  if (tg_op = 'DELETE' or v_moved)
     and exists (select 1 from auth.users u where u.id = old.user_id) then
    update public.profiles set active = false, platform_role = null
     where id = old.user_id and brand_id is null and brand_role is null
       and (active or platform_role is not null);
  end if;
  if tg_op = 'DELETE' then
    return null;
  end if;

  if tg_op = 'INSERT' or v_moved
     or not exists (select 1 from public.profiles p where p.id = new.user_id) then
    insert into public.profiles as p (id, platform_role, active)
    values (new.user_id, v_role, coalesce(new.active, false) and v_role is not null)
    on conflict (id) do update
       set platform_role = excluded.platform_role,
           active        = excluded.active
     where p.platform_role is distinct from excluded.platform_role
        or p.active        is distinct from excluded.active;
    return null;
  end if;

  -- The same user, an existing profile: only what changed.
  if v_role is distinct from v_old_role then
    update public.profiles
       set platform_role = v_role,
           active        = active and v_role is not null
     where id = new.user_id and brand_id is null and brand_role is null
       and (platform_role is distinct from v_role or (v_role is null and active));
  end if;
  if new.active is distinct from old.active then
    v_on := coalesce(new.active, false);
    update public.profiles
       set active = v_on and platform_role is not null
     where id = new.user_id and brand_id is null and brand_role is null
       and active is distinct from (v_on and platform_role is not null);
  end if;
  return null;
end
$fn$;
revoke execute on function app_auth.sync_staff_profile() from public, anon, authenticated;

create trigger staff_sync_profile
  after insert or update or delete on accounts.staff
  for each row execute function app_auth.sync_staff_profile();

-- =================================================================================================
-- 8. Reads of personal data and money are area-aware (ADR 0032 decision 10). With ten roles,
--    is_autoverse_staff() would open these to every one of them.
--    - Lead rows hold phone and email unmasked. Sales and marketing read leads masked (owner,
--      2026-12-03, rule 3), through the read path A8/A9 adds; the raw rows stay with the roles
--      that change leads.
--    - The Engine's invoices and subscriptions: the finance area.
--    - Lead routing (brand_market_private: addresses and webhook URLs) goes with the raw lead rows.
--    - Profiles: your own row; staff and bare profiles for the staff area; brand users' profiles
--      for the clients area. Both were open to every staff role, and both already had SELECT.
-- =================================================================================================
drop policy if exists leads_staff_read on public.leads;
create policy leads_staff_read on public.leads
  for select using ((select app_auth.can_write('leads')));
drop policy if exists lead_activities_staff_read on public.lead_activities;
create policy lead_activities_staff_read on public.lead_activities
  for select using ((select app_auth.can_write('leads')));
drop policy if exists lead_dlq_staff_read on public.lead_dlq;
create policy lead_dlq_staff_read on public.lead_dlq
  for select using ((select app_auth.can_write('leads')));
drop policy if exists invoices_staff_read on public.invoices;
create policy invoices_staff_read on public.invoices
  for select using ((select app_auth.can_read('finance')));
drop policy if exists subscriptions_staff_read on public.subscriptions;
create policy subscriptions_staff_read on public.subscriptions
  for select using ((select app_auth.can_read('finance')));
drop policy if exists brand_market_private_staff_read on public.brand_market_private;
create policy brand_market_private_staff_read on public.brand_market_private
  for select using ((select app_auth.can_write('leads')));
drop policy if exists profiles_self_read on public.profiles;
create policy profiles_self_read on public.profiles
  for select using (
    id = (select auth.uid())
    or (brand_id is null and brand_role is null and (select app_auth.can_read('staff')))
    or ((brand_id is not null or brand_role is not null) and (select app_auth.can_read('clients'))));

-- =================================================================================================
-- 9. ops.audit_log, the one audit table (ADR 0031, D9).
-- =================================================================================================

-- 9a. The new columns, all nullable: the Nmesis history is untouched and its inserts keep working.
alter table ops.audit_log
  add column actor_id    uuid,
  add column entity_type text,
  add column entity_id   text,
  add column before      jsonb,
  add column after       jsonb,
  add column trace_id    text,
  add column area        text references app_auth.staff_areas (area),
  add constraint audit_log_trace_id_format check (trace_id is null or trace_id ~ '^[A-Za-z0-9-]{8,64}$');

-- 9b. Append-only, for every role, the service role and the owner included.
create or replace function app_auth.audit_log_append_only()
returns trigger language plpgsql set search_path = '' as $fn$
begin
  raise exception 'ops.audit_log is append-only: % is refused', lower(tg_op);
end $fn$;
revoke execute on function app_auth.audit_log_append_only() from public, anon, authenticated;

create trigger audit_log_append_only
  before update or delete on ops.audit_log
  for each row execute function app_auth.audit_log_append_only();
create trigger audit_log_no_truncate
  before truncate on ops.audit_log
  for each statement execute function app_auth.audit_log_append_only();

-- 9b'. Who did it can't be forged (ADR 0031 decision 4). Only app_auth.audit_row(), which runs as
--      the database owner, fills the new columns. Any other insert (the Nmesis admin's, through the
--      service role) keeps its own at, actor, action, target and details as before; its new
--      columns are cleared, so it lands as a row with no area: superadmin-only on read.
create or replace function app_auth.audit_log_insert_from_owner_only()
returns trigger language plpgsql set search_path = '' as $fn$
begin
  if current_user not in ('postgres', 'supabase_admin') then
    new.actor_id    := null;
    new.entity_type := null;
    new.entity_id   := null;
    new.before      := null;
    new.after       := null;
    new.trace_id    := null;
    new.area        := null;
  end if;
  return new;
end $fn$;
revoke execute on function app_auth.audit_log_insert_from_owner_only() from public, anon, authenticated;

create trigger audit_log_insert_from_owner_only
  before insert on ops.audit_log
  for each row execute function app_auth.audit_log_insert_from_owner_only();

-- 9c. What each audited table may record (ADR 0031 decision 5). Columns in value_columns are
--     recorded by value; any other column that changed is recorded by name only, under
--     "_changed". money_columns are amounts, recorded by value and blanked on read for anyone who
--     can't see money. Personal data (names, emails, phones) and secrets are never by value: the
--     SQL test fails if a column named like one is in value_columns.
create table app_auth.audited_tables (
  entity_type   text primary key check (entity_type ~ '^[a-z_]+\.[a-z_]+$'),
  area          text not null references app_auth.staff_areas (area),
  key_columns   text[] not null check (pg_catalog.cardinality(key_columns) > 0),
  value_columns text[] not null,
  money_columns text[] not null default '{}' check (money_columns <@ value_columns)
);
alter table app_auth.audited_tables enable row level security;
revoke all on app_auth.audited_tables from public, anon, authenticated, service_role;

insert into app_auth.audited_tables (entity_type, area, key_columns, value_columns) values
  ('public.profiles',           'staff',  array['id'],
     array['id', 'brand_id', 'platform_role', 'brand_role', 'active', 'created_at']),
  ('accounts.staff',            'staff',  array['user_id'],
     array['user_id', 'role', 'active', 'created_at', 'updated_at']),
  ('app_auth.role_area_access', 'access', array['role', 'area'],
     array['role', 'area', 'access']);

-- 9d. The generic audit trigger. The actor is auth.uid(); app.actor_id is honoured only for the
--     server (jobs, migrations), set transaction-local; never from a header or an argument. The
--     trace id (app.trace_id, set by an RPC) is kept only if it matches ADR 0013's pattern. A
--     table without an entry in audited_tables can't be audited: the write fails.
create or replace function app_auth.audit_row()
returns trigger language plpgsql security definer set search_path = '' as $fn$
declare
  v_entity  text := tg_table_schema || '.' || tg_table_name;
  v_cfg     app_auth.audited_tables%rowtype;
  v_old     jsonb;
  v_new     jsonb;
  v_before  jsonb;
  v_after   jsonb;
  v_changed text[];
  v_key     text;
  v_trust   text := app_auth.request_trust(session_user::text, current_setting('role', true));
  v_actor   uuid := auth.uid();
  v_setting text;
  v_trace   text := nullif(current_setting('app.trace_id', true), '');
begin
  select * into v_cfg from app_auth.audited_tables where entity_type = v_entity;
  if not found then
    raise exception 'audit: % has no entry in app_auth.audited_tables', v_entity;
  end if;

  if tg_op <> 'INSERT' then v_old := pg_catalog.to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_new := pg_catalog.to_jsonb(new); end if;
  if tg_op = 'UPDATE' and v_old = v_new then
    return null;  -- nothing changed, nothing to record
  end if;

  if v_old is not null then
    select pg_catalog.jsonb_object_agg(c, v_old -> c) into v_before
      from unnest(v_cfg.value_columns) c where v_old ? c;
  end if;
  if v_new is not null then
    select pg_catalog.jsonb_object_agg(c, v_new -> c) into v_after
      from unnest(v_cfg.value_columns) c where v_new ? c;
  end if;

  select array_agg(k order by k) into v_changed
    from pg_catalog.jsonb_object_keys(coalesce(v_new, v_old)) k
   where not (k = any (v_cfg.value_columns))
     and coalesce(v_old -> k, 'null'::jsonb) is distinct from coalesce(v_new -> k, 'null'::jsonb);
  if v_changed is not null then
    if tg_op = 'DELETE' then
      v_before := coalesce(v_before, '{}'::jsonb) || pg_catalog.jsonb_build_object('_changed', v_changed);
    else
      v_after := coalesce(v_after, '{}'::jsonb) || pg_catalog.jsonb_build_object('_changed', v_changed);
    end if;
  end if;

  select string_agg(coalesce(coalesce(v_new, v_old) ->> c, ''), ':' order by o) into v_key
    from unnest(v_cfg.key_columns) with ordinality u(c, o);

  if v_actor is null and v_trust = 'server' then
    v_setting := current_setting('app.actor_id', true);
    if v_setting ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      v_actor := v_setting::uuid;
    end if;
  end if;

  if v_trace is not null and v_trace !~ '^[A-Za-z0-9-]{8,64}$' then
    v_trace := null;
  end if;

  insert into ops.audit_log
    (actor, action, target, actor_id, entity_type, entity_id, before, after, trace_id, area)
  values
    (coalesce(v_actor::text, v_trust), lower(tg_op), v_key, v_actor, v_entity, v_key,
     v_before, v_after, v_trace, v_cfg.area);
  return null;
end
$fn$;
revoke execute on function app_auth.audit_row() from public, anon, authenticated;

-- Attached after the seed above, so the seed itself is not in the log (the migration is).
create trigger profiles_audit
  after insert or update or delete on public.profiles
  for each row execute function app_auth.audit_row();
create trigger staff_audit
  after insert or update or delete on accounts.staff
  for each row execute function app_auth.audit_row();
create trigger role_area_access_audit
  after insert or update or delete on app_auth.role_area_access
  for each row execute function app_auth.audit_row();

-- 9e. Staff read the change log through this function, not the table (the table policy from DB-1
--     stays inert: authenticated holds no SELECT on ops.audit_log, and must never be granted it).
--     A reader sees only the rows whose area they can read (rows with no area, the Nmesis history
--     among them, are superadmin-only), and amounts in before / after are blanked unless
--     can_see_money(). details, the Nmesis rows' free-form payload, is shown only with money.
create or replace function app_auth.blank_money(p_value jsonb, p_money text[])
returns jsonb language sql immutable set search_path = '' as $fn$
  select case
    when p_value is null or pg_catalog.jsonb_typeof(p_value) <> 'object' then p_value
    else (select coalesce(pg_catalog.jsonb_object_agg(e.key,
                            case when e.key = any (p_money) then 'null'::jsonb else e.value end), '{}'::jsonb)
            from pg_catalog.jsonb_each(p_value) e)
  end
$fn$;

create or replace function app_auth.read_audit_log(p_before_id bigint default null, p_limit integer default 100)
returns table (id bigint, at timestamptz, actor text, actor_id uuid, action text, target text,
               details jsonb, area text, entity_type text, entity_id text, before jsonb,
               after jsonb, trace_id text)
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_role  public.platform_role := app_auth.staff_role();
  v_money boolean := app_auth.can_see_money();
  v_areas text[];
begin
  if v_role is null or app_auth.staff_may('changes', 'r') is not true then
    raise exception 'not allowed: the change log needs an active staff member at aal2 who can read changes'
      using errcode = '42501';
  end if;
  select coalesce(array_agg(x.area), '{}') into v_areas
    from app_auth.role_area_access x
   where x.role = v_role and x.access in ('r', 'rw');

  return query
    select l.id, l.at, l.actor, l.actor_id, l.action, l.target,
           case when v_money then l.details end,
           l.area, l.entity_type, l.entity_id,
           case when v_money then l.before
                when c.entity_type is null then null
                else app_auth.blank_money(l.before, c.money_columns) end,
           case when v_money then l.after
                when c.entity_type is null then null
                else app_auth.blank_money(l.after, c.money_columns) end,
           l.trace_id
      from ops.audit_log l
      left join app_auth.audited_tables c on c.entity_type = l.entity_type
     where case when l.area is null then v_role = 'superadmin' else l.area = any (v_areas) end
       and (p_before_id is null or l.id < p_before_id)
     order by l.id desc
     limit least(greatest(coalesce(p_limit, 100), 1), 500);
end
$fn$;
revoke execute on function app_auth.read_audit_log(bigint, integer) from public, anon;
grant  execute on function app_auth.read_audit_log(bigint, integer) to authenticated;

-- =================================================================================================
-- 10. DB-1's assert still holds (nothing in the four adopted schemas is usable by anon or
--     authenticated, every adopted table has RLS), then restore the settings from section 0.
-- =================================================================================================
do $$
declare bad text;
begin
  select string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; ')
    into bad from app_auth.adopted_exposure();
  if bad is not null then
    raise exception 'DB-2: the adopted schemas are exposed: %', bad;
  end if;
end $$;

select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('db2.lock_timeout'), false);
