-- 20261229100000_leads_inbox.sql
-- A9's six functions on the new leads, public.leads (docs/merge-map/order.md A9; D7 rule 3, D12;
-- ADR 0031 and ADR 0032). The admin calls each as the signed-in person: the reads at
-- /rest/v1/rpc/<name>, the rest through services/admin-mutate.
--
--   public.admin_leads                 a masked page of leads, how many match, the KPI figures   read
--   public.admin_lead                  one masked lead with its timeline                         read
--   public.admin_reveal_lead_contact   one full phone or email                                   write
--   public.admin_export_leads          the full contact details of the leads that match          write
--   public.admin_set_lead_status       change a lead's status                                    write
--   public.admin_add_lead_note         add a note                                                write
--
-- WHO. Each checks app_auth.require_staff('leads', ...) first (aal2, an active staff profile, the
-- owner's role table; every refusal 42501). Today owner, ops, sales and marketing read; only owner and
-- ops write. Then its arguments (22023), then the row (PT404).
--
-- WHAT A READER GETS. Names, cities and preferred times as stored; phones and emails only through
-- app_auth.mask_phone and mask_email, for every role, owner included. A note's words go only to
-- someone who may write leads: it is free text and can hold a number. Others see that there was one.
--
-- WHAT IS RECORDED. A reveal and an export each write one row of ops.audit_log in the same
-- transaction as the answer: who, when, which lead and which field, or how many and which filters.
-- Never the phone, the email or a name. A status change and a note are rows of lead_activities, which
-- is a lead's own append-only log (ADR 0031 decision 5); a note's words are only there.
--
-- WHAT STOPS A MASS REVEAL. One value a call; at most 30 in an hour and 100 in 24 hours for each
-- person, counted from the audit log itself, so what is counted is exactly what is recorded. The
-- caller's calls are taken one at a time (an advisory lock), so parallel calls can't pass the count.
-- An export holds at most 500 leads, and each person makes at most 5 in 24 hours. Over any of them:
-- PT429 (HTTP 429). take_staff_write's 60 writes a minute applies on top.
--
-- WHAT DOESN'T CHANGE. Additive only: functions, no table, column, index, policy, trigger, grant on a
-- table or existing function. public.leads has no trigger but updated_at's, so a status change queues
-- no email and no webhook. The writers of public.leads (capture_lead and its edge function) and every
-- consumer page are untouched: nothing here is called by them or changes what they call.
--
-- Safe to run twice (supabase/tests/0042 applies it again and compares).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('a9.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('a9.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The helpers. Their owner only: the six run as it.
-- =================================================================================================
-- The leads the filters match, for the list and the export alike, so an export holds exactly what the
-- list counted. Checks the filters first. Dates are Cairo days, both or neither, at most 400.
create or replace function app_auth.matching_leads(
  p_market text, p_type text, p_status text, p_from date, p_to date)
returns setof public.leads
language plpgsql stable set search_path = '' as $fn$
begin
  if p_market !~ '^[A-Z]{2}$' then
    raise exception 'market must be a two-letter code' using errcode = '22023';
  end if;
  if p_type is not null and p_type <> all (pg_catalog.enum_range(null::public.lead_type)::text[]) then
    raise exception 'type is not a lead type' using errcode = '22023';
  end if;
  if p_status is not null and p_status <> all (pg_catalog.enum_range(null::public.lead_status)::text[]) then
    raise exception 'status is not a lead status' using errcode = '22023';
  end if;
  if p_from is not null or p_to is not null then
    perform app_auth.check_read_range(p_from, p_to, 400);
  end if;
  return query
    select l.* from public.leads l
     where (p_market is null or l.market_code = p_market)
       and (p_type is null or l.type::text = p_type)
       and (p_status is null or l.status::text = p_status)
       and (p_from is null or l.created_at >= (p_from::timestamp at time zone 'Africa/Cairo'))
       and (p_to is null or l.created_at < ((p_to + 1)::timestamp at time zone 'Africa/Cairo'));
end $fn$;

-- One audit row for a reveal or an export. The actor is the verified caller; the trace id is the one
-- audit_context kept. p_after holds a field's name, counts and filters, never a person's details.
create or replace function app_auth.lead_audit(p_action text, p_target text, p_lead_id uuid, p_after jsonb)
returns void
language sql volatile set search_path = '' as $fn$
  insert into ops.audit_log
    (actor, action, target, actor_id, entity_type, entity_id, before, after, trace_id, area)
  values
    (auth.uid()::text, p_action, p_target, auth.uid(), 'public.leads', p_lead_id::text, null, p_after,
     nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'leads')
$fn$;

-- Refuses the caller's next reveal or export once p_max of them are in the audit log since p_since.
-- The caller holds app_auth.lock_lead_access().
create or replace function app_auth.check_lead_access(p_actions text[], p_since interval, p_max integer, p_message text)
returns void
language plpgsql volatile set search_path = '' as $fn$
begin
  if (select count(*) from ops.audit_log l
       where l.at > pg_catalog.clock_timestamp() - p_since
         and l.actor_id = auth.uid() and l.area = 'leads' and l.action = any (p_actions)) >= p_max then
    raise exception '%', p_message using errcode = 'PT429';
  end if;
end $fn$;

-- One reveal or export at a time for each person, until the transaction ends.
create or replace function app_auth.lock_lead_access()
returns void
language sql volatile set search_path = '' as $fn$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('lead_access:' || auth.uid()::text, 0))
$fn$;

-- =================================================================================================
-- 2. The two reads.
-- =================================================================================================
-- { total, people, can_work, kpis, leads }. total: the leads the filters match, before paging; people:
-- how many different phone numbers they hold; can_work: whether the caller may write leads. The KPI
-- figures follow the market only, in Cairo days. "This week" is the last 7 days, today included.
create or replace function public.admin_leads(
  p_market text default null, p_type text default null, p_status text default null,
  p_from date default null, p_to date default null, p_limit integer default 50, p_offset integer default 0)
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_day    timestamp := pg_catalog.date_trunc('day', pg_catalog.now() at time zone 'Africa/Cairo');
  v_today  timestamptz := v_day at time zone 'Africa/Cairo';
  v_week   timestamptz := (v_day - interval '6 days') at time zone 'Africa/Cairo';
  v_before timestamptz := (v_day - interval '13 days') at time zone 'Africa/Cairo';
  v_total  bigint;
  v_people bigint;
  v_leads  jsonb;
  v_kpis   jsonb;
begin
  perform 1 from app_auth.require_staff('leads', 'r');
  if p_limit is null or p_limit not between 1 and 100 then
    raise exception 'limit must be 1 to 100' using errcode = '22023';
  end if;
  if p_offset is null or p_offset not between 0 and 10000 then
    raise exception 'offset must be 0 to 10000' using errcode = '22023';
  end if;

  select count(*), count(distinct pg_catalog.regexp_replace(l.phone, '[^0-9]', '', 'g'))
    into v_total, v_people
    from app_auth.matching_leads(p_market, p_type, p_status, p_from, p_to) l;

  select coalesce(pg_catalog.jsonb_agg(x.lead order by x.created_at desc, x.id desc), '[]'::jsonb) into v_leads
    from (select l.id, l.created_at, pg_catalog.jsonb_build_object(
                   'id', l.id, 'created_at', l.created_at, 'full_name', l.full_name,
                   'phone_masked', app_auth.mask_phone(l.phone), 'city', l.city,
                   'type', l.type, 'status', l.status, 'market_code', l.market_code,
                   'brand_name', b.name, 'model_name', m.name_en, 'source', l.source) as lead
            from app_auth.matching_leads(p_market, p_type, p_status, p_from, p_to) l
            join public.brands b on b.id = l.brand_id
            left join public.models m on m.id = l.model_id
           order by l.created_at desc, l.id desc
           limit p_limit offset p_offset) x;

  select pg_catalog.jsonb_build_object(
           'new_today', count(*) filter (where l.created_at >= v_today),
           'new_today_by_type', (select coalesce(pg_catalog.jsonb_object_agg(t.type, t.n), '{}'::jsonb)
                                   from (select d.type, count(*) as n from public.leads d
                                          where d.created_at >= v_today
                                            and (p_market is null or d.market_code = p_market)
                                          group by d.type) t),
           'awaiting_first_contact', count(*) filter (where l.status = 'new'),
           'test_drives_7_days', count(*) filter (where l.type = 'test_drive' and l.created_at >= v_week),
           'test_drives_7_days_before', count(*) filter (where l.type = 'test_drive'
                                          and l.created_at >= v_before and l.created_at < v_week))
    into v_kpis
    from public.leads l
   where p_market is null or l.market_code = p_market;

  return pg_catalog.jsonb_build_object(
    'total', v_total, 'people', v_people, 'can_work', app_auth.can_write('leads'),
    'kpis', v_kpis, 'leads', v_leads);
end $fn$;

comment on function public.admin_leads(text, text, text, date, date, integer, integer) is
  'A9: a masked page of new leads with counts, for staff who read the leads area at aal2.';

-- One lead, masked, with its newest 200 timeline entries, oldest first. An entry's event is captured,
-- status_change, contact_attempt, note or score_update; by_staff says a person did it, actor_name who,
-- when the caller may read that profile. note is null, and note_withheld true, for a caller who may
-- not write leads.
create or replace function public.admin_lead(p_id uuid)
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
           'id', l.id, 'created_at', l.created_at, 'full_name', l.full_name,
           'phone_masked', app_auth.mask_phone(l.phone), 'email_masked', app_auth.mask_email(l.email),
           'city', l.city, 'type', l.type, 'status', l.status, 'market_code', l.market_code,
           'brand_name', b.name, 'model_name', m.name_en, 'trim_name', t.name_en, 'source', l.source,
           'preferred_time', l.preferred_time, 'reference', l.reference,
           'consent_text_version', l.consent_text_version, 'consent_at', l.consent_at)
    into v_lead
    from public.leads l
    join public.brands b on b.id = l.brand_id
    left join public.models m on m.id = l.model_id
    left join public.trims t on t.id = l.trim_id
   where l.id = p_id;
  if v_lead is null then
    raise exception 'no such lead' using errcode = 'PT404';
  end if;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', a.id, 'at', a.created_at, 'event', a.event,
           'from', case when a.event = 'status_change' then a.payload ->> 'from' end,
           'to', case when a.event = 'status_change' then a.payload ->> 'to' end,
           'source', case when a.event = 'captured' then a.payload ->> 'source' end,
           'note', case when a.event = 'note' and v_work then a.payload ->> 'text' end,
           'note_withheld', a.event = 'note' and not v_work,
           'by_staff', a.actor_id is not null,
           'actor_name', app_auth.readable_person_name(a.actor_id))
           order by a.created_at, a.id), '[]'::jsonb)
    into v_timeline
    from (select x.id, x.created_at, x.actor_id, x.payload,
                 case when x.payload ->> 'event' = 'captured' then 'captured' else x.kind::text end as event
            from public.lead_activities x
           where x.lead_id = p_id
           order by x.created_at desc, x.id desc
           limit 200) a;

  return v_lead || pg_catalog.jsonb_build_object('can_work', v_work, 'timeline', v_timeline);
