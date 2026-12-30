-- 0072_role_notifications.test.sql
-- Migration 20261231320000_role_notifications.sql (each role's notifications in the bell).
-- Proves:
--   1. each of the ten roles is given its own kinds and nothing else, and nothing of an area it no longer reads;
--      aal1, a switched-off profile, no profile, a brand user, anon and the service role are refused (42501);
--   2. a lead's never has a name, phone, email or note, nor a city with a number in it; tokens say until when
--      only where there is a day; a brochure's never has its words;
--   3. a read mark is one person's, only for what they are given; a lead that waits is unread again, and one that
--      was called goes by itself;
--   4. only the server is given the urgent ones, of the last two days, and their two kinds can be switched off;
--   5. bad arguments (22023), at most 50, the table closed; another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;

create table test_helpers.personas (who text primary key, uid uuid, role text, aal text, active boolean);
insert into test_helpers.personas
select r, ('00000000-0000-0000-0000-0000000072b' || (n - 1))::uuid, r, 'aal2', true
  from unnest(array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only']) with ordinality x(r, n);
insert into test_helpers.personas values
  ('owner, one step', '00000000-0000-0000-0000-0000000072b0', null, 'aal1', true),
  ('owner, switched off', '00000000-0000-0000-0000-0000000072c0', 'superadmin', 'aal2', false),
  ('no profile', '00000000-0000-0000-0000-0000000072c1', null, 'aal2', true),
  ('brand user', '00000000-0000-0000-0000-0000000072c2', null, 'aal2', true);
insert into auth.users (id) select distinct uid from test_helpers.personas;
insert into public.brands (id, slug, name, status) values ('00000000-0000-0000-0000-0000000072f1', 'brand-72', 'Brand 72', 'draft');
insert into public.profiles (id, platform_role, active, display_name)
select uid, role::public.platform_role, active, 'Staff ' || who from test_helpers.personas where role is not null;
insert into public.profiles (id, brand_id, brand_role, active) values
  ('00000000-0000-0000-0000-0000000072c2', '00000000-0000-0000-0000-0000000072f1', 'brand_admin', true);

insert into public.brand_markets (brand_id, market_code, currency, locale) values ('00000000-0000-0000-0000-0000000072f1', 'QX', 'QXD', 'en-QX');
insert into public.models (id, brand_id, slug, name_en, name_ar)
select ('72000000-0000-0000-0001-00000000000' || n)::uuid, '00000000-0000-0000-0000-0000000072f1', 'car-' || n, 'Car ' || n, 'Car ' || n from generate_series(1, 5) n;
insert into public.configurator_cars (brand_id, model_id, brand_key, model_key, market_code, is_main, brand_name, model_name)
select '00000000-0000-0000-0000-0000000072f1', ('72000000-0000-0000-0001-00000000000' || n)::uuid, 'brand-72', 'car-' || n, 'QX', true, 'Brand 72', 'Car ' || n from generate_series(1, 5) n;

insert into public.consent_texts (brand_id, market_code, version, text_en, text_ar) values ('00000000-0000-0000-0000-0000000072f1', 'QX', 'v72', 'Test consent for {Brand}.', 'موافقة اختبار لـ {Brand}.');

-- Leads: SECRET marks what must never come back.
delete from public.leads; delete from ops.leads;
insert into public.leads (id, brand_id, model_id, market_code, full_name, phone, email, city, type, status, consent_text_version, consent_at, submission_id, created_at)
select ('72000000-0000-0000-0002-00000000000' || v.n)::uuid, '00000000-0000-0000-0000-0000000072f1', case when v.n <> 3 then '72000000-0000-0000-0001-000000000001'::uuid end, 'QX',
       'SECRET Person', '+999 100 000 72' || v.n, 'secret@client-72.test', v.city, 'test_drive', v.status::public.lead_status, 'v72', now(), gen_random_uuid(), now() - v.age
  from (values (1, 'Quay City', 'new', interval '2 hours'), (2, 'Call 0999 7272', 'new', interval '30 hours'), (3, 'me@client-72.test', 'new', interval '10 days'),
               (4, 'Quay City', 'contacted', interval '3 hours'), (5, 'Quay City', 'new', interval '31 days')) v(n, city, status, age);
insert into ops.leads (id, at, brand_id, model_id, kind, name, phone, email, city, status, notes) overriding system value values
  (7201, now() - interval '3 hours', 'brand-72', 'car-2', 'build_price', 'SECRET Older', '+999 100 000 7209', 'secret@client-72.test', ' Port Town ', 'new', 'SECRET note'),
  (7202, now() - interval '25 hours', 'brand-72', 'unknown-car', 'test_drive', 'SECRET Older', '+999 100 000 7209', null, null, 'new', null),
  (7203, now() - interval '25 hours', 'brand-72', 'car-2', 'test_drive', 'SECRET Older', '+999 100 000 7209', null, null, 'booked', null);

-- Clients: A at 20%, B with none left on a trial with no last day, C at 21%, D our own, E paused, F low but for a pack, 0 with none in its plan, 1 low on a trial that ends.
insert into accounts.products (key, name) values ('studio', 'Studio') on conflict (key) do nothing;
insert into accounts.features (key, product_key, label, kind, sort) values ('studio.credits_monthly', 'studio', 'Credits', 'number', 2) on conflict (key) do nothing;
insert into accounts.plans (id, name) values ('plan-72', 'Plan 72'), ('none-72', 'None 72');
insert into accounts.plan_features (plan_id, feature_key, value) values ('plan-72', 'studio.credits_monthly', '1000');
delete from accounts.invoices; delete from accounts.organisations;
insert into accounts.organisations (id, name, kind, status)
select ('72000000-0000-0000-0003-00000000000' || v.n)::uuid, 'Client72 ' || v.n, v.kind, v.status
  from (values ('a', 'client', 'active'), ('b', 'client', 'trial'), ('c', 'client', 'active'), ('d', 'internal', 'active'), ('e', 'client', 'active'), ('f', 'client', 'active'), ('0', 'client', 'active'), ('1', 'client', 'trial')) v(n, kind, status);
insert into accounts.subscriptions (org_id, plan_id, status, starts_on)
select ('72000000-0000-0000-0003-00000000000' || v.n)::uuid, v.plan, v.status, (now() at time zone 'Africa/Cairo')::date - 5
  from (values ('a', 'plan-72', 'active'), ('b', 'plan-72', 'trial'), ('c', 'plan-72', 'active'), ('d', 'plan-72', 'active'), ('e', 'plan-72', 'paused'), ('f', 'plan-72', 'active'), ('0', 'none-72', 'active'), ('1', 'plan-72', 'trial')) v(n, plan, status);
update accounts.subscriptions set trial_ends_on = (now() at time zone 'Africa/Cairo')::date + 2 where org_id = '72000000-0000-0000-0003-000000000001';
insert into accounts.usage_ledger (org_id, product_key, credits, at)
select ('72000000-0000-0000-0003-00000000000' || v.n)::uuid, 'studio', v.credits, now() - interval '4 hours'
  from (values ('a', -800), ('b', -100000), ('c', -790), ('d', -1000), ('e', -1000), ('f', -1000), ('1', -900)) v(n, credits);
insert into accounts.credit_packs (org_id, credits, expires_on) values ('72000000-0000-0000-0003-00000000000f', 500, current_date + 30);

-- Invoices: one late, one due today, one paid, one not sent.
insert into accounts.invoices (id, number, org_id, status, issue_date, due_date, total)
select ('72000000-0000-0000-0004-00000000000' || v.n)::uuid, 'NM-2026-720' || v.n, '72000000-0000-0000-0003-00000000000a', v.status, t.d - 40, t.d - v.late, 772
  from (select (now() at time zone 'Africa/Cairo')::date as d) t, (values (1, 'sent', 1), (2, 'sent', 0), (3, 'paid', 9), (4, 'draft', 9)) v(n, status, late);

-- Brochures: car 1 looks complete, 2 misses its photos, 3 is live, 4 is live and changed since, 5 has nothing.
delete from brochures.published; delete from brochures.model_copy; delete from brochures.model_specs; delete from brochures.model_assets;
insert into brochures.brand_kits (brand_id, market, design, kit) values ('brand-72', 'QX', 'plain-v1', '{}');
insert into brochures.model_copy (brand_id, model_id, market, copy, updated_at)
select 'brand-72', 'car-' || n, 'QX', '{"name":"SECRET","title":["SECRET"],"meta":{"title":"SECRET"},"sections":[{"id":"hero","lede":"SECRET"}]}', now() - interval '5 hours' from generate_series(1, 4) n;
insert into brochures.model_specs (brand_id, model_id, figures, updated_at)
select 'brand-72', 'car-' || n, '{"top":{"range":{"value":"SECRET","confirmedBy":"SECRET","confirmedAt":"2026-12-20"}}}', now() - interval '6 hours' from generate_series(1, 4) n;
insert into brochures.model_assets (brand_id, model_id, photos, updated_at)
select 'brand-72', 'car-' || n, '{"galleryLead":{"name":"SECRET"}}', now() - interval '7 hours' from unnest(array[1, 3, 4]) n;
insert into brochures.published (brand_id, market, model_id, design, payload, at) values
  ('brand-72', 'QX', 'car-3', 'plain-v1', '{"design":"plain-v1","brand":{"id":"brand-72"}}', now() - interval '1 hour'), ('brand-72', 'QX', 'car-4', 'plain-v1', '{"design":"plain-v1","brand":{"id":"brand-72"}}', '2026-12-10 00:00:00+00');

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

create function test_helpers.mine(p_who text) returns jsonb language sql as $$
  select test_helpers.call(p_who, '(select coalesce(jsonb_agg(x), ''[]'') from public.admin_notifications() x)') $$;
create function test_helpers.keys(p jsonb) returns text language sql as $$
  select coalesce(string_agg(replace(replace(x ->> 'key', '72000000-0000-0000-000', '#'), '-00000000000', '/'), ' ' order by x ->> 'key' collate "C"), '') from jsonb_array_elements(p) x $$;
create function test_helpers.one(p jsonb, p_key text) returns jsonb language sql as $$ select x from jsonb_array_elements(p) x where x ->> 'key' like p_key || '%' $$;
create table test_helpers.per as select (now() at time zone 'Africa/Cairo')::date - 5 as d;

-- ---- 1. who gets which ----
do $$
declare p record; v jsonb; n int := 0; d text := (select d::text from test_helpers.per);
  leads text := 'lead_new:#2/1 lead_new:older-7201 lead_waiting:#2/2 lead_waiting:#2/3 lead_waiting:older-7202';
  tokens text := 'tokens_low:#3/1:' || d || ' tokens_low:#3/a:' || d || ' tokens_out:#3/b:' || d;
  pages text := 'brochure_check:#1/1:QX:new brochure_check:#1/4:QX:1796860800';
begin
  for p in select who, case when active and aal = 'aal2' then role end as role from test_helpers.personas
           union all values ('anon', null), ('service_role', null) loop
    v := test_helpers.mine(p.who);
    if p.role is null then
      if test_helpers.is_not(v, '42501') then raise exception 'CRITICAL: % let in: %', p.who, v; end if;
      if test_helpers.is_not(test_helpers.call(p.who, 'public.admin_mark_notifications_read(array[''x:1''])'), '42501') then raise exception 'CRITICAL: % may mark', p.who; end if;
    elsif jsonb_typeof(v) <> 'array' or test_helpers.keys(v) <> (case p.role when 'superadmin' then pages || ' ' || leads || ' ' || tokens when 'sales' then leads
            when 'finance' then 'invoice_late:#4/1' when 'ops' then tokens when 'marketing' then pages else '' end) then
      raise exception 'CRITICAL: % is given: %', p.who, test_helpers.keys(v); end if;
    n := n + 1;
  end loop;
  raise notice 'PASS: % callers, each given its own and nothing else', n;
end $$;

-- Named here isn't enough: the role has to read the area.
do $$
begin
  update app_auth.role_area_access set access = 'none' where (role, area) in (('sales', 'leads'), ('finance', 'finance'), ('ops', 'clients'), ('marketing', 'brochures'));
  if test_helpers.mine('sales') || test_helpers.mine('finance') || test_helpers.mine('ops') || test_helpers.mine('marketing') <> '[]' then raise exception 'CRITICAL: given without the area'; end if;
  update app_auth.role_area_access set access = 'r' where (role, area) in (('sales', 'leads'), ('marketing', 'brochures'));
  update app_auth.role_area_access set access = 'rw' where (role, area) in (('finance', 'finance'), ('ops', 'clients'));
  raise notice 'PASS: a role that no longer reads an area is given nothing of it';
end $$;

-- ---- 2. what each says (without the times: 42.39997 has a phone's 999 in it) ----
do $$
declare v jsonb := test_helpers.mine('superadmin'); x jsonb; t date := (now() at time zone 'Africa/Cairo')::date;
begin
  if pg_catalog.regexp_replace(v::text, '"at": "[^"]*"', '', 'g') ~* 'SECRET|999|client-72|@' then raise exception 'CRITICAL: a person''s details, or a brochure''s words: %', v; end if;
  x := test_helpers.one(v, 'lead_new:72');
  if x ->> 'lead' <> '72000000-0000-0000-0002-000000000001' or x ->> 'brand' <> 'Brand 72' or x ->> 'car' <> 'Car 1' or x ->> 'city' <> 'Quay City' or x ->> 'lead_type' <> 'test_drive' or x ->> 'market' <> 'QX'
     or (x ->> 'urgent')::boolean then raise exception 'FAIL: a new lead: %', x; end if;
  x := test_helpers.one(v, 'lead_new:older');
  if x ->> 'lead' <> 'older-7201' or x ->> 'car' <> 'Car 2' or x ->> 'lead_type' <> 'quote' or x ->> 'city' <> 'Port Town' then raise exception 'FAIL: an older form''s: %', x; end if;
  x := test_helpers.one(v, 'lead_waiting:72000000-0000-0000-0002-000000000002');
  if not (x ->> 'urgent')::boolean or x -> 'city' <> 'null' or abs(extract(epoch from now() - interval '6 hours' - (x ->> 'at')::timestamptz)) > 1 then raise exception 'FAIL: a waiting one: %', x; end if;
  if test_helpers.one(v, 'lead_waiting:older') ->> 'car' <> 'unknown-car' then raise exception 'FAIL: a car the Catalogue doesn''t have'; end if;
  x := test_helpers.one(v, 'tokens_low:72000000-0000-0000-0003-000000000001');
  if (x ->> 'until')::date is distinct from t + 2 or (x ->> 'renews')::boolean then raise exception 'FAIL: a trial that ends: %', x; end if;
  x := test_helpers.one(v, 'tokens_low:72000000-0000-0000-0003-00000000000a');
  if x ->> 'client' <> 'Client72 a' or (x ->> 'tokens_left')::numeric <> 200 or (x ->> 'until')::date <> (t - 5 + interval '1 month')::date - 1 or not (x ->> 'renews')::boolean or (x ->> 'urgent')::boolean then raise exception 'FAIL: tokens low: %', x; end if;
  x := test_helpers.one(v, 'tokens_out');
  if (x ->> 'tokens_left')::numeric <> 0 or x -> 'until' <> 'null' or (x ->> 'renews')::boolean or not (x ->> 'urgent')::boolean then raise exception 'FAIL: a trial with no last day: %', x; end if;
  if (test_helpers.one(v, 'brochure_check:72000000-0000-0000-0001-000000000001') ->> 'changed_since')::boolean or not (test_helpers.one(v, 'brochure_check:72000000-0000-0000-0001-000000000004') ->> 'changed_since')::boolean then raise exception 'FAIL: the brochures'; end if;
  x := test_helpers.mine('finance') -> 0;
  if x ->> 'invoice_number' <> 'NM-2026-7201' or x ->> 'client' <> 'Client72 a' or (x ->> 'until')::date <> t - 1 or x::text ~ '772' then raise exception 'FAIL: a late invoice: %', x; end if;
  if (select jsonb_agg(e -> 'at' order by (e ->> 'at')::timestamptz desc) from jsonb_array_elements(v) e) <> (select jsonb_agg(e -> 'at') from jsonb_array_elements(v) e) then raise exception 'FAIL: not newest first'; end if;
  raise notice 'PASS: each says what it is about, and never who asked';
end $$;

-- ---- 3. read is each person's own ----
do $$
declare k text := 'lead_waiting:older-7202'; v jsonb; n bigint;
begin
  select count(*) into n from ops.audit_log;
  v := test_helpers.call('sales', format('public.admin_mark_notifications_read(array[%L, ''lead_new:made-up'', ''tokens_out:x''])', k));
  if v <> '{"marked":1}' or (select count(*) from ops.notification_reads) <> 1 then raise exception 'CRITICAL: marked %', v; end if;
  if not (test_helpers.one(test_helpers.mine('sales'), k) ->> 'read')::boolean then raise exception 'FAIL: still unread'; end if;
  if (test_helpers.one(test_helpers.mine('superadmin'), k) ->> 'read')::boolean then raise exception 'CRITICAL: read for somebody else too'; end if;
  if test_helpers.call('sales', format('public.admin_mark_notifications_read(array[%L])', k)) <> '{"marked":0}' then raise exception 'FAIL: marked twice'; end if;
  -- A lead somebody read when it was new is unread again once it waits.
  perform test_helpers.call('sales', 'public.admin_mark_notifications_read(array[''lead_new:older-7201''])');
  update ops.leads set at = now() - interval '26 hours' where id = 7201;
  if (test_helpers.one(test_helpers.mine('sales'), 'lead_waiting:older-7201') ->> 'read')::boolean then raise exception 'FAIL: waiting, and read already'; end if;
  -- Called: it goes by itself. An old mark goes with the next one.
  update ops.leads set status = 'contacted' where id = 7201;
  if test_helpers.one(test_helpers.mine('sales'), 'lead_waiting:older-7201') is not null then raise exception 'FAIL: called, and still there'; end if;
  update ops.notification_reads set read_at = now() - interval '91 days' where key = 'lead_new:older-7201';
  perform test_helpers.call('sales', 'public.admin_mark_notifications_read(array[''x:1''])');
  if exists (select 1 from ops.notification_reads where key = 'lead_new:older-7201') then raise exception 'FAIL: an old mark stayed'; end if;
  if (select count(*) from ops.audit_log) <> n then raise exception 'FAIL: a read mark is in the change log'; end if;
  raise notice 'PASS: a mark is one person''s, only for what they are given, and a new reason is unread';
end $$;

-- ---- 4. the server's ----
do $$
declare v jsonb; w text;
begin
  foreach w in array array['superadmin', 'sales', 'anon'] loop
    if test_helpers.is_not(test_helpers.call(w, '(select jsonb_agg(x) from public.server_urgent_notices() x)'), '42501') then raise exception 'CRITICAL: % may ask for the server''s', w; end if;
  end loop;
  v := test_helpers.call('service_role', '(select jsonb_agg(x) from public.server_urgent_notices() x)');
  -- Not the one that passed 24 hours nine days ago.
  if test_helpers.keys(v) <> 'lead_waiting:#2/2 lead_waiting:older-7202 tokens_out:#3/b:' || (select d from test_helpers.per) then raise exception 'FAIL: the server''s: %', test_helpers.keys(v); end if;
  if pg_catalog.regexp_replace(v::text, '"at": "[^"]*"', '', 'g') ~* 'SECRET|999|client-72|@' then raise exception 'CRITICAL: a person''s details for an email: %', v; end if;
  if (app_auth.alert_kinds())[13:14] <> array['lead_waiting', 'tokens_out'] or cardinality(app_auth.alert_kinds()) <> 14 then raise exception 'FAIL: the kinds'; end if;
  if jsonb_typeof(test_helpers.call('ops', 'public.admin_set_alert_kind(''lead_waiting'', false, true)')) <> 'object' then raise exception 'FAIL: a new kind can''t be switched off'; end if;
  raise notice 'PASS: only the server is given the urgent ones of the last two days, and both kinds can be switched';
end $$;

-- ---- 5. arguments, the cap and the table ----
do $$
declare s text;
begin
  foreach s in array array['null', quote_literal('{}'), 'array[''x:1'', null]', 'array(select ''x:'' || i from generate_series(1, 51) i)'] loop
    if test_helpers.is_not(test_helpers.call('hr', 'public.admin_mark_notifications_read(' || s || ')'), '22023') then raise exception 'FAIL: % isn''t refused', s; end if;
  end loop;
  insert into ops.leads (brand_id, model_id, name, phone, status) select 'brand-72', 'car-2', 'SECRET', '+999', 'new' from generate_series(1, 60);
  if jsonb_array_length(test_helpers.mine('sales')) <> 50 then raise exception 'FAIL: more than 50'; end if;
  if exists (select 1 from unnest(array['anon', 'authenticated', 'service_role']) r where has_table_privilege(r, 'ops.notification_reads', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')) then raise exception 'CRITICAL: an API role can reach the marks'; end if;
  if exists (select 1 from app_auth.browser_table_dml()) or exists (select 1 from app_auth.adopted_exposure()) then raise exception 'CRITICAL: a table is open to a browser role'; end if;
  delete from public.profiles where id = '00000000-0000-0000-0000-0000000072b2';
  if exists (select 1 from ops.notification_reads where user_id = '00000000-0000-0000-0000-0000000072b2') then raise exception 'FAIL: a person who is gone left marks'; end if;
  raise notice 'PASS: bad arguments refused, at most 50, and the marks are closed';
end $$;

-- ---- 6. another apply ----
create view test_helpers.now_is as
  select p.oid::regprocedure::text as k, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') || p.proowner as v
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace) and p.prokind = 'f'
  union all
  select 'rows', (select count(*) from ops.audit_log) || ' ' || (select count(*) from ops.notification_reads);
create table test_helpers.was as select * from test_helpers.now_is;

\ir ../migrations/20261231320000_role_notifications.sql

do $$
begin
  if exists (select * from test_helpers.was except select * from test_helpers.now_is) or exists (select * from test_helpers.now_is except select * from test_helpers.was) then
    raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
