-- 0029_db2_staff_profiles_runbook.test.sql
-- A dry run of docs/runbooks/a2-staff-profiles.sql, the SQL the owner runs once after A2 merges.
-- accounts.staff is seeded with all ten Nmesis role ids the way the live rows exist today: from
-- before the A2 trigger, so with the trigger off and no staff profiles yet. One staff member is
-- switched off, and one already has a bare profile (sign-up). The runbook runs twice: the first
-- run creates the profiles, the second changes nothing (its pass/fail line is in the CI log).
-- Then a staff row for a brand user is left alone rather than breaking the run.
-- Rolls back, so no fixture data persists.

begin;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000029a0'), ('00000000-0000-0000-0000-0000000029a1'),
  ('00000000-0000-0000-0000-0000000029a2'), ('00000000-0000-0000-0000-0000000029a3'),
  ('00000000-0000-0000-0000-0000000029a4'), ('00000000-0000-0000-0000-0000000029a5'),
  ('00000000-0000-0000-0000-0000000029a6'), ('00000000-0000-0000-0000-0000000029a7'),
  ('00000000-0000-0000-0000-0000000029a8'), ('00000000-0000-0000-0000-0000000029a9'),
  ('00000000-0000-0000-0000-0000000029b0');
insert into public.brands (id, slug, name) values
  ('00000000-0000-0000-0000-0000000029bb', 'brand-29', 'Brand 29');

-- A bare profile from sign-up, before the runbook gives it its role.
insert into public.profiles (id) values ('00000000-0000-0000-0000-0000000029a4');

alter table accounts.staff disable trigger staff_sync_profile;
insert into accounts.staff (user_id, name, role, active) values
  ('00000000-0000-0000-0000-0000000029a0', 'Staff 0', 'owner',     true),
  ('00000000-0000-0000-0000-0000000029a1', 'Staff 1', 'ops',       true),
  ('00000000-0000-0000-0000-0000000029a2', 'Staff 2', 'sales',     true),
  ('00000000-0000-0000-0000-0000000029a3', 'Staff 3', 'finance',   false),
  ('00000000-0000-0000-0000-0000000029a4', 'Staff 4', 'viewer',    true),
  ('00000000-0000-0000-0000-0000000029a5', 'Staff 5', 'artist',    true),
  ('00000000-0000-0000-0000-0000000029a6', 'Staff 6', 'tech',      true),
  ('00000000-0000-0000-0000-0000000029a7', 'Staff 7', 'advisor',   true),
  ('00000000-0000-0000-0000-0000000029a8', 'Staff 8', 'marketing', true),
  ('00000000-0000-0000-0000-0000000029a9', 'Staff 9', 'hr',        true);
alter table accounts.staff enable trigger staff_sync_profile;

do $$
begin
  if exists (select 1 from public.profiles p join accounts.staff s on s.user_id = p.id where p.platform_role is not null) then
    raise exception 'FAIL: the seed already has staff profiles, so the dry run would prove nothing';
  end if;
end $$;

-- First run.
\ir ../../docs/runbooks/a2-staff-profiles.sql

do $$
declare
  ids  constant text[] := array['owner', 'ops', 'sales', 'finance', 'viewer', 'artist', 'tech', 'advisor', 'marketing', 'hr'];
  want constant text[] := array['superadmin', 'ops', 'sales', 'finance', 'read_only', 'artist', 'tech', 'advisor', 'marketing', 'hr'];
  i int; got record;
begin
  for i in 1 .. 10 loop
    select p.id as profile_id, s.user_id, p.platform_role::text as role, p.active, s.active as staff_active into got
      from accounts.staff s left join public.profiles p on p.id = s.user_id
     where s.role = ids[i] and s.user_id::text like '00000000-0000-0000-0000-0000000029a%';
    if got.profile_id is distinct from got.user_id or got.role is distinct from want[i]
       or got.active is distinct from got.staff_active then
      raise exception 'CRITICAL: the % staff row has profile %, role %, active % (want its own auth id, %, %)',
        ids[i], got.profile_id, got.role, got.active, want[i], got.staff_active;
    end if;
  end loop;
  raise notice 'PASS: the first run gives every staff row its profile: the same auth id, the mapped role, the same active value';
end $$;

-- Second run: changes nothing, so it writes no audit row.
create temp table before_second on commit drop as
  select (select coalesce(max(id), 0) from ops.audit_log) as n,
         (select string_agg(id::text || ':' || coalesce(platform_role::text, '-') || ':' || active::text, ',' order by id)
            from public.profiles where id::text like '00000000-0000-0000-0000-0000000029%') as snapshot;

\ir ../../docs/runbooks/a2-staff-profiles.sql

do $$
declare b record; snap text;
begin
  select * into b from before_second;
  select string_agg(id::text || ':' || coalesce(platform_role::text, '-') || ':' || active::text, ',' order by id) into snap
    from public.profiles where id::text like '00000000-0000-0000-0000-0000000029%';
  if snap is distinct from b.snapshot then raise exception 'FAIL: the second run changed the profiles'; end if;
  if exists (select 1 from ops.audit_log where id > b.n) then
    raise exception 'FAIL: the second run wrote to the audit log, so it changed something';
  end if;
  raise notice 'PASS: the runbook is idempotent';
end $$;

-- A staff row for a brand user (from before the trigger): left alone, reported as a fail, and the
-- rest of the run is not broken by it.
insert into public.profiles (id, brand_id, brand_role) values
  ('00000000-0000-0000-0000-0000000029b0', '00000000-0000-0000-0000-0000000029bb', 'brand_admin');
alter table accounts.staff disable trigger staff_sync_profile;
insert into accounts.staff (user_id, name, role) values ('00000000-0000-0000-0000-0000000029b0', 'Brand person', 'ops');
update accounts.staff set active = false where user_id = '00000000-0000-0000-0000-0000000029a5';
alter table accounts.staff enable trigger staff_sync_profile;

\ir ../../docs/runbooks/a2-staff-profiles.sql

do $$
begin
  if exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-0000000029b0'
                                              and (platform_role is not null or brand_id is null)) then
    raise exception 'CRITICAL: the runbook made a brand user staff';
  end if;
  if (select active from public.profiles where id = '00000000-0000-0000-0000-0000000029a5') then
    raise exception 'FAIL: the third run did not switch off the staff member switched off in accounts.staff';
  end if;
  raise notice 'PASS: a brand user''s staff row is left alone, and the rest of the run still applies';
end $$;

rollback;