end $fn$;

comment on function public.admin_lead(uuid) is
  'A9: one new lead, masked, with its timeline, for staff who read the leads area at aal2.';

-- =================================================================================================
-- 3. The reveal and the export. Each answer and its audit row are one transaction: no row, no answer.
-- =================================================================================================
create or replace function public.admin_reveal_lead_contact(p_id uuid, p_field text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_value text;
  v_kinds constant text[] := array['lead.reveal_phone', 'lead.reveal_email'];
begin
  perform 1 from app_auth.require_staff('leads', 'w');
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

  select case p_field when 'phone' then l.phone else l.email end into v_value
    from public.leads l where l.id = p_id;
  if not found then
    raise exception 'no such lead' using errcode = 'PT404';
  end if;
  if v_value is null then
    raise exception 'this lead has no %', p_field using errcode = 'PT404';
  end if;
  perform app_auth.lead_audit('lead.reveal_' || p_field, p_id::text, p_id,
                              pg_catalog.jsonb_build_object('field', p_field));
  return pg_catalog.jsonb_build_object('field', p_field, 'value', v_value);
end $fn$;

comment on function public.admin_reveal_lead_contact(uuid, text, text) is
  'A9: one full phone or email, audited and capped, for staff who may change leads at aal2.';

-- { leads, people, rows }: newest first, the same leads admin_leads counts for these filters. Staff
-- notes are not in it.
create or replace function public.admin_export_leads(
  p_market text default null, p_type text default null, p_status text default null,
  p_from date default null, p_to date default null, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_max constant integer := 500;
  v_leads  bigint;
  v_people bigint;
  v_rows   jsonb;
begin
  perform 1 from app_auth.require_staff('leads', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  perform app_auth.lock_lead_access();
  perform app_auth.check_lead_access(array['lead.export'], interval '24 hours', 5,
    'too many exports: at most 5 in 24 hours. Try again later');

  -- One statement, so the counts and the rows are of the same leads. One past the limit is enough to
  -- know it is over.
  select count(*), count(distinct pg_catalog.regexp_replace(x.phone, '[^0-9]', '', 'g')),
         coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'created_at', x.created_at, 'brand_name', x.brand_name, 'market_code', x.market_code,
           'type', x.type, 'status', x.status, 'full_name', x.full_name, 'phone', x.phone,
           'email', x.email, 'city', x.city, 'model_name', x.model_name, 'trim_name', x.trim_name,
           'preferred_time', x.preferred_time, 'reference', x.reference, 'source', x.source,
           'consent_text_version', x.consent_text_version, 'consent_at', x.consent_at)
           order by x.created_at desc, x.id desc), '[]'::jsonb)
    into v_leads, v_people, v_rows
    from (select l.*, b.name as brand_name, m.name_en as model_name, t.name_en as trim_name
            from app_auth.matching_leads(p_market, p_type, p_status, p_from, p_to) l
            join public.brands b on b.id = l.brand_id
            left join public.models m on m.id = l.model_id
            left join public.trims t on t.id = l.trim_id
           order by l.created_at desc, l.id desc
           limit v_max + 1) x;
  if v_leads = 0 then
    raise exception 'no leads match, so there is nothing to export' using errcode = 'PT404';
  end if;
  if v_leads > v_max then
    raise exception 'more than % leads match: choose fewer with the filters or the dates', v_max
      using errcode = '22023';
  end if;
  perform app_auth.lead_audit('lead.export', v_people || case v_people when 1 then ' person' else ' people' end, null,
    pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'people', v_people, 'leads', v_leads, 'market', p_market, 'type', p_type, 'status', p_status,
      'from', p_from, 'to', p_to)));
  return pg_catalog.jsonb_build_object('leads', v_leads, 'people', v_people, 'rows', v_rows);
