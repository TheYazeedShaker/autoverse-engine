-- 20261231240000_daily_work.sql
-- Step 2 of what the new admin can change, first part: the older test-drive requests, and alerts marked as
-- read (A9, A7b; ADR 0032, D7's table, D22).
--
--   ops.lead_activities                       NEW: an older request's status changes and staff notes
--   public.admin_legacy_lead                  one older request, masked, with those                    leads r
--   public.admin_reveal_legacy_lead_contact   its full phone or email                                  leads r
--   public.admin_set_legacy_lead_status       its status                                               leads w
--   public.admin_add_legacy_lead_note         a staff note                                             leads w
--   public.admin_mark_alerts_read             marks the alerts named, for everybody                    system w
--
-- WHO. Each checks app_auth.require_staff first (aal2, an active staff profile, the owner's role table; every
-- refusal 42501), then its arguments (22023), then the row (PT404). Today leads r is owner, ops, sales and
-- marketing, leads w owner and ops, system w owner, ops and tech. A reveal is for whoever reads leads, as in
-- the current admin (owner, 2026-12-30).
--
-- OLDER REQUESTS STAY WHERE THEY ARE. Only ops.leads.status is ever written. They kept no record of consent,
-- so D22 stands: nothing is moved, and THERE IS NO EXPORT here until the owner has legal's answer.
--
-- A REVEAL writes one row of ops.audit_log with its answer, never the value, and counts together with the new
-- leads' reveals: at most 30 an hour and 100 in 24 hours for each person over both lists.
--
-- "SOMEBODY ELSE CHANGED THIS FIRST". ops.leads has no time of last change, so a status is changed from the one
-- on the screen (p_expected_status, required). If it is another by now, nothing is written: PT409.
--
-- AN ALERT HAS ONE READ MARK, FOR EVERYBODY (ops.alerts.read_at), and is deleted 90 days after it. So who
-- marked it is recorded, and a person can mark only the alerts public.admin_ops_alerts shows them.
--
-- THE CONFIGURATOR SERVER keeps writing both tables as before: no column, trigger, policy or grant of theirs
-- changes. Safe to run twice (supabase/tests/0064). To take it back: drop the five functions, then the table.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('dwk.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('dwk.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. What staff did to an older request. Its own log, as public.lead_activities is a new lead's: a note is
--    free text and can hold a number, so it is nowhere else. It goes when the request is deleted.
-- =================================================================================================
create table if not exists ops.lead_activities (
  id          uuid primary key default pg_catalog.gen_random_uuid(),
  lead_id     bigint not null constraint lead_activities_lead_id_fkey references ops.leads (id) on delete cascade,
  at          timestamptz not null default pg_catalog.clock_timestamp(),
  actor_id    uuid not null,
  kind        text not null,
  from_status text,
  to_status   text,
  note        text,
  trace_id    text,
  constraint lead_activities_shape check (case kind
    when 'status_change' then from_status is not null and to_status is not null and note is null
    when 'note' then note is not null and pg_catalog.length(note) between 1 and 2000 and from_status is null and to_status is null
    else false end)
);
create index if not exists lead_activities_lead_idx on ops.lead_activities (lead_id, at desc);
alter table ops.lead_activities enable row level security;
alter table ops.lead_activities owner to postgres;
revoke all on table ops.lead_activities from public, anon, authenticated, service_role;

comment on table ops.lead_activities is
  'Status changes and staff notes on the older requests (ops.leads). Read and written through functions only.';

-- =================================================================================================
-- 2. One older request. D12's words for type and status, as public.admin_legacy_leads gives them.
-- =================================================================================================
-- answers: the visitor's remaining answers. They and a note are free text that can hold a number, so their
-- words go only to a caller who may write leads; answers_withheld and note_withheld say there is one. The
-- newest 200 entries, oldest first.
create or replace function public.admin_legacy_lead(p_id bigint)
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_work     boolean;
  v_lead     jsonb;
  v_timeline jsonb;
begin
  perform 1 from app_auth.require_staff('leads', 'r');
  if p_id is null then
    raise exception 'id is required' using errcode = '22023';
  end if;
  v_work := app_auth.can_write('leads');

  select pg_catalog.jsonb_build_object(
           'id', l.id, 'created_at', l.at, 'brand_id', l.brand_id, 'model_id', l.model_id,
           'trim_name', l."trim", 'colour', l.colour,
           'type', case l.kind when 'test_drive' then 'test_drive' when 'build_price' then 'quote' end,
           'status', case l.status when 'booked' then 'scheduled' else l.status end,
           'full_name', l.name, 'phone_masked', app_auth.mask_phone(l.phone), 'email_masked', app_auth.mask_email(l.email),
           'city', l.city, 'preferred_date', l.preferred_date, 'source_host', l.source_host,
           'answers', case when v_work then nullif(pg_catalog.btrim(l.notes), '') end,
           'answers_withheld', not v_work and coalesce(pg_catalog.btrim(l.notes), '') <> '')
    into v_lead
    from ops.leads l where l.id = p_id;
  if v_lead is null then
    raise exception 'no such request' using errcode = 'PT404';
  end if;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', a.id, 'at', a.at, 'event', a.kind, 'from', a.from_status, 'to', a.to_status,
           'note', case when v_work then a.note end, 'note_withheld', a.kind = 'note' and not v_work,
           'actor_name', app_auth.readable_person_name(a.actor_id))
           order by a.at, a.id), '[]'::jsonb)
    into v_timeline
    from (select x.* from ops.lead_activities x where x.lead_id = p_id order by x.at desc, x.id desc limit 200) a;

  return v_lead || pg_catalog.jsonb_build_object('can_work', v_work, 'can_reveal', true, 'timeline', v_timeline);
