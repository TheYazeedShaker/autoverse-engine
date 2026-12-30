-- 20261231220000_lead_reveal_readers.sql
-- Sales and marketing may show a lead requester's phone or email in the new admin, as they can in the
-- current one (owner, 2026-12-30; D7 rule 3, ADR 0032).
--
--   public.admin_reveal_lead_contact   asks for the leads area's read, no longer its write
--   public.admin_lead                  + can_reveal, so the page offers the button only once this is live
--
-- WHO. The owner's role table is not changed: owner and ops read and write leads, sales and marketing
-- read them, the other six roles neither. So the reveal opens to exactly sales and marketing. A role
-- given the leads area's read later could reveal too: supabase/tests/0042 and 0061 name the four, and
-- fail on a fifth.
--
-- WHAT STAYS. The export, a status change, a note and a note's words still ask for write: owner and ops.
-- A reveal is still one value a call, one row of ops.audit_log with the answer or no answer, and at most
-- 30 in an hour and 100 in 24 hours for each person, under the same lock. The lists stay masked for all.
--
-- Two functions with their other lines as 20261229100000_leads_inbox.sql wrote them. No table, column,
-- policy, trigger, grant or argument changes. Safe to run twice (supabase/tests/0061).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('lrr.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('lrr.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The reveal: for whoever reads the leads area.
-- =================================================================================================
create or replace function public.admin_reveal_lead_contact(p_id uuid, p_field text, p_trace_id text default null)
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
  'A9: one full phone or email, audited and capped, for staff who read the leads area at aal2.';

-- =================================================================================================
-- 2. One lead. can_reveal: whether the caller may run the reveal, which is whoever gets this answer.
-- =================================================================================================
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

  return v_lead || pg_catalog.jsonb_build_object('can_work', v_work, 'can_reveal', true, 'timeline', v_timeline);
end $fn$;

comment on function public.admin_lead(uuid) is
  'A9: one new lead, masked, with its timeline, for staff who read the leads area at aal2.';

-- =================================================================================================
-- 3. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad text := '';
  v_who text;
  f     record;
begin
  -- 3a. The role table is the owner's, so the reveal opens to sales and marketing and nobody else.
  select string_agg(a.role::text || '=' || a.access, ',' order by a.role::text) into v_who
    from app_auth.role_area_access a where a.area = 'leads' and a.access in ('r', 'rw');
  if v_who is distinct from 'marketing=r,ops=rw,sales=r,superadmin=rw' then
    v_bad := 'the leads area is ' || coalesce(v_who, 'nobody''s') || '; ';
  end if;
  -- 3b. Whose the two are, how they run and who may run them: as before.
  for f in
    select p.oid::pg_catalog.regprocedure::text as sig, p.oid, p.prosecdef,
           pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from pg_catalog.pg_proc p
     where p.oid in ('public.admin_reveal_lead_contact(uuid,text,text)'::pg_catalog.regprocedure,
                     'public.admin_lead(uuid)'::pg_catalog.regprocedure)
  loop
    if f.owner <> 'postgres' or not f.prosecdef or f.config <> 'search_path=""'
       or pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE')
       or not pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') then
      v_bad := v_bad || f.sig || ' has another owner, search_path or EXECUTE; ';
    end if;
  end loop;
  if v_bad <> '' then
    raise exception 'lead reveal: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 4. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('lrr.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('lrr.lock_timeout'), false);