end $fn$;

comment on function public.admin_export_leads(text, text, text, date, date, text) is
  'A9: the full contact details of at most 500 matching leads, audited and capped, for staff who may change leads at aal2.';

-- =================================================================================================
-- 4. The two changes, each with its row of lead_activities.
-- =================================================================================================
-- Any status may follow any other. Setting the one it has changes and records nothing.
create or replace function public.admin_set_lead_status(p_id uuid, p_status text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_actor uuid;
  v_brand uuid;
  v_old   text;
begin
  select s.user_id into v_actor from app_auth.require_staff('leads', 'w') s;
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_id is null then
    raise exception 'id is required' using errcode = '22023';
  end if;
  if p_status is null or p_status <> all (pg_catalog.enum_range(null::public.lead_status)::text[]) then
    raise exception 'status is not a lead status' using errcode = '22023';
  end if;
  select l.brand_id, l.status::text into v_brand, v_old from public.leads l where l.id = p_id for update;
  if not found then
    raise exception 'no such lead' using errcode = 'PT404';
  end if;
  if v_old <> p_status then
    update public.leads l set status = p_status::public.lead_status where l.id = p_id;
    insert into public.lead_activities (brand_id, lead_id, actor_id, kind, payload)
    values (v_brand, p_id, v_actor, 'status_change', pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'from', v_old, 'to', p_status,
      'trace_id', nullif(pg_catalog.current_setting('app.trace_id', true), ''))));
  end if;
  return pg_catalog.jsonb_build_object('id', p_id, 'status', p_status, 'changed', v_old <> p_status);