end $fn$;

comment on function public.admin_legacy_lead(bigint) is
  'A9: one older request, masked, with what staff did to it, for staff who read the leads area at aal2.';

-- =================================================================================================
-- 3. The reveal: the new leads' caps, lock and action names, so both lists count together.
-- =================================================================================================
create or replace function public.admin_reveal_legacy_lead_contact(p_id bigint, p_field text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_value text;
  v_kinds constant text[] := array['lead.reveal_phone', 'lead.reveal_email'];
begin
  perform 1 from app_auth.require_staff('leads', 'r');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_id is null then
    raise exception 'id is required' using errcode = '22023';
  end if;
  if p_field is null or p_field not in ('phone', 'email') then
    raise exception 'field must be phone or email' using errcode = '22023';
  end if;
  perform app_auth.lock_lead_access();
  perform app_auth.check_lead_access(v_kinds, interval '1 hour', 30,
    'too many reveals: at most 30 an hour. Try again later');
  perform app_auth.check_lead_access(v_kinds, interval '24 hours', 100,
    'too many reveals: at most 100 in 24 hours. Try again later');

  select case p_field when 'phone' then l.phone else l.email end into v_value from ops.leads l where l.id = p_id;
  if not found then
    raise exception 'no such request' using errcode = 'PT404';
  end if;
  if coalesce(pg_catalog.btrim(v_value), '') = '' then
    raise exception 'this request has no %', p_field using errcode = 'PT404';
  end if;
  insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, after, trace_id, area)
  values (auth.uid()::text, 'lead.reveal_' || p_field, p_id::text, auth.uid(), 'ops.leads', p_id::text,
          pg_catalog.jsonb_build_object('field', p_field),
          nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'leads');
  return pg_catalog.jsonb_build_object('field', p_field, 'value', v_value);
end $fn$;

comment on function public.admin_reveal_legacy_lead_contact(bigint, text, text) is
  'A9: an older request''s full phone or email, audited and capped with the new leads'', for staff who read the leads area at aal2.';

