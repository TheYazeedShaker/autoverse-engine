-- 0063_daily_work.test.sql
-- Migration 20261231240000_daily_work.sql (the older requests, and alerts marked as read).
-- Proves:
--   1. each of the five answers or refuses (42501) the ten roles, aal1, a switched-off profile, no profile, a
--      brand user, anon and the service role as the owner's table says;
--   2. one older request is masked for everybody; the visitor's answers and a note's words go only to those who
--      may write leads;
--   3. a reveal leaves one audit row without the value, and counts with the new leads' reveals: 30 an hour and
--      100 in 24 hours over both;
--   4. a status is stored in the configurator's word and recorded; from another status than the one seen it is
--      refused (PT409) and nothing is written; a note is recorded, and is in no audit row;
--   5. an alert is marked once, for everybody, and only one the person is shown; one audit row says who;
--   6. bad arguments (22023), missing requests (PT404), after the access check;
--   7. the notes' table is closed, goes with its request, and another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;

create table test_helpers.personas (who text primary key, uid uuid, role text, aal text, active boolean);
insert into test_helpers.personas
select r, ('00000000-0000-0000-0000-0000000063b' || (n - 1))::uuid, r, 'aal2', true
  from unnest(array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only']) with ordinality x(r, n);
insert into test_helpers.personas values
  ('owner, one step', '00000000-0000-0000-0000-0000000063b0', null, 'aal1', true),
  ('owner, switched off', '00000000-0000-0000-0000-0000000063c0', 'superadmin', 'aal2', false),
  ('no profile', '00000000-0000-0000-0000-0000000063c1', null, 'aal2', true),
  ('brand user', '00000000-0000-0000-0000-0000000063c2', null, 'aal2', true);
insert into auth.users (id) select distinct uid from test_helpers.personas;
insert into public.brands (id, slug, name, status) values ('00000000-0000-0000-0000-0000000063f1', 'brand-63', 'Brand 63', 'draft');
insert into public.profiles (id, platform_role, active, display_name)
select uid, role::public.platform_role, active, 'Staff ' || who from test_helpers.personas where role is not null;
insert into public.profiles (id, brand_id, brand_role, active) values
  ('00000000-0000-0000-0000-0000000063c2', '00000000-0000-0000-0000-0000000063f1', 'brand_admin', true);

insert into ops.leads (id, brand_id, model_id, kind, name, phone, email, status, notes) overriding system value values
  (630001, 'brand-63', 'model-63', 'test_drive', 'Older Person 63', '+999 100 000 6301', 'older63@client-63.test', 'new', 'Call me on 0999 6309'),
  (630002, 'brand-63', 'model-63', 'build_price', 'Other Person 63', '+999 100 000 6302', null, 'booked', null);
-- Other tests' or the seed's alerts would push these out of the newest 50.
delete from ops.alerts;
insert into ops.alerts (id, at, kind, level, title) overriding system value values
  (631, now() - interval '1 minute', 'pictures_down', 'bad', 'Pictures 63'),
  (632, now() - interval '2 minutes', 'unusual', 'warning', 'Unusual 63'),
  (633, now() - interval '3 minutes', 'invoice_overdue', 'warning', 'Late 63'),
  (634, now() - interval '4 minutes', 'pictures_up', 'info', 'Back 63');

create function test_helpers.call(p_who text, p_call text) returns jsonb language plpgsql as $$
declare v jsonb; p record; api boolean := p_who in ('anon', 'service_role');
begin
  delete from app_auth.staff_write_hits;   -- a fresh minute, so a refusal is never that limit's
  select * into p from test_helpers.personas where who = p_who;
  perform set_config('request.jwt.claims', case when api then json_build_object('role', p_who)
    else json_build_object('sub', p.uid, 'role', 'authenticated', 'aal', p.aal) end::text, true);
  execute format('set local role %I', case when api then p_who else 'authenticated' end);
  begin
    execute 'select public.' || p_call into v;
  exception when others then
    v := to_jsonb(sqlstate);
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v;
end $$;
create function test_helpers.is_not(got jsonb, code text) returns boolean language sql immutable as $$ select got is distinct from to_jsonb(code) $$;

-- ---- 1. who may call ----
do $$
declare c record; p record; v jsonb; want boolean; n int := 0;
begin
  for c in select * from (values
    ('leads', 'r', 'admin_legacy_lead(630001)'), ('leads', 'r', 'admin_reveal_legacy_lead_contact(630001, ''phone'')'),
    ('leads', 'w', 'admin_set_legacy_lead_status(630001, ''new'', ''new'')'), ('leads', 'w', 'admin_add_legacy_lead_note(630002, ''Role note'')'),
    ('system', 'w', 'admin_mark_alerts_read(array[1])')) x(area, act, call) loop
    for p in select who, case when active and aal = 'aal2' then role end as role from test_helpers.personas
             union all values ('anon', null), ('service_role', null) loop
      want := coalesce(p.role = any (case when c.area = 'system' then array['superadmin', 'ops', 'tech']
        when c.act = 'w' then array['superadmin', 'ops'] else array['superadmin', 'ops', 'sales', 'marketing'] end), false);
      v := test_helpers.call(p.who, c.call);
      if want and jsonb_typeof(v) <> 'object' then raise exception 'FAIL: % refused % (%)', c.call, p.who, v; end if;
      if not want and test_helpers.is_not(v, '42501') then raise exception 'CRITICAL: % let % in (%)', c.call, p.who, v; end if;
      n := n + 1;
    end loop;
  end loop;
  raise notice 'PASS: % callers allowed or refused as the owner''s table says', n;
end $$;

-- ---- 2, 3. the read and the reveal ----
do $$
declare w text; d jsonb; a record; n bigint; i int; v jsonb;
begin
  foreach w in array array['superadmin', 'ops', 'sales', 'marketing'] loop
    d := test_helpers.call(w, 'admin_legacy_lead(630001)');
    if (d - 'id' - 'answers')::text ~ '6301|client-63' then raise exception 'CRITICAL: the read isn''t masked for %', w; end if;
    if (d ->> 'answers' is not null) <> (w in ('superadmin', 'ops')) or (d ->> 'answers_withheld')::boolean <> (w in ('sales', 'marketing'))
       or (d ->> 'can_work')::boolean <> (w in ('superadmin', 'ops')) or not (d ->> 'can_reveal')::boolean then
      raise exception 'CRITICAL: what % is given: %', w, d; end if;
    d := test_helpers.call(w, 'admin_legacy_lead(630002)');
    if d ->> 'type' <> 'quote' or d ->> 'status' <> 'scheduled' or d -> 'email_masked' <> 'null' then raise exception 'FAIL: the words: %', d; end if;
    if (d::text ~ 'Role note') <> (w in ('superadmin', 'ops')) or (d -> 'timeline' -> 0 ->> 'note_withheld')::boolean <> (w in ('sales', 'marketing')) then
      raise exception 'CRITICAL: a note''s words for %: %', w, d; end if;
  end loop;

  select count(*) into n from ops.audit_log;
  if test_helpers.call('sales', 'admin_reveal_legacy_lead_contact(630001, ''email'', ''trace-63-reveal'')') <> '{"field":"email","value":"older63@client-63.test"}' then raise exception 'FAIL: the reveal'; end if;
  select * into a from ops.audit_log where trace_id = 'trace-63-reveal';
  if (select count(*) from ops.audit_log) <> n + 1 or a.actor_id is distinct from '00000000-0000-0000-0000-0000000063b2' or a.actor <> a.actor_id::text
     or a.action <> 'lead.reveal_email' or a.entity_type <> 'ops.leads' or a.entity_id <> '630001' or a.area <> 'leads' or a.after <> '{"field":"email"}' then
    raise exception 'CRITICAL: the reveal''s audit row: %', a; end if;
  if test_helpers.is_not(test_helpers.call('sales', 'admin_reveal_legacy_lead_contact(630002, ''email'')'), 'PT404') then raise exception 'FAIL: no email isn''t PT404'; end if;
  if (select count(*) from ops.audit_log) <> n + 1 then raise exception 'FAIL: a failed reveal left a row'; end if;

  -- Sales has 2. 27 of the new leads' in this hour, then one more here, and no 31st in either list.
  insert into ops.audit_log (actor, action, actor_id, area) select 'x', 'lead.reveal_phone', '00000000-0000-0000-0000-0000000063b2', 'leads' from generate_series(1, 27);
  if test_helpers.call('sales', 'admin_reveal_legacy_lead_contact(630001, ''phone'')') ->> 'value' is null then raise exception 'FAIL: the 30th'; end if;
  if test_helpers.is_not(test_helpers.call('sales', 'admin_reveal_legacy_lead_contact(630001, ''phone'')'), 'PT429') then raise exception 'CRITICAL: a 31st reveal in an hour'; end if;
  insert into ops.audit_log (at, actor, action, actor_id, area) select now() - interval '2 hours', 'x', 'lead.reveal_phone', '00000000-0000-0000-0000-0000000063b7', 'leads' from generate_series(1, 99);
  if test_helpers.is_not(test_helpers.call('marketing', 'admin_reveal_legacy_lead_contact(630001, ''phone'')'), 'PT429') then raise exception 'CRITICAL: a 101st reveal in 24 hours'; end if;
  raise notice 'PASS: masked for everybody, free text for those who may write; a reveal is recorded and counts over both lists';
end $$;

-- ---- 4. status and note ----
do $$
declare v jsonb; n bigint; audits bigint; a record;
begin
  select count(*) into n from ops.lead_activities;
  select count(*) into audits from ops.audit_log;
  v := test_helpers.call('ops', 'admin_set_legacy_lead_status(630001, ''scheduled'', ''new'', ''trace-63-status'')');
  if v <> '{"id":630001,"status":"scheduled","changed":true}' or (select status from ops.leads where id = 630001) <> 'booked' then raise exception 'FAIL: the status: %', v; end if;
  select * into a from ops.lead_activities where trace_id = 'trace-63-status';
  if a.actor_id is distinct from '00000000-0000-0000-0000-0000000063b1' or a.lead_id <> 630001 or a.from_status <> 'new' or a.to_status <> 'scheduled' then raise exception 'CRITICAL: the status''s row: %', a; end if;
  -- The owner still sees "new" on the screen.
  if test_helpers.is_not(test_helpers.call('superadmin', 'admin_set_legacy_lead_status(630001, ''closed'', ''new'')'), 'PT409') then raise exception 'CRITICAL: saved over somebody else''s change'; end if;
  if (test_helpers.call('superadmin', 'admin_set_legacy_lead_status(630001, ''scheduled'', ''new'')') ->> 'changed')::boolean then raise exception 'FAIL: the same status is a change'; end if;
  if (select status from ops.leads where id = 630001) <> 'booked' or (select count(*) from ops.lead_activities) <> n + 1 then raise exception 'CRITICAL: a refused or empty change was written'; end if;
  v := test_helpers.call('ops', 'admin_add_legacy_lead_note(630001, E''  Rang 0999 6309\n'')');
  if (select note from ops.lead_activities where id = (v ->> 'id')::uuid) <> 'Rang 0999 6309' then raise exception 'FAIL: the note'; end if;
  v := test_helpers.call('ops', 'admin_legacy_lead(630001)') -> 'timeline';
  if (select string_agg(x ->> 'event', ',') from jsonb_array_elements(v) x) <> 'status_change,note' or v -> 0 ->> 'actor_name' <> 'Staff ops' then raise exception 'FAIL: the timeline: %', v; end if;
  if (select count(*) from ops.audit_log) <> audits then raise exception 'FAIL: a status or a note is copied into the audit log'; end if;
  raise notice 'PASS: a status is changed only from the one seen, and it and a note are recorded on the request';
end $$;

-- ---- 5. alerts ----
do $$
declare v jsonb; a record; t timestamptz; n bigint;
begin
  -- Tech isn't shown the invoice's (633); 639 doesn't exist.
  select count(*) into n from ops.audit_log;
  v := test_helpers.call('tech', 'admin_mark_alerts_read(array[631, 633, 639], ''trace-63-alert'')');
  if v <> '{"marked":1}' then raise exception 'CRITICAL: marked %', v; end if;
  if (select string_agg(id::text, ',') from ops.alerts where read_at is not null) <> '631' then raise exception 'CRITICAL: another alert was marked'; end if;
  select * into a from ops.audit_log where trace_id = 'trace-63-alert';
  if a.actor_id is distinct from '00000000-0000-0000-0000-0000000063b5' or a.action <> 'alerts.read' or a.target <> '1 alert' or a.area <> 'system'
     or a.entity_type <> 'ops.alerts' or a.entity_id <> '631' or a.after <> '{"ids":[631]}' then raise exception 'CRITICAL: the alert''s audit row: %', a; end if;
  update ops.alerts set read_at = now() - interval '5 days' where id = 631 returning read_at into t;
  v := test_helpers.call('superadmin', 'admin_mark_alerts_read(array[631])');
  if v <> '{"marked":0}' or (select read_at from ops.alerts where id = 631) <> t
     or (select count(*) from ops.audit_log) <> n + 1 then raise exception 'FAIL: marking again changed or recorded something'; end if;
  v := test_helpers.call('superadmin', 'admin_mark_alerts_read(array[631, 632, 633])');
  if v <> '{"marked":2}' or (select count(*) from ops.alerts where read_at is null) <> 1 then raise exception 'FAIL: the owner''s two, and one left unread'; end if;
  raise notice 'PASS: an alert is marked once, only one the person is shown, and who did is recorded';
end $$;

-- Nothing personal in the audit log.
do $$
begin
  if exists (select 1 from ops.audit_log l where (to_jsonb(l) - 'at' - 'id')::text ~* '100 000|client-63|Person 63|Rang|Role note|0999') then raise exception 'CRITICAL: a person''s details are in the audit log'; end if;
  raise notice 'PASS: no phone, email, name or note is in the audit log';
end $$;

-- ---- 6. arguments, after access ----
do $$
declare s text;
begin
  foreach s in array array['admin_legacy_lead(null)', 'admin_reveal_legacy_lead_contact(null, ''phone'')', 'admin_reveal_legacy_lead_contact(630001, ''name'')', 'admin_reveal_legacy_lead_contact(630001, null)',
    'admin_set_legacy_lead_status(null, ''new'', ''new'')', 'admin_set_legacy_lead_status(630001, ''booked'', ''new'')', 'admin_set_legacy_lead_status(630001, ''won'', ''new'')', 'admin_set_legacy_lead_status(630001, null, ''new'')',
    'admin_set_legacy_lead_status(630001, ''new'', null)', 'admin_set_legacy_lead_status(630001, ''new'', ''x'')', 'admin_add_legacy_lead_note(null, ''x'')', 'admin_add_legacy_lead_note(630001, null)', 'admin_add_legacy_lead_note(630001, E'' \n'')',
    'admin_add_legacy_lead_note(630001, repeat(''x'', 2001))', 'admin_mark_alerts_read(null)', 'admin_mark_alerts_read(''{}'')', 'admin_mark_alerts_read(array[631, null])', 'admin_mark_alerts_read(array(select generate_series(1, 51)::bigint))'] loop
    if test_helpers.is_not(test_helpers.call('superadmin', s), '22023') then raise exception 'FAIL: % isn''t refused as a bad argument', s; end if;
    if test_helpers.is_not(test_helpers.call('read_only', s), '42501') then raise exception 'CRITICAL: a refused caller''s arguments were looked at first: %', s; end if;
  end loop;
  foreach s in array array['admin_legacy_lead(1)', 'admin_reveal_legacy_lead_contact(1, ''phone'')', 'admin_set_legacy_lead_status(1, ''new'', ''new'')', 'admin_add_legacy_lead_note(1, ''x'')'] loop
    if test_helpers.is_not(test_helpers.call('superadmin', s), 'PT404') then raise exception 'FAIL: % found something', s; end if;
  end loop;
  raise notice 'PASS: bad arguments and missing requests refused, access first';
end $$;

-- ---- 7. the table, the request's deletion, and another apply ----
do $$
begin
  if exists (select 1 from unnest(array['anon', 'authenticated', 'service_role']) r where has_table_privilege(r, 'ops.lead_activities', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')) then
    raise exception 'CRITICAL: an API role can reach ops.lead_activities'; end if;
  if exists (select 1 from app_auth.browser_table_dml()) or exists (select 1 from app_auth.adopted_exposure()) then raise exception 'CRITICAL: a table is open to a browser role'; end if;
  -- As the configurator server deletes: its notes go with the request.
  execute 'set local role service_role';
  delete from ops.leads where id = 630002;
  execute 'reset role';
  if exists (select 1 from ops.lead_activities where lead_id = 630002) then raise exception 'CRITICAL: a deleted request''s notes stayed'; end if;
  raise notice 'PASS: the notes'' table is closed, and a note goes with its request';
end $$;

create view test_helpers.now_is as
  select p.oid::regprocedure::text as k, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') || p.proowner as v
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace) and p.prokind = 'f'
  union all
  select c.oid::regclass::text, coalesce(c.relacl::text, '') || c.relrowsecurity || (select count(*) from pg_constraint k where k.conrelid = c.oid)
    from pg_class c where c.relnamespace in ('public'::regnamespace, 'ops'::regnamespace) and c.relkind in ('r', 'i')
  union all
  select 'notes', count(*)::text from ops.lead_activities;
create table test_helpers.was as select * from test_helpers.now_is;

\ir ../migrations/20261231240000_daily_work.sql

do $$
begin
  if exists (select * from test_helpers.was except select * from test_helpers.now_is) or exists (select * from test_helpers.now_is except select * from test_helpers.was) then
    raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