end $fn$;

comment on function public.admin_set_lead_status(uuid, text, text) is
  'A9: changes a lead''s status and records it on the lead, for staff who may change leads at aal2.';

-- visibility = staff marks it as the staff's own, for the day a brand reads its leads' activities.
create or replace function public.admin_add_lead_note(p_id uuid, p_note text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_actor uuid;
  v_brand uuid;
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
  select l.brand_id into v_brand from public.leads l where l.id = p_id;
  if not found then
    raise exception 'no such lead' using errcode = 'PT404';
  end if;
  insert into public.lead_activities (brand_id, lead_id, actor_id, kind, payload)
  values (v_brand, p_id, v_actor, 'note', pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
    'text', v_note, 'visibility', 'staff',
    'trace_id', nullif(pg_catalog.current_setting('app.trace_id', true), ''))))
  returning id, created_at into v_new;
  return pg_catalog.jsonb_build_object('id', v_new.id, 'at', v_new.created_at);
end $fn$;

comment on function public.admin_add_lead_note(uuid, text, text) is
  'A9: adds a staff note to a lead, for staff who may change leads at aal2.';

-- =================================================================================================
-- 5. Owners and EXECUTE, by name. The six: authenticated only. The helpers: their owner only.
-- =================================================================================================
alter function app_auth.matching_leads(text, text, text, date, date)                 owner to postgres;
alter function app_auth.lead_audit(text, text, uuid, jsonb)                          owner to postgres;
alter function app_auth.check_lead_access(text[], interval, integer, text)           owner to postgres;
alter function app_auth.lock_lead_access()                                           owner to postgres;
alter function public.admin_leads(text, text, text, date, date, integer, integer)    owner to postgres;
alter function public.admin_lead(uuid)                                               owner to postgres;
alter function public.admin_reveal_lead_contact(uuid, text, text)                    owner to postgres;
alter function public.admin_export_leads(text, text, text, date, date, text)         owner to postgres;
alter function public.admin_set_lead_status(uuid, text, text)                        owner to postgres;
alter function public.admin_add_lead_note(uuid, text, text)                          owner to postgres;