-- =================================================================================================
-- 4. The two changes, each with its row of ops.lead_activities.
-- =================================================================================================
-- p_expected_status: the status on the screen. Somebody else having set the same one already is not a conflict.
create or replace function public.admin_set_legacy_lead_status(p_id bigint, p_status text, p_expected_status text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_words constant text[] := array['new', 'contacted', 'scheduled', 'closed'];
  v_actor uuid;
  v_old   text;
begin
  select s.user_id into v_actor from app_auth.require_staff('leads', 'w') s;
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_id is null then
    raise exception 'id is required' using errcode = '22023';
  end if;
  if p_status is null or p_status <> all (v_words) then
    raise exception 'status must be new, contacted, scheduled or closed' using errcode = '22023';
  end if;
  if p_expected_status is null or p_expected_status <> all (v_words) then
    raise exception 'expected_status must be the status on the screen' using errcode = '22023';
  end if;
  select case l.status when 'booked' then 'scheduled' else l.status end into v_old
    from ops.leads l where l.id = p_id for update;
  if not found then
    raise exception 'no such request' using errcode = 'PT404';
  end if;
  if v_old <> p_status then
    if v_old <> p_expected_status then
      raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
    end if;
    update ops.leads l set status = case p_status when 'scheduled' then 'booked' else p_status end where l.id = p_id;
    insert into ops.lead_activities (lead_id, actor_id, kind, from_status, to_status, trace_id)
    values (p_id, v_actor, 'status_change', v_old, p_status, nullif(pg_catalog.current_setting('app.trace_id', true), ''));
  end if;
  return pg_catalog.jsonb_build_object('id', p_id, 'status', p_status, 'changed', v_old <> p_status);
end $fn$;

comment on function public.admin_set_legacy_lead_status(bigint, text, text, text) is
  'A9: changes an older request''s status from the one seen and records it, for staff who may change leads at aal2. PT409 when somebody else changed it first.';

create or replace function public.admin_add_legacy_lead_note(p_id bigint, p_note text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_actor uuid;
  v_note  text := pg_catalog.btrim(p_note, E' \t\r\n');
  v_new   record;
begin
  select s.user_id into v_actor from app_auth.require_staff('leads', 'w') s;
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_id is null then
    raise exception 'id is required' using errcode = '22023';
  end if;
  if v_note is null or pg_catalog.length(v_note) not between 1 and 2000 then
    raise exception 'note must be 1 to 2000 characters' using errcode = '22023';
  end if;
  if not exists (select 1 from ops.leads l where l.id = p_id) then
    raise exception 'no such request' using errcode = 'PT404';
  end if;
  insert into ops.lead_activities as a (lead_id, actor_id, kind, note, trace_id)
  values (p_id, v_actor, 'note', v_note, nullif(pg_catalog.current_setting('app.trace_id', true), ''))
  returning a.id, a.at into v_new;
  return pg_catalog.jsonb_build_object('id', v_new.id, 'at', v_new.at);
end $fn$;

comment on function public.admin_add_legacy_lead_note(bigint, text, text) is
  'A9: adds a staff note to an older request, for staff who may change leads at aal2.';

-- =================================================================================================
-- 5. Alerts. The ids on the screen, never "all", so one that arrived meanwhile stays unread.
-- =================================================================================================
-- Only those among the newest 50 that admin_ops_alerts gives this caller; others are left as they are and not
-- counted, so nothing says whether an id exists. Marking again moves no time and records nothing.
create or replace function public.admin_mark_alerts_read(p_ids bigint[], p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_marked bigint[];
  v_n      integer;
begin
  perform 1 from app_auth.require_staff('system', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if coalesce(pg_catalog.cardinality(p_ids), 0) not between 1 and 50 or pg_catalog.array_position(p_ids, null) is not null then
    raise exception 'ids must be 1 to 50 alert ids' using errcode = '22023';
  end if;
  with marked as (
    update ops.alerts a set read_at = pg_catalog.now()
     where a.id = any (p_ids) and a.read_at is null
       and a.id in (select s.id from public.admin_ops_alerts(50) s)
    returning a.id)
  select pg_catalog.array_agg(m.id order by m.id) into v_marked from marked m;
  v_n := coalesce(pg_catalog.cardinality(v_marked), 0);
  if v_n > 0 then
    insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, after, trace_id, area)
    values (auth.uid()::text, 'alerts.read', v_n || case v_n when 1 then ' alert' else ' alerts' end, auth.uid(), 'ops.alerts',
            case v_n when 1 then v_marked[1]::text end, pg_catalog.jsonb_build_object('ids', v_marked),
            nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'system');
  end if;
  return pg_catalog.jsonb_build_object('marked', v_n);
end $fn$;

comment on function public.admin_mark_alerts_read(bigint[], text) is
  'A7b: marks the alerts named as read, for everybody, and records who did, for staff who may change the system area at aal2.';

-- =================================================================================================
-- 6. Owners and EXECUTE, by name: authenticated only.
-- =================================================================================================
alter function public.admin_legacy_lead(bigint)                              owner to postgres;
alter function public.admin_reveal_legacy_lead_contact(bigint, text, text)   owner to postgres;
alter function public.admin_set_legacy_lead_status(bigint, text, text, text) owner to postgres;
alter function public.admin_add_legacy_lead_note(bigint, text, text)         owner to postgres;
alter function public.admin_mark_alerts_read(bigint[], text)                 owner to postgres;

revoke execute on function public.admin_legacy_lead(bigint)                              from public, anon, service_role;
revoke execute on function public.admin_reveal_legacy_lead_contact(bigint, text, text)   from public, anon, service_role;
revoke execute on function public.admin_set_legacy_lead_status(bigint, text, text, text) from public, anon, service_role;
revoke execute on function public.admin_add_legacy_lead_note(bigint, text, text)         from public, anon, service_role;
revoke execute on function public.admin_mark_alerts_read(bigint[], text)                 from public, anon, service_role;
grant  execute on function public.admin_legacy_lead(bigint)                              to authenticated;
grant  execute on function public.admin_reveal_legacy_lead_contact(bigint, text, text)   to authenticated;
grant  execute on function public.admin_set_legacy_lead_status(bigint, text, text, text) to authenticated;
grant  execute on function public.admin_add_legacy_lead_note(bigint, text, text)         to authenticated;
grant  execute on function public.admin_mark_alerts_read(bigint[], text)                 to authenticated;

-- =================================================================================================
-- 7. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad    text := '';
  v_bypass boolean;
  t        record;
  f        record;
begin
  -- 7a. postgres reaches the tables past row-level security, so no row is silently missing.
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  for t in
    select c.oid, w.rel, c.relowner, c.relrowsecurity, c.relforcerowsecurity, w.priv
      from (values ('ops.leads', 'SELECT'), ('ops.leads', 'UPDATE'), ('ops.alerts', 'SELECT'), ('ops.alerts', 'UPDATE'),
                   ('ops.lead_activities', 'INSERT'), ('ops.audit_log', 'INSERT')) w(rel, priv)
      join pg_catalog.pg_class c on c.oid = w.rel::pg_catalog.regclass
  loop
    if not pg_catalog.has_table_privilege('postgres', t.oid, t.priv) then
      v_bad := v_bad || 'postgres lacks ' || t.priv || ' on ' || t.rel || '; ';
    end if;
    if t.relrowsecurity and not v_bypass and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.rel || ' would hide rows from postgres; ';
    end if;
  end loop;
  -- 7b. A status change or a read mark sets nothing else off.
  select v_bad || coalesce(string_agg(g.tgrelid::pg_catalog.regclass || ' has the trigger ' || g.tgname || '; ', ''), '') into v_bad
    from pg_catalog.pg_trigger g
   where g.tgrelid in ('ops.leads'::pg_catalog.regclass, 'ops.alerts'::pg_catalog.regclass) and not g.tgisinternal;
  -- 7c. The notes' table is closed to every API role.
  select v_bad || coalesce(string_agg(r.r || ' holds a privilege on ops.lead_activities; ', ''), '') into v_bad
    from pg_catalog.unnest(array['anon', 'authenticated', 'service_role']) r(r)
   where pg_catalog.has_table_privilege(r.r, 'ops.lead_activities', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER');
  -- 7d. Who may run the five, whose they are, and their search_path.
  for f in
    select p.oid, p.oid::pg_catalog.regprocedure::text as sig, p.prosecdef, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from pg_catalog.pg_proc p
     where p.oid in ('public.admin_legacy_lead(bigint)'::pg_catalog.regprocedure,
                     'public.admin_reveal_legacy_lead_contact(bigint,text,text)'::pg_catalog.regprocedure,
                     'public.admin_set_legacy_lead_status(bigint,text,text,text)'::pg_catalog.regprocedure,
                     'public.admin_add_legacy_lead_note(bigint,text,text)'::pg_catalog.regprocedure,
                     'public.admin_mark_alerts_read(bigint[],text)'::pg_catalog.regprocedure)
  loop
    if f.owner <> 'postgres' or not f.prosecdef or f.config <> 'search_path=""'
       or pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE')
       or not pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') then
      v_bad := v_bad || f.sig || ' has another owner, search_path or EXECUTE; ';
    end if;
  end loop;
  -- 7e. DB-1's assert still holds.
  select v_bad || coalesce(string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; '), '')
    into v_bad from app_auth.adopted_exposure();
  if v_bad <> '' then
    raise exception 'daily work: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 8. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('dwk.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('dwk.lock_timeout'), false);
