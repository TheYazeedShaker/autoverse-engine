-- 0066_alert_emails.test.sql
-- Migration 20261231260000_alert_emails.sql (who gets alert emails, about what, and the pause).
-- Proves:
--   1. each of the four answers or refuses (42501) the ten roles, aal1, a switched-off profile, no profile, a
--      brand user, anon and the service role: an address needs the staff area too, so only the owner;
--   2. an address is added, changed and removed only from what was seen (PT409), in the older list too, and
--      somebody who took themselves off stays off until switched on; the list holds 50;
--   3. a kind's switch and the pause change from what was seen, and the rest of the setting stays;
--   4. each change leaves one audit row, never with an address; the same again none;
--   5. bad arguments (22023) and a missing address (PT404), after the access check; another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;

create table test_helpers.personas (who text primary key, uid uuid, role text, aal text, active boolean);
insert into test_helpers.personas
select r, ('00000000-0000-0000-0000-0000000066b' || (n - 1))::uuid, r, 'aal2', true
  from unnest(array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only']) with ordinality x(r, n);
insert into test_helpers.personas values
  ('owner, one step', '00000000-0000-0000-0000-0000000066b0', null, 'aal1', true),
  ('owner, switched off', '00000000-0000-0000-0000-0000000066c0', 'superadmin', 'aal2', false),
  ('no profile', '00000000-0000-0000-0000-0000000066c1', null, 'aal2', true),
  ('brand user', '00000000-0000-0000-0000-0000000066c2', null, 'aal2', true);
insert into auth.users (id) select distinct uid from test_helpers.personas;
insert into public.brands (id, slug, name, status) values ('00000000-0000-0000-0000-0000000066f1', 'brand-66', 'Brand 66', 'draft');
insert into public.profiles (id, platform_role, active, display_name)
select uid, role::public.platform_role, active, 'Staff ' || who from test_helpers.personas where role is not null;
insert into public.profiles (id, brand_id, brand_role, active) values
  ('00000000-0000-0000-0000-0000000066c2', '00000000-0000-0000-0000-0000000066f1', 'brand_admin', true);

delete from ops.alert_recipients; delete from ops.alert_email_pause; delete from ops.settings where key = 'alerts';
insert into ops.settings (key, value) values ('alerts', '{"kinds":{"unusual":false},"recipients":["Old@client-66.test","old2@client-66.test"],"later":"kept"}');
insert into ops.alert_recipients (address, enabled, kinds, unsubscribed_at, note, added_by) values
  ('some@client-66.test', true, '["pictures_down"]', null, 'A note', 'Somebody'),
  ('left@client-66.test', false, null, now(), 'Asked to stop', 'Somebody');

create function test_helpers.call(p_who text, p_call text) returns jsonb language plpgsql as $$
declare v jsonb; p record; api boolean := p_who in ('anon', 'service_role');
begin
  delete from app_auth.staff_write_hits;   -- a fresh minute, so a refusal is never that limit's
  select * into p from test_helpers.personas where who = p_who;
  perform set_config('request.jwt.claims', case when api then json_build_object('role', p_who)
    else json_build_object('sub', p.uid, 'role', 'authenticated', 'aal', p.aal) end::text, true);
  execute format('set local role %I', case when api then p_who else 'authenticated' end);
  begin
    execute 'select ' || p_call into v;
  exception when others then
    v := to_jsonb(sqlstate);
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v;
end $$;
create function test_helpers.is_not(got jsonb, code text) returns boolean language sql immutable as $$ select got is distinct from to_jsonb(code) $$;

create function test_helpers.owner(p_call text) returns jsonb language sql as $$ select test_helpers.call('superadmin', 'public.' || p_call) $$;
create function test_helpers.stored(p_address text) returns text language sql as $$
  select enabled || ' ' || coalesce(kinds::text, 'all') || ' ' || (unsubscribed_at is not null) from ops.alert_recipients where address = p_address $$;

-- ---- 1. who may call ----
do $$
declare c record; p record; v jsonb; want boolean; n int := 0;
begin
  for c in select * from (values
    (true, 'admin_save_alert_recipient(''some@client-66.test'', true, array[''pictures_down''], ''{"on":true,"kinds":["pictures_down"]}'')'),
    (true, 'admin_remove_alert_recipient(''nobody@client-66.test'', ''{"on":true,"kinds":null}'')'),
    (false, 'admin_set_alert_kind(''unusual'', false, false)'), (false, 'admin_pause_alert_emails(false, null, false, null)')) x(addresses, call) loop
    for p in select who, case when active and aal = 'aal2' then role end as role from test_helpers.personas
             union all values ('anon', null), ('service_role', null) loop
      want := coalesce(p.role = any (case when c.addresses then array['superadmin'] else array['superadmin', 'ops', 'tech'] end), false);
      v := test_helpers.call(p.who, 'public.' || c.call);
      if want and jsonb_typeof(v) <> 'object' and v <> '"PT404"' then raise exception 'FAIL: % refused % (%)', c.call, p.who, v; end if;
      if not want and test_helpers.is_not(v, '42501') then raise exception 'CRITICAL: % let % in (%)', c.call, p.who, v; end if;
      n := n + 1;
    end loop;
  end loop;
  if exists (select 1 from ops.audit_log where action like 'alert_email.%') then raise exception 'FAIL: a call that changed nothing was recorded'; end if;
  raise notice 'PASS: % callers allowed or refused; an address is changed only by who can see it', n;
end $$;

-- ---- 2. an address ----
do $$
declare v jsonb; a record; n bigint; r record;
begin
  -- New: expected as null.
  v := test_helpers.owner('admin_save_alert_recipient('' New@Client-66.test '', true, array[''unusual'', ''pictures_down'', ''unusual''], null, ''trace-66-added'')');
  if v <> '{"on":true,"kinds":["pictures_down","unusual"],"changed":true}' or test_helpers.stored('new@client-66.test') <> 'true ["pictures_down", "unusual"] false' then raise exception 'FAIL: added: %', v; end if;
  select * into r from ops.alert_recipients where address = 'new@client-66.test';
  if r.added_by <> 'Staff superadmin' or r.updated_by <> 'Staff superadmin' then raise exception 'FAIL: who added it'; end if;
  select * into a from ops.audit_log where trace_id = 'trace-66-added';
  if a.actor_id is distinct from '00000000-0000-0000-0000-0000000066b0' or a.action is distinct from 'alert_email.added' or a.target <> 'an address' or a.entity_id is not null or a.area <> 'system'
     or a.before is not null or a.after <> '{"on":true,"kinds":["pictures_down","unusual"]}' then raise exception 'CRITICAL: its audit row: %', a; end if;
  select count(*) into n from ops.audit_log;
  if test_helpers.owner('admin_save_alert_recipient(''new@client-66.test'', true, array[''unusual'', ''pictures_down''], null)') ->> 'changed' is distinct from 'false' or (select count(*) from ops.audit_log) <> n then
    raise exception 'FAIL: the same again is a change'; end if;

  -- Somebody else's change, in each direction.
  if test_helpers.is_not(test_helpers.owner('admin_save_alert_recipient(''new@client-66.test'', false, null, null)'), 'PT409')
     or test_helpers.is_not(test_helpers.owner('admin_save_alert_recipient(''new@client-66.test'', false, null, ''{"on":true,"kinds":null}'')'), 'PT409')
     or test_helpers.is_not(test_helpers.owner('admin_save_alert_recipient(''gone@client-66.test'', false, null, ''{"on":true,"kinds":null}'')'), 'PT409')
     or test_helpers.is_not(test_helpers.owner('admin_remove_alert_recipient(''new@client-66.test'', ''{"on":false,"kinds":null}'')'), 'PT409') then
    raise exception 'CRITICAL: saved over somebody else''s change'; end if;
  if test_helpers.stored('new@client-66.test') <> 'true ["pictures_down", "unusual"] false' or test_helpers.stored('gone@client-66.test') is not null or (select count(*) from ops.audit_log) <> n then
    raise exception 'CRITICAL: a refused change was written'; end if;

  -- Off keeps the note; on again clears the opt-out and its note.
  perform test_helpers.owner('admin_save_alert_recipient(''some@client-66.test'', false, null, ''{"on":true,"kinds":["pictures_down"]}'')');
  if test_helpers.stored('some@client-66.test') <> 'false all false' or (select note || added_by from ops.alert_recipients where address = 'some@client-66.test') <> 'A noteSomebody' then raise exception 'FAIL: switched off'; end if;
  perform test_helpers.owner('admin_save_alert_recipient(''left@client-66.test'', false, array[''unusual''], ''{"on":false,"kinds":null}'')');
  if test_helpers.stored('left@client-66.test') <> 'false ["unusual"] true' then raise exception 'CRITICAL: other kinds took the opt-out away'; end if;
  perform test_helpers.owner('admin_save_alert_recipient(''left@client-66.test'', true, null, ''{"on":false,"kinds":["unusual"]}'')');
  if test_helpers.stored('left@client-66.test') <> 'true all false' or (select note from ops.alert_recipients where address = 'left@client-66.test') is not null then raise exception 'FAIL: switched on again'; end if;

  -- One in the older list only: it is on, for every kind.
  if test_helpers.is_not(test_helpers.owner('admin_save_alert_recipient(''old@client-66.test'', false, null, null)'), 'PT409') then raise exception 'CRITICAL: an older address counts as new'; end if;
  perform test_helpers.owner('admin_save_alert_recipient(''old@client-66.test'', false, null, ''{"on":true,"kinds":null}'')');
  if test_helpers.stored('old@client-66.test') <> 'false all false' then raise exception 'FAIL: an older address switched off'; end if;

  -- Removed: from both lists, and nothing else of the setting.
  perform test_helpers.owner('admin_remove_alert_recipient(''OLD@client-66.test'', ''{"on":false,"kinds":null}'', ''trace-66-removed'')');
  if test_helpers.stored('old@client-66.test') is not null or (select value from ops.settings where key = 'alerts') <> '{"kinds":{"unusual":false},"recipients":["old2@client-66.test"],"later":"kept"}' then
    raise exception 'CRITICAL: removed: %', (select value from ops.settings where key = 'alerts'); end if;
  perform test_helpers.owner('admin_remove_alert_recipient(''old2@client-66.test'', ''{"on":true,"kinds":null}'')');
  if (select value -> 'recipients' from ops.settings where key = 'alerts') <> '[]' then raise exception 'FAIL: the older list''s last'; end if;
  if (select count(*) from ops.alert_recipients) <> 3 then raise exception 'CRITICAL: another address went'; end if;
  select * into a from ops.audit_log where trace_id = 'trace-66-removed';
  if a.action is distinct from 'alert_email.removed' or a.before <> '{"on":false,"kinds":null}' or a.after is not null then raise exception 'CRITICAL: its audit row: %', a; end if;

  -- The list holds 50.
  insert into ops.alert_recipients (address) select 'n' || i || '@client-66.test' from generate_series(1, 47) i;
  if test_helpers.is_not(test_helpers.owner('admin_save_alert_recipient(''more@client-66.test'', true, null, null)'), 'PT409') then raise exception 'FAIL: a 51st'; end if;
  if jsonb_typeof(test_helpers.owner('admin_save_alert_recipient(''n1@client-66.test'', false, null, ''{"on":true,"kinds":null}'')')) <> 'object' then raise exception 'FAIL: a full list can''t be changed'; end if;
  if exists (select 1 from ops.audit_log l where to_jsonb(l)::text ~* 'client-66') then raise exception 'CRITICAL: an address is in the audit log'; end if;
  raise notice 'PASS: an address is added, changed and removed from what was seen, and is never in the history';
end $$;

-- ---- 3. the kinds ----
do $$
declare v jsonb; a record; n bigint;
begin
  v := test_helpers.call('tech', 'public.admin_set_alert_kind(''budget_80'', false, true, ''trace-66-kind'')');
  if v <> '{"kind":"budget_80","on":false,"changed":true}' or (select value from ops.settings where key = 'alerts') <> '{"kinds":{"unusual":false,"budget_80":false},"recipients":[],"later":"kept"}' then raise exception 'FAIL: a kind off: %', v; end if;
  select * into a from ops.audit_log where trace_id = 'trace-66-kind';
  if a.actor_id is distinct from '00000000-0000-0000-0000-0000000066b5' or a.action is distinct from 'alert_email.kind' or a.target <> 'budget_80' or a.before <> '{"on":true}' or a.after <> '{"on":false}' then raise exception 'CRITICAL: its audit row: %', a; end if;
  select count(*) into n from ops.audit_log;
  if test_helpers.is_not(test_helpers.owner('admin_set_alert_kind(''unusual'', true, true)'), 'PT409') then raise exception 'CRITICAL: a kind saved over somebody else''s change'; end if;
  if test_helpers.owner('admin_set_alert_kind(''unusual'', false, true)') ->> 'changed' is distinct from 'false' or (select count(*) from ops.audit_log) <> n then raise exception 'FAIL: the same is a change'; end if;
  -- With no setting yet.
  delete from ops.settings where key = 'alerts';
  perform test_helpers.owner('admin_set_alert_kind(''unusual'', false, true)');
  if (select value from ops.settings where key = 'alerts') <> '{"kinds":{"unusual":false}}' then raise exception 'FAIL: the first switch'; end if;
  raise notice 'PASS: a kind is switched from what was seen, and the rest of the setting stays';
end $$;

-- ---- 4. the pause ----
do $$
declare v jsonb; a record; t date := (now() at time zone 'UTC')::date; r record;
begin
  v := test_helpers.call('ops', format('public.admin_pause_alert_emails(true, %L, false, null, ''trace-66-pause'')', t + 3));
  select * into r from ops.alert_email_pause;
  if (v ->> 'changed')::boolean is not true or not r.paused or r.until <> t + 3 then raise exception 'FAIL: paused: %', v; end if;
  select * into a from ops.audit_log where trace_id = 'trace-66-pause';
  if a.action is distinct from 'alert_email.paused' or a.before <> '{"paused":false,"until":null}' or a.after <> jsonb_build_object('paused', true, 'until', t + 3) then raise exception 'CRITICAL: its audit row: %', a; end if;
  if test_helpers.is_not(test_helpers.owner('admin_pause_alert_emails(false, null, true, null)'), 'PT409') then raise exception 'CRITICAL: a pause ended over somebody else''s change'; end if;
  perform test_helpers.owner(format('admin_pause_alert_emails(true, null, true, %L)', t + 3));
  perform test_helpers.owner('admin_pause_alert_emails(false, null, true, null)');
  if (select paused or until is not null from ops.alert_email_pause) or (select action from ops.audit_log order by id desc limit 1) <> 'alert_email.resumed' then raise exception 'FAIL: on again'; end if;
  -- One whose day has passed is over.
  update ops.alert_email_pause set paused = true, until = t - 1;
  if test_helpers.owner('admin_pause_alert_emails(true, null, false, null)') ->> 'changed' is distinct from 'true' then raise exception 'FAIL: a pause that is over still counts'; end if;
  raise notice 'PASS: every email is paused and started again from what was seen';
end $$;

-- ---- 5. arguments, after access ----
do $$
declare s text; t date := (now() at time zone 'UTC')::date;
begin
  foreach s in array array['admin_save_alert_recipient(null, true, null, null)', 'admin_save_alert_recipient(''no address'', true, null, null)', 'admin_save_alert_recipient(''a@b@c.test'', true, null, null)',
    'admin_save_alert_recipient(''x@client-66.test'', null, null, null)', 'admin_save_alert_recipient(''x@client-66.test'', true, ''{}'', null)', 'admin_save_alert_recipient(''x@client-66.test'', true, array[''odd''], null)',
    'admin_save_alert_recipient(''x@client-66.test'', true, array[''unusual'', null], null)', 'admin_save_alert_recipient(''x@client-66.test'', true, null, ''{"on":true}'')', 'admin_save_alert_recipient(''x@client-66.test'', true, null, ''[]'')',
    'admin_remove_alert_recipient(null, ''{"on":true,"kinds":null}'')', 'admin_remove_alert_recipient(''x@client-66.test'', null)', 'admin_set_alert_kind(null, true, true)', 'admin_set_alert_kind(''test'', true, true)',
    'admin_set_alert_kind(''unusual'', null, true)', 'admin_set_alert_kind(''unusual'', true, null)', 'admin_pause_alert_emails(null, null, false, null)', 'admin_pause_alert_emails(true, null, null, null)',
    format('admin_pause_alert_emails(false, %L, false, null)', t), format('admin_pause_alert_emails(true, %L, false, null)', t - 1), format('admin_pause_alert_emails(true, %L, false, null)', t + 367)] loop
    if test_helpers.is_not(test_helpers.owner(s), '22023') then raise exception 'FAIL: % isn''t refused as a bad argument', s; end if;
    if test_helpers.is_not(test_helpers.call('sales', 'public.' || s), '42501') then raise exception 'CRITICAL: a refused caller''s arguments were looked at first: %', s; end if;
  end loop;
  if test_helpers.is_not(test_helpers.owner('admin_remove_alert_recipient(''x@client-66.test'', ''{"on":true,"kinds":null}'')'), 'PT404') then raise exception 'FAIL: a missing one'; end if;
  if exists (select 1 from unnest(array['anon', 'authenticated', 'service_role']) r where has_function_privilege(r, 'app_auth.alert_kinds()', 'EXECUTE')) then raise exception 'FAIL: an API role may run app_auth.alert_kinds()'; end if;
  raise notice 'PASS: bad arguments and a missing address refused, access first';
end $$;

-- ---- 6. another apply ----
create view test_helpers.now_is as
  select p.oid::regprocedure::text as k, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') || p.proowner as v
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace) and p.prokind = 'f'
     -- 20261231320000_role_notifications.sql adds two kinds to this one's list.
     and p.oid <> 'app_auth.alert_kinds()'::regprocedure
  union all
  select 'rows', (select count(*) from ops.audit_log) || ' ' || (select count(*) from ops.alert_recipients) || (select value from ops.settings where key = 'alerts');
create table test_helpers.was as select * from test_helpers.now_is;

\ir ../migrations/20261231260000_alert_emails.sql

do $$
begin
  if exists (select * from test_helpers.was except select * from test_helpers.now_is) or exists (select * from test_helpers.now_is except select * from test_helpers.was) then
    raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
