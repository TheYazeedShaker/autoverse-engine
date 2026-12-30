-- 0042_leads_inbox.test.sql
-- Migration 20261229100000_leads_inbox.sql (A9: the new leads' list, detail, reveal, export, status and
-- note), with 20261231230000_lead_reveal_readers.sql (sales and marketing may reveal; 0062 is its own test). Runs with either default privileges: as a Data API role it reads only through the six.
-- Proves:
--   1. each of the six refuses with 42501: aal1, no aal, a switched-off profile, no profile, a brand user,
--      a non-user token, no sub, empty claims, anon and the service role; and each of the ten roles is
--      allowed or refused as the owner's table says (typed here, and compared with A2's table);
--   2. the list and the detail are masked for every role, the owner included; filters, market, paging, Cairo
--      days, counts and KPI figures; a note's words only for someone who may write leads;
--   3. a reveal gives one value and writes one audit row; an export holds what the list counted and writes one;
--      no phone, email, name or note is in any audit row; a refused or failed call leaves none;
--   4. the caps: 30 reveals an hour, 100 in 24 hours, 5 exports in 24 hours, 500 leads an export, each
--      per person; another person is not affected;
--   5. a status change and a note: the row, the activity with its actor, no job queued, and capture_lead
--      still writes and replays as before;
--   6. bad arguments (22023) and missing leads (PT404), after the access check;
--   7. owners, SECURITY DEFINER, search_path, EXECUTE; another apply changes nothing.
-- Two callers at once can't be tested in one session: the lock is checked by name (section 7).
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;