revoke execute on function app_auth.matching_leads(text, text, text, date, date)       from public, anon, authenticated, service_role;
revoke execute on function app_auth.lead_audit(text, text, uuid, jsonb)                from public, anon, authenticated, service_role;
revoke execute on function app_auth.check_lead_access(text[], interval, integer, text) from public, anon, authenticated, service_role;
revoke execute on function app_auth.lock_lead_access()                                 from public, anon, authenticated, service_role;

revoke execute on function public.admin_leads(text, text, text, date, date, integer, integer) from public, anon, service_role;
revoke execute on function public.admin_lead(uuid)                                            from public, anon, service_role;
revoke execute on function public.admin_reveal_lead_contact(uuid, text, text)                 from public, anon, service_role;
revoke execute on function public.admin_export_leads(text, text, text, date, date, text)      from public, anon, service_role;
revoke execute on function public.admin_set_lead_status(uuid, text, text)                     from public, anon, service_role;
revoke execute on function public.admin_add_lead_note(uuid, text, text)                       from public, anon, service_role;
grant  execute on function public.admin_leads(text, text, text, date, date, integer, integer) to authenticated;
grant  execute on function public.admin_lead(uuid)                                            to authenticated;
grant  execute on function public.admin_reveal_lead_contact(uuid, text, text)                 to authenticated;
grant  execute on function public.admin_export_leads(text, text, text, date, date, text)      to authenticated;
grant  execute on function public.admin_set_lead_status(uuid, text, text)                     to authenticated;
grant  execute on function public.admin_add_lead_note(uuid, text, text)                       to authenticated;

