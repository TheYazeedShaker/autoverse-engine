-- 0079_contracts_edit.test.sql
-- Migration 20261231390000_contracts_edit.sql (a client's contract, charges, exceptions and top-ups).
-- Proves:
--   1. each of the nine answers or refuses (42501) the ten roles, aal1, a switched-off profile, no profile, a brand
--      user, anon and the service role; an amount only from the owner, in a contract and in a charge;
--   2. a preview does what a save does and leaves nothing: no row, no history, no counted change;
--   3. a save that changes what the client can use, or what it pays, is refused unless that is what was confirmed; one
--      that changes nothing for it needs no yes; what the client uses meanwhile doesn't get in the way;
--   4. a trial keeps its tokens, never gets a contract's end date, and becomes a running contract only by saying so;
--      a running one never goes back; no day that has passed; no pause without a last day;
--   5. somebody else saved first, in either admin, is refused for every kind of change;
--   6. charges: never on what the client can use; once on an invoice only the last day; never removed then;
--   7. exceptions: the value fits the feature, a reason, and ending keeps the row;
--   8. top-ups: only while the contract runs; a wrong one is taken back by a second entry with nothing left of either,
--      in the admin's balance, the AI Studio's and record_usage; what was used stays used; nothing is deleted;
--   9. one audit row each, notes never in it; amounts unseen by who may not; another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;

create table test_helpers.personas (who text primary key, uid uuid, role text, aal text, active boolean);
insert into test_helpers.personas
select r, ('00000000-0000-0000-0000-0000000079b' || (n - 1))::uuid, r, 'aal2', true
  from unnest(array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only']) with ordinality x(r, n);
insert into test_helpers.personas values
  ('owner, one step', '00000000-0000-0000-0000-0000000079b0', null, 'aal1', true),
  ('owner, switched off', '00000000-0000-0000-0000-0000000079c0', 'superadmin', 'aal2', false),
  ('no profile', '00000000-0000-0000-0000-0000000079c1', null, 'aal2', true),
  ('brand user', '00000000-0000-0000-0000-0000000079c2', null, 'aal2', true);
insert into auth.users (id) select distinct uid from test_helpers.personas;
insert into public.brands (id, slug, name, status) values ('00000000-0000-0000-0000-0000000079f1', 'brand-79', 'Brand 79', 'draft');
insert into public.profiles (id, platform_role, active, display_name)
select uid, role::public.platform_role, active, 'Staff ' || who from test_helpers.personas where role is not null;
insert into public.profiles (id, brand_id, brand_role, active) values
  ('00000000-0000-0000-0000-0000000079c2', '00000000-0000-0000-0000-0000000079f1', 'brand_admin', true);

insert into accounts.products (key, name) values ('studio', 'Studio'), ('configurator', 'Configurator') on conflict do nothing;
insert into accounts.features (key, product_key, label, kind, choices) values
  ('studio.credits_monthly', 'studio', 'Tokens a month', 'number', null), ('studio.test79', 'studio', 'A switch', 'flag', null),
  ('studio.size79', 'studio', 'A size', 'choice', '["2K", "4K"]'), ('studio.seats79', 'studio', 'A number', 'number', null) on conflict do nothing;
insert into accounts.plans (id, name, price_monthly, price_yearly, currency, active) values
  ('small79', 'Small 79', 100, 1000, 'USD', true), ('large79', 'Large 79', 300, 3000, 'USD', true), ('old79', 'Old 79', 1, 1, 'USD', false);
insert into accounts.plan_features (plan_id, feature_key, value) values
  ('small79', 'studio.credits_monthly', '1000'), ('small79', 'studio.test79', 'false'), ('small79', 'studio.size79', '"2K"'), ('small79', 'studio.seats79', '3'),
  ('large79', 'studio.credits_monthly', '5000'), ('large79', 'studio.test79', 'true'), ('large79', 'studio.size79', '"4K"'), ('large79', 'studio.seats79', '10');
insert into accounts.price_book (key, value, label) values ('trial_tokens', '1000', 'x'), ('topup_validity_months', '6', 'x') on conflict (key) do update set value = excluded.value;

insert into accounts.organisations (id, name, kind, status, currency) values
  ('79000000-0000-0000-0000-00000000000a', 'CLIENT79 A', 'client', 'active', 'USD'), ('79000000-0000-0000-0000-00000000000b', 'CLIENT79 B', 'client', 'active', 'EGP'),
  ('79000000-0000-0000-0000-00000000000c', 'CLIENT79 C', 'client', 'trial', 'USD'), ('79000000-0000-0000-0000-00000000000d', 'CLIENT79 D', 'client', 'ended', 'USD');
-- A runs; C is on a trial with no last day, and has used some of it.
insert into accounts.subscriptions (id, org_id, plan_id, status, billing_cycle, currency, price, starts_on, notes) values
  ('79000000-0000-0000-0000-0000000001aa', '79000000-0000-0000-0000-00000000000a', 'small79', 'active', 'monthly', 'USD', 90, (now() at time zone 'Africa/Cairo')::date - 40, 'agreed at 90 USD a month'),
  ('79000000-0000-0000-0000-0000000001cc', '79000000-0000-0000-0000-00000000000c', 'small79', 'trial', 'monthly', 'USD', null, (now() at time zone 'Africa/Cairo')::date - 40, null);
insert into accounts.usage_ledger (org_id, product_key, credits, at) values
  ('79000000-0000-0000-0000-00000000000a', 'studio', -100, now()), ('79000000-0000-0000-0000-00000000000c', 'studio', -300, now() - interval '35 days');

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
create function test_helpers.org(x text) returns text language sql immutable as $$ select '''79000000-0000-0000-0000-00000000000' || x || '''' $$;
create function test_helpers.state(x text) returns text language sql volatile as $$ select quote_literal(app_auth.contract_state(('79000000-0000-0000-0000-00000000000' || x)::uuid)) $$;
create function test_helpers.day(n integer) returns date language sql stable as $$ select (now() at time zone 'Africa/Cairo')::date + n $$;

-- The changes that can touch what a client uses, in one shape: their arguments between the client and the state.
create function test_helpers.change(p_who text, p_fn text, x text, p_args text, p_confirm text, p_preview boolean) returns jsonb language sql volatile as $$
  select test_helpers.call(p_who, format('public.%s(%s, %s%s, %L, %L)', p_fn, test_helpers.org(x), case when p_args = '' then '' else p_args || ', ' end, test_helpers.state(x), p_confirm, p_preview)) $$;
-- Look, then say yes to exactly that.
create function test_helpers.yes(p_who text, p_fn text, x text, p_args text) returns jsonb language plpgsql volatile as $$
declare look jsonb; done jsonb; was text; hist bigint;
begin
  was := test_helpers.state(x); select count(*) into hist from ops.audit_log;
  look := test_helpers.change(p_who, p_fn, x, p_args, null, true);
  if jsonb_typeof(look) = 'string' then return look; end if;
  if was <> test_helpers.state(x) or hist <> (select count(*) from ops.audit_log) or exists (select 1 from app_auth.staff_write_hits) then
    raise exception 'CRITICAL: a preview of % left something', p_fn; end if;
  done := test_helpers.change(p_who, p_fn, x, p_args, look #>> '{effect,confirm}', false);
  if jsonb_typeof(done) = 'string' then raise exception 'FAIL: % after a preview: %', p_fn, done; end if;
  if (done -> 'effect') is distinct from (look -> 'effect') then raise exception 'FAIL: % did something else than its preview: % / %', p_fn, look, done; end if;
  if hist + (done ->> 'changed')::boolean::integer <> (select count(*) from ops.audit_log) then raise exception 'FAIL: % wrote % audit rows', p_fn, (select count(*) from ops.audit_log) - hist; end if;
  if done ->> 'state' <> app_auth.contract_state(('79000000-0000-0000-0000-00000000000' || x)::uuid) then raise exception 'FAIL: % gave back another state', p_fn; end if;
  return done;
end $$;

-- ---- 1. who ----
do $$
declare
  p text; f record; got jsonb; may boolean;
  all_ text[] := array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only', 'owner, one step', 'owner, switched off', 'no profile', 'brand user', 'anon', 'service_role'];
begin
  foreach p in array all_ loop
    got := test_helpers.call(p, format('public.admin_contract_to_edit(%s)', test_helpers.org('a')));
    may := p in ('superadmin', 'ops', 'sales', 'finance');
    if may <> (jsonb_typeof(got) = 'object') or (not may and got <> '"42501"') then raise exception 'CRITICAL: the read for %: %', p, left(got::text, 200); end if;
    if may and (got -> 'may') <> jsonb_build_object('contract', p <> 'finance', 'amount', p = 'superadmin', 'exceptions', p in ('superadmin', 'finance'), 'topups', p in ('superadmin', 'finance')) then
      raise exception 'FAIL: what % may: %', p, got -> 'may'; end if;
    if p in ('ops', 'sales') and (got::text ~ '90|1000\.00|300' and (got #>> '{contract,price}' is not null or got::text like '%agreed at%') or got -> 'topups' <> 'null' or (got #>> '{contract,notes_withheld}')::boolean is not true) then
      raise exception 'CRITICAL: % reads an amount: %', p, got; end if;
    -- Refused before anything else is looked at: every other argument is wrong.
    for f in select * from (values
      ('clients', 'admin_save_contract(null, null, null, null, null)'), ('clients', 'admin_end_contract(null, null, null, null, null)'),
      ('clients', 'admin_save_charge(null, null, null, null)'), ('clients', 'admin_remove_charge(null, null, null)'),
      ('prices', 'admin_save_exception(null, null, null, null, null, null, null, null)'), ('prices', 'admin_end_exception(null, null, null, null, null)'),
      ('prices', 'admin_add_topup(null, null, null, null, null, null, null, null, null)'), ('prices', 'admin_correct_topup(null, null, null, null, null, null, null, null)')) x(area, call) loop
      got := test_helpers.call(p, 'public.' || f.call);
      may := case f.area when 'clients' then p in ('superadmin', 'ops', 'sales') else p in ('superadmin', 'finance') end;
      if got is distinct from to_jsonb(case when may then '22023' else '42501' end) then raise exception 'CRITICAL: % for %: %', f.call, p, got; end if;
    end loop;
  end loop;
  foreach p in array array['ops', 'sales'] loop
    if test_helpers.is_not(test_helpers.change(p, 'admin_save_contract', 'a', '''{"price": 1}''', null, true), '42501') then raise exception 'CRITICAL: % sets a contract''s amount', p; end if;
    if test_helpers.is_not(test_helpers.call(p, format('public.admin_save_charge(%s, null, ''{"kind":"addon","label":"x","unit_price":1}'', %s)', test_helpers.org('a'), test_helpers.state('a'))), '42501') then
      raise exception 'CRITICAL: % sets a charge''s amount', p; end if;
    if test_helpers.is_not(test_helpers.change(p, 'admin_save_contract', 'a', '''{"notes": "new"}''', null, true), 'PT409') then raise exception 'CRITICAL: % writes over notes it can''t see', p; end if;
  end loop;
  raise notice 'PASS: who may, and only the owner an amount';
end $$;

-- ---- 2, 3. what a save does to the client ----
do $$
declare got jsonb; look jsonb; before jsonb := accounts.credits_balance('79000000-0000-0000-0000-00000000000a');
begin
  -- Nothing for the client: no yes needed, and none accepted.
  got := test_helpers.yes('superadmin', 'admin_save_contract', 'a', '''{"notes": "SECRET79", "price": 95, "renews_on": "2031-01-01"}''');
  if got #>> '{effect,confirm}' is not null or before <> accounts.credits_balance('79000000-0000-0000-0000-00000000000a') then raise exception 'FAIL: notes and an amount changed something for the client: %', got; end if;
  if test_helpers.is_not(test_helpers.change('superadmin', 'admin_save_contract', 'a', '''{"price": 96}''', 'something', false), 'PT409') then raise exception 'FAIL: a yes to something that doesn''t happen'; end if;
  got := test_helpers.yes('superadmin', 'admin_save_contract', 'a', '''{"price": 95}''');
  if (got ->> 'changed')::boolean then raise exception 'FAIL: the same again is a change'; end if;

  -- Another plan: refused without a yes, and with another yes; then what is said is what happens.
  look := test_helpers.change('sales', 'admin_save_contract', 'a', '''{"plan_id": "large79"}''', null, true);
  if look #>> '{effect,confirm}' is null or jsonb_array_length(look #> '{effect,features}') <> 4
     or (look #>> '{effect,before,tokens,total}')::numeric <> 900 or (look #>> '{effect,after,tokens,total}')::numeric <> 4900 then raise exception 'FAIL: what another plan does: %', look; end if;
  if test_helpers.is_not(test_helpers.change('sales', 'admin_save_contract', 'a', '''{"plan_id": "large79"}''', null, false), 'PT409')
     or test_helpers.is_not(test_helpers.change('sales', 'admin_save_contract', 'a', '''{"billing_cycle": "yearly"}''', look #>> '{effect,confirm}', false), 'PT409') then
    raise exception 'CRITICAL: a client''s plan changed without the right yes'; end if;
  -- The client goes on working meanwhile: the yes still fits.
  insert into accounts.usage_ledger (org_id, product_key, credits) values ('79000000-0000-0000-0000-00000000000a', 'studio', -50);
  got := test_helpers.change('sales', 'admin_save_contract', 'a', '''{"plan_id": "large79"}''', look #>> '{effect,confirm}', false);
  if not (got ->> 'saved')::boolean or (accounts.credits_balance('79000000-0000-0000-0000-00000000000a') ->> 'total')::numeric <> 4850 then raise exception 'FAIL: the plan wasn''t changed: %', got; end if;
  perform test_helpers.yes('ops', 'admin_save_contract', 'a', '''{"plan_id": "small79"}''');
  -- A pause that will come is something that happens to the client.
  look := test_helpers.change('ops', 'admin_save_contract', 'a', format('''{"ends_on": "%s", "auto_pause_on_end": true}''', test_helpers.day(30)), null, true);
  if look #>> '{effect,after,configurators_pause_on}' <> test_helpers.day(31)::text or look #>> '{effect,before,configurators_pause_on}' is not null then raise exception 'FAIL: the pause isn''t said: %', look; end if;
  if test_helpers.is_not(test_helpers.change('ops', 'admin_save_contract', 'a', '''{"plan_id": "old79"}''', null, true), 'PT404')
     or test_helpers.is_not(test_helpers.change('ops', 'admin_save_contract', 'a', '''{"plan_id": null}''', null, true), '22023') then raise exception 'FAIL: a hidden plan, or none'; end if;
  raise notice 'PASS: nothing changes for a client without a yes to exactly that';
end $$;

-- ---- 4. a trial ----
do $$
declare got jsonb; s text; before jsonb := accounts.credits_balance('79000000-0000-0000-0000-00000000000c');
begin
  if (before ->> 'total')::numeric <> 700 then raise exception 'FAIL: the fixture: %', before; end if;
  got := test_helpers.yes('ops', 'admin_save_contract', 'c', '''{"notes": "a word"}''');
  if before <> accounts.credits_balance('79000000-0000-0000-0000-00000000000c') then raise exception 'CRITICAL: a note changed a trial''s tokens'; end if;
  foreach s in array array[
    format('{"ends_on": "%s"}', test_helpers.day(60)), format('{"trial_ends_on": "%s"}', test_helpers.day(-1)), '{"auto_pause_on_end": true}',
    '{"status": "ended"}', '{"status": "cancelled"}', '{"starts_on": null}', '{"starts_on": "2026-02-30"}', '{"starts_on": 5}', '{"currency": "EGP"}', '{"price": -1}', '{"price": 1.005}', '{"price": "5"}',
    '{"billing_cycle": "weekly"}', '{"auto_pause_on_end": 1}', '{}', '[]', format('{"trial_ends_on": "%s", "starts_on": "%s"}', test_helpers.day(1), test_helpers.day(2))] loop
    if test_helpers.is_not(test_helpers.change('superadmin', 'admin_save_contract', 'c', quote_literal(s), null, true), '22023') then raise exception 'FAIL: % for a trial', s; end if;
  end loop;
  if test_helpers.is_not(test_helpers.change('superadmin', 'admin_save_contract', 'c', '''{"status": "past_due"}''', null, true), 'PT409')
     or test_helpers.is_not(test_helpers.change('superadmin', 'admin_save_contract', 'a', '''{"status": "trial"}''', null, true), 'PT409')
     or test_helpers.is_not(test_helpers.change('superadmin', 'admin_save_contract', 'a', format('''{"ends_on": "%s"}''', test_helpers.day(-1)), null, true), '22023')
     or test_helpers.is_not(test_helpers.change('superadmin', 'admin_save_contract', 'a', format('''{"trial_ends_on": "%s"}''', test_helpers.day(5)), null, true), '22023') then
    raise exception 'FAIL: a step a contract can''t take'; end if;
  -- A last day, taken off again: said both times.
  got := test_helpers.yes('ops', 'admin_save_contract', 'c', format('''{"trial_ends_on": "%s"}''', test_helpers.day(0)));
  if got #>> '{effect,confirm}' is null then raise exception 'FAIL: a trial''s last day changes its period, unsaid: %', got; end if;
  perform test_helpers.yes('ops', 'admin_save_contract', 'c', '''{"trial_ends_on": null}''');
  if before <> accounts.credits_balance('79000000-0000-0000-0000-00000000000c') then raise exception 'FAIL: not as it was'; end if;
  -- It runs, and is billed, only when somebody says so, and the question says it.
  got := test_helpers.yes('sales', 'admin_save_contract', 'c', '''{"status": "active"}''');
  if got #>> '{effect,before,bills}' <> 'false' or got #>> '{effect,after,bills}' <> 'true' or (got #>> '{effect,after,next_invoice_on}')::date < test_helpers.day(0) then raise exception 'FAIL: billing isn''t said: %', got; end if;
  -- An older contract with what can't be typed now can still have its other fields changed.
  update accounts.subscriptions set status = 'trial', ends_on = test_helpers.day(-3), auto_pause_on_end = true where org_id = '79000000-0000-0000-0000-00000000000c';
  perform test_helpers.yes('ops', 'admin_save_contract', 'c', '''{"notes": "another word"}''');
  -- A new contract, with its plan, in the client's currency.
  if test_helpers.is_not(test_helpers.change('ops', 'admin_save_contract', 'b', '''{"plan_id": "small79"}''', null, true), '22023')
     or test_helpers.is_not(test_helpers.change('ops', 'admin_save_contract', 'b', '''{"plan_id": "small79", "status": "paused"}''', null, true), '22023') then raise exception 'FAIL: a new contract without its start'; end if;
  got := test_helpers.yes('ops', 'admin_save_contract', 'b', '''{"plan_id": "small79", "status": "trial"}''');
  if (select (currency, status, starts_on, price) from accounts.subscriptions where org_id = '79000000-0000-0000-0000-00000000000b') is distinct from ('EGP'::text, 'trial'::text, test_helpers.day(0), null::numeric)
     or (accounts.credits_balance('79000000-0000-0000-0000-00000000000b') ->> 'total')::numeric <> 1000 then raise exception 'FAIL: the new trial'; end if;
  if test_helpers.is_not(test_helpers.change('ops', 'admin_save_contract', 'd', '''{"plan_id": "small79", "status": "trial"}''', null, true), 'PT409') then raise exception 'FAIL: a contract for an archived client'; end if;
  -- The name in full, then the end; the pause that is left is said.
  if test_helpers.is_not(test_helpers.change('ops', 'admin_end_contract', 'b', '''client79 b''', null, false), '22023')
     or test_helpers.is_not(test_helpers.change('ops', 'admin_end_contract', 'b', 'null', null, false), '22023')
     or test_helpers.is_not(test_helpers.change('ops', 'admin_end_contract', 'b', '''CLIENT79 B''', null, false), 'PT409') then raise exception 'CRITICAL: ended without its name, or without a yes'; end if;
  got := test_helpers.yes('ops', 'admin_end_contract', 'b', '''CLIENT79 B''');
  if got #>> '{effect,after,status}' <> 'ended' or (accounts.credits_balance('79000000-0000-0000-0000-00000000000b') ->> 'total')::numeric <> 0 then raise exception 'FAIL: the end: %', got; end if;
  if test_helpers.is_not(test_helpers.change('ops', 'admin_end_contract', 'b', '''CLIENT79 B''', null, true), 'PT409') then raise exception 'FAIL: ended twice'; end if;
  raise notice 'PASS: a trial never ends or starts billing by itself, and an end is typed';
end $$;

-- ---- 5. somebody else first ----
do $$
declare f record; s text := test_helpers.state('a'); w text;
begin
  insert into accounts.subscription_items (subscription_id, kind, label) values ('79000000-0000-0000-0000-0000000001aa', 'addon', 'From the current admin');
  for f in select * from (values
    ('superadmin', format('admin_save_contract(%s, ''{"price": 1}'', %s, null, false)', test_helpers.org('a'), s)), ('superadmin', format('admin_save_contract(%s, ''{"price": 1}'', %s, null, true)', test_helpers.org('a'), s)),
    ('superadmin', format('admin_end_contract(%s, ''CLIENT79 A'', %s, null, false)', test_helpers.org('a'), s)), ('superadmin', format('admin_save_charge(%s, null, ''{"kind":"addon","label":"x"}'', %s)', test_helpers.org('a'), s)),
    ('superadmin', format('admin_remove_charge(%s, (select max(id) from accounts.subscription_items), %s)', test_helpers.org('a'), s)), ('superadmin', format('admin_save_exception(%s, ''studio.test79'', ''true'', ''why'', null, %s, null, false)', test_helpers.org('a'), s)),
    ('superadmin', format('admin_end_exception(%s, ''studio.test79'', %s, null, false)', test_helpers.org('a'), s)), ('superadmin', format('admin_add_topup(%s, 1, 1, null, null, null, %s, null, false)', test_helpers.org('a'), s)),
    ('superadmin', format('admin_correct_topup(%s, 1, 1, 1, ''why'', %s, null, false)', test_helpers.org('a'), s))) x(who, call) loop
    w := replace(f.call, '(select max(id) from accounts.subscription_items)', '999999');
    if test_helpers.is_not(test_helpers.call(f.who, 'public.' || w), 'PT409') then raise exception 'CRITICAL: saved over somebody else: %', w; end if;
  end loop;
  -- What the configurator server writes by itself isn't somebody else.
  s := test_helpers.state('a'); update accounts.subscriptions set auto_paused_for = test_helpers.day(0), updated_by = 'nightly' where org_id = '79000000-0000-0000-0000-00000000000a';
  if s <> test_helpers.state('a') then raise exception 'FAIL: the server''s own mark is somebody else'; end if;
  -- A change that keeps its last day keeps that mark, so the pause isn't due twice; another last day clears it.
  perform test_helpers.yes('superadmin', 'admin_save_contract', 'a', '''{"price": 97}''');
  if (select auto_paused_for from accounts.subscriptions where org_id = '79000000-0000-0000-0000-00000000000a') is null then raise exception 'FAIL: the pause''s mark was lost'; end if;
  perform test_helpers.yes('superadmin', 'admin_save_contract', 'a', format('''{"ends_on": "%s"}''', test_helpers.day(200)));
  if (select auto_paused_for from accounts.subscriptions where org_id = '79000000-0000-0000-0000-00000000000a') is not null then raise exception 'FAIL: another last day keeps the old mark'; end if;
  raise notice 'PASS: somebody else first is refused, nine ways';
end $$;

-- ---- 6. charges ----
create function test_helpers.charge(p_who text, p_id text, p_fields text) returns jsonb language sql volatile as $$
  select test_helpers.call(p_who, format('public.admin_save_charge(%s, %s, %L, %s)', test_helpers.org('a'), p_id, p_fields, test_helpers.state('a'))) $$;
do $$
declare got jsonb; id_ text; plain text; before jsonb := app_auth.client_use('79000000-0000-0000-0000-00000000000a') - 'next_invoice_on'; s text; inv uuid := gen_random_uuid();
begin
  got := test_helpers.charge('superadmin', 'null', '{"kind": "production", "label": "A film", "quantity": 2, "unit_price": 250.5, "recurring": false}'); id_ := got ->> 'id';
  plain := test_helpers.charge('sales', 'null', '{"kind": "configurator", "ref": "b/m"}') ->> 'id';
  if id_ is null or plain is null then raise exception 'FAIL: a new charge: %', got; end if;
  got := (select c from jsonb_array_elements(test_helpers.call('sales', format('public.admin_contract_to_edit(%s)', test_helpers.org('a'))) -> 'charges') c where c ->> 'id' = id_);
  if got ->> 'priced' <> 'true' or got ->> 'unit_price' is not null then raise exception 'CRITICAL: sales reads a charge''s amount: %', got; end if;
  if before <> app_auth.client_use('79000000-0000-0000-0000-00000000000a') - 'next_invoice_on' then raise exception 'CRITICAL: a charge changed what the client uses'; end if;
  if test_helpers.is_not(test_helpers.charge('sales', id_, '{"quantity": 3}'), 'PT409')
     or test_helpers.is_not(test_helpers.call('sales', format('public.admin_remove_charge(%s, %s, %s)', test_helpers.org('a'), id_, test_helpers.state('a'))), 'PT409') then raise exception 'CRITICAL: sales changes a priced charge'; end if;
  if jsonb_typeof(test_helpers.charge('sales', plain, '{"quantity": 3}')) <> 'object' then raise exception 'FAIL: sales can''t change one without an amount'; end if;
  foreach s in array array['{"kind": "gift"}', '{"quantity": 0}', '{"quantity": 1.5}', '{"quantity": "2"}', '{"label": 5}', '{"label": null}', '{"label": "a\nb"}', '{"recurring": null}', '{"unit_price": -1}',
    '{"starts_on": "2027-01-02", "ends_on": "2027-01-01"}', '{"org_id": 1}', '{}'] loop
    if test_helpers.is_not(test_helpers.charge('superadmin', id_, s), '22023') then raise exception 'FAIL: a charge with %', s; end if;
  end loop;
  if test_helpers.is_not(test_helpers.charge('superadmin', '999999', '{"quantity": 2}'), 'PT404') then raise exception 'FAIL: a missing charge'; end if;
  insert into accounts.invoices (id, number, org_id, status) values (inv, 'NM-2026-7901', '79000000-0000-0000-0000-00000000000a', 'draft');
  insert into accounts.invoice_lines (invoice_id, description, ref) values (inv, 'A film', 'item:' || id_);
  if test_helpers.is_not(test_helpers.charge('superadmin', id_, '{"unit_price": 1}'), 'PT409')
     or test_helpers.is_not(test_helpers.call('superadmin', format('public.admin_remove_charge(%s, %s, %s)', test_helpers.org('a'), id_, test_helpers.state('a'))), 'PT409') then raise exception 'CRITICAL: a charge on an invoice changed'; end if;
  if jsonb_typeof(test_helpers.charge('superadmin', id_, '{"ends_on": "2031-01-01"}')) <> 'object' then raise exception 'FAIL: its last day can''t change'; end if;
  update accounts.invoices set status = 'void', void_reason = 'x' where id = inv;
  got := test_helpers.call('superadmin', format('public.admin_remove_charge(%s, %s, %s)', test_helpers.org('a'), id_, test_helpers.state('a')));
  if got ->> 'removed' <> 'true' or exists (select 1 from accounts.subscription_items where id = id_::bigint) then raise exception 'FAIL: not removed: %', got; end if;
  if (select l.before ->> 'unit_price' from ops.audit_log l where action = 'charge.removed' and entity_id = id_) <> '250.50' then raise exception 'FAIL: the removed charge isn''t in the history'; end if;
  raise notice 'PASS: charges change no use, and one on an invoice stays';
end $$;

-- ---- 7. exceptions ----
do $$
declare got jsonb; f record;
begin
  for f in select * from (values ('studio.test79', '1'), ('studio.test79', 'null'), ('studio.credits_monthly', 'null'), ('studio.credits_monthly', '-1'), ('studio.seats79', '"3"'), ('studio.size79', '"8K"'), ('studio.size79', '2')) x(k, v) loop
    if test_helpers.is_not(test_helpers.change('finance', 'admin_save_exception', 'a', format('%L, %L, ''why'', null', f.k, f.v), null, true), '22023') then raise exception 'FAIL: % as %', f.k, f.v; end if;
  end loop;
  if test_helpers.is_not(test_helpers.change('finance', 'admin_save_exception', 'a', '''studio.test79'', ''true'', '' '', null', null, true), '22023')
     or test_helpers.is_not(test_helpers.change('finance', 'admin_save_exception', 'a', format('''studio.test79'', ''true'', ''why'', %L', test_helpers.day(-1)), null, true), '22023')
     or test_helpers.is_not(test_helpers.change('finance', 'admin_save_exception', 'a', '''studio.nothing'', ''true'', ''why'', null', null, true), 'PT404') then raise exception 'FAIL: an exception without a reason, in the past, or of nothing'; end if;
  got := test_helpers.yes('finance', 'admin_save_exception', 'a', '''studio.credits_monthly'', ''2500'', ''Promised in March'', null');
  if (got #>> '{effect,before,tokens,monthly}')::numeric <> 1000 or (got #>> '{effect,after,tokens,monthly}')::numeric <> 2500 or (got #> '{effect,features,0}') <> '{"key": "studio.credits_monthly", "before": 1000, "after": 2500}' then raise exception 'FAIL: an exception''s effect: %', got; end if;
  got := test_helpers.yes('finance', 'admin_save_exception', 'a', '''studio.credits_monthly'', ''2500'', ''Another reason'', null');
  if got #>> '{effect,confirm}' is not null then raise exception 'FAIL: another reason changes something for the client'; end if;
  perform test_helpers.yes('superadmin', 'admin_save_exception', 'a', '''studio.seats79'', ''null'', ''No limit'', null');
  if accounts.entitlements('79000000-0000-0000-0000-00000000000a') #> '{features,studio.seats79}' is distinct from 'null' then raise exception 'FAIL: no limit isn''t what the client gets'; end if;
  got := test_helpers.yes('superadmin', 'admin_end_exception', 'a', '''studio.credits_monthly''');
  if (got #>> '{effect,after,tokens,monthly}')::numeric <> 1000 or not exists (select 1 from accounts.overrides where org_id = '79000000-0000-0000-0000-00000000000a' and feature_key = 'studio.credits_monthly' and reason = 'Another reason' and expires_on = test_helpers.day(-1)) then
    raise exception 'FAIL: an ended exception: %', got; end if;
  if test_helpers.is_not(test_helpers.change('superadmin', 'admin_end_exception', 'a', '''studio.credits_monthly''', null, true), 'PT409')
     or test_helpers.is_not(test_helpers.change('superadmin', 'admin_end_exception', 'a', '''studio.test79''', null, true), 'PT404') then raise exception 'FAIL: ended twice, or never there'; end if;
  raise notice 'PASS: exceptions';
end $$;

-- ---- 8. top-ups. The AI Studio's own balance here, as its migrations work it out: a contract with both dates gets
--         its months' tokens at once, and each top-up counts as 0 or more. ----
create schema studio;
create function studio.credits_balance(p_org text) returns text language plpgsql volatile set search_path = '' as $$
declare b jsonb := accounts.credits_balance(p_org::uuid); e jsonb := accounts.entitlements(p_org::uuid); packs numeric; months integer;
begin
  select coalesce(sum(greatest(p.credits + coalesce((select sum(l.credits) from accounts.usage_ledger l where l.pack_id = p.id), 0), 0)), 0) into packs
    from accounts.credit_packs p where p.org_id = p_org::uuid and p.expires_on >= (now() at time zone 'utc')::date and e ->> 'status' in ('active', 'past_due');
  if e ->> 'ends_on' is null then return (b || jsonb_build_object('packs', packs, 'total', (b ->> 'monthly_left')::numeric + packs))::text; end if;
  months := round(((e ->> 'ends_on')::date - (e ->> 'starts_on')::date) / 30.4);
  return jsonb_build_object('term', true, 'term_months', months, 'monthly', b -> 'monthly', 'allowance', (b ->> 'monthly')::numeric * months, 'packs', packs,
    'period_from', e -> 'starts_on', 'period_to', e -> 'ends_on', 'total', (b ->> 'monthly')::numeric * months + packs)::text;
end $$;
do $$
declare got jsonb; wrong text; good text; fix text; a uuid := '79000000-0000-0000-0000-00000000000a'; uid text := '00000000-0000-0000-0000-0000000079d1'; f text;
begin
  -- Another last day is another number of tokens, and the question says so.
  got := test_helpers.change('ops', 'admin_save_contract', 'a', format('''{"ends_on": "%s"}''', test_helpers.day(400)), null, true);
  if (got #>> '{effect,after,tokens,allowance}')::numeric <= (got #>> '{effect,before,tokens,allowance}')::numeric or got #>> '{effect,confirm}' is null then raise exception 'CRITICAL: a longer contract''s tokens aren''t said: %', got; end if;
  perform test_helpers.yes('ops', 'admin_save_contract', 'a', '''{"ends_on": null}''');

  good := test_helpers.yes('finance', 'admin_add_topup', 'a', format('10000, 300, null, %L, ''paid''', test_helpers.day(250))) ->> 'id';
  if test_helpers.is_not(test_helpers.change('finance', 'admin_add_topup', 'a', '50000, 1350, null, null, null', null, false), 'PT409') then raise exception 'CRITICAL: tokens added without a yes'; end if;
  got := test_helpers.yes('finance', 'admin_add_topup', 'a', '50000, 1350, null, null, ''typed wrong'''); wrong := got ->> 'id';
  if (got #>> '{effect,after,tokens,packs}')::numeric <> 60000 or (got ->> 'expires_on')::date <> (test_helpers.day(0) + interval '6 months')::date then raise exception 'FAIL: a top-up: %', got; end if;
  if (select currency from accounts.credit_packs where id = wrong::bigint) <> 'USD' then raise exception 'FAIL: its currency'; end if;
  -- The client uses it first (it runs out first), 1,500 past what its plan has left.
  perform accounts.record_usage(a, uid, 'studio.image', (accounts.credits_balance(a) ->> 'monthly_left')::numeric + 1500, 'openai', null, 'test79:use1', null);
  if (select sum(credits) from accounts.usage_ledger where pack_id = wrong::bigint) <> -1500 then raise exception 'FAIL: the fixture''s use'; end if;
  if test_helpers.is_not(test_helpers.change('finance', 'admin_correct_topup', 'a', wrong || ', 50000, 1350, ''why''', null, true), 'PT409') then raise exception 'CRITICAL: used tokens taken back'; end if;
  if test_helpers.is_not(test_helpers.change('finance', 'admin_correct_topup', 'a', wrong || ', 10, 1351, ''why''', null, true), 'PT409')
     or test_helpers.is_not(test_helpers.change('finance', 'admin_correct_topup', 'a', wrong || ', 0, 0, ''why''', null, true), '22023')
     or test_helpers.is_not(test_helpers.change('finance', 'admin_correct_topup', 'a', wrong || ', 1, 0, null', null, true), '22023')
     or test_helpers.is_not(test_helpers.change('finance', 'admin_correct_topup', 'b', wrong || ', 1, 0, ''why''', null, true), 'PT404') then raise exception 'FAIL: a correction that can''t be'; end if;
  perform test_helpers.yes('finance', 'admin_correct_topup', 'a', wrong || ', 8500, 350, ''first part''');
  got := test_helpers.yes('finance', 'admin_correct_topup', 'a', wrong || ', 40000, 1000, ''the rest'''); fix := got ->> 'id';
  if (got #>> '{effect,after,tokens,packs}')::numeric <> 10000 or (accounts.credits_balance(a) ->> 'packs')::numeric <> 10000 then raise exception 'CRITICAL: a corrected top-up still counts: % / %', got, accounts.credits_balance(a); end if;
  if test_helpers.is_not(test_helpers.change('finance', 'admin_correct_topup', 'a', wrong || ', 1, 0, ''again''', null, true), 'PT409')
     or test_helpers.is_not(test_helpers.change('finance', 'admin_correct_topup', 'a', wrong || ', 0, 1, ''again''', null, true), 'PT409')
     or test_helpers.is_not(test_helpers.change('finance', 'admin_correct_topup', 'a', fix || ', 0, 1, ''again''', null, true), 'PT409') then raise exception 'FAIL: corrected twice, or a correction corrected'; end if;
  -- What is spent next comes from the good one, though it runs out later.
  perform accounts.record_usage(a, uid, 'studio.image', 400, 'openai', null, 'test79:use2', null);
  if (select sum(credits) from accounts.usage_ledger where pack_id = good::bigint) <> -400 or (accounts.credits_balance(a) ->> 'packs')::numeric <> 9600 then raise exception 'CRITICAL: tokens are spent from a corrected top-up'; end if;
  if (select sum(credits) from accounts.usage_ledger where org_id = a and unit = 'correction') <> 0 or exists (select 1 from accounts.usage_ledger where org_id = a and unit = 'correction' and product_key is not null) then
    raise exception 'FAIL: a correction looks like use'; end if;
  if (select (sum(credits), sum(price)) from accounts.credit_packs where org_id = a) <> (11500::numeric, 300::numeric) or (select count(*) from accounts.credit_packs where org_id = a) <> 4 then raise exception 'FAIL: what was sold'; end if;
  got := test_helpers.call('finance', format('public.admin_contract_to_edit(%s)', test_helpers.org('a')));
  if (select string_agg(concat_ws('/', trim_scale((t ->> 'left')::numeric), t ->> 'corrects'), ' ' order by (t ->> 'id')::bigint) from jsonb_array_elements(got -> 'topups') t) <> format('9600 0 0/%s 0/%s', wrong, wrong) then
    raise exception 'FAIL: the top-ups as read: %', got -> 'topups'; end if;
  -- Not on a trial, and not when paused.
  if test_helpers.is_not(test_helpers.change('finance', 'admin_add_topup', 'c', '10, 1, null, null, null', null, true), 'PT409')
     or test_helpers.is_not(test_helpers.change('finance', 'admin_add_topup', 'b', '10, 1, null, null, null', null, true), 'PT409') then raise exception 'FAIL: a top-up without a running contract'; end if;
  foreach f in array array['0, 1, null, null, null', '1, -1, null, null, null', '1, 1.005, null, null, null', format('1, 1, %L, null, null', test_helpers.day(1)), format('1, 1, null, %L, null', test_helpers.day(-1))] loop
    if test_helpers.is_not(test_helpers.change('finance', 'admin_add_topup', 'a', f, null, true), '22023') then raise exception 'FAIL: a top-up of %', f; end if;
  end loop;
  got := test_helpers.yes('ops', 'admin_save_contract', 'a', '''{"status": "paused"}''');
  -- Billing and top-ups stop; what the client can open doesn't, and the answer shows no feature going off.
  if (got #>> '{effect,after,tokens,packs}')::numeric <> 0 or got #>> '{effect,after,bills}' <> 'false' or got #> '{effect,features}' <> '[]' or got #>> '{effect,after,tokens,monthly}' <> '1000' then raise exception 'FAIL: a pause''s effect: %', got; end if;
  raise notice 'PASS: top-ups, and a wrong one counts nowhere';
end $$;

-- ---- 9. the history, and another apply ----
do $$
declare n bigint;
begin
  if exists (select 1 from ops.audit_log where area = 'clients' and (before::text || after::text) like '%SECRET79%') then raise exception 'CRITICAL: notes in the history'; end if;
  if exists (select 1 from ops.audit_log where action ~ '^(contract|charge|exception|topup)\.' and (actor_id is null or target not like 'CLIENT79 _')) then raise exception 'FAIL: a change without who or which client'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000079b1', 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.admin_audit_log(p_limit => 200) l where l.action ~ '^(contract|charge|exception|topup)\.' and (l.before is not null or l.after is not null);
  if n > 0 then raise exception 'CRITICAL: operations read % changes with their values', n; end if;
  perform set_config('request.jwt.claims', '', true);
  raise notice 'PASS: the history';
end $$;

create view test_helpers.now_is as
  select p.oid::regprocedure::text as k, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') || p.proowner as v
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace, 'accounts'::regnamespace) and p.prokind = 'f'
  union all
  select 'rows', (select count(*) from ops.audit_log) || app_auth.contract_state('79000000-0000-0000-0000-00000000000a');
create table test_helpers.was as select * from test_helpers.now_is;

\ir ../migrations/20261231390000_contracts_edit.sql

do $$
begin
  if exists (select * from test_helpers.was except select * from test_helpers.now_is) or exists (select * from test_helpers.now_is except select * from test_helpers.was) then
    raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