create function test_helpers.state(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return '';
exception when others then
  return sqlstate;
end $$;

-- ===== fixtures =====
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000042a0'), ('00000000-0000-0000-0000-0000000042a1'), ('00000000-0000-0000-0000-0000000042c0'), ('00000000-0000-0000-0000-0000000042b0'), ('00000000-0000-0000-0000-0000000042b1'), ('00000000-0000-0000-0000-0000000042b2'), ('00000000-0000-0000-0000-0000000042b3'), ('00000000-0000-0000-0000-0000000042b4'), ('00000000-0000-0000-0000-0000000042b5'), ('00000000-0000-0000-0000-0000000042b6'), ('00000000-0000-0000-0000-0000000042b7'), ('00000000-0000-0000-0000-0000000042b8'), ('00000000-0000-0000-0000-0000000042b9');
insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-0000000042f1', 'brand-42', 'Brand 42', 'draft');
insert into public.models (id, brand_id, slug, name_en, name_ar) values
  ('00000000-0000-0000-0000-0000000042f2', '00000000-0000-0000-0000-0000000042f1', 'model-42', 'Model 42', 'Model 42');
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000042a1', '00000000-0000-0000-0000-0000000042f1', 'brand_admin', null, true, 'Brand Person 42'),
  ('00000000-0000-0000-0000-0000000042c0', null, null, 'superadmin', false, 'Off Person 42'),
  ('00000000-0000-0000-0000-0000000042b0', null, null, 'superadmin', true, 'Staff superadmin 42'),
  ('00000000-0000-0000-0000-0000000042b1', null, null, 'ops', true, 'Staff ops 42'),
  ('00000000-0000-0000-0000-0000000042b2', null, null, 'sales', true, 'Staff sales 42'),
  ('00000000-0000-0000-0000-0000000042b3', null, null, 'finance', true, 'Staff finance 42'),
  ('00000000-0000-0000-0000-0000000042b4', null, null, 'artist', true, 'Staff artist 42'),
  ('00000000-0000-0000-0000-0000000042b5', null, null, 'tech', true, 'Staff tech 42'),
  ('00000000-0000-0000-0000-0000000042b6', null, null, 'advisor', true, 'Staff advisor 42'),
  ('00000000-0000-0000-0000-0000000042b7', null, null, 'marketing', true, 'Staff marketing 42'),
  ('00000000-0000-0000-0000-0000000042b8', null, null, 'hr', true, 'Staff hr 42'),
  ('00000000-0000-0000-0000-0000000042b9', null, null, 'read_only', true, 'Staff read_only 42');

create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into test_helpers.personas values
  ('no profile', '{"sub":"00000000-0000-0000-0000-0000000042a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin', '{"sub":"00000000-0000-0000-0000-0000000042c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin', '{"sub":"00000000-0000-0000-0000-0000000042b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal', '{"sub":"00000000-0000-0000-0000-0000000042b0","role":"authenticated"}', null),
  ('superadmin, anon role', '{"sub":"00000000-0000-0000-0000-0000000042b0","role":"anon","aal":"aal2"}', null),
  ('aal2, no sub', '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims', '{}', null),
  ('brand user', '{"sub":"00000000-0000-0000-0000-0000000042a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin', '{"sub":"00000000-0000-0000-0000-0000000042b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops', '{"sub":"00000000-0000-0000-0000-0000000042b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales', '{"sub":"00000000-0000-0000-0000-0000000042b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance', '{"sub":"00000000-0000-0000-0000-0000000042b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist', '{"sub":"00000000-0000-0000-0000-0000000042b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech', '{"sub":"00000000-0000-0000-0000-0000000042b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor', '{"sub":"00000000-0000-0000-0000-0000000042b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing', '{"sub":"00000000-0000-0000-0000-0000000042b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr', '{"sub":"00000000-0000-0000-0000-0000000042b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only', '{"sub":"00000000-0000-0000-0000-0000000042b9","role":"authenticated","aal":"aal2"}', 'read_only');

create function test_helpers.be(p_who text) returns void language plpgsql as $$
begin
  if p_who in ('anon', 'service_role') then
    perform set_config('request.jwt.claims', format('{"role":"%s"}', p_who), true);
    execute format('set local role %I', p_who);
  else
    perform set_config('request.jwt.claims', (select claims from test_helpers.personas where who = p_who), true);
    execute 'set local role authenticated';
  end if;
end $$;
create function test_helpers.back() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;
grant select on test_helpers.personas to anon, authenticated, service_role;
grant execute on all functions in schema test_helpers to anon, authenticated, service_role;

-- ===== leads, seeded by the owner =====
insert into public.brand_markets (brand_id, market_code, currency, locale, live) values
  ('00000000-0000-0000-0000-0000000042f1', 'QX', 'EGP', 'ar-EG', true), ('00000000-0000-0000-0000-0000000042f1', 'QY', 'EGP', 'ar-EG', true);
insert into public.consent_texts (brand_id, market_code, version, text_en, text_ar)
select '00000000-0000-0000-0000-0000000042f1', m, 'v42', 'Test consent for {Brand}.', 'موافقة اختبار لـ {Brand}.' from unnest(array['QX', 'QY']) m;
insert into public.trims (id, brand_id, model_id, slug, name_en, name_ar) values
  ('00000000-0000-0000-0000-0000000042f3', '00000000-0000-0000-0000-0000000042f1', '00000000-0000-0000-0000-0000000042f2', 'trim-42', 'Trim 42', 'Trim 42');
-- Rows of other tests' or the seed's would change the counts.
delete from public.leads;
create table test_helpers.day as
  select date_trunc('day', now() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo' as today;
grant select on test_helpers.day to authenticated;
insert into public.leads (id, brand_id, market_code, full_name, phone, email, city, model_id, trim_id, preferred_time, type, status,
                          reference, source, consent_text_version, consent_at, submission_id, created_at)
select ('00000000-0000-0000-0000-0000000420' || v.n)::uuid, '00000000-0000-0000-0000-0000000042f1', v.market, 'Lead Person ' || v.n,
       v.phone, v.email, v.city, v.model::uuid, v.trim::uuid, v.pref, v.type::public.lead_type, v.status::public.lead_status, v.ref, v.source,
       'v42', date_trunc('minute', now()), gen_random_uuid(), (select today from test_helpers.day) + v.at
  from (values
    ('01', 'QX', '+999 100 000 4201', 'first.lead@client-42.test', 'City A', '00000000-0000-0000-0000-0000000042f2', '00000000-0000-0000-0000-0000000042f3', 'Saturday', 'test_drive', 'new', 'REF-42', 'consumer-form', interval '0'),
    ('02', 'QX', '+999100000 4201', null, null, null, null, null, 'quote', 'contacted', null, null, interval '-1 second'),
    ('03', 'QY', '0100004203', 'x@client-42.test', null, null, null, null, 'test_drive', 'new', null, null, interval '-6 days'),
    ('04', 'QX', '0100004204', null, null, null, null, null, 'test_drive', 'closed', null, null, interval '-6 days -1 second'),
    ('05', 'QX', '12345', null, null, null, null, null, 'interest', 'won', null, null, interval '-300 days')
  ) v(n, market, phone, email, city, model, trim, pref, type, status, ref, source, at);
create function test_helpers.lead(n text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000420' || n)::uuid $$;
create function test_helpers.acts() returns bigint language sql stable security definer as $$ select count(*) from ops.audit_log where area = 'leads' $$;
grant execute on all functions in schema test_helpers to anon, authenticated, service_role;

-- ---- 1. who may call ----
do $$
declare c record; p record; st text; want boolean; n int := 0;
begin
  for c in select * from (values
    ('r', 'admin_leads()'), ('r', 'admin_lead(test_helpers.lead(''01''))'),
    ('r', 'admin_reveal_lead_contact(test_helpers.lead(''01''), ''phone'')'), ('w', 'admin_export_leads()'),
    ('w', 'admin_set_lead_status(test_helpers.lead(''01''), ''new'')'), ('w', 'admin_add_lead_note(test_helpers.lead(''05''), ''Role note'')')) v(act, call) loop
    for p in select who, role from test_helpers.personas union all values ('anon', null), ('service_role', null) loop
      want := coalesce(p.role = any (case c.act when 'r' then array['superadmin', 'ops', 'sales', 'marketing'] else array['superadmin', 'ops'] end), false);
      if p.role is not null and want is distinct from (select case c.act when 'r' then x.access in ('r', 'rw') else x.access = 'rw' end
                                                         from app_auth.role_area_access x where x.role::text = p.role and x.area = 'leads') then
        raise exception 'FAIL: the owner''s table for % is not the one this test types', p.role;
      end if;
      perform test_helpers.be(p.who);
      st := test_helpers.state('select public.' || c.call);
      perform test_helpers.back();
      if want and st <> '' then raise exception 'FAIL: % refused % (state %)', c.call, p.who, st; end if;
      if not want and st <> '42501' then
        raise exception 'CRITICAL: % let % in (state %)', c.call, p.who, coalesce(nullif(st, ''), 'ok');
      end if;
      n := n + 1;
    end loop;
  end loop;
  -- One audit row for each of the four who may reveal and the two who may export.
  if test_helpers.acts() <> 6 then raise exception 'CRITICAL: % audit rows after 4 reveals and 2 exports', test_helpers.acts(); end if;
  raise notice 'PASS: % callers allowed or refused as the owner''s table says', n;
end $$;

-- ---- 2. masked reads, filters, figures ----
do $$
declare w text; r jsonb; d jsonb; k jsonb; day date := (now() at time zone 'Africa/Cairo')::date;
begin
  foreach w in array array['superadmin', 'ops', 'sales', 'marketing'] loop
    perform test_helpers.be(w);
    r := public.admin_leads();
    d := public.admin_lead(test_helpers.lead('01'));
    perform test_helpers.back();
    if (r::text || d::text) ~ '4201|4203|4204|12345|client-42|first[.]lead' then
      raise exception 'CRITICAL: a full phone or email reached % in a read', w; end if;
    if (r -> 'can_work')::boolean is distinct from (w in ('superadmin', 'ops')) or d -> 'can_work' <> r -> 'can_work' then
      raise exception 'CRITICAL: can_work for %', w; end if;
  end loop;
  if (select string_agg(right(x ->> 'id', 2), ',') from jsonb_array_elements(r -> 'leads') x) <> '01,02,03,04,05'
     or r ->> 'total' <> '5' or r ->> 'people' <> '4' then raise exception 'FAIL: the list: %', r; end if;
  if (r -> 'leads' -> 0) - 'id' - 'created_at' <> '{"full_name":"Lead Person 01","phone_masked":"+*******01","city":"City A","type":"test_drive",
       "status":"new","market_code":"QX","brand_name":"Brand 42","model_name":"Model 42","source":"consumer-form"}'::jsonb then
    raise exception 'FAIL: a list row: %', r -> 'leads' -> 0; end if;
  if d ->> 'email_masked' <> 'f***@***.test' or d ->> 'trim_name' <> 'Trim 42' or d ->> 'preferred_time' <> 'Saturday'
     or d ->> 'reference' <> 'REF-42' or d ->> 'consent_text_version' <> 'v42' then raise exception 'FAIL: the detail: %', d; end if;

  k := r -> 'kpis';
  if k <> '{"new_today":1,"new_today_by_type":{"test_drive":1},"awaiting_first_contact":2,"test_drives_7_days":2,"test_drives_7_days_before":1}'::jsonb then
    raise exception 'FAIL: the figures: %', k; end if;
  perform test_helpers.be('sales');
  if public.admin_leads('QX') -> 'kpis' <> '{"new_today":1,"new_today_by_type":{"test_drive":1},"awaiting_first_contact":1,"test_drives_7_days":1,"test_drives_7_days_before":1}'::jsonb
     or public.admin_leads('QX', 'interest') -> 'kpis' <> public.admin_leads('QX') -> 'kpis' then raise exception 'FAIL: the figures follow the market only'; end if;
  if public.admin_leads('QX') ->> 'total' <> '4' or public.admin_leads('QZ') ->> 'total' <> '0' or public.admin_leads('QZ') -> 'leads' <> '[]'::jsonb
     or public.admin_leads(null, 'test_drive') ->> 'total' <> '3' or public.admin_leads(null, 'test_drive', 'new') ->> 'total' <> '2'
     or public.admin_leads(null, null, null, day, day) ->> 'total' <> '1' or public.admin_leads(null, null, null, day - 1, day - 1) ->> 'total' <> '1'
     or public.admin_leads(null, null, null, day - 6, day) ->> 'total' <> '3' then raise exception 'FAIL: a filter'; end if;
  r := public.admin_leads(p_limit => 2, p_offset => 2);
  if (select string_agg(right(x ->> 'id', 2), ',') from jsonb_array_elements(r -> 'leads') x) <> '03,04' or r ->> 'total' <> '5' then
    raise exception 'FAIL: paging: %', r; end if;
  perform test_helpers.back();
  raise notice 'PASS: the reads are masked for every role; filters, paging, Cairo days and figures are exact';
end $$;

-- A lead's timeline: the captured entry, a note's words only for those who may write.
insert into public.lead_activities (brand_id, lead_id, actor_id, kind, payload, created_at) values
  ('00000000-0000-0000-0000-0000000042f1', test_helpers.lead('02'), null, 'note', '{"event":"captured","source":"consumer-form","consent_text_version":"v42"}', now() - interval '3 hours'),
  ('00000000-0000-0000-0000-0000000042f1', test_helpers.lead('02'), '00000000-0000-0000-0000-0000000042b0', 'note', '{"text":"Private words 42","visibility":"staff"}', now() - interval '2 hours'),
  ('00000000-0000-0000-0000-0000000042f1', test_helpers.lead('02'), '00000000-0000-0000-0000-0000000042b1', 'status_change', '{"from":"new","to":"contacted"}', now() - interval '1 hour');
do $$
declare t jsonb;
begin
  perform test_helpers.be('sales');
  t := public.admin_lead(test_helpers.lead('02')) -> 'timeline';
  -- Colleagues' names are for all staff since 20261231420000 (0082); a note's words aren't.
  if t::text ~ 'Private' or t -> 2 ->> 'actor_name' is distinct from 'Staff ops 42' then raise exception 'CRITICAL: a note reached sales, or a colleague''s name didn''t: %', t; end if;
  if (t -> 1 ->> 'note_withheld')::boolean is not true or (t -> 0 ->> 'note_withheld')::boolean then raise exception 'FAIL: note_withheld: %', t; end if;
  perform test_helpers.be('ops');
  t := public.admin_lead(test_helpers.lead('02')) -> 'timeline';
  if (select string_agg(x ->> 'event', ',') from jsonb_array_elements(t) x) <> 'captured,note,status_change'
     or t -> 0 ->> 'source' <> 'consumer-form' or (t -> 0 ->> 'by_staff')::boolean
     or t -> 1 ->> 'note' <> 'Private words 42' or t -> 1 ->> 'actor_name' is distinct from 'Staff superadmin 42' or not (t -> 1 ->> 'by_staff')::boolean
     or t -> 2 ->> 'to' <> 'contacted' or t -> 2 ->> 'actor_name' <> 'Staff ops 42' then raise exception 'FAIL: the timeline: %', t; end if;
  perform test_helpers.back();
  raise notice 'PASS: the timeline, with a note''s words only for those who may write leads';
end $$;

-- ---- 3. reveal and export, and what the audit log holds ----
do $$
declare r jsonb; a record; before bigint := test_helpers.acts(); n int;
begin
  perform test_helpers.be('ops');
  r := public.admin_reveal_lead_contact(test_helpers.lead('01'), 'phone', 'trace-42-reveal');
  if r <> '{"field":"phone","value":"+999 100 000 4201"}'::jsonb then raise exception 'FAIL: the reveal: %', r; end if;
  if public.admin_reveal_lead_contact(test_helpers.lead('01'), 'email') ->> 'value' <> 'first.lead@client-42.test' then raise exception 'FAIL: the email'; end if;
  perform test_helpers.back();
  if test_helpers.acts() <> before + 2 then raise exception 'CRITICAL: two reveals left % rows', test_helpers.acts() - before; end if;
  select * into a from ops.audit_log where trace_id = 'trace-42-reveal';
  if a.actor_id is distinct from '00000000-0000-0000-0000-0000000042b1' or a.actor <> a.actor_id::text or a.action <> 'lead.reveal_phone'
     or a.entity_type <> 'public.leads' or a.entity_id <> test_helpers.lead('01')::text or a.target <> a.entity_id
     or a.after <> '{"field":"phone"}'::jsonb or a.before is not null or a.area <> 'leads' then raise exception 'CRITICAL: the reveal''s audit row: %', a; end if;

  -- The export holds what the list counted, whole, without the notes.
  perform test_helpers.be('ops');
  r := public.admin_export_leads('QX', p_trace_id => 'trace-42-export');
  if r ->> 'leads' <> public.admin_leads('QX') ->> 'total' or r ->> 'people' <> public.admin_leads('QX') ->> 'people' or r ->> 'people' <> '3'
     or jsonb_array_length(r -> 'rows') <> 4 then raise exception 'FAIL: the export''s counts: %', r; end if;
  if r -> 'rows' -> 0 ->> 'phone' <> '+999 100 000 4201' or r -> 'rows' -> 0 ->> 'email' <> 'first.lead@client-42.test' then raise exception 'FAIL: an export row'; end if;
  if r::text ~ 'Private words' then raise exception 'CRITICAL: a note is in the export'; end if;
  perform test_helpers.back();
  select * into a from ops.audit_log where trace_id = 'trace-42-export';
  if a.action <> 'lead.export' or a.target <> '3 people' or a.entity_id is not null
     or a.after <> '{"people":3,"leads":4,"market":"QX"}'::jsonb then raise exception 'CRITICAL: the export''s audit row: %', a; end if;

  -- A call that fails leaves no row and gives no value.
  before := test_helpers.acts();
  perform test_helpers.be('ops');
  if test_helpers.state('select public.admin_reveal_lead_contact(test_helpers.lead(''02''), ''email'')') <> 'PT404'
     or test_helpers.state('select public.admin_reveal_lead_contact(gen_random_uuid(), ''phone'')') <> 'PT404'
     or test_helpers.state('select public.admin_export_leads(''QZ'')') <> 'PT404' then raise exception 'FAIL: nothing to give is not PT404'; end if;
  perform test_helpers.back();
  if test_helpers.acts() <> before then raise exception 'FAIL: a failed call left an audit row'; end if;
  raise notice 'PASS: a reveal and an export each leave exactly one audit row, of the act and not the data';
end $$;

-- ---- 4. the caps ----
do $$
declare i int; st text;
begin
  -- A fresh minute for take_staff_write each time, so it is these caps that answer.
  perform test_helpers.be('superadmin');   -- one reveal and one export already, from section 1
  for i in 1..29 loop perform public.admin_reveal_lead_contact(test_helpers.lead('01'), 'phone'); end loop;
  perform test_helpers.back(); delete from app_auth.staff_write_hits; perform test_helpers.be('superadmin');
  st := test_helpers.state('select public.admin_reveal_lead_contact(test_helpers.lead(''01''), ''email'')');
  if st <> 'PT429' then raise exception 'CRITICAL: a 31st reveal in an hour (state %)', coalesce(nullif(st, ''), 'ok'); end if;
  perform test_helpers.be('ops');
  if test_helpers.state('select public.admin_reveal_lead_contact(test_helpers.lead(''01''), ''phone'')') <> '' then raise exception 'FAIL: one person''s cap stopped another'; end if;
  perform test_helpers.back();
  -- 100 in 24 hours: ops has 4 in the hour; 96 more from earlier today, none of them in the hour.
  insert into ops.audit_log (at, actor, action, actor_id, area)
  select now() - interval '2 hours', 'x', 'lead.reveal_phone', '00000000-0000-0000-0000-0000000042b1', 'leads' from generate_series(1, 96);
  perform test_helpers.be('ops');
  if test_helpers.state('select public.admin_reveal_lead_contact(test_helpers.lead(''01''), ''phone'')') <> 'PT429' then raise exception 'CRITICAL: a 101st reveal in 24 hours'; end if;

  -- Exports: ops has made 2; a reveal's cap doesn't stop them.
  for i in 1..3 loop perform public.admin_export_leads('QX'); end loop;
  if test_helpers.state('select public.admin_export_leads(''QX'')') <> 'PT429' then raise exception 'CRITICAL: a 6th export in 24 hours'; end if;
  perform test_helpers.back();
  raise notice 'PASS: 30 reveals an hour, 100 in 24 hours and 5 exports in 24 hours, for each person';
end $$;

insert into public.leads (brand_id, market_code, full_name, phone, consent_text_version, consent_at, submission_id, created_at)
select '00000000-0000-0000-0000-0000000042f1', 'QY', 'Bulk ' || g, '0999' || g, 'v42', now(), gen_random_uuid(), now() - interval '30 days' from generate_series(1, 499) g;
do $$
begin
  perform test_helpers.be('superadmin');
  if public.admin_export_leads('QY') ->> 'leads' <> '500' then raise exception 'FAIL: 500 leads should export'; end if;
  if test_helpers.state('select public.admin_export_leads()') <> '22023' then raise exception 'CRITICAL: more than 500 leads exported'; end if;
  perform test_helpers.back();
  raise notice 'PASS: an export holds at most 500 leads';
end $$;

-- ---- 5. status, note, and today's writer ----
do $$
declare r jsonb; a record; jobs bigint; acts bigint; audits bigint; v uuid; again uuid; pay jsonb;
begin
  delete from app_auth.staff_write_hits;
  select count(*) into jobs from public.jobs;
  audits := test_helpers.acts();
  perform test_helpers.be('ops');
  r := public.admin_set_lead_status(test_helpers.lead('03'), 'scheduled', 'trace-42-status');
  if r <> jsonb_build_object('id', test_helpers.lead('03'), 'status', 'scheduled', 'changed', true) then raise exception 'FAIL: %', r; end if;
  perform test_helpers.back();
  if (select status::text from public.leads where id = test_helpers.lead('03')) <> 'scheduled' then raise exception 'FAIL: the status'; end if;
  select * into a from public.lead_activities where lead_id = test_helpers.lead('03');
  if a.kind::text <> 'status_change' or a.actor_id is distinct from '00000000-0000-0000-0000-0000000042b1'
     or a.payload <> '{"from":"new","to":"scheduled","trace_id":"trace-42-status"}'::jsonb then raise exception 'CRITICAL: the status''s activity: %', a; end if;
  select count(*) into acts from public.lead_activities;
  perform test_helpers.be('ops');
  if (public.admin_set_lead_status(test_helpers.lead('03'), 'scheduled') ->> 'changed')::boolean then raise exception 'FAIL: the same status is a change'; end if;
  perform test_helpers.back();
  if (select count(*) from public.lead_activities) <> acts then raise exception 'FAIL: no change was recorded as one'; end if;

  perform test_helpers.be('ops');
  r := public.admin_add_lead_note(test_helpers.lead('03'), E'  Call back 0100004203\nfirst.lead@client-42.test \n');
  perform test_helpers.back();
  select * into a from public.lead_activities where id = (r ->> 'id')::uuid;
  if a.kind::text <> 'note' or a.actor_id is distinct from '00000000-0000-0000-0000-0000000042b1'
     or a.payload <> jsonb_build_object('text', E'Call back 0100004203\nfirst.lead@client-42.test', 'visibility', 'staff') then raise exception 'FAIL: the note: %', a; end if;
  if (select count(*) from public.jobs) <> jobs then raise exception 'CRITICAL: a status change or a note queued a job'; end if;
  if test_helpers.acts() <> audits then raise exception 'FAIL: a status change or a note is copied into the audit log'; end if;

  -- capture_lead writes and replays as before, a changed status notwithstanding.
  pay := jsonb_build_object('brand_id', '00000000-0000-0000-0000-0000000042f1', 'market_code', 'QX', 'full_name', 'Captured 42', 'phone', '+999 100 000 4299',
    'type', 'quote', 'consent_text_version', 'v42', 'consent_at', now(), 'submission_id', '00000000-0000-0000-0000-000000042999');
  execute 'set local role service_role';
  v := public.capture_lead(pay);
  execute 'reset role';
  perform test_helpers.be('ops');
  perform public.admin_set_lead_status(v, 'contacted');
  if public.admin_lead(v) -> 'timeline' -> 0 ->> 'event' <> 'captured' and public.admin_lead(v) -> 'timeline' -> 1 ->> 'event' <> 'captured' then
    raise exception 'FAIL: a captured lead''s first entry'; end if;
  perform test_helpers.back();
  execute 'set local role service_role';
  again := public.capture_lead(pay);
  execute 'reset role';
  if again <> v or (select count(*) from public.jobs) <> jobs + 2 or (select status::text from public.leads where id = v) <> 'contacted' then
    raise exception 'FAIL: capture_lead changed'; end if;
  raise notice 'PASS: a status change and a note are recorded on the lead, queue nothing, and leave capture_lead as it was';
end $$;

-- Nothing personal in any leads row of the audit log.
do $$
declare bad text;
begin
  select string_agg(l::text, E'\n') into bad from ops.audit_log l
   where l.area = 'leads' and (to_jsonb(l) - 'at' - 'id')::text ~* '4201|4203|4204|12345|client-42|Lead Person|Bulk|Captured|Call back|Private|Role note';
  if bad is not null then raise exception 'CRITICAL: a person''s details are in the audit log: %', bad; end if;
  raise notice 'PASS: no phone, email, name or note is in the audit log';
end $$;

-- ---- 6. arguments, after access ----
do $$
declare s text; st text; id text := '''00000000-0000-0000-0000-000000042001''';
begin
  delete from app_auth.staff_write_hits;
  -- The caps are spent by now, and they answer before the export's filters: start that person afresh.
  perform test_helpers.be('superadmin');
  foreach s in array array[
    'admin_leads(''qx'')', 'admin_leads(''QXX'')', 'admin_leads('''')', 'admin_leads(null, ''trade_in'')', 'admin_leads(null, null, ''nurture'')',
    'admin_leads(p_from => ''2026-01-01'')', 'admin_leads(p_to => ''2026-01-01'')', 'admin_leads(p_from => ''2026-01-02'', p_to => ''2026-01-01'')',
    'admin_leads(p_from => ''2025-01-01'', p_to => ''2026-02-05'')', 'admin_leads(p_limit => 0)', 'admin_leads(p_limit => 101)', 'admin_leads(p_limit => null)',
    'admin_leads(p_offset => -1)', 'admin_leads(p_offset => 10001)', 'admin_leads(p_offset => null)', 'admin_lead(null)',
    'admin_reveal_lead_contact(' || id || ', ''full_name'')', 'admin_reveal_lead_contact(' || id || ', null)', 'admin_reveal_lead_contact(null, ''phone'')',
    'admin_export_leads(''qx'')', 'admin_export_leads(null, ''x'')', 'admin_export_leads(p_from => ''2026-01-01'')',
    'admin_set_lead_status(' || id || ', ''nurture'')', 'admin_set_lead_status(' || id || ', null)', 'admin_set_lead_status(null, ''new'')',
    'admin_add_lead_note(' || id || ', null)', 'admin_add_lead_note(' || id || ', E'' \n '')', 'admin_add_lead_note(' || id || ', repeat(''x'', 2001))', 'admin_add_lead_note(null, ''x'')'] loop
    st := test_helpers.state('select public.' || s);
    if st <> '22023' then raise exception 'FAIL: % is not refused as a bad argument (state %)', s, coalesce(nullif(st, ''), 'ok'); end if;
  end loop;
  foreach s in array array['admin_lead(gen_random_uuid())', 'admin_set_lead_status(gen_random_uuid(), ''new'')', 'admin_add_lead_note(gen_random_uuid(), ''x'')'] loop
    st := test_helpers.state('select public.' || s);
    if st <> 'PT404' then raise exception 'FAIL: % found something (state %)', s, coalesce(nullif(st, ''), 'ok'); end if;
  end loop;
  perform test_helpers.be('finance');
  if test_helpers.state('select public.admin_reveal_lead_contact(null, null)') <> '42501' then raise exception 'CRITICAL: a refused caller''s reveal was looked at first'; end if;
  perform test_helpers.be('sales');
  foreach s in array array['admin_export_leads(''x'')', 'admin_set_lead_status(null, null)', 'admin_add_lead_note(null, null)'] loop
    if test_helpers.state('select public.' || s) <> '42501' then raise exception 'CRITICAL: a refused caller''s arguments were looked at first: %', s; end if;
  end loop;
  perform test_helpers.back();
  raise notice 'PASS: bad arguments and missing leads refused, access first';
end $$;

-- ---- 7. owners, SECURITY DEFINER, search_path, EXECUTE; the tables stay closed ----
do $$
declare bad text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into bad
    from (values ('app_auth.matching_leads(text,text,text,date,date)', false, false, 's'), ('app_auth.lead_audit(text,text,uuid,jsonb)', false, false, 'v'),
                 ('app_auth.check_lead_access(text[],interval,integer,text)', false, false, 'v'), ('app_auth.lock_lead_access()', false, false, 'v'),
                 ('public.admin_leads(text,text,text,date,date,integer,integer)', true, true, 's'), ('public.admin_lead(uuid)', true, true, 's'),
                 ('public.admin_reveal_lead_contact(uuid,text,text)', true, true, 'v'), ('public.admin_export_leads(text,text,text,date,date,text)', true, true, 'v'),
                 ('public.admin_set_lead_status(uuid,text,text)', true, true, 'v'), ('public.admin_add_lead_note(uuid,text,text)', true, true, 'v')) v(sig, definer, auth, vol)
    join pg_proc p on p.oid = v.sig::regprocedure
   where pg_get_userbyid(p.proowner) <> 'postgres' or p.prosecdef <> v.definer or p.provolatile::text <> v.vol
      or coalesce(array_to_string(p.proconfig, ','), '') <> 'search_path=""'
      or has_function_privilege('authenticated', p.oid, 'EXECUTE') <> v.auth
      or has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('service_role', p.oid, 'EXECUTE');
  if bad is not null then raise exception 'CRITICAL: not as the migration says: %', bad; end if;
  -- One reveal or export at a time for a person: each takes the lock before it counts.
  select string_agg(p.oid::regprocedure::text, ', ') into bad from pg_proc p
   where p.oid in ('public.admin_reveal_lead_contact(uuid,text,text)'::regprocedure, 'public.admin_export_leads(text,text,text,date,date,text)'::regprocedure)
     and (strpos(p.prosrc, 'lock_lead_access') = 0 or strpos(p.prosrc, 'lock_lead_access') > strpos(p.prosrc, 'check_lead_access'));
  if bad is not null then raise exception 'CRITICAL: counts before it locks: %', bad; end if;
  if exists (select 1 from app_auth.browser_table_dml()) or exists (select 1 from app_auth.adopted_exposure()) then
    raise exception 'CRITICAL: a table is open to a browser role'; end if;
  raise notice 'PASS: owners, EXECUTE and search_path as the migration says; the tables stay closed';
end $$;

create table test_helpers.fp (k text primary key, v text);
create function test_helpers.fingerprint() returns text language sql stable as $$
  select md5(string_agg(x, E'\n' order by x)) from (
    select p.oid::regprocedure::text || ' ' || md5(p.prosrc) || ' ' || p.prosecdef || ' ' || p.provolatile::text
           || ' ' || coalesce(array_to_string(p.proconfig, ','), '') || ' ' || coalesce(p.proacl::text, '')
           || ' ' || pg_get_userbyid(p.proowner) || ' ' || pg_get_function_result(p.oid) as x
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts')
    union all
    select 'acl ' || c.oid::regclass || ' ' || coalesce(c.relacl::text, '') || ' ' || c.relrowsecurity
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts') and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
    union all
    select 'policy ' || polrelid::regclass || ' ' || polname
      from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts')
  ) s
$$;
insert into test_helpers.fp select 'catalogue', test_helpers.fingerprint();

\ir ../migrations/20261229100000_leads_inbox.sql
-- It puts its own reveal and detail back, so the later one follows, as in a fresh database.
\ir ../migrations/20261231230000_lead_reveal_readers.sql

do $$
begin
  if (select v from test_helpers.fp where k = 'catalogue') is distinct from test_helpers.fingerprint() then
    raise exception 'FAIL: another apply changed functions, grants or policies';
  end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