-- =================================================================================================
-- 6. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad    text := '';
  v_bypass boolean;
  t        record;
  f        record;
begin
  -- 6a. postgres reaches the tables past row-level security, so no row is silently missing.
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  for t in
    select c.oid, c.oid::pg_catalog.regclass::text as rel, c.relowner, c.relrowsecurity, c.relforcerowsecurity, w.priv
      from (values ('public.leads', 'SELECT'), ('public.leads', 'UPDATE'), ('public.lead_activities', 'SELECT'),
                   ('public.lead_activities', 'INSERT'), ('ops.audit_log', 'SELECT'), ('ops.audit_log', 'INSERT')) w(rel, priv)
      join pg_catalog.pg_class c on c.oid = w.rel::pg_catalog.regclass
  loop
    if not pg_catalog.has_table_privilege('postgres', t.oid, t.priv) then
      v_bad := v_bad || 'postgres lacks ' || t.priv || ' on ' || t.rel || '; ';
    end if;
    if t.relrowsecurity and not v_bypass
       and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.rel || ' would hide rows from postgres; ';
    end if;
  end loop;
  -- 6b. Nothing on public.leads fires on a status change but updated_at's trigger.
  select v_bad || coalesce(string_agg('public.leads has the trigger ' || g.tgname || '; ', ''), '') into v_bad
    from pg_catalog.pg_trigger g
   where g.tgrelid = 'public.leads'::pg_catalog.regclass and not g.tgisinternal and g.tgname <> 'leads_set_updated_at';
  -- 6c. Who may run the new functions, whose they are, and their search_path.
  for f in
    select v.sig, v.want_auth, p.oid, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from (values
        ('app_auth.matching_leads(text,text,text,date,date)',              false),
        ('app_auth.lead_audit(text,text,uuid,jsonb)',                      false),
        ('app_auth.check_lead_access(text[],interval,integer,text)',       false),
        ('app_auth.lock_lead_access()',                                    false),
        ('public.admin_leads(text,text,text,date,date,integer,integer)',   true),
        ('public.admin_lead(uuid)',                                        true),
        ('public.admin_reveal_lead_contact(uuid,text,text)',               true),
        ('public.admin_export_leads(text,text,text,date,date,text)',       true),
        ('public.admin_set_lead_status(uuid,text,text)',                   true),
        ('public.admin_add_lead_note(uuid,text,text)',                     true)
      ) v(sig, want_auth)
      join pg_catalog.pg_proc p on p.oid = v.sig::pg_catalog.regprocedure
  loop
    if pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE') then
      v_bad := v_bad || 'anon or service_role can execute ' || f.sig || '; ';
    end if;
    if pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') is distinct from f.want_auth then
      v_bad := v_bad || 'authenticated EXECUTE on ' || f.sig || ' is not ' || f.want_auth || '; ';
    end if;
    if f.owner <> 'postgres' or f.config <> 'search_path=""' then
      v_bad := v_bad || f.sig || ' is owned by ' || f.owner || ' with ' || f.config || '; ';
    end if;
  end loop;
  -- 6d. DB-1's assert still holds.
  select v_bad || coalesce(string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; '), '')
    into v_bad from app_auth.adopted_exposure();
  if v_bad <> '' then
    raise exception 'A9: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 7. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('a9.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('a9.lock_timeout'), false);
