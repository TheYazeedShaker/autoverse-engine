-- 0088_client_reports.test.sql
-- Migration 20261231480000_client_reports.sql (a client's monthly report: figures, note, one sending, the private link).
-- Proves:
--   1. each answers or refuses (42501) the ten roles, aal1, a switched-off profile, no profile, a brand user, anon and
--      the service role; the configurator server's two are its alone, and only anon has the link's; nobody reaches the tables;
--   2. the figures: Cairo's month, one client's cars only, our own visits and a car that opens by itself left out, places
--      with under 5 visits together, nothing but counts under 50, no name or phone, no comparison with a month that
--      wasn't all recorded, and pictures counted as the admin counts them;
--   3. a note until it is sent; a report is sent once, only for a month that is over, to an address we have, with the
--      figures that were looked at; then it stays as it was, whatever the events say later;
--   4. taken once and soon, settled once; failed is a draft again, unknown waits for a person;
--   5. the link opens its own report for 30 days, its key is kept nowhere, and any other key opens nothing;
--   6. the history never has the note, an address or a figure; bad arguments after the access check; another apply
--      changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;

create table test_helpers.personas (who text primary key, uid uuid, role text, aal text, active boolean);
insert into test_helpers.personas
select r, ('00000000-0000-0000-0000-0000000087b' || (n - 1))::uuid, r, 'aal2', true
  from unnest(array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only']) with ordinality x(r, n);
insert into test_helpers.personas values
  ('owner, one step', '00000000-0000-0000-0000-0000000087b0', null, 'aal1', true),
  ('owner, switched off', '00000000-0000-0000-0000-0000000087c0', 'superadmin', 'aal2', false),
  ('no profile', '00000000-0000-0000-0000-0000000087c1', null, 'aal2', true),
  ('brand user', '00000000-0000-0000-0000-0000000087c2', null, 'aal2', true);
insert into auth.users (id) select distinct uid from test_helpers.personas;
insert into public.brands (id, slug, name, status) values ('00000000-0000-0000-0000-0000000087f1', 'brand-87', 'Brand 87', 'draft');
insert into public.profiles (id, platform_role, active, display_name)
select uid, role::public.platform_role, active, 'Staff ' || who from test_helpers.personas where role is not null;
insert into public.profiles (id, brand_id, brand_role, active) values
  ('00000000-0000-0000-0000-0000000087c2', '00000000-0000-0000-0000-0000000087f1', 'brand_admin', true);

insert into accounts.organisations (id, name, name_ar, kind, status, currency, billing_email) values
  ('87000000-0000-0000-0000-00000000000a', 'CLIENT87 A', 'عميل', 'client', 'active', 'USD', 'Bills87@example.test'),
  ('87000000-0000-0000-0000-00000000000b', 'CLIENT87 B', null, 'client', 'active', 'USD', null),
  ('87000000-0000-0000-0000-00000000000c', 'CLIENT87 C, a small plan', null, 'client', 'active', 'USD', 'c87@example.test');
insert into accounts.organisation_brands (org_id, brand_id, market, added_at) values
  ('87000000-0000-0000-0000-00000000000a', 'b87a', 'eg', '2026-10-01'), ('87000000-0000-0000-0000-00000000000a', 'b87b', 'ae', '2026-11-20'),
  ('87000000-0000-0000-0000-00000000000b', 'b87x', null, '2026-10-01');
insert into accounts.cars (brand_id, model_id, brand_name, model_name, live) values
  ('b87a', 'one', 'Brand 87', 'One', true), ('b87b', 'two', 'Brand 87', 'Two', true), ('b87a', 'quiet', 'Brand 87', 'Quiet', true), ('b87a', 'gone', 'Brand 87', 'Gone', false), ('b87x', 'x', 'Other 87', 'X', true);
insert into ops.clients (brand_id, contact_email) values ('b87a', 'contact87@example.test');
insert into accounts.products (key, name) values ('dashboard', 'Dashboard'), ('studio', 'Studio') on conflict do nothing;
insert into accounts.features (key, product_key, label, kind) values
  ('dashboard.email_report', 'dashboard', 'Report', 'flag'), ('studio.enabled', 'studio', 'Studio', 'flag') on conflict do nothing;
insert into accounts.plans (id, name) values ('large87', 'Large 87'), ('small87', 'Small 87');
insert into accounts.plan_features (plan_id, feature_key, value) values
  ('large87', 'dashboard.email_report', 'true'), ('large87', 'studio.enabled', 'true'), ('small87', 'dashboard.email_report', 'false');
insert into accounts.subscriptions (org_id, plan_id, status, billing_cycle, currency, starts_on)
select o.id, case when o.name like '% C%' then 'small87' else 'large87' end, 'active', 'monthly', 'USD', '2026-10-01' from accounts.organisations o where o.name like 'CLIENT87%';

-- One visit: what it did, a minute after it opened.
create function test_helpers.visit(p_car text, p_at timestamptz, p_session text, p_did text default 'colour_changed', p_props jsonb default '{"colour":"Red87"}', p_site text default 'www.site87.test',
  p_city text default 'Cairo', p_view text default null, p_after interval default '1 minute') returns void language sql as $$
  insert into analytics.events (brand_id, model_id, session, at, kind, view, props, referrer_host, device, country, city)
  select split_part(p_car, '/', 1), split_part(p_car, '/', 2), p_session, x.at, x.kind, x.view, x.props, x.site, 'phone', 'EG', p_city
    from (values (p_at, 'opened', 'Exterior', null::jsonb, p_site), (p_at, 'seen', null, null, p_site), (p_at + p_after, p_did, p_view, p_props, p_site),
                 (p_at + p_after, 'time_spent', null, '{"seconds":60}', null)) x(at, kind, view, props, site) $$;
delete from analytics.events;
delete from ops.leads;
do $$
begin
  -- Everything was recorded from September, somewhere.
  perform test_helpers.visit('b87x/x', '2026-09-15 10:00+00', 'first');
  -- November: 52 visits in the middle of the month.
  perform test_helpers.visit('b87a/one', '2026-11-10 10:00+00'::timestamptz + i * interval '1 minute', 'a' || i, 'colour_changed', jsonb_build_object('colour', case when i <= 30 then 'Red87' else 'Blue87' end),
    case when i <= 45 then 'www.Site87.test' when i <= 48 then 'tiny87.test' end, case when i <= 40 then 'Cairo' when i <= 48 then 'Giza' else 'Tiny City' end) from generate_series(1, 52) i;
  -- The month's edges, in Cairo (UTC+2): the last second of October, the first of November, the last hour, December.
  perform test_helpers.visit('b87a/one', '2026-10-31 21:58:00+00', 'edge-oct', p_after => '59 seconds');
  perform test_helpers.visit('b87a/one', '2026-10-31 22:00:00+00', 'edge-first');
  perform test_helpers.visit('b87a/one', '2026-11-30 21:50:00+00', 'edge-last');
  perform test_helpers.visit('b87a/one', '2026-11-30 22:00:00+00', 'edge-dec');
  -- The other car, by its trim; and October's.
  perform test_helpers.visit('b87b/two', '2026-11-12 10:00+00'::timestamptz + i * interval '1 minute', 'b' || i, 'trim_changed', '{"trim":"Top87"}') from generate_series(1, 3) i;
  perform test_helpers.visit('b87b/two', '2026-10-12 10:00+00'::timestamptz + i * interval '1 minute', 'o' || i) from generate_series(1, 2) i;
  -- Not used: it opened on its interior by itself. Used: somebody opened it later.
  perform test_helpers.visit('b87a/one', '2026-11-13 10:00+00', 'by-itself', 'interior_opened', null, p_view => 'Interior', p_after => '1 second');
  -- Ours.
  perform test_helpers.visit('b87a/one', '2026-11-14 10:00+00'::timestamptz + i * interval '1 minute', 'ours' || i, p_props => '{"colour":"Ours87"}', p_site => s)
     from unnest(array['n-gen.nmesis.io', 'nmesis-showcase.vercel.app', 'localhost:3000', 'project-x.framercanvas.com', '192.168.1.4:80', 'com.slack']) with ordinality u(s, i);
  -- Another client's.
  perform test_helpers.visit('b87x/x', '2026-11-15 10:00+00'::timestamptz + i * interval '1 minute', 'x' || i) from generate_series(1, 7) i;
end $$;
insert into ops.leads (at, brand_id, model_id, kind, name, phone, email) values
  ('2026-11-05 10:00+00', 'b87a', 'one', 'test_drive', 'PERSON87', '0100087', 'person87@example.test'), ('2026-11-30 21:59+00', 'b87a', 'one', 'test_drive', 'PERSON87', '0100087', null),
  ('2026-11-30 22:01+00', 'b87a', 'one', 'test_drive', 'PERSON87', '0100087', null), ('2026-10-05 10:00+00', 'b87b', 'two', 'test_drive', 'PERSON87', '0100087', null),
  ('2026-11-05 10:00+00', 'b87a', 'one', 'build_price', 'PERSON87', '0100087', null), ('2026-11-05 10:00+00', 'b87x', 'x', 'test_drive', 'PERSON87', '0100087', null);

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
create function test_helpers.a() returns uuid language sql immutable as $$ select '87000000-0000-0000-0000-00000000000a'::uuid $$;
create function test_helpers.b() returns uuid language sql immutable as $$ select '87000000-0000-0000-0000-00000000000b'::uuid $$;
create function test_helpers.seen(p_org uuid default test_helpers.a()) returns timestamptz language sql volatile as $$ select updated_at from accounts.client_reports where org_id = p_org and month = '2026-11-01' $$;
create function test_helpers.one(p_who text default 'ops', p_org uuid default test_helpers.a(), p_month date default '2026-11-01') returns jsonb language sql volatile as $$
  select test_helpers.call(p_who, format('public.admin_client_report(%L, %L)', p_org, p_month)) $$;
create function test_helpers.save(p_who text, p_note text, p_seen timestamptz default test_helpers.seen(), p_lang text default 'en', p_org uuid default test_helpers.a(), p_trace text default null) returns jsonb language sql volatile as $$
  select test_helpers.call(p_who, format('public.admin_save_client_report(%L, ''2026-11-01'', %L, %L, %L, %L)', p_org, p_note, p_lang, p_seen, p_trace)) $$;
create function test_helpers.send(p_who text, p_to text default 'contact87@example.test', p_mark text default null, p_month date default '2026-11-01', p_org uuid default test_helpers.a(), p_trace text default null) returns jsonb language sql volatile as $$
  select test_helpers.call(p_who, format('public.admin_send_client_report(%L, %L, %L, ''SUBJECT87'', ''["LINE87"]'', %L, %L, %L)', p_org, p_month, p_to,
    coalesce(p_mark, test_helpers.one('superadmin', p_org, p_month) ->> 'figures_mark'), test_helpers.one('superadmin', p_org, p_month) ->> 'updated_at', p_trace)) $$;
create function test_helpers.take(p_send jsonb) returns jsonb language sql volatile as $$ select test_helpers.call('service_role', format('accounts.take_report_send(%L)', p_send ->> 'send_id')) $$;
create function test_helpers.finish(p_send jsonb, p_outcome text) returns jsonb language sql volatile as $$ select test_helpers.call('service_role', format('accounts.finish_report_send(%L, %L, ''code_87'')', p_send ->> 'send_id', p_outcome)) $$;
create function test_helpers.opens(p_key text, p_who text default 'anon') returns jsonb language sql volatile as $$ select test_helpers.call(p_who, format('public.client_report_by_link(%L)', p_key)) $$;

-- ---- 1. who may call ----
do $$
declare p record; v jsonb; c text; reads boolean; writes boolean; n int := 0; nobody constant text := '87000000-0000-0000-0000-0000000000ff';
begin
  for p in select who, case when active and aal = 'aal2' then role end as role from test_helpers.personas
           union all values ('anon', null), ('service_role', null) loop
    writes := coalesce(p.role = any (array['superadmin', 'ops']), false);
    reads := writes or coalesce(p.role = any (array['sales', 'finance', 'advisor', 'marketing', 'read_only']), false);
    v := test_helpers.call(p.who, 'public.admin_client_reports(''2026-11-01'')');
    if (jsonb_typeof(v) = 'array') <> reads or (not reads and test_helpers.is_not(v, '42501')) then raise exception 'CRITICAL: % and the list: %', p.who, v; end if;
    v := test_helpers.one(p.who, nobody::uuid);
    if test_helpers.is_not(v, case when reads then 'PT404' else '42501' end) then raise exception 'CRITICAL: % and one report: %', p.who, v; end if;
    foreach c in array array[
      format('public.admin_save_client_report(%L, ''2026-11-01'', ''x'', ''en'', null)', nobody),
      format('public.admin_send_client_report(%L, ''2026-11-01'', ''x'', ''x'', ''["x"]'', ''x'', null)', nobody),
      format('public.admin_settle_report_send(%L, false)', nobody)] loop
      v := test_helpers.call(p.who, c);
      if test_helpers.is_not(v, case when writes then 'PT404' else '42501' end) then raise exception 'CRITICAL: % and %: %', p.who, c, v; end if;
      n := n + 1;
    end loop;
    foreach c in array array[format('accounts.take_report_send(%L)', nobody), format('accounts.finish_report_send(%L, ''sent'')', nobody)] loop
      v := test_helpers.call(p.who, c);
      if (v is not distinct from '"42501"') = (p.who = 'service_role') then raise exception 'CRITICAL: % runs %: %', p.who, c, v; end if;
    end loop;
    if (test_helpers.opens(repeat('a', 64), p.who) is null) <> (p.who = 'anon') then raise exception 'CRITICAL: % and the link', p.who; end if;
    foreach c in array array['accounts.client_reports', 'accounts.report_sends'] loop
      if test_helpers.is_not(test_helpers.call(p.who, format('to_jsonb(count(*)) from %s', c)), '42501') then raise exception 'CRITICAL: % reads %', p.who, c; end if;
    end loop;
    if (test_helpers.one(p.who) ->> 'may_change')::boolean is distinct from (case when reads then writes end) then raise exception 'FAIL: % is told the wrong thing about changing', p.who; end if;
  end loop;
  if exists (select 1 from ops.audit_log where action like 'report.%') then raise exception 'FAIL: a call that changed nothing was recorded'; end if;
  raise notice 'PASS: % calls allowed or refused: the owner and operations, not sales', n;
end $$;

-- ---- 2. the figures ----
do $$
declare v jsonb; f jsonb; l jsonb; x jsonb; m date := date_trunc('month', now() at time zone 'Africa/Cairo')::date;
begin
  v := test_helpers.one();
  f := v #> '{figures,cars}';
  -- 52, the two edges and the other car's 3. Before: 2, and the last second of October.
  if f -> 'used' <> '57' or f -> 'used_before' <> '3' then raise exception 'FAIL: used, and the month before: % %', f -> 'used', f -> 'used_before'; end if;
  if f -> 'seen' <> 'null' or f -> 'seconds' <> '60' then raise exception 'FAIL: seen and time: % %', f -> 'seen', f -> 'seconds'; end if;
  if f -> 'test_drives' <> '2' or f -> 'test_drives_before' <> '1' then raise exception 'FAIL: test drives: % %', f -> 'test_drives', f -> 'test_drives_before'; end if;
  if jsonb_array_length(f -> 'days') <> 30 or f #> '{days,9}' <> '52' or f #> '{days,0}' <> '1' or f #> '{days,29}' <> '1' or jsonb_array_length(f -> 'days_before') <> 31 or f #> '{days_before,30}' <> '1'
     or (select sum(d::int) from jsonb_array_elements_text(f -> 'days') d) <> 57 then raise exception 'FAIL: the days: %', f -> 'days'; end if;
  if f -> 'cities' <> '{"Cairo, EG":45,"Giza, EG":8,"other":4}' then raise exception 'FAIL: the cities: %', f -> 'cities'; end if;
  if f -> 'sites' <> '{"site87.test":50,"other":3,"unknown":4}' then raise exception 'FAIL: the websites: %', f -> 'sites'; end if;
  if f -> 'countries' <> '{"EG":57}' or f -> 'devices' <> '{"phone":57}' or f -> 'colours' <> '{"Red87":32,"Blue87":22}' or f -> 'trims' <> '{"other":3}' then
    raise exception 'FAIL: countries, devices, colours or trims: %', f; end if;
  l := f -> 'list';
  if jsonb_array_length(l) <> 3 or (l -> 0) - 'name_ar' <> '{"brand":"b87a","model":"one","name":"Brand 87 One","market":"eg","used":54,"used_before":1,"seconds":60,"test_drives":2,"colour":"Red87"}'
     or l #>> '{1,model}' <> 'two' or l #> '{1,used}' <> '3' or l #> '{1,used_before}' <> '2' or l #>> '{2,model}' <> 'quiet' or l #> '{2,used}' <> '0' then raise exception 'FAIL: the cars: %', l; end if;
  if v::text ~ 'PERSON87|0100087|person87|Ours87|b87x|Other 87|CLIENT87 B|Tiny City|tiny87|nmesis|localhost|framercanvas' then raise exception 'CRITICAL: the report has something it must never have'; end if;
  if v ->> 'state' <> 'draft' or not (v ->> 'ready')::boolean or v -> 'addresses' <> '["contact87@example.test","bills87@example.test"]' then raise exception 'FAIL: where it stands: %', v - 'figures'; end if;

  -- Under 50: counts, and nothing else.
  f := test_helpers.one('ops', test_helpers.b()) #> '{figures,cars}';
  if f -> 'used' <> '7' or f ?| array['days', 'days_before', 'cities', 'countries', 'sites', 'devices', 'colours', 'trims'] or f #> '{list,0,colour}' <> 'null' then raise exception 'FAIL: a quiet month says more than it can: %', f; end if;
  -- What a stranger tells the configurator isn't repeated; a car that was switched off keeps its name; a brand that came
  -- after the month isn't in it; and seen is there once it was recorded.
  begin
    perform test_helpers.visit('b87a/quiet', '2026-11-21 10:00+00', 'stranger', p_props => '{"colour":"RUDE87"}');
    perform test_helpers.visit('b87a/gone', '2026-11-21 11:00+00', 'gone');
    f := test_helpers.one() #> '{figures,cars}';
    if f::text ~ 'RUDE87' or f #> '{colours,other}' <> '1' or not f -> 'list' @> '[{"model":"gone","name":"Brand 87 Gone","used":1}]' then raise exception 'CRITICAL: a stranger''s word, or a car without its name: %', f; end if;
    if test_helpers.one('ops', test_helpers.a(), '2026-12-01') #> '{figures,cars,seen}' <> '1' then raise exception 'FAIL: seen in December'; end if;
    update accounts.organisation_brands set added_at = '2026-12-05' where brand_id = 'b87b';
    f := test_helpers.one() #> '{figures,cars}';
    if f -> 'used' <> '56' or f::text ~ 'b87b' then raise exception 'CRITICAL: a brand brought another client''s month with it: %', f; end if;
    raise exception using errcode = 'ZZ087';
  exception when sqlstate 'ZZ087' then null; end;
  -- A month that wasn't all recorded is compared with nothing.
  begin
    delete from analytics.events where at < '2026-10-05';
    f := test_helpers.one() #> '{figures,cars}';
    if f -> 'used' <> '57' or f -> 'used_before' <> 'null' or f -> 'days_before' <> 'null' or f -> 'seconds_before' <> 'null' or f -> 'test_drives_before' <> 'null' or f #> '{list,0,used_before}' <> 'null' then
      raise exception 'FAIL: compared with a month that wasn''t all recorded: %', f; end if;
    raise exception using errcode = 'ZZ087';
  exception when sqlstate 'ZZ087' then null; end;
  -- A client with no car gets nothing about cars, and no N-Gen without N-Gen's own function.
  if app_auth.report_figures('87000000-0000-0000-0000-00000000000c', '2026-11-01') <> '{"format":1,"cars":null,"ngen":null}' then raise exception 'FAIL: a client with nothing: %', app_auth.report_figures('87000000-0000-0000-0000-00000000000c', '2026-11-01'); end if;

  -- N-Gen: only this client's, this month apart from the last, and a check or a plan isn't a picture.
  if to_regprocedure('accounts.studio_analytics(integer)') is null then
    execute $f$create function accounts.studio_analytics(p_days integer) returns jsonb language sql stable as $s$
      select jsonb_build_object('groups', (select jsonb_agg(jsonb_build_object('day', d, 'org', o, 'actor', a, 'action', act, 'car', car, 'n', n, 'tokens', t)) from (values
        (date_trunc('month', now() at time zone 'Africa/Cairo')::date, '87000000-0000-0000-0000-00000000000a', 'p1', 'Key visual', 'Car 87', 4, 96),
        (date_trunc('month', now() at time zone 'Africa/Cairo')::date, '87000000-0000-0000-0000-00000000000a', 'p2', 'Upscale 4K', null, 1, 10),
        (date_trunc('month', now() at time zone 'Africa/Cairo')::date, '87000000-0000-0000-0000-00000000000a', 'p3', 'Key visual check', 'Car 87', 4, 0),
        (date_trunc('month', now() at time zone 'Africa/Cairo')::date, '87000000-0000-0000-0000-00000000000a', 'p3', 'Auto Correct: planning the fix', 'Car 87', 9, 0),
        (date_trunc('month', now() at time zone 'Africa/Cairo')::date - 1, '87000000-0000-0000-0000-00000000000a', 'p1', 'Key visual', 'Car 87', 7, 1),
        (date_trunc('month', now() at time zone 'Africa/Cairo')::date, '87000000-0000-0000-0000-00000000000b', 'p9', 'Key visual', 'Car 99', 99, 99)) x(d, o, a, act, car, n, t)),
        'clients', '[{"id":"87000000-0000-0000-0000-00000000000a","name":"CLIENT87 A","balance":{"total":3410,"used":106,"period_to":"2027-02-13"}},{"id":"87000000-0000-0000-0000-00000000000b","balance":{"total":1}}]'::jsonb) $s$ $f$;
    x := app_auth.report_ngen(test_helpers.a(), m);
    if x - 'days' <> '{"pictures":5,"pictures_before":7,"tokens":106,"people":2,"cars":{"Car 87":4,"unknown":1},"left":3410,"used":106,"period_to":"2027-02-13"}' or x #> '{days,0}' <> '5' then raise exception 'FAIL: N-Gen: %', x; end if;
    if app_auth.report_mark(jsonb_build_object('ngen', x)) <> app_auth.report_mark(jsonb_build_object('ngen', x || '{"left":1,"used":2,"period_to":null}'))
       or app_auth.report_mark(jsonb_build_object('ngen', x)) = app_auth.report_mark(jsonb_build_object('ngen', x || '{"pictures":6}')) then raise exception 'FAIL: what counts as looked at'; end if;
    if app_auth.report_ngen('87000000-0000-0000-0000-00000000000c', m) is not null then raise exception 'FAIL: N-Gen for a client without it'; end if;
    drop function accounts.studio_analytics(integer);
  end if;
  raise notice 'PASS: one client''s Cairo month, and nothing it must never have';
end $$;

-- ---- 3 and 4. the note, one sending, and what is kept ----
do $$
declare v jsonb; s jsonb; t jsonb; mark text; k accounts.client_reports; e jsonb; seen timestamptz; now_month date := date_trunc('month', now() at time zone 'Africa/Cairo')::date;
begin
  v := test_helpers.call('read_only', 'public.admin_client_reports(''2026-11-01'')');
  if (select string_agg(x ->> 'name' || ':' || (x ->> 'state') || ':' || (x ->> 'has_address'), ' ' order by x ->> 'name') from jsonb_array_elements(v) x where x ->> 'name' like 'CLIENT87%') <> 'CLIENT87 A:draft:true CLIENT87 B:draft:false' then
    raise exception 'FAIL: the list: %', v; end if;

  v := test_helpers.save('ops', '  NOTE87 ', p_trace => 'trace-87-note');
  if not (v ->> 'changed')::boolean or test_helpers.one() ->> 'note' <> 'NOTE87' then raise exception 'FAIL: the note: %', v; end if;
  if (test_helpers.save('ops', 'NOTE87') ->> 'changed')::boolean then raise exception 'FAIL: the same note is a change'; end if;
  if test_helpers.is_not(test_helpers.save('superadmin', 'other', null), 'PT409') or test_helpers.is_not(test_helpers.save('superadmin', 'other', now() - interval '1 day'), 'PT409') then raise exception 'CRITICAL: somebody else''s note is lost'; end if;
  if test_helpers.is_not(test_helpers.save('ops', 'x', null, 'en', '87000000-0000-0000-0000-00000000000c'), 'PT409') then raise exception 'FAIL: a plan without the report'; end if;
  perform test_helpers.save('ops', ' ', p_lang => 'ar');
  if test_helpers.one() -> 'note' <> 'null' or test_helpers.one() ->> 'lang' <> 'ar' or test_helpers.one('ops', test_helpers.a(), '2026-12-01') ->> 'lang' <> 'ar' then raise exception 'FAIL: no note, or the next month''s language'; end if;
  perform test_helpers.save('ops', 'NOTE87');

  -- What can't be sent.
  mark := test_helpers.one() ->> 'figures_mark';
  if test_helpers.is_not(test_helpers.send('ops', 'stranger87@example.test'), 'PT409') then raise exception 'CRITICAL: sent to an address we don''t have'; end if;
  if test_helpers.is_not(test_helpers.send('ops', p_mark => 'other'), 'PT409') then raise exception 'CRITICAL: sent with figures nobody looked at'; end if;
  if test_helpers.is_not(test_helpers.send('ops', p_month => now_month), 'PT409') then raise exception 'FAIL: a month that isn''t over'; end if;
  if test_helpers.is_not(test_helpers.send('ops', p_org => test_helpers.b()), 'PT409') then raise exception 'FAIL: a client with no address'; end if;
  if exists (select 1 from accounts.report_sends) then raise exception 'CRITICAL: a refused sending was claimed'; end if;

  -- Claimed, and the server never took it: it can't have arrived, and it is a draft again.
  s := test_helpers.send('ops');
  if s ->> 'send_id' is null then raise exception 'FAIL: it can''t be sent: %', s; end if;
  if test_helpers.is_not(test_helpers.send('ops'), 'PT409') then raise exception 'CRITICAL: claimed twice'; end if;
  if test_helpers.is_not(test_helpers.call('ops', format('public.admin_settle_report_send(%L, true)', s ->> 'send_id')), 'PT409') then raise exception 'FAIL: one that never left arrived'; end if;
  update accounts.report_sends set asked_at = now() - interval '6 minutes' where id = (s ->> 'send_id')::uuid;
  if test_helpers.take(s) is not null then raise exception 'CRITICAL: taken after five minutes'; end if;
  v := test_helpers.call('superadmin', format('public.admin_settle_report_send(%L, false)', s ->> 'send_id'));
  if v ->> 'state' <> 'draft' or test_helpers.one() ->> 'note' <> 'NOTE87' then raise exception 'FAIL: not a draft again: %', v; end if;

  -- Failed: a draft again, and its key opens nothing.
  s := test_helpers.send('ops', 'BILLS87@example.test ');
  t := test_helpers.take(s);
  if test_helpers.opens(t ->> 'key') is null then raise exception 'FAIL: the link of an email on its way'; end if;
  perform test_helpers.finish(s, 'failed');
  if test_helpers.one() ->> 'state' <> 'draft' or test_helpers.opens(t ->> 'key') is not null then raise exception 'FAIL: after a failed email'; end if;

  -- Unknown: it waits for a person, and nothing else can be sent meanwhile.
  s := test_helpers.send('ops');
  t := test_helpers.take(s);
  if test_helpers.is_not(test_helpers.call('ops', format('public.admin_settle_report_send(%L, false)', s ->> 'send_id')), 'PT409') then raise exception 'CRITICAL: settled while it is on its way'; end if;
  perform test_helpers.finish(s, 'unknown');
  if test_helpers.is_not(test_helpers.send('ops'), 'PT409') then raise exception 'CRITICAL: sent again before anybody said'; end if;
  perform test_helpers.call('ops', format('public.admin_settle_report_send(%L, false)', s ->> 'send_id'));

  -- Sent.
  s := test_helpers.send('ops', p_trace => 'trace-87-sent');
  t := test_helpers.take(s);
  if t - 'key' <> '{"client":"CLIENT87 A","client_ar":"عميل","lang":"en","month":"2026-11-01","sent_to":"contact87@example.test","subject":"SUBJECT87","lines":["LINE87"]}' or t ->> 'key' !~ '^[0-9a-f]{64}$' then
    raise exception 'FAIL: what the server gets: %', t - 'key'; end if;
  if test_helpers.take(s) is not null then raise exception 'CRITICAL: taken twice'; end if;
  if test_helpers.finish(s, 'sent') ->> 'state' <> 'sent' or test_helpers.finish(s, 'failed') ->> 'state' <> 'sent' then raise exception 'CRITICAL: settled twice'; end if;
  select * into k from accounts.client_reports where org_id = test_helpers.a() and month = '2026-11-01';
  if k.state <> 'sent' or app_auth.report_mark(k.figures) <> mark or k.sent_by <> '00000000-0000-0000-0000-0000000087b1' then raise exception 'FAIL: what is kept'; end if;
  if test_helpers.is_not(test_helpers.save('superadmin', 'later'), 'PT409') then raise exception 'CRITICAL: a sent report''s note was changed'; end if;

  -- It stays, whatever the events say later.
  perform test_helpers.visit('b87a/one', '2026-11-20 10:00+00', 'late');
  v := test_helpers.one();
  if v #> '{figures,cars,used}' <> '57' or v ->> 'sent_by' is distinct from 'Staff ops' then raise exception 'CRITICAL: a sent report changed: %', v - 'figures'; end if;
  if test_helpers.opens(t ->> 'key') #> '{figures,cars,used}' <> '57' then raise exception 'CRITICAL: the link shows something else'; end if;

  -- To somebody else too: the same report, a link of its own; and failing doesn't take the first one back.
  e := test_helpers.send('superadmin', 'bills87@example.test');
  v := test_helpers.take(e);
  if test_helpers.opens(v ->> 'key') is distinct from (test_helpers.opens(t ->> 'key') || jsonb_build_object('link_ends_at', test_helpers.opens(v ->> 'key') -> 'link_ends_at')) then raise exception 'FAIL: the second link opens another report'; end if;
  perform test_helpers.finish(e, 'failed');
  select * into k from accounts.client_reports where org_id = test_helpers.a() and month = '2026-11-01';
  if k.state <> 'sent' or k.sent_by <> '00000000-0000-0000-0000-0000000087b1' or test_helpers.opens(t ->> 'key') is null or test_helpers.opens(v ->> 'key') is not null then raise exception 'CRITICAL: a second email that failed took the first one''s report back'; end if;

  -- ---- 5. the link ----
  v := test_helpers.opens(t ->> 'key');
  if (select string_agg(x, ' ' order by x) from jsonb_object_keys(v) x) <> 'client figures lang link_ends_at month note sent_at' or v ->> 'note' <> 'NOTE87' or v -> 'client' <> '{"name":"CLIENT87 A","name_ar":"عميل"}'
     or v::text ~ '@example|87000000-|SUBJECT87|Staff ' then raise exception 'CRITICAL: the link gives %', v - 'figures'; end if;
  if (v ->> 'link_ends_at')::timestamptz not between now() + interval '29 days 23 hours' and now() + interval '30 days 1 minute' then raise exception 'FAIL: the link ends %', v ->> 'link_ends_at'; end if;
  if exists (select 1 from accounts.report_sends r where r::text ~ (t ->> 'key')) or exists (select 1 from ops.audit_log l where l::text ~ (t ->> 'key')) then raise exception 'CRITICAL: the key is kept'; end if;
  if test_helpers.opens((select key_hash from accounts.report_sends where id = (s ->> 'send_id')::uuid)) is not null or test_helpers.opens(null) is not null or test_helpers.opens('') is not null
     or test_helpers.opens(upper(t ->> 'key')) is not null or test_helpers.opens((t ->> 'key') || ' ') is not null then raise exception 'CRITICAL: another key opens it'; end if;
  update accounts.report_sends set key_ends_at = now() - interval '1 second' where id = (s ->> 'send_id')::uuid;
  if test_helpers.opens(t ->> 'key') is not null then raise exception 'CRITICAL: the link works after its last day'; end if;
  raise notice 'PASS: sent once, kept as it was, and opened only by its key';
end $$;

-- ---- 6. the history, and bad arguments ----
do $$
declare c text; w text;
begin
  if not exists (select 1 from ops.audit_log where trace_id = 'trace-87-note' and action = 'report.changed' and after @> '{"has_note":true,"month":"2026-11-01"}')
     or not exists (select 1 from ops.audit_log where trace_id = 'trace-87-sent' and action = 'report.send_asked' and area = 'clients' and target = 'CLIENT87 A' and actor_id = '00000000-0000-0000-0000-0000000087b1' and entity_id = '87000000-0000-0000-0000-00000000000a:2026-11-01')
     or not exists (select 1 from ops.audit_log where action = 'report.sent') or not exists (select 1 from ops.audit_log where action = 'report.send_unknown') then raise exception 'FAIL: the history'; end if;
  if exists (select 1 from ops.audit_log l where l.action like 'report.%' and l::text ~ 'NOTE87|@example|SUBJECT87|LINE87|"used"') then raise exception 'CRITICAL: the history has words, an address or a figure'; end if;

  foreach c in array array[
    'admin_save_client_report(null, ''2026-11-01'', ''x'', ''en'', null)', 'admin_save_client_report(%1$L, ''2026-11-02'', ''x'', ''en'', null)', 'admin_save_client_report(%1$L, null, ''x'', ''en'', null)',
    'admin_save_client_report(%1$L, ''2026-10-01'', ''x'', ''en'', null)', 'admin_save_client_report(%1$L, ''2999-01-01'', ''x'', ''en'', null)', 'admin_save_client_report(%1$L, ''2026-11-01'', ''x'', ''fr'', null)',
    'admin_save_client_report(%1$L, ''2026-11-01'', ''x'', null, null)', 'admin_save_client_report(%1$L, ''2026-11-01'', repeat(''x'', 601), ''en'', null)',
    'admin_send_client_report(%1$L, ''2026-11-01'', ''x'', '''', ''["x"]'', ''x'', null)', 'admin_send_client_report(%1$L, ''2026-11-01'', ''x'', null, ''["x"]'', ''x'', null)',
    'admin_send_client_report(%1$L, ''2026-11-01'', ''x'', E''a\nBcc: b'', ''["x"]'', ''x'', null)', 'admin_send_client_report(%1$L, ''2026-11-01'', ''x'', repeat(''x'', 201), ''["x"]'', ''x'', null)',
    'admin_send_client_report(%1$L, ''2026-11-01'', ''x'', ''x'', null, ''x'', null)', 'admin_send_client_report(%1$L, ''2026-11-01'', ''x'', ''x'', ''[]'', ''x'', null)', 'admin_send_client_report(%1$L, ''2026-11-01'', ''x'', ''x'', ''{}'', ''x'', null)',
    'admin_send_client_report(%1$L, ''2026-11-01'', ''x'', ''x'', ''[5]'', ''x'', null)', 'admin_send_client_report(%1$L, ''2026-11-01'', ''x'', ''x'', ''[""]'', ''x'', null)', 'admin_send_client_report(%1$L, ''2026-11-01'', ''x'', ''x'', ''["1","2","3","4","5","6","7"]'', ''x'', null)',
    'admin_settle_report_send(null, true)', 'admin_settle_report_send(gen_random_uuid(), null)', 'admin_client_reports(null)', 'admin_client_report(%1$L, ''2026-11-15'')'] loop
    w := 'public.' || format(c, test_helpers.b());
    if test_helpers.is_not(test_helpers.call('superadmin', w), '22023') then raise exception 'FAIL: % isn''t refused as a bad argument: %', w, test_helpers.call('superadmin', w); end if;
    if test_helpers.is_not(test_helpers.call('hr', w), '42501') then raise exception 'CRITICAL: a refused caller''s arguments were looked at first: %', w; end if;
  end loop;
  if test_helpers.is_not(test_helpers.call('service_role', 'accounts.finish_report_send(gen_random_uuid(), ''odd'')'), '22023') then raise exception 'FAIL: the server''s arguments'; end if;
  begin
    delete from accounts.client_reports;
    raise exception 'CRITICAL: a report can be deleted';
  exception when others then if sqlerrm like 'CRITICAL%' then raise; end if; end;
  raise notice 'PASS: the history says who and what, and bad arguments are refused after the access check';
end $$;

-- ---- another apply ----
create view test_helpers.now_is as
  select p.oid::regprocedure::text as k, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') || p.proowner as v
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace, 'accounts'::regnamespace) and p.prokind = 'f'
  union all
  select 'rows', (select count(*) from ops.audit_log) || ' ' || (select md5(string_agg(r::text, ' ' order by r.org_id, r.month)) from accounts.client_reports r) || ' ' || (select md5(string_agg(s::text, ' ' order by s.id)) from accounts.report_sends s)
  union all
  select c.relname, coalesce(c.relacl::text, '') || c.relrowsecurity from pg_class c where c.oid in ('accounts.client_reports'::regclass, 'accounts.report_sends'::regclass);
create table test_helpers.was as select * from test_helpers.now_is;

\ir ../migrations/20261231480000_client_reports.sql

do $$
begin
  if exists (select * from test_helpers.was except select * from test_helpers.now_is) or exists (select * from test_helpers.now_is except select * from test_helpers.was) then
    raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
