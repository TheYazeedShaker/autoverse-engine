-- 0078_clients_edit.test.sql
-- Migration 20261231380000_clients_edit.sql (changing a client, its brands and its people).
-- Proves:
--   1. all thirteen answer or refuse (42501) the ten roles, aal1, a switched-off profile, no profile, a brand user, anon
--      and the service role: owner, operations and sales only, before any argument is looked at;
--   2. a client is added once, changed only where asked, and not when somebody else saved first; notes with an amount
--      are neither shown to nor written over by somebody who may not see amounts;
--   3. archiving asks for the name, waits for the contract and the people, never takes our own organisation, deletes
--      nothing, and is undone to how it stood;
--   4. a brand is given to one client, its market changed and taken off as the screen showed it; the cars picked for a
--      client, its contract and every other client stay as they were;
--   5. a person is invited within the plan's seats, gets a role, is removed; an owner stays while others do;
--   6. each change leaves one history row that holds no address, note or contact; a refused one leaves none;
--   7. nobody reaches the helpers, and another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;

create table test_helpers.personas (who text primary key, uid uuid, role text, aal text, active boolean);
insert into test_helpers.personas
select r, ('00000000-0000-0000-0000-0000000078b' || (n - 1))::uuid, r, 'aal2', true
  from unnest(array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only']) with ordinality x(r, n);
insert into test_helpers.personas values
  ('owner, one step', '00000000-0000-0000-0000-0000000078b0', null, 'aal1', true),
  ('owner, switched off', '00000000-0000-0000-0000-0000000078c0', 'superadmin', 'aal2', false),
  ('no profile', '00000000-0000-0000-0000-0000000078c1', null, 'aal2', true),
  ('brand user', '00000000-0000-0000-0000-0000000078c2', null, 'aal2', true);
insert into auth.users (id) select distinct uid from test_helpers.personas;
-- The clients' people: d1 and d2 work, d3 hasn't confirmed an address yet.
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000078d1', 'one78@client-78.test', now()),
  ('00000000-0000-0000-0000-0000000078d2', 'Two78@client-78.test', now()),
  ('00000000-0000-0000-0000-0000000078d3', 'three78@client-78.test', null);
insert into public.brands (id, slug, name, status) values ('00000000-0000-0000-0000-0000000078f1', 'brand-78', 'Brand 78', 'draft');
insert into public.profiles (id, platform_role, active, display_name)
select uid, role::public.platform_role, active, 'Staff ' || who from test_helpers.personas where role is not null;
insert into public.profiles (id, brand_id, brand_role, active) values
  ('00000000-0000-0000-0000-0000000078c2', '00000000-0000-0000-0000-0000000078f1', 'brand_admin', true);

insert into accounts.organisations (id, name, kind, status, currency, billing_email, notes) values
  ('00000000-0000-0000-0000-0000000078a1', 'Client 78 A', 'client', 'trial', 'USD', 'bills78@client-78.test', 'Call before noon'),
  ('00000000-0000-0000-0000-0000000078a2', 'Client 78 B', 'client', 'active', 'EGP', null, 'Agreed 900 USD a month'),
  ('00000000-0000-0000-0000-0000000078a3', 'Ours 78', 'internal', 'active', 'USD', null, null);
insert into accounts.cars (brand_id, model_id, live) values
  ('free-78', 'm1', true), ('free-78', 'm2', true), ('free-78', 'm3', false), ('held-78', 'm1', true), ('held-78', 'm2', true);
insert into accounts.organisation_brands (org_id, brand_id, market) values ('00000000-0000-0000-0000-0000000078a2', 'held-78', 'eg');
insert into accounts.configurator_access (org_id, brand_id, model_id) values ('00000000-0000-0000-0000-0000000078a2', 'held-78', 'm1');
insert into accounts.products (key, name) values ('p-78', 'P') on conflict do nothing;
insert into accounts.features (key, product_key, label, kind) values ('studio.seats', 'p-78', 'Seats', 'number') on conflict (key) do nothing;
insert into accounts.plans (id, name) values ('plan-78', 'Plan 78');
insert into accounts.plan_features (plan_id, feature_key, value) values ('plan-78', 'studio.seats', '2');
insert into accounts.subscriptions (org_id, plan_id, status, currency) values ('00000000-0000-0000-0000-0000000078a2', 'plan-78', 'active', 'EGP');
create table test_helpers.contracts as select s.* from accounts.subscriptions s;
create table test_helpers.picked as select a.* from accounts.configurator_access a;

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
create function test_helpers.must(got jsonb, want text, what text) returns void language plpgsql as $$
begin if got is distinct from to_jsonb(want) then raise exception 'FAIL: %: % instead of %', what, got, want; end if; end $$;
create function test_helpers.fine(got jsonb, what text) returns jsonb language plpgsql as $$
begin if coalesce(jsonb_typeof(got), 'null') <> 'object' then raise exception 'FAIL: %: %', what, got; end if; return got; end $$;
create function test_helpers.a() returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-0000000078a1'::uuid $$;
create function test_helpers.b() returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-0000000078a2'::uuid $$;
create function test_helpers.d(n int) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000078d' || n)::uuid $$;
create function test_helpers.seen(p uuid) returns timestamptz language sql stable as $$ select updated_at from accounts.organisations where id = p $$;
create function test_helpers.rows78() returns bigint language sql stable as $$ select count(*) from ops.audit_log where action like 'client.%' or entity_type = 'accounts.organisation_brands' $$;

-- ---- 1. who may call. With arguments that are all null: in, it answers 22023; out, always 42501. ----
do $$
declare p record; f text; v jsonb; want boolean; n int := 0;
begin
  for p in select who, case when active and aal = 'aal2' then role end as role from test_helpers.personas
           union all values ('anon', null), ('service_role', null) loop
    want := coalesce(p.role = any (array['superadmin', 'ops', 'sales']), false);
    foreach f in array array['admin_client_to_edit(null)', 'admin_add_client(null)', 'admin_update_client(null, null, null)',
        'admin_archive_client(null, null, null)', 'admin_bring_back_client(null, null)', 'admin_add_client_brand(null, null, null)',
        'admin_change_client_brand_market(null, null, null, null)', 'admin_take_off_client_brand(null, null, null)',
        'admin_set_brand_contact(null, null, null, null)', 'admin_set_client_person_role(null, null, null, null)',
        'admin_remove_client_person(null, null, null)', 'client_people_invite(null, null, null)', 'client_people_resend(null, null)'] loop
      v := test_helpers.call(p.who, f);
      if v is distinct from to_jsonb(case when want then '22023' else '42501' end) then raise exception 'CRITICAL: % calling % got %', p.who, f, v; end if;
      n := n + 1;
    end loop;
  end loop;
  if test_helpers.rows78() <> 1 then raise exception 'CRITICAL: a refused call left a history row'; end if;  -- the fixture's own brand link
  raise notice 'PASS: % calls allowed or refused: owner, operations and sales only', n;
end $$;

-- ---- 2. the client ----
do $$
declare v jsonb; id uuid; h record; before jsonb; n bigint;
begin
  v := test_helpers.fine(test_helpers.call('sales', $q$admin_add_client('{"name":" New 78 ","country":"","billing_email":"new78@client-78.test"}', 'trace-78-added')$q$), 'adding');
  id := (v ->> 'id')::uuid;
  if (select to_jsonb(o) - array['id', 'created_at', 'updated_at'] from accounts.organisations o where o.id = (v ->> 'id')::uuid)
     <> '{"name":"New 78","name_ar":null,"kind":"client","country":null,"currency":"USD","billing_email":"new78@client-78.test","notes":null,"status":"active"}' then raise exception 'FAIL: what was added'; end if;
  select * into h from ops.audit_log where action = 'client.added';
  if h.actor_id <> '00000000-0000-0000-0000-0000000078b2' or h.trace_id <> 'trace-78-added' or h.area <> 'clients' or h.entity_id <> id::text
     or h.after <> '{"currency":"USD","status":"active","_changed":["billing_email","name"]}' then raise exception 'FAIL: the history of adding: %', to_jsonb(h); end if;
  perform test_helpers.must(test_helpers.call('ops', $q$admin_add_client('{"name":"new 78"}')$q$), 'PT409', 'the same name twice');
  perform test_helpers.must(test_helpers.call('ops', $q$admin_add_client('{"country":"X"}')$q$), '22023', 'no name');
  perform test_helpers.must(test_helpers.call('ops', $q$admin_add_client('{"name":" "}')$q$), '22023', 'an empty name');
  perform test_helpers.must(test_helpers.call('ops', $q$admin_add_client('{"name":"X78","status":"ended"}')$q$), '22023', 'a field that is not on the form');
  perform test_helpers.must(test_helpers.call('ops', $q$admin_add_client('{"name":"X78","currency":"QXD"}')$q$), '22023', 'another currency');
  perform test_helpers.must(test_helpers.call('ops', $q$admin_add_client('{"name":"X78","billing_email":"nobody"}')$q$), '22023', 'no address');
  perform test_helpers.must(test_helpers.call('ops', $q$admin_add_client('{"name":"X\n78"}')$q$), '22023', 'two lines');
  perform test_helpers.must(test_helpers.call('ops', format('admin_add_client(%L)', jsonb_build_object('name', repeat('x', 161)))), '22023', 'too long');

  -- Changed only where asked.
  select to_jsonb(o) into before from accounts.organisations o where o.id = test_helpers.a();
  v := test_helpers.fine(test_helpers.call('ops', format('admin_update_client(%L, %L, %L)', test_helpers.a(), '{"country":"Land 78","notes":"Line one\nLine two","name":"Client 78 A"}', test_helpers.seen(test_helpers.a()))), 'changing');
  if v ->> 'changed' <> 'true' or (select to_jsonb(o) from accounts.organisations o where o.id = test_helpers.a()) - 'updated_at'
     <> (before - 'updated_at') || '{"country":"Land 78","notes":"Line one\nLine two"}' then raise exception 'FAIL: more or less was changed'; end if;
  select * into h from ops.audit_log where action = 'client.changed';
  if h.before <> '{"country":null}' or h.after <> '{"country":"Land 78","_changed":["notes"]}' then raise exception 'CRITICAL: the history of a change: % %', h.before, h.after; end if;
  n := test_helpers.rows78();
  v := test_helpers.call('ops', format('admin_update_client(%L, %L, %L)', test_helpers.a(), '{"country":"Land 78"}', test_helpers.seen(test_helpers.a())));
  if v ->> 'changed' <> 'false' or test_helpers.rows78() <> n then raise exception 'FAIL: a change of nothing: %', v; end if;
  perform test_helpers.must(test_helpers.call('ops', format('admin_update_client(%L, %L, %L)', test_helpers.a(), '{"country":"Y"}', test_helpers.seen(test_helpers.a()) - interval '1 microsecond')), 'PT409', 'somebody else saved first');
  perform test_helpers.must(test_helpers.call('ops', format('admin_update_client(%L, %L, null)', test_helpers.a(), '{"country":"Y"}')), 'PT409', 'without what the screen showed');
  perform test_helpers.must(test_helpers.call('ops', format('admin_update_client(%L, %L, %L)', test_helpers.a(), '{"name":"client 78 b"}', test_helpers.seen(test_helpers.a()))), 'PT409', 'another client''s name');
  perform test_helpers.must(test_helpers.call('ops', format('admin_update_client(%L, %L, now())', gen_random_uuid(), '{"name":"Z"}')), 'PT404', 'no such client');
  perform test_helpers.must(test_helpers.call('ops', format('admin_update_client(%L, %L, %L)', test_helpers.b(), '{"currency":"USD"}', test_helpers.seen(test_helpers.b()))), 'PT409', 'the currency of a client with a contract');
  perform test_helpers.fine(test_helpers.call('ops', format('admin_update_client(%L, %L, %L)', test_helpers.a(), '{"currency":"EGP"}', test_helpers.seen(test_helpers.a()))), 'the currency of one without');
  if (select country || notes || billing_email from accounts.organisations o where o.id = test_helpers.a()) is distinct from E'Land 78Line one\nLine twobills78@client-78.test' then raise exception 'FAIL: a field nobody sent was changed'; end if;

  -- Notes with an amount: sales sees no amounts, the owner does.
  v := test_helpers.fine(test_helpers.call('sales', format('admin_client_to_edit(%L)', test_helpers.b())), 'reading');
  -- Not in when it was last saved: its microseconds can hold a 900 by chance.
  if v -> 'client' -> 'notes' <> 'null' or v -> 'client' ->> 'notes_withheld' <> 'true' or (v #- '{client,updated_at}')::text ~ '900' then raise exception 'CRITICAL: sales got an amount'; end if;
  perform test_helpers.must(test_helpers.call('sales', format('admin_update_client(%L, %L, %L)', test_helpers.b(), '{"notes":"gone"}', test_helpers.seen(test_helpers.b()))), 'PT409', 'writing over a hidden amount');
  perform test_helpers.fine(test_helpers.call('sales', format('admin_update_client(%L, %L, %L)', test_helpers.b(), '{"country":"Land 78"}', test_helpers.seen(test_helpers.b()))), 'another field of the same client');
  v := test_helpers.call('superadmin', format('admin_client_to_edit(%L)', test_helpers.b()));
  if v -> 'client' ->> 'notes' <> 'Agreed 900 USD a month' or v -> 'client' ->> 'notes_withheld' <> 'false' then raise exception 'FAIL: the owner''s notes'; end if;
  raise notice 'PASS: a client is added once and changed only where asked';
end $$;

-- ---- 4. its brands (before archiving, which needs the client without people) ----
do $$
declare v jsonb; h record;
begin
  v := test_helpers.call('ops', format('admin_client_to_edit(%L)', test_helpers.b()));
  if v -> 'brands' <> '[{"brand_id":"held-78","market":"eg","studio_cars":1,"picked":true,"contact":{"contact_name":null,"contact_email":null,"notes":null,"notes_withheld":false,"updated_at":null}}]'
     or not v -> 'free_brands' ? 'free-78' or v -> 'free_brands' ? 'held-78' or v ->> 'currency_fixed' <> 'true' or v -> 'archive_waits_for' <> '["contract"]' then raise exception 'FAIL: what the forms start from: %', v; end if;
  perform test_helpers.must(test_helpers.call('ops', format('admin_add_client_brand(%L, %L, null)', test_helpers.a(), 'held-78')), 'PT409', 'a brand another client has');
  perform test_helpers.must(test_helpers.call('ops', format('admin_add_client_brand(%L, %L, null)', test_helpers.a(), 'nothing-78')), 'PT404', 'no such brand');
  perform test_helpers.must(test_helpers.call('ops', format('admin_add_client_brand(%L, %L, %L)', test_helpers.a(), 'free-78', 'global')), '22023', 'a market that is none');
  perform test_helpers.fine(test_helpers.call('sales', format('admin_add_client_brand(%L, %L, %L)', test_helpers.a(), 'free-78', 'eg')), 'giving a brand');
  perform test_helpers.must(test_helpers.call('ops', format('admin_add_client_brand(%L, %L, null)', test_helpers.a(), 'free-78')), 'PT409', 'the same brand twice');
  v := test_helpers.call('ops', format('admin_client_to_edit(%L)', test_helpers.a()));
  if v -> 'brands' -> 0 ->> 'studio_cars' <> '2' or v -> 'brands' -> 0 ->> 'picked' <> 'false' or v -> 'free_brands' ? 'free-78' then raise exception 'FAIL: the cars a brand opens: %', v -> 'brands'; end if;
  perform test_helpers.must(test_helpers.call('ops', format('admin_change_client_brand_market(%L, %L, %L, null)', test_helpers.a(), 'free-78', 'uae')), 'PT409', 'a market somebody else changed');
  perform test_helpers.must(test_helpers.call('ops', format('admin_change_client_brand_market(%L, %L, %L, %L)', test_helpers.a(), 'held-78', 'uae', 'eg')), 'PT404', 'another client''s brand');
  perform test_helpers.fine(test_helpers.call('ops', format('admin_change_client_brand_market(%L, %L, null, %L)', test_helpers.a(), 'free-78', 'eg')), 'no market');
  if (select market is null and added_by = '00000000-0000-0000-0000-0000000078b2' from accounts.organisation_brands where brand_id = 'free-78') is not true then raise exception 'FAIL: the link'; end if;

  -- Who to write to.
  perform test_helpers.must(test_helpers.call('ops', format('admin_set_brand_contact(%L, %L, %L, now())', test_helpers.a(), 'free-78', '{"contact_name":"P"}')), 'PT409', 'a contact there was none of');
  perform test_helpers.must(test_helpers.call('ops', format('admin_set_brand_contact(%L, %L, %L, null)', test_helpers.a(), 'held-78', '{"contact_name":"P"}')), 'PT404', 'the contact of another client''s brand');
  perform test_helpers.fine(test_helpers.call('ops', format('admin_set_brand_contact(%L, %L, %L, null)', test_helpers.a(), 'free-78', '{"contact_name":"Person 78","contact_email":"person78@client-78.test"}')), 'a first contact');
  update ops.clients set email_monthly_report = true where brand_id = 'free-78';
  perform test_helpers.fine(test_helpers.call('ops', format('admin_set_brand_contact(%L, %L, %L, now())', test_helpers.a(), 'free-78', '{"contact_name":null}')), 'one field of it');
  if (select contact_name is null and contact_email = 'person78@client-78.test' and email_monthly_report and updated_by = 'Staff ops' from ops.clients where brand_id = 'free-78') is not true then raise exception 'FAIL: the contact'; end if;
  perform test_helpers.fine(test_helpers.call('ops', format('admin_set_brand_contact(%L, %L, %L, now())', test_helpers.a(), 'free-78', '{"notes":"Pays 500 USD"}')), 'a note');
  perform test_helpers.must(test_helpers.call('sales', format('admin_set_brand_contact(%L, %L, %L, now())', test_helpers.a(), 'free-78', '{"notes":"x"}')), 'PT409', 'over a hidden amount');

  -- Off again: only the link goes.
  perform test_helpers.must(test_helpers.call('ops', format('admin_take_off_client_brand(%L, %L, %L)', test_helpers.b(), 'held-78', 'uae')), 'PT409', 'a brand somebody else changed');
  perform test_helpers.must(test_helpers.call('ops', format('admin_take_off_client_brand(%L, %L, %L)', test_helpers.a(), 'held-78', 'eg')), 'PT404', 'another client''s brand taken off');
  perform test_helpers.fine(test_helpers.call('ops', format('admin_take_off_client_brand(%L, %L, %L)', test_helpers.b(), 'held-78', 'eg')), 'taking off');
  if exists (select 1 from accounts.organisation_brands where brand_id = 'held-78') or (select count(*) from accounts.organisation_brands where brand_id = 'free-78') <> 1 then raise exception 'FAIL: which link went'; end if;
  select * into h from ops.audit_log where entity_type = 'accounts.organisation_brands' and action = 'delete';
  if h.actor_id <> '00000000-0000-0000-0000-0000000078b1' or h.before ->> 'market' <> 'eg' then raise exception 'FAIL: the history of taking off'; end if;
  raise notice 'PASS: a brand is one client''s, and only its link changes';
end $$;

-- ---- 5. its people ----
do $$
declare v jsonb; h record; n bigint;
begin
  -- Client B's plan has two seats.
  n := test_helpers.rows78();
  v := test_helpers.call('sales', format('client_people_invite(%L, %L, %L)', test_helpers.b(), 'nobody78@client-78.test', 'viewer'));
  if v <> '{"result":"no_account"}' or test_helpers.rows78() <> n or exists (select 1 from accounts.members where org_id = test_helpers.b()) then raise exception 'FAIL: an address without an account: %', v; end if;
  v := test_helpers.fine(test_helpers.call('sales', format('client_people_invite(%L, %L, %L)', test_helpers.b(), ' ONE78@client-78.test', 'owner')), 'inviting');
  if v <> jsonb_build_object('result', 'invited', 'user_id', test_helpers.d(1), 'role', 'owner', 'arrived', true) then raise exception 'FAIL: the invitation: %', v; end if;
  perform test_helpers.must(test_helpers.call('ops', format('client_people_invite(%L, %L, %L)', test_helpers.b(), 'one78@client-78.test', 'viewer')), 'PT409', 'twice');
  perform test_helpers.must(test_helpers.call('ops', format('client_people_invite(%L, %L, %L)', test_helpers.b(), 'two78@client-78.test', 'admin')), '22023', 'a role that is none');
  perform test_helpers.must(test_helpers.call('ops', format('client_people_invite(%L, %L, %L)', test_helpers.b(), 'two78', 'viewer')), '22023', 'no address');
  v := test_helpers.fine(test_helpers.call('ops', format('client_people_resend(%L, %L)', test_helpers.b(), test_helpers.d(1))), 'asking again');
  if v ->> 'email' <> 'one78@client-78.test' or v ->> 'arrived' <> 'true' then raise exception 'FAIL: who to write to again'; end if;
  update accounts.members set status = 'active', joined_at = now() where user_id = test_helpers.d(1);   -- as the Studio does
  perform test_helpers.must(test_helpers.call('ops', format('client_people_resend(%L, %L)', test_helpers.b(), test_helpers.d(1))), 'PT409', 'asking somebody who arrived');
  v := test_helpers.fine(test_helpers.call('ops', format('client_people_invite(%L, %L, %L)', test_helpers.b(), 'three78@client-78.test', 'creator')), 'one who has not confirmed');
  if v ->> 'arrived' <> 'false' then raise exception 'FAIL: arrived'; end if;
  perform test_helpers.must(test_helpers.call('ops', format('client_people_invite(%L, %L, %L)', test_helpers.b(), 'two78@client-78.test', 'viewer')), 'PT409', 'a third for two seats');
  perform test_helpers.must(test_helpers.call('ops', format('client_people_invite(%L, %L, %L)', test_helpers.b(), 'nobody78@client-78.test', 'viewer')), 'PT409', 'a third without an account');

  v := test_helpers.call('ops', format('admin_client_to_edit(%L)', test_helpers.b()));
  if jsonb_array_length(v -> 'people') <> 2 or v -> 'people' -> 0 ->> 'email' <> 'one78@client-78.test' or v -> 'seats' ->> 'used' <> '2' or v -> 'archive_waits_for' <> '["contract","people"]' then raise exception 'FAIL: the people read: %', v -> 'people'; end if;

  perform test_helpers.must(test_helpers.call('ops', format('admin_set_client_person_role(%L, %L, %L, %L)', test_helpers.b(), test_helpers.d(1), 'viewer', 'owner')), 'PT409', 'the only owner''s role');
  perform test_helpers.must(test_helpers.call('ops', format('admin_remove_client_person(%L, %L, %L)', test_helpers.b(), test_helpers.d(1), 'owner')), 'PT409', 'removing the only owner before the others');
  perform test_helpers.must(test_helpers.call('ops', format('admin_set_client_person_role(%L, %L, %L, %L)', test_helpers.b(), test_helpers.d(3), 'owner', 'viewer')), 'PT409', 'a role somebody else changed');
  perform test_helpers.must(test_helpers.call('ops', format('admin_set_client_person_role(%L, %L, %L, %L)', test_helpers.a(), test_helpers.d(3), 'owner', 'creator')), 'PT404', 'another client''s person');
  perform test_helpers.fine(test_helpers.call('ops', format('admin_set_client_person_role(%L, %L, %L, %L)', test_helpers.b(), test_helpers.d(3), 'owner', 'creator')), 'a role');
  -- An owner who was only invited isn't one who can run the team yet.
  perform test_helpers.must(test_helpers.call('ops', format('admin_set_client_person_role(%L, %L, %L, %L)', test_helpers.b(), test_helpers.d(1), 'viewer', 'owner')), 'PT409', 'the only owner who arrived');
  select * into h from ops.audit_log where action = 'client.person_role';
  if h.before <> '{"role":"creator"}' or h.after <> '{"role":"owner"}' or h.entity_id <> test_helpers.b() || ':' || test_helpers.d(3) or h.target <> 'Client 78 B' then raise exception 'FAIL: the history of a role: %', to_jsonb(h); end if;

  perform test_helpers.must(test_helpers.call('ops', format('admin_remove_client_person(%L, %L, %L)', test_helpers.b(), test_helpers.d(3), 'creator')), 'PT409', 'removing somebody whose role changed');
  perform test_helpers.fine(test_helpers.call('sales', format('admin_remove_client_person(%L, %L, %L)', test_helpers.b(), test_helpers.d(3), 'owner')), 'removing');
  if (select count(*) from accounts.members where org_id = test_helpers.b()) <> 2 or (select status from accounts.members where user_id = test_helpers.d(3)) <> 'removed'
     or not exists (select 1 from auth.users where id = test_helpers.d(3)) then raise exception 'CRITICAL: a removed person''s row or account is gone'; end if;
  perform test_helpers.must(test_helpers.call('ops', format('admin_remove_client_person(%L, %L, %L)', test_helpers.b(), test_helpers.d(3), 'owner')), 'PT404', 'removing twice');
  -- The seat is free again, and somebody removed can come back.
  perform test_helpers.fine(test_helpers.call('ops', format('client_people_invite(%L, %L, %L)', test_helpers.b(), 'three78@client-78.test', 'viewer')), 'inviting again');
  if (select role || status from accounts.members where user_id = test_helpers.d(3)) <> 'viewerinvited' then raise exception 'FAIL: invited again'; end if;
  perform test_helpers.fine(test_helpers.call('ops', format('admin_remove_client_person(%L, %L, %L)', test_helpers.b(), test_helpers.d(3), 'viewer')), 'the other one');
  perform test_helpers.fine(test_helpers.call('ops', format('admin_remove_client_person(%L, %L, %L)', test_helpers.b(), test_helpers.d(1), 'owner')), 'the last person, its owner');
  -- Without a plan there is no limit.
  perform test_helpers.fine(test_helpers.call('ops', format('client_people_invite(%L, %L, %L)', test_helpers.a(), 'two78@client-78.test', 'viewer')), 'a client without a plan');
  raise notice 'PASS: people come within the seats, and an owner stays while others do';
end $$;

-- ---- 3. archive and bring back ----
do $$
declare v jsonb; before jsonb; h record; seen timestamptz := test_helpers.seen(test_helpers.a());
begin
  perform test_helpers.must(test_helpers.call('ops', format('admin_archive_client(%L, %L, %L)', test_helpers.a(), 'Client 78', seen)), '22023', 'another name');
  perform test_helpers.must(test_helpers.call('ops', format('admin_archive_client(%L, %L, %L)', test_helpers.a(), 'Client 78 A', seen - interval '1 second')), 'PT409', 'after somebody else');
  perform test_helpers.must(test_helpers.call('ops', format('admin_archive_client(%L, %L, %L)', test_helpers.a(), 'Client 78 A', seen)), 'PT409', 'with people');
  perform test_helpers.must(test_helpers.call('ops', format('admin_archive_client(%L, %L, %L)', test_helpers.b(), 'Client 78 B', test_helpers.seen(test_helpers.b()))), 'PT409', 'with a contract');
  perform test_helpers.must(test_helpers.call('superadmin', format('admin_archive_client(%L, %L, %L)', '00000000-0000-0000-0000-0000000078a3', 'Ours 78', seen)), 'PT409', 'our own');
  perform test_helpers.must(test_helpers.call('ops', format('admin_bring_back_client(%L, %L)', test_helpers.a(), seen)), 'PT409', 'one that isn''t archived');
  perform test_helpers.fine(test_helpers.call('ops', format('admin_remove_client_person(%L, %L, %L)', test_helpers.a(), test_helpers.d(2), 'viewer')), 'its person');
  select to_jsonb(o) into before from accounts.organisations o where o.id = test_helpers.a();
  perform test_helpers.fine(test_helpers.call('sales', format('admin_archive_client(%L, %L, %L)', test_helpers.a(), ' Client 78 A ', seen)), 'archiving');
  if (select to_jsonb(o) from accounts.organisations o where o.id = test_helpers.a()) <> before || '{"status":"ended"}'
     or (select count(*) from accounts.organisation_brands where org_id = test_helpers.a()) <> 1 or (select count(*) from accounts.members where org_id = test_helpers.a()) <> 1 then raise exception 'CRITICAL: archiving changed more than the status'; end if;
  select * into h from ops.audit_log where action = 'client.archived';
  if h.before <> '{"status":"trial"}' or h.after <> '{"status":"ended"}' then raise exception 'FAIL: the history of archiving'; end if;
  -- Archived: nothing is given to it, and it can still be tidied.
  perform test_helpers.must(test_helpers.call('ops', format('admin_archive_client(%L, %L, %L)', test_helpers.a(), 'Client 78 A', seen)), 'PT409', 'twice');
  perform test_helpers.must(test_helpers.call('ops', format('admin_update_client(%L, %L, %L)', test_helpers.a(), '{"country":"Y"}', seen)), 'PT409', 'changing an archived one');
  perform test_helpers.must(test_helpers.call('ops', format('admin_add_client_brand(%L, %L, null)', test_helpers.a(), 'held-78')), 'PT409', 'a brand for an archived one');
  perform test_helpers.must(test_helpers.call('ops', format('client_people_invite(%L, %L, %L)', test_helpers.a(), 'two78@client-78.test', 'viewer')), 'PT409', 'a person for an archived one');
  -- Back to how it stood.
  v := test_helpers.fine(test_helpers.call('ops', format('admin_bring_back_client(%L, %L)', test_helpers.a(), seen)), 'bringing back');
  if v ->> 'status' <> 'trial' then raise exception 'FAIL: brought back as %', v; end if;
  -- Archived later in the current admin, from another standing: the older archiving doesn't answer for it.
  alter table accounts.organisations disable trigger organisations_set_updated_at;
  update accounts.organisations set status = 'ended', updated_at = seen + interval '1 hour' where id = test_helpers.a();
  alter table accounts.organisations enable trigger organisations_set_updated_at;
  perform test_helpers.must(test_helpers.call('ops', format('admin_bring_back_client(%L, %L)', test_helpers.a(), seen)), 'PT409', 'after somebody else');
  v := test_helpers.fine(test_helpers.call('ops', format('admin_bring_back_client(%L, %L)', test_helpers.a(), seen + interval '1 hour')), 'one archived elsewhere');
  if v ->> 'status' <> 'active' then raise exception 'FAIL: one archived elsewhere came back as %', v; end if;
  raise notice 'PASS: archiving waits, asks, deletes nothing and is undone';
end $$;

-- ---- 6. no access changed on the side, and no detail in the history ----
do $$
begin
  if exists ((select * from test_helpers.contracts except select * from accounts.subscriptions) union all (select * from accounts.subscriptions except select * from test_helpers.contracts)) then raise exception 'CRITICAL: a contract changed'; end if;
  if exists ((select * from test_helpers.picked except select * from accounts.configurator_access) union all (select * from accounts.configurator_access except select * from test_helpers.picked)) then raise exception 'CRITICAL: the picked cars changed'; end if;
  -- Not in the row's own ids and times (a brand's link says when it was given): their digits can hold a 900 or a 500 by chance.
  if exists (select 1 from ops.audit_log l where (l.action like 'client.%' or l.entity_type = 'accounts.organisation_brands')
              and ((to_jsonb(l) - 'at' - 'id' - 'entity_id') #- '{before,added_at}' #- '{after,added_at}')::text ~* '@|Person 78|noon|Line one|900|500') then raise exception 'CRITICAL: a detail is in the history'; end if;
  -- Sales, who may not see amounts, reads what was done and to which client, without the values.
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000078b2","role":"authenticated","aal":"aal2"}', true);
  if not exists (select 1 from public.admin_audit_log() a where a.action = 'client.archived' and a.target = 'Client 78 A' and a.after is null) then raise exception 'FAIL: the history isn''t readable'; end if;
  perform set_config('request.jwt.claims', '', true);
  raise notice 'PASS: contracts and picked cars are untouched, and the history holds no detail';
end $$;

-- ---- 7. the helpers, and another apply ----
do $$
declare f text; r text;
begin
  foreach f in array array['app_auth.client_history(text,text,text,text,jsonb,jsonb)', 'app_auth.client_locked(uuid,boolean)', 'app_auth.clean_fields(jsonb,jsonb)',
      'app_auth.client_team_lock(uuid)', 'app_auth.check_link_market(text)', 'app_auth.client_person_locked(uuid,uuid,text)', 'app_auth.last_client_owner(accounts.members)'] loop
    foreach r in array array['anon', 'authenticated', 'service_role'] loop
      if has_function_privilege(r, f, 'EXECUTE') then raise exception 'CRITICAL: % may run %', r, f; end if;
    end loop;
  end loop;
end $$;
create table test_helpers.functions as
select p.oid::regprocedure::text as sig, pg_get_functiondef(p.oid) as def, p.proacl::text as acl from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace) and p.prokind = 'f';
\ir ../migrations/20261231380000_clients_edit.sql
do $$
begin
  if exists (select 1 from test_helpers.functions x full join (select p.oid::regprocedure::text as sig, pg_get_functiondef(p.oid) as def, p.proacl::text as acl
      from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace) and p.prokind = 'f') y using (sig)
      where x.def is distinct from y.def or x.acl is distinct from y.acl) then raise exception 'FAIL: another apply changed a function'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
