-- 0061_lead_reveal_readers.test.sql
-- Migration 20261231230000_lead_reveal_readers.sql (sales and marketing may show a lead's phone or email).
-- Proves:
--   1. for each of the ten roles, aal1, a switched-off profile, no profile, a brand user, anon and the
--      service role: the reveal answers owner, ops, sales and marketing, and everyone else gets 42501;
--   2. sales and marketing still can't export, change a status or add a note, and don't see a note's words;
--      nothing of theirs is written;
--   3. each reveal of theirs leaves one audit row, with who, which lead and which field, never the value;
--   4. the caps are the same for them: 30 an hour, 100 in 24 hours, each person's own;
--   5. can_reveal is on the detail of the four, which stays masked;
--   6. another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;

create table test_helpers.personas (who text primary key, uid uuid, role text, aal text not null default 'aal2', active boolean not null default true);
insert into test_helpers.personas (who, uid, role)
select r, ('00000000-0000-0000-0000-0000000061b' || (n - 1))::uuid, r
  from unnest(array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only']) with ordinality x(r, n);
insert into test_helpers.personas values
  ('sales, one step', '00000000-0000-0000-0000-0000000061b2', null, 'aal1', true),
  ('sales, switched off', '00000000-0000-0000-0000-0000000061c0', 'sales', 'aal2', false),
  ('no profile', '00000000-0000-0000-0000-0000000061c1', null, 'aal2', true),
  ('brand user', '00000000-0000-0000-0000-0000000061c2', null, 'aal2', true);

insert into auth.users (id) select distinct uid from test_helpers.personas;
insert into public.brands (id, slug, name, status) values ('00000000-0000-0000-0000-0000000061f1', 'brand-61', 'Brand 61', 'draft');
insert into public.profiles (id, platform_role, active, display_name)
select uid, role::public.platform_role, active, 'Staff ' || who from test_helpers.personas where role is not null;
insert into public.profiles (id, brand_id, brand_role, active) values
  ('00000000-0000-0000-0000-0000000061c2', '00000000-0000-0000-0000-0000000061f1', 'brand_admin', true);
insert into public.brand_markets (brand_id, market_code, currency, locale, live) values
  ('00000000-0000-0000-0000-0000000061f1', 'QX', 'EGP', 'ar-EG', true);
insert into public.consent_texts (brand_id, market_code, version, text_en, text_ar) values
  ('00000000-0000-0000-0000-0000000061f1', 'QX', 'v61', 'Test consent for {Brand}.', 'موافقة اختبار لـ {Brand}.');
insert into public.leads (id, brand_id, market_code, full_name, phone, email, consent_text_version, consent_at, submission_id) values
  ('00000000-0000-0000-0000-000000006101', '00000000-0000-0000-0000-0000000061f1', 'QX', 'Lead Person 61', '+999 100 000 6101', 'lead61@client-61.test', 'v61', now(), gen_random_uuid());
insert into public.lead_activities (brand_id, lead_id, actor_id, kind, payload) values
  ('00000000-0000-0000-0000-0000000061f1', '00000000-0000-0000-0000-000000006101', '00000000-0000-0000-0000-0000000061b1', 'note', '{"text":"Private words 61","visibility":"staff"}');

create function test_helpers.be(p_who text) returns void language plpgsql as $$
declare p record;
begin
  select * into p from test_helpers.personas where who = p_who;
  perform set_config('request.jwt.claims', case when p_who in ('anon', 'service_role') then json_build_object('role', p_who)
    else json_build_object('sub', p.uid, 'role', 'authenticated', 'aal', p.aal) end::text, true);
  execute format('set local role %I', case when p_who in ('anon', 'service_role') then p_who else 'authenticated' end);
end $$;
-- What a call gives as one person: its answer, or its SQLSTATE.
create function test_helpers.call(p_who text, p_call text) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform test_helpers.be(p_who);
  begin
    execute 'select public.' || p_call into v;
  exception when others then
    v := to_jsonb(sqlstate);
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v;
end $$;
create function test_helpers.reveal(p_field text) returns text language sql immutable as $$
  select format('admin_reveal_lead_contact(''00000000-0000-0000-0000-000000006101'', %L, ''trace-61'')', p_field) $$;
create function test_helpers.lead() returns text language sql immutable as $$ select 'admin_lead(''00000000-0000-0000-0000-000000006101'')' $$;
grant select on test_helpers.personas to anon, authenticated, service_role;
grant execute on all functions in schema test_helpers to anon, authenticated, service_role;

-- ---- 1, 3, 5. who may reveal, what it leaves, and the detail ----
do $$
declare p record; v jsonb; d jsonb; n bigint; a record; may constant text[] := array['superadmin', 'ops', 'sales', 'marketing'];
begin
  for p in select who, uid from test_helpers.personas union all values ('anon', null::uuid), ('service_role', null) loop
    select count(*) into n from ops.audit_log;
    v := test_helpers.call(p.who, test_helpers.reveal('phone'));
    d := test_helpers.call(p.who, test_helpers.lead());
    if p.who = any (may) then
      if v <> '{"field":"phone","value":"+999 100 000 6101"}'::jsonb then raise exception 'FAIL: the reveal for %: %', p.who, v; end if;
      if test_helpers.call(p.who, test_helpers.reveal('email')) ->> 'value' <> 'lead61@client-61.test' then raise exception 'FAIL: the email for %', p.who; end if;
      if (select count(*) from ops.audit_log) <> n + 2 then raise exception 'CRITICAL: two reveals by % left % rows', p.who, (select count(*) from ops.audit_log) - n; end if;
      for a in select * from ops.audit_log where actor_id = p.uid loop
        if a.actor <> p.uid::text or a.action <> 'lead.reveal_' || (a.after ->> 'field') or a.after - 'field' <> '{}'::jsonb or a.before is not null
           or a.entity_type <> 'public.leads' or a.entity_id <> '00000000-0000-0000-0000-000000006101' or a.area <> 'leads' or a.trace_id <> 'trace-61'
           or to_jsonb(a)::text ~ '100 000|client-61|Lead Person' then raise exception 'CRITICAL: the audit row for %: %', p.who, a; end if;
      end loop;
      if d -> 'can_reveal' is distinct from 'true'::jsonb then raise exception 'FAIL: can_reveal for %', p.who; end if;
      if (d -> 'can_work')::boolean is distinct from (p.who in ('superadmin', 'ops')) then raise exception 'CRITICAL: can_work for %', p.who; end if;
      if (d - 'id' - 'timeline')::text ~ '6101|client-61' then raise exception 'CRITICAL: the detail isn''t masked for %', p.who; end if;
    else
      if v <> '"42501"'::jsonb or d <> '"42501"'::jsonb then raise exception 'CRITICAL: % got % and %', p.who, v, d; end if;
      if (select count(*) from ops.audit_log) <> n then raise exception 'FAIL: a refused reveal by % left a row', p.who; end if;
    end if;
  end loop;
  raise notice 'PASS: owner, ops, sales and marketing reveal, each with its audit row; everyone else is refused';
end $$;

-- ---- 2. nothing else opened ----
do $$
declare w text; c text; n bigint; acts bigint; begin
  select count(*) into n from ops.audit_log;
  select count(*) into acts from public.lead_activities;
  foreach w in array array['sales', 'marketing'] loop
    foreach c in array array['admin_export_leads()', 'admin_set_lead_status(''00000000-0000-0000-0000-000000006101'', ''won'')',
                             'admin_add_lead_note(''00000000-0000-0000-0000-000000006101'', ''x'')'] loop
      if test_helpers.call(w, c) <> '"42501"'::jsonb then raise exception 'CRITICAL: % may run %', w, c; end if;
    end loop;
    if test_helpers.call(w, test_helpers.lead())::text ~ 'Private words' then raise exception 'CRITICAL: a note''s words reached %', w; end if;
  end loop;
  if (select count(*) from ops.audit_log) <> n or (select count(*) from public.lead_activities) <> acts
     or (select status::text from public.leads where id = '00000000-0000-0000-0000-000000006101') <> 'new' then raise exception 'CRITICAL: a refused call wrote something'; end if;
  raise notice 'PASS: sales and marketing still can''t export, change a status, add a note or read one';
end $$;

-- ---- 4. the caps ----
do $$
declare i int; v jsonb;
begin
  for i in 3..30 loop   -- two each already
    v := test_helpers.call('sales', test_helpers.reveal('phone'));
    if v ->> 'value' is null then raise exception 'FAIL: reveal % in the hour: %', i, v; end if;
  end loop;
  delete from app_auth.staff_write_hits;   -- a fresh minute, so it is this cap that answers
  if test_helpers.call('sales', test_helpers.reveal('email')) <> '"PT429"'::jsonb then raise exception 'CRITICAL: a 31st reveal in an hour'; end if;
  if test_helpers.call('marketing', test_helpers.reveal('phone')) ->> 'value' is null then raise exception 'FAIL: one person''s cap stopped another'; end if;
  insert into ops.audit_log (at, actor, action, actor_id, area)   -- marketing has 3 in the hour
  select now() - interval '2 hours', 'x', 'lead.reveal_phone', '00000000-0000-0000-0000-0000000061b7', 'leads' from generate_series(1, 97);
  if test_helpers.call('marketing', test_helpers.reveal('phone')) <> '"PT429"'::jsonb then raise exception 'CRITICAL: a 101st reveal in 24 hours'; end if;
  raise notice 'PASS: 30 an hour and 100 in 24 hours, for each person';
end $$;

-- ---- 6. another apply ----
create view test_helpers.functions as
  select p.oid::regprocedure::text as sig, md5(pg_get_functiondef(p.oid)) as def, p.proacl::text as acl, p.proowner
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace) and p.prokind = 'f';
create table test_helpers.fp as select * from test_helpers.functions;

\ir ../migrations/20261231230000_lead_reveal_readers.sql

do $$
begin
  if exists (select * from test_helpers.fp except select * from test_helpers.functions)
     or (select count(*) from test_helpers.fp) <> (select count(*) from test_helpers.functions) then
    raise exception 'FAIL: another apply changed a function, its owner or its grants'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
