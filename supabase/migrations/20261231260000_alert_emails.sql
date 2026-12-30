-- 20261231260000_alert_emails.sql
-- Step 2 of what the new admin can change, third part: alert emails (A7b; ADR 0032, D7's table).
--
--   public.admin_save_alert_recipient     adds an address, or switches it on, off or to other kinds    system w, staff r
--   public.admin_remove_alert_recipient   takes an address off the list                                system w, staff r
--   public.admin_set_alert_kind           whether a kind of alert is emailed at all                    system w
--   public.admin_pause_alert_emails       pauses every alert email, until a day or for good, or not    system w
--
-- WHO. Each checks app_auth.require_staff first (every refusal 42501), then its arguments (22023). An address
-- is changed only by somebody who can see it (public.admin_ops_alert_settings gives them only to a role that
-- reads the staff area), so today that is the owner; owner, operations and tech change the other two.
--
-- THE HISTORY never has an address: only that one was added, changed or removed, with on and kinds before and
-- after. One row of ops.audit_log for each change, none when nothing changed.
--
-- "SOMEBODY ELSE CHANGED THIS FIRST". Each takes what was on the screen. If it is another by now, nothing is
-- written: PT409. An address that isn't on the list is expected as null.
--
-- AN OLDER LIST inside ops.settings 'alerts' still gets everything. Saving one of its addresses gives it a row
-- of its own, which counts from then on; removing one takes it out of both. The configurator server also has an
-- address in its own settings, which nothing here can see: switched off here it gets nothing, removed it gets all.
--
-- THE CONFIGURATOR SERVER keeps reading and writing the three tables as before, at every send: no table,
-- column, trigger, policy or grant is changed. Sending a test and checking now stay with it.
-- Safe to run twice (supabase/tests/0066). To take it back: drop the four functions and app_auth.alert_kinds().

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('ale.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('ale.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The kinds somebody can be emailed about: the configurator server's own (its backend/alerts.js).
-- =================================================================================================
create or replace function app_auth.alert_kinds()
returns text[]
language sql immutable set search_path = '' as $fn$
  select array['pictures_down', 'pictures_up', 'protected_frames_down', 'unusual', 'budget_80', 'budget_100', 'contract_soon',
    'contract_ended', 'trial_soon', 'trial_ended', 'invoice_overdue', 'invoice_past_due']
$fn$;

-- =================================================================================================
-- 2. Who gets them.
-- =================================================================================================
-- p_kinds: null for every kind, else at least one. p_expected: {"on", "kinds"} as the read gave them, null for an
-- address that isn't on the list. Switching on somebody who took themselves off clears that, as today.
create or replace function public.admin_save_alert_recipient(
  p_address text, p_on boolean, p_kinds text[], p_expected jsonb, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_address text := pg_catalog.lower(pg_catalog.btrim(p_address));
  v_kinds   jsonb;
  v_row     ops.alert_recipients%rowtype;
  v_was     jsonb;
  v_new     jsonb;
  v_who     text;
begin
  perform 1 from app_auth.require_staff('system', 'w');
  -- Only somebody who can see the addresses.
  if app_auth.can_read('staff') is not true then
    raise exception 'not allowed: only somebody who can see the addresses can change who gets alert emails' using errcode = '42501';
  end if;
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if v_address is null or pg_catalog.length(v_address) not between 6 and 320
     or v_address !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then
    raise exception 'address must be an email address' using errcode = '22023';
  end if;
  if p_on is null then
    raise exception 'on is required' using errcode = '22023';
  end if;
  if p_kinds is not null and (pg_catalog.cardinality(p_kinds) = 0 or pg_catalog.array_position(p_kinds, null) is not null
                              or not p_kinds <@ app_auth.alert_kinds()) then
    raise exception 'kinds must be null for all, or a list of alert kinds' using errcode = '22023';
  end if;
  if p_expected is not null and (pg_catalog.jsonb_typeof(p_expected) <> 'object' or not p_expected ?& array['on', 'kinds']) then
    raise exception 'expected must be what the screen showed, or null' using errcode = '22023';
  end if;
  -- In the kinds' own order and once each, so the same choice is never a change.
  if p_kinds is not null then
    select pg_catalog.jsonb_agg(k.k order by k.n) into v_kinds
      from pg_catalog.unnest(app_auth.alert_kinds()) with ordinality k(k, n) where k.k = any (p_kinds);
  end if;
  v_new := pg_catalog.jsonb_build_object('on', p_on, 'kinds', v_kinds);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ops.alert_recipients', 0));
  select r.* into v_row from ops.alert_recipients r where r.address = v_address for update;
  if found then
    v_was := pg_catalog.jsonb_build_object('on', v_row.enabled, 'kinds', v_row.kinds);
  elsif exists (select 1 from ops.settings s,
                       pg_catalog.jsonb_array_elements_text(case when pg_catalog.jsonb_typeof(s.value -> 'recipients') = 'array'
                                                                 then s.value -> 'recipients' else '[]'::jsonb end) o(address)
                 where s.key = 'alerts' and pg_catalog.lower(pg_catalog.btrim(o.address)) = v_address) then
    v_was := '{"on":true,"kinds":null}';
  end if;
  if v_was is not distinct from v_new then
    return v_new || '{"changed":false}';
  end if;
  if v_was is distinct from pg_catalog.jsonb_build_object('on', p_expected -> 'on', 'kinds', p_expected -> 'kinds')
     and (v_was is not null or p_expected is not null) then
    raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
  end if;
  if v_row.address is null and (select pg_catalog.count(*) from ops.alert_recipients) >= 50 then
    raise exception 'the list is full: it holds 50 addresses' using errcode = 'PT409';
  end if;
  v_who := coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff');
  insert into ops.alert_recipients as r (address, enabled, kinds, added_by, updated_by)
  values (v_address, p_on, v_kinds, v_who, v_who)
  on conflict (address) do update
     set enabled = excluded.enabled, kinds = excluded.kinds, updated_by = excluded.updated_by, updated_at = pg_catalog.now(),
         unsubscribed_at = case when excluded.enabled then null else r.unsubscribed_at end,
         note = case when excluded.enabled and r.unsubscribed_at is not null then null else r.note end;
  insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, before, after, trace_id, area)
  values (auth.uid()::text, case when v_was is null then 'alert_email.added' else 'alert_email.changed' end, 'an address', auth.uid(), 'ops.alert_recipients', null, v_was, v_new,
          nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'system');
  return v_new || '{"changed":true}';
end $fn$;

comment on function public.admin_save_alert_recipient(text, boolean, text[], jsonb, text) is
  'A7b: adds an address that gets alert emails, or changes whether and about what, for staff who may change the system area and read the staff area at aal2. PT409 when somebody else changed it first.';

create or replace function public.admin_remove_alert_recipient(p_address text, p_expected jsonb, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_address text := pg_catalog.lower(pg_catalog.btrim(p_address));
  v_row     ops.alert_recipients%rowtype;
  v_was     jsonb;
begin
  perform 1 from app_auth.require_staff('system', 'w');
  -- Only somebody who can see the addresses.
  if app_auth.can_read('staff') is not true then
    raise exception 'not allowed: only somebody who can see the addresses can change who gets alert emails' using errcode = '42501';
  end if;
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if v_address is null or pg_catalog.length(v_address) not between 6 and 320
     or v_address !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then
    raise exception 'address must be an email address' using errcode = '22023';
  end if;
  if p_expected is null or pg_catalog.jsonb_typeof(p_expected) <> 'object' or not p_expected ?& array['on', 'kinds'] then
    raise exception 'expected must be what the screen showed' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ops.alert_recipients', 0));
  select r.* into v_row from ops.alert_recipients r where r.address = v_address for update;
  if found then
    v_was := pg_catalog.jsonb_build_object('on', v_row.enabled, 'kinds', v_row.kinds);
  elsif exists (select 1 from ops.settings s,
                       pg_catalog.jsonb_array_elements_text(case when pg_catalog.jsonb_typeof(s.value -> 'recipients') = 'array'
                                                                 then s.value -> 'recipients' else '[]'::jsonb end) o(address)
                 where s.key = 'alerts' and pg_catalog.lower(pg_catalog.btrim(o.address)) = v_address) then
    v_was := '{"on":true,"kinds":null}';
  end if;
  if v_was is null then
    raise exception 'this address is not on the list' using errcode = 'PT404';
  end if;
  if v_was <> pg_catalog.jsonb_build_object('on', p_expected -> 'on', 'kinds', p_expected -> 'kinds') then
    raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
  end if;
  delete from ops.alert_recipients r where r.address = v_address;
  update ops.settings s
     set value = pg_catalog.jsonb_set(s.value, '{recipients}', coalesce((
           select pg_catalog.jsonb_agg(o.v order by o.n)
             from pg_catalog.jsonb_array_elements(s.value -> 'recipients') with ordinality o(v, n)
            where pg_catalog.lower(pg_catalog.btrim(o.v #>> '{}')) is distinct from v_address), '[]'::jsonb)),
         updated_at = pg_catalog.now(), updated_by = coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff')
   where s.key = 'alerts' and pg_catalog.jsonb_typeof(s.value -> 'recipients') = 'array'
     and exists (select 1 from pg_catalog.jsonb_array_elements_text(s.value -> 'recipients') o(address)
                  where pg_catalog.lower(pg_catalog.btrim(o.address)) = v_address);
  insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, before, after, trace_id, area)
  values (auth.uid()::text, 'alert_email.removed', 'an address', auth.uid(), 'ops.alert_recipients', null, v_was, null,
          nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'system');
  return '{"removed":true}';
end $fn$;

comment on function public.admin_remove_alert_recipient(text, jsonb, text) is
  'A7b: takes an address off the alert emails'' list, for staff who may change the system area and read the staff area at aal2. PT409 when somebody else changed it first.';

-- =================================================================================================
-- 3. What is emailed at all, and the pause.
-- =================================================================================================
-- A kind nobody has set is on, as the server reads it. The rest of the setting's value is kept.
create or replace function public.admin_set_alert_kind(p_kind text, p_on boolean, p_expected_on boolean, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_value jsonb;
  v_kinds jsonb;
  v_old   boolean;
begin
  perform 1 from app_auth.require_staff('system', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_kind is null or p_kind <> all (app_auth.alert_kinds()) then
    raise exception 'kind is not an alert kind' using errcode = '22023';
  end if;
  if p_on is null or p_expected_on is null then
    raise exception 'on and expected_on are required' using errcode = '22023';
  end if;
  insert into ops.settings (key, value) values ('alerts', '{}') on conflict (key) do nothing;
  select case when pg_catalog.jsonb_typeof(s.value) = 'object' then s.value else '{}'::jsonb end into v_value
    from ops.settings s where s.key = 'alerts' for update;
  v_kinds := case when pg_catalog.jsonb_typeof(v_value -> 'kinds') = 'object' then v_value -> 'kinds' else '{}'::jsonb end;
  v_old := v_kinds -> p_kind is distinct from 'false'::jsonb;
  if v_old <> p_on then
    if v_old <> p_expected_on then
      raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
    end if;
    update ops.settings s
       set value = v_value || pg_catalog.jsonb_build_object('kinds', v_kinds || pg_catalog.jsonb_build_object(p_kind, p_on)),
           updated_at = pg_catalog.now(), updated_by = coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff')
     where s.key = 'alerts';
    insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, before, after, trace_id, area)
    values (auth.uid()::text, 'alert_email.kind', p_kind, auth.uid(), 'ops.settings', 'alerts', pg_catalog.jsonb_build_object('on', v_old), pg_catalog.jsonb_build_object('on', p_on),
            nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'system');
  end if;
  return pg_catalog.jsonb_build_object('kind', p_kind, 'on', p_on, 'changed', v_old <> p_on);
end $fn$;

comment on function public.admin_set_alert_kind(text, boolean, boolean, text) is
  'A7b: whether a kind of alert is emailed at all, for staff who may change the system area at aal2. PT409 when somebody else changed it first.';

-- p_until: the last day of the pause (UTC, as the server counts), null until somebody turns them on. A pause
-- whose day has passed is over, so it is expected as not paused.
create or replace function public.admin_pause_alert_emails(
  p_paused boolean, p_until date, p_expected_paused boolean, p_expected_until date, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_today date := (pg_catalog.now() at time zone 'UTC')::date;
  v_row   ops.alert_email_pause%rowtype;
  v_was   jsonb;
  v_new   jsonb;
begin
  perform 1 from app_auth.require_staff('system', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_paused is null or p_expected_paused is null then
    raise exception 'paused and expected_paused are required' using errcode = '22023';
  end if;
  if p_until is not null and (not p_paused or p_until < v_today or p_until > v_today + 366) then
    raise exception 'until must be a day from today, at most a year away, and only with a pause' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ops.alert_email_pause', 0));
  select p.* into v_row from ops.alert_email_pause p where p.only_row for update;
  if coalesce(v_row.paused, false) and coalesce(v_row.until >= v_today, true) then
    v_was := pg_catalog.jsonb_build_object('paused', true, 'until', v_row.until);
  else
    v_was := '{"paused":false,"until":null}';
  end if;
  v_new := pg_catalog.jsonb_build_object('paused', p_paused, 'until', p_until);
  if v_was <> v_new then
    if v_was <> pg_catalog.jsonb_build_object('paused', p_expected_paused, 'until', p_expected_until) then
      raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
    end if;
    insert into ops.alert_email_pause (only_row, paused, until, updated_by)
    values (true, p_paused, p_until, coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff'))
    on conflict (only_row) do update
       set paused = excluded.paused, until = excluded.until, updated_by = excluded.updated_by, updated_at = pg_catalog.now(), note = null;
    insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, before, after, trace_id, area)
    values (auth.uid()::text, case when p_paused then 'alert_email.paused' else 'alert_email.resumed' end, 'all alert emails', auth.uid(), 'ops.alert_email_pause', null, v_was, v_new,
            nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'system');
  end if;
  return v_new || pg_catalog.jsonb_build_object('changed', v_was <> v_new);
end $fn$;

comment on function public.admin_pause_alert_emails(boolean, date, boolean, date, text) is
  'A7b: pauses every alert email, until a day or until somebody turns them on, or ends the pause, for staff who may change the system area at aal2. PT409 when somebody else changed it first.';

-- =================================================================================================
-- 4. Owners and EXECUTE, by name: authenticated only.
-- =================================================================================================
alter function app_auth.alert_kinds() owner to postgres;
revoke execute on function app_auth.alert_kinds() from public, anon, authenticated, service_role;
alter function public.admin_save_alert_recipient(text, boolean, text[], jsonb, text) owner to postgres;
alter function public.admin_remove_alert_recipient(text, jsonb, text)                owner to postgres;
alter function public.admin_set_alert_kind(text, boolean, boolean, text)             owner to postgres;
alter function public.admin_pause_alert_emails(boolean, date, boolean, date, text)   owner to postgres;

revoke execute on function public.admin_save_alert_recipient(text, boolean, text[], jsonb, text) from public, anon, service_role;
revoke execute on function public.admin_remove_alert_recipient(text, jsonb, text)                from public, anon, service_role;
revoke execute on function public.admin_set_alert_kind(text, boolean, boolean, text)             from public, anon, service_role;
revoke execute on function public.admin_pause_alert_emails(boolean, date, boolean, date, text)   from public, anon, service_role;
grant  execute on function public.admin_save_alert_recipient(text, boolean, text[], jsonb, text) to authenticated;
grant  execute on function public.admin_remove_alert_recipient(text, jsonb, text)                to authenticated;
grant  execute on function public.admin_set_alert_kind(text, boolean, boolean, text)             to authenticated;
grant  execute on function public.admin_pause_alert_emails(boolean, date, boolean, date, text)   to authenticated;

-- =================================================================================================
-- 5. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad    text := '';
  v_bypass boolean;
  t        record;
  f        record;
begin
  -- 5a. postgres reaches the tables past row-level security, so no row is silently missing.
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  for t in
    select c.oid, w.rel, c.relowner, c.relrowsecurity, c.relforcerowsecurity, w.priv
      from (values ('ops.alert_recipients', 'SELECT'),
                   ('ops.alert_recipients', 'INSERT'),
                   ('ops.alert_recipients', 'UPDATE'),
                   ('ops.alert_recipients', 'DELETE'),
                   ('ops.settings', 'SELECT'),
                   ('ops.settings', 'INSERT'),
                   ('ops.settings', 'UPDATE'),
                   ('ops.alert_email_pause', 'SELECT'),
                   ('ops.alert_email_pause', 'INSERT'),
                   ('ops.alert_email_pause', 'UPDATE'),
                   ('ops.audit_log', 'INSERT')) w(rel, priv)
      join pg_catalog.pg_class c on c.oid = w.rel::pg_catalog.regclass
  loop
    if not pg_catalog.has_table_privilege('postgres', t.oid, t.priv) then
      v_bad := v_bad || 'postgres lacks ' || t.priv || ' on ' || t.rel || '; ';
    end if;
    if t.relrowsecurity and not v_bypass and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.rel || ' would hide rows from postgres; ';
    end if;
  end loop;
  -- 5b. A change sets nothing else off (ops.settings keeps its time of last change by a trigger).
  select v_bad || coalesce(string_agg(g.tgrelid::pg_catalog.regclass || ' has the trigger ' || g.tgname || '; ', ''), '') into v_bad
    from pg_catalog.pg_trigger g
   where g.tgrelid in ('ops.alert_recipients'::pg_catalog.regclass, 'ops.settings'::pg_catalog.regclass, 'ops.alert_email_pause'::pg_catalog.regclass)
     and not g.tgisinternal and g.tgname <> 'settings_set_updated_at';
  -- 5c. Who may run them, whose they are, and their search_path.
  for f in
    select p.oid, p.oid::pg_catalog.regprocedure::text as sig, p.prosecdef, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from pg_catalog.pg_proc p
     where p.oid in ('public.admin_save_alert_recipient(text,boolean,text[],jsonb,text)'::pg_catalog.regprocedure,
                     'public.admin_remove_alert_recipient(text,jsonb,text)'::pg_catalog.regprocedure,
                     'public.admin_set_alert_kind(text,boolean,boolean,text)'::pg_catalog.regprocedure,
                     'public.admin_pause_alert_emails(boolean,date,boolean,date,text)'::pg_catalog.regprocedure)
  loop
    if f.owner <> 'postgres' or not f.prosecdef or f.config <> 'search_path=""'
       or pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE')
       or not pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') then
      v_bad := v_bad || f.sig || ' has another owner, search_path or EXECUTE; ';
    end if;
  end loop;
  -- 5d. DB-1's assert still holds.
  select v_bad || coalesce(string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; '), '')
    into v_bad from app_auth.adopted_exposure();
  if v_bad <> '' then
    raise exception 'alert emails: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 6. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('ale.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('ale.lock_timeout'), false);
