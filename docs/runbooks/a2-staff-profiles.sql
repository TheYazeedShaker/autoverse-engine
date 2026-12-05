-- docs/runbooks/a2-staff-profiles.sql
-- A2 (DB-2): one staff profile per accounts.staff row (ADR 0032 items 5, 6 and 9).
--
-- Who runs it: the owner, once, after the A2 migration (20261203120000_db2_staff_identity_and_audit.sql)
-- has applied, in the Supabase SQL editor (it runs as postgres, the server). Read the whole file
-- first. It changes public.profiles only.
--
-- What it does: for every accounts.staff row, the profile with the same auth id gets the mapped
-- role (owner -> superadmin, viewer -> read_only, the others the same; app_auth.staff_roles) and
-- the same active value (every staff row has an auth user: accounts.staff.user_id references
-- auth.users). A staff row for a brand user is left out and reported as a fail, since a profile is
-- staff or brand, never both. From now on the A2 trigger keeps the two in step on every change.
--
-- Idempotent: a second run changes nothing and prints pass again. The audit trigger records each
-- profile it creates or changes in ops.audit_log (area staff).
--
-- Output: one row, `pass`, or `fail: <reason>`. Never a name, an id or a count.
-- CI runs it twice on a seeded accounts.staff with all ten roles
-- (supabase/tests/0029_db2_staff_profiles_runbook.test.sql).

do $a2$
begin
  insert into public.profiles as p (id, platform_role, active)
  select s.user_id, r.role, s.active
    from accounts.staff s
    join app_auth.staff_roles r on r.nmesis_role = s.role
   where not exists (select 1 from public.profiles b where b.id = s.user_id
                        and (b.brand_id is not null or b.brand_role is not null))
  on conflict (id) do update
     set platform_role = excluded.platform_role,
         active        = excluded.active
   where p.platform_role is distinct from excluded.platform_role
      or p.active        is distinct from excluded.active;
end
$a2$;

select case
  when exists (select 1 from accounts.staff s
                where not exists (select 1 from app_auth.staff_roles r where r.nmesis_role = s.role))
    then 'fail: a staff row has a role with no mapping'
  when exists (select 1 from accounts.staff s
                 join public.profiles b on b.id = s.user_id
                where b.brand_id is not null or b.brand_role is not null)
    then 'fail: a staff user is also a brand user'
  when exists (select 1 from accounts.staff s
                 join app_auth.staff_roles r on r.nmesis_role = s.role
                 left join public.profiles p on p.id = s.user_id
                where p.id is null
                   or p.platform_role is distinct from r.role
                   or p.active is distinct from s.active)
    then 'fail: a profile does not match its staff row'
  else 'pass'
end as result;
