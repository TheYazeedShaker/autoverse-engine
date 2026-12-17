-- 0039_trial_end.test.sql
-- Migration 20261217120000_trial_end.sql (trials that end on their own, owner's decision of
-- 2026-12-17). Dates are counted from today in Africa/Cairo, as the functions count them, so the
-- test holds on any day.
-- Proves:
--   1. the price book: trial_tokens = 1000 and trial_days_default = 7 on a fresh database; a value
--      the owner set (trial_tokens 500, trial_days_default 10) is never overwritten, and 14 (the
--      old seeded default) becomes 7;
--   2. accounts.entitlements:
--      - a trial ending tomorrow, and one ending today, works: plan features on,
--        studio.credits_monthly = trial_tokens, no trial_ended key;
--      - a trial that ended yesterday answers exactly as the same subscription marked 'ended', plus
--        "trial_ended": true (every feature off, overrides ignored);
--      - a trial with an unexpired override of studio.credits_monthly: the override wins; an
--        expired one doesn't;
--      - a trial with no trial_ends_on works, with the trial tokens;
--      - a trial with no plan that ended: the legacy document, plus trial_ended;
--      - trial_tokens missing or not a number: 1000;
--      - active and ended subscriptions: exactly the baseline function's answer;
--   3. accounts.credits_balance agrees: a live trial's allowance is trial_tokens (or the override);
--      an ended trial's balance is an ended subscription's (its packs frozen since migration
--      20261217180000_topups: 0 for both); active as before;
--   4. both functions keep owner, grants (studio_app and service_role EXECUTE, nobody else),
--      SECURITY DEFINER, STABLE and search_path '', and studio_app can call them;
--   5. ops.alerts takes trial_soon and trial_ended, keeps its ten kinds and refuses an unknown one;
--   6. another apply changes nothing (functions, grants, price book, the alerts check, by oid).
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon;

-- The SQLSTATE of a statement, '' if it succeeded.
create function test_helpers.state(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return '';
exception when others then
  return sqlstate;
end $$;

-- The reference for "answers exactly as an ended subscription" is the same subscription with its
-- status set to 'ended' for one call, then set back.

-- ===== fixtures =====
insert into accounts.products (key, name) values ('studio', 'Studio') on conflict (key) do nothing;
insert into accounts.features (key, product_key, label, kind, sort) values
  ('studio.credits_monthly', 'studio', 'Credits a month', 'number', 1),
  ('test39.flag',            'studio', 'Test flag',       'flag',   2),
  ('test39.choice',          'studio', 'Test choice',     'choice', 3)
on conflict (key) do nothing;
update accounts.features set choices = '["a","b"]'::jsonb where key = 'test39.choice';

insert into accounts.plans (id, name) values ('test39-plan', 'Test plan 39');
insert into accounts.plan_features (plan_id, feature_key, value) values
  ('test39-plan', 'studio.credits_monthly', '5000'),
  ('test39-plan', 'test39.flag',            'true'),
  ('test39-plan', 'test39.choice',          '"b"');

-- One organisation per case. c1..c9 and d1..d2.
insert into accounts.organisations (id, name) values
  ('00000000-0000-0000-0000-0000000039c1', 'Org 39 trial ends tomorrow'),
  ('00000000-0000-0000-0000-0000000039c2', 'Org 39 trial ends today'),
  ('00000000-0000-0000-0000-0000000039c3', 'Org 39 trial ended yesterday'),
  ('00000000-0000-0000-0000-0000000039c4', 'Org 39 trial with override'),
  ('00000000-0000-0000-0000-0000000039c5', 'Org 39 trial, no end date'),
  ('00000000-0000-0000-0000-0000000039c6', 'Org 39 active'),
  ('00000000-0000-0000-0000-0000000039c7', 'Org 39 ended'),
  ('00000000-0000-0000-0000-0000000039c8', 'Org 39 ended trial with override'),
  ('00000000-0000-0000-0000-0000000039c9', 'Org 39 ended trial, no plan'),
  ('00000000-0000-0000-0000-0000000039d1', 'Org 39 trial, expired override'),
  ('00000000-0000-0000-0000-0000000039d2', 'Org 39 active with an old trial date'),
  ('00000000-0000-0000-0000-0000000039d3', 'Org 39 live trial, no plan');

create function test_helpers.today() returns date language sql stable as $$
  select (now() at time zone 'Africa/Cairo')::date
$$;

insert into accounts.subscriptions (org_id, plan_id, status, starts_on, trial_ends_on) values
  ('00000000-0000-0000-0000-0000000039c1', 'test39-plan', 'trial',  test_helpers.today() - 5,  test_helpers.today() + 1),
  ('00000000-0000-0000-0000-0000000039c2', 'test39-plan', 'trial',  test_helpers.today() - 6,  test_helpers.today()),
  ('00000000-0000-0000-0000-0000000039c3', 'test39-plan', 'trial',  test_helpers.today() - 8,  test_helpers.today() - 1),
  ('00000000-0000-0000-0000-0000000039c4', 'test39-plan', 'trial',  test_helpers.today() - 2,  test_helpers.today() + 5),
  ('00000000-0000-0000-0000-0000000039c5', 'test39-plan', 'trial',  test_helpers.today() - 2,  null),
  ('00000000-0000-0000-0000-0000000039c6', 'test39-plan', 'active', test_helpers.today() - 40, null),
  ('00000000-0000-0000-0000-0000000039c7', 'test39-plan', 'ended',  test_helpers.today() - 40, null),
  ('00000000-0000-0000-0000-0000000039c8', 'test39-plan', 'trial',  test_helpers.today() - 20, test_helpers.today() - 10),
  ('00000000-0000-0000-0000-0000000039c9', null,          'trial',  test_helpers.today() - 20, test_helpers.today() - 3),
  ('00000000-0000-0000-0000-0000000039d1', 'test39-plan', 'trial',  test_helpers.today() - 2,  test_helpers.today() + 5),
  ('00000000-0000-0000-0000-0000000039d2', 'test39-plan', 'active', test_helpers.today() - 40, test_helpers.today() - 30),
  ('00000000-0000-0000-0000-0000000039d3', null,          'trial',  test_helpers.today() - 2,  test_helpers.today() + 5);

insert into accounts.overrides (org_id, feature_key, value, expires_on) values
  ('00000000-0000-0000-0000-0000000039c4', 'studio.credits_monthly', '2500', test_helpers.today() + 30),
  ('00000000-0000-0000-0000-0000000039c6', 'studio.credits_monthly', '7000', null),
  ('00000000-0000-0000-0000-0000000039c8', 'studio.credits_monthly', '2500', null),
  ('00000000-0000-0000-0000-0000000039c8', 'test39.flag',            'true', null),
  ('00000000-0000-0000-0000-0000000039d1', 'studio.credits_monthly', '2500', test_helpers.today() - 1);

-- A credit pack on the ended trial: frozen, as for an ended subscription (top-ups count only with an
-- active contract, migration 20261217180000_topups).
insert into accounts.credit_packs (id, org_id, credits, expires_on)
overriding system value
values (39001, '00000000-0000-0000-0000-0000000039c3', 300, test_helpers.today() + 60);

-- Usage this period on the live trial: 100 credits spent.
insert into accounts.usage_ledger (org_id, product_key, feature_key, actor, quantity, unit, credits, provider, ref)
values ('00000000-0000-0000-0000-0000000039c1', 'studio', 'studio.test_action', '00000000-0000-0000-0000-0000000039a1',
        1, 'action', -100, 'openai', 'test:t39:00000001');

-- ---- 1. the price book ----
do $$
begin
  if (select value from accounts.price_book where key = 'trial_tokens') is distinct from '1000'::jsonb then
    raise exception 'FAIL: trial_tokens is not 1000 on a fresh database: %', (select value from accounts.price_book where key = 'trial_tokens');
  end if;
  if (select value from accounts.price_book where key = 'trial_days_default') is distinct from '7'::jsonb then
    raise exception 'FAIL: trial_days_default is not 7 on a fresh database: %', (select value from accounts.price_book where key = 'trial_days_default');
  end if;
  raise notice 'PASS: the price book holds trial_tokens 1000 and trial_days_default 7';
end $$;

-- ---- 2. entitlements ----
create function test_helpers.ent(o text) returns jsonb language sql stable as $$
  select accounts.entitlements(o::uuid)
$$;

do $$
declare doc jsonb; ended_doc jsonb;
begin
  -- Ends tomorrow, and ends today: works, with the trial tokens.
  foreach doc in array array[test_helpers.ent('00000000-0000-0000-0000-0000000039c1'),
                             test_helpers.ent('00000000-0000-0000-0000-0000000039c2')] loop
    if doc -> 'features' -> 'studio.credits_monthly' is distinct from '1000'::jsonb
       or doc -> 'features' -> 'test39.flag' is distinct from 'true'::jsonb
       or doc -> 'features' -> 'test39.choice' is distinct from '"b"'::jsonb
       or doc ? 'trial_ended'
       or doc ->> 'status' <> 'trial' then
      raise exception 'FAIL: a live trial (on or before its end date) does not work: %', doc;
    end if;
  end loop;
  raise notice 'PASS: a trial works up to and on its end date, with 1000 tokens';

  -- Ended yesterday: exactly the same subscription marked ended, plus trial_ended.
  doc := test_helpers.ent('00000000-0000-0000-0000-0000000039c3');
  update accounts.subscriptions set status = 'ended' where org_id = '00000000-0000-0000-0000-0000000039c3';
  ended_doc := test_helpers.ent('00000000-0000-0000-0000-0000000039c3');
  update accounts.subscriptions set status = 'trial' where org_id = '00000000-0000-0000-0000-0000000039c3';
  if (doc - 'trial_ended' - 'status') is distinct from (ended_doc - 'status')
     or doc -> 'trial_ended' is distinct from 'true'::jsonb
     or ended_doc ? 'trial_ended'
     or doc ->> 'status' <> 'trial' then
    raise exception 'FAIL: an ended trial does not answer as an ended subscription: % vs %', doc, ended_doc;
  end if;
  if doc -> 'features' -> 'studio.credits_monthly' is distinct from '0'::jsonb
     or doc -> 'features' -> 'test39.flag' is distinct from 'false'::jsonb
     or doc -> 'features' -> 'test39.choice' is distinct from 'null'::jsonb then
    raise exception 'FAIL: an ended trial left a feature on: %', doc;
  end if;
  raise notice 'PASS: a trial past its end date answers as an ended subscription, with trial_ended true';

  -- Ended trial with overrides: still all off.
  doc := test_helpers.ent('00000000-0000-0000-0000-0000000039c8');
  if doc -> 'features' -> 'studio.credits_monthly' is distinct from '0'::jsonb
     or doc -> 'features' -> 'test39.flag' is distinct from 'false'::jsonb
     or doc -> 'trial_ended' is distinct from 'true'::jsonb then
    raise exception 'FAIL: an override reopened an ended trial: %', doc;
  end if;
  raise notice 'PASS: overrides do not reopen an ended trial';

  -- Live trial with an unexpired override: the override wins. An expired one doesn't.
  doc := test_helpers.ent('00000000-0000-0000-0000-0000000039c4');
  if doc -> 'features' -> 'studio.credits_monthly' is distinct from '2500'::jsonb or doc ? 'trial_ended' then
    raise exception 'FAIL: the override did not win in a trial: %', doc;
  end if;
  doc := test_helpers.ent('00000000-0000-0000-0000-0000000039d1');
  if doc -> 'features' -> 'studio.credits_monthly' is distinct from '1000'::jsonb then
    raise exception 'FAIL: an expired override won in a trial: %', doc;
  end if;
  raise notice 'PASS: an unexpired override of studio.credits_monthly wins in a trial; an expired one does not';

  -- No trial_ends_on: works, as today, with the trial tokens.
  doc := test_helpers.ent('00000000-0000-0000-0000-0000000039c5');
  if doc -> 'features' -> 'test39.flag' is distinct from 'true'::jsonb
     or doc -> 'features' -> 'studio.credits_monthly' is distinct from '1000'::jsonb
     or doc ? 'trial_ended' then
    raise exception 'FAIL: a trial with no end date does not work: %', doc;
  end if;
  raise notice 'PASS: a trial with no end date works';

  -- An ended trial with no plan: the legacy document (as an ended subscription with no plan gets), plus trial_ended.
  doc := test_helpers.ent('00000000-0000-0000-0000-0000000039c9');
  update accounts.subscriptions set status = 'ended' where org_id = '00000000-0000-0000-0000-0000000039c9';
  ended_doc := test_helpers.ent('00000000-0000-0000-0000-0000000039c9');
  update accounts.subscriptions set status = 'trial' where org_id = '00000000-0000-0000-0000-0000000039c9';
  if (doc - 'trial_ended' - 'status') is distinct from (ended_doc - 'status')
     or doc -> 'trial_ended' is distinct from 'true'::jsonb
     or (doc ->> 'legacy')::boolean is not true then
    raise exception 'FAIL: an ended trial with no plan: % vs %', doc, ended_doc;
  end if;
  raise notice 'PASS: an ended trial with no plan gets the legacy document and trial_ended';

  -- Active (with an override) and ended: the plan and overrides as before, no trial_ended.
  doc := test_helpers.ent('00000000-0000-0000-0000-0000000039c6');
  if doc -> 'features' is distinct from '{"studio.credits_monthly": 7000, "test39.flag": true, "test39.choice": "b"}'::jsonb
     or doc ? 'trial_ended' then
    raise exception 'FAIL: an active subscription changed: %', doc;
  end if;
  doc := test_helpers.ent('00000000-0000-0000-0000-0000000039d2');
  if doc -> 'features' is distinct from '{"studio.credits_monthly": 5000, "test39.flag": true, "test39.choice": "b"}'::jsonb
     or doc ? 'trial_ended' then
    raise exception 'FAIL: an active subscription with an old trial date was treated as a trial: %', doc;
  end if;
  doc := test_helpers.ent('00000000-0000-0000-0000-0000000039c7');
  if doc -> 'features' is distinct from '{"studio.credits_monthly": 0, "test39.flag": false, "test39.choice": null}'::jsonb
     or doc ? 'trial_ended' or doc ->> 'status' <> 'ended' then
    raise exception 'FAIL: an ended subscription changed: %', doc;
  end if;
  raise notice 'PASS: active and ended subscriptions answer as before';
end $$;

-- trial_tokens not a number, then missing: 1000. Then an owner's value is used.
do $$
declare doc jsonb;
begin
  update accounts.price_book set value = '"lots"' where key = 'trial_tokens';
  doc := test_helpers.ent('00000000-0000-0000-0000-0000000039c1');
  if doc -> 'features' -> 'studio.credits_monthly' is distinct from '1000'::jsonb then
    raise exception 'FAIL: a non-number trial_tokens did not fall back to 1000: %', doc;
  end if;
  delete from accounts.price_book where key = 'trial_tokens';
  doc := test_helpers.ent('00000000-0000-0000-0000-0000000039c1');
  if doc -> 'features' -> 'studio.credits_monthly' is distinct from '1000'::jsonb then
    raise exception 'FAIL: a missing trial_tokens did not fall back to 1000: %', doc;
  end if;
  if (accounts.credits_balance('00000000-0000-0000-0000-0000000039c1') ->> 'monthly')::numeric <> 1000 then
    raise exception 'FAIL: credits_balance did not fall back to 1000';
  end if;
  insert into accounts.price_book (key, value, label, sort) values ('trial_tokens', '500', 'Tokens a trial gives', 125);
  doc := test_helpers.ent('00000000-0000-0000-0000-0000000039c1');
  if doc -> 'features' -> 'studio.credits_monthly' is distinct from '500'::jsonb then
    raise exception 'FAIL: the price book''s trial_tokens was not used: %', doc;
  end if;
  if (accounts.credits_balance('00000000-0000-0000-0000-0000000039c1') ->> 'monthly')::numeric <> 500 then
    raise exception 'FAIL: credits_balance did not use the price book''s trial_tokens';
  end if;
  update accounts.price_book set value = '1000' where key = 'trial_tokens';
  raise notice 'PASS: trial_tokens from the price book, 1000 when missing or not a number';
end $$;

-- ---- 3. credits_balance ----
do $$
declare b jsonb; ended_b jsonb;
begin
  b := accounts.credits_balance('00000000-0000-0000-0000-0000000039c1');
  if (b ->> 'monthly')::numeric <> 1000 or (b ->> 'used')::numeric <> 100
     or (b ->> 'monthly_left')::numeric <> 900 or b ->> 'period_from' is null then
    raise exception 'FAIL: a live trial''s balance: %', b;
  end if;
  b := accounts.credits_balance('00000000-0000-0000-0000-0000000039c2');
  if (b ->> 'monthly')::numeric <> 1000 then
    raise exception 'FAIL: a trial on its end date has no balance: %', b;
  end if;
  b := accounts.credits_balance('00000000-0000-0000-0000-0000000039c4');
  if (b ->> 'monthly')::numeric <> 2500 then
    raise exception 'FAIL: the override did not win in a trial''s balance: %', b;
  end if;
  b := accounts.credits_balance('00000000-0000-0000-0000-0000000039c5');
  if (b ->> 'monthly')::numeric <> 1000 then
    raise exception 'FAIL: a trial with no end date: %', b;
  end if;

  -- Ended trial: an ended subscription's balance; the pack is frozen (0) for both.
  b := accounts.credits_balance('00000000-0000-0000-0000-0000000039c3');
  update accounts.subscriptions set status = 'ended' where org_id = '00000000-0000-0000-0000-0000000039c3';
  ended_b := accounts.credits_balance('00000000-0000-0000-0000-0000000039c3');
  update accounts.subscriptions set status = 'trial' where org_id = '00000000-0000-0000-0000-0000000039c3';
  if b is distinct from ended_b or (b ->> 'monthly')::numeric <> 0 or (b ->> 'packs')::numeric <> 0
     or b ->> 'period_from' is not null then
    raise exception 'FAIL: an ended trial''s balance is not an ended subscription''s: % vs %', b, ended_b;
  end if;
  b := accounts.credits_balance('00000000-0000-0000-0000-0000000039c8');
  if (b ->> 'monthly')::numeric <> 0 or (b ->> 'total')::numeric <> 0 then
    raise exception 'FAIL: an override gave an ended trial a balance: %', b;
  end if;

  -- A live trial with no plan: legacy in the document, so no trial tokens in the balance either.
  b := accounts.credits_balance('00000000-0000-0000-0000-0000000039d3');
  if (b ->> 'monthly')::numeric <> 0 or (test_helpers.ent('00000000-0000-0000-0000-0000000039d3') ->> 'legacy')::boolean is not true then
    raise exception 'FAIL: a live trial with no plan: %', b;
  end if;

  -- Active: plan, override as before.
  b := accounts.credits_balance('00000000-0000-0000-0000-0000000039c6');
  if (b ->> 'monthly')::numeric <> 7000 then raise exception 'FAIL: an active balance changed: %', b; end if;
  b := accounts.credits_balance('00000000-0000-0000-0000-0000000039d2');
  if (b ->> 'monthly')::numeric <> 5000 then raise exception 'FAIL: an active balance with an old trial date: %', b; end if;
  b := accounts.credits_balance('00000000-0000-0000-0000-0000000039c7');
  if (b ->> 'monthly')::numeric <> 0 or b ->> 'period_from' is not null then raise exception 'FAIL: an ended balance changed: %', b; end if;
  raise notice 'PASS: credits_balance agrees with entitlements for trials, and is unchanged otherwise';
end $$;

-- ---- 4. owner, grants, security ----
do $$
declare f record; bad text;
begin
  for f in
    select p.oid, p.oid::regprocedure::text as name, p.prosecdef, p.provolatile, p.proconfig, pg_get_userbyid(p.proowner) as owner
      from pg_proc p
     where p.oid in ('accounts.entitlements(uuid)'::regprocedure, 'accounts.credits_balance(uuid)'::regprocedure)
  loop
    if not f.prosecdef or f.provolatile <> 's' or f.proconfig is distinct from array['search_path=""']
       or f.owner <> 'postgres' then
      raise exception 'FAIL: % lost its definer, volatility, search_path or owner (%, %, %, %)',
        f.name, f.prosecdef, f.provolatile, f.proconfig, f.owner;
    end if;
    if not has_function_privilege('studio_app', f.oid, 'EXECUTE') or not has_function_privilege('service_role', f.oid, 'EXECUTE') then
      raise exception 'CRITICAL: % lost studio_app''s or service_role''s EXECUTE', f.name;
    end if;
    if has_function_privilege('anon', f.oid, 'EXECUTE') or has_function_privilege('authenticated', f.oid, 'EXECUTE') then
      raise exception 'CRITICAL: % is executable by anon or authenticated', f.name;
    end if;
  end loop;
  raise notice 'PASS: both functions keep owner, SECURITY DEFINER, STABLE, search_path '''' and grants';
end $$;

-- anon is refused both, whatever the trial.
set local role anon;
do $$
begin
  if test_helpers.state($q$select accounts.entitlements('00000000-0000-0000-0000-0000000039c1')$q$) <> '42501'
     or test_helpers.state($q$select accounts.credits_balance('00000000-0000-0000-0000-0000000039c1')$q$) <> '42501' then
    raise exception 'CRITICAL: anon could call entitlements or credits_balance';
  end if;
  raise notice 'PASS: anon is refused both functions';
end $$;
reset role;

set local role studio_app;
do $$
begin
  if (accounts.entitlements('00000000-0000-0000-0000-0000000039c3') ->> 'trial_ended')::boolean is not true then
    raise exception 'FAIL: studio_app does not see trial_ended';
  end if;
  if (accounts.credits_balance('00000000-0000-0000-0000-0000000039c1') ->> 'monthly')::numeric <> 1000 then
    raise exception 'FAIL: studio_app does not see the trial tokens';
  end if;
  raise notice 'PASS: studio_app sees the ended trial and the trial tokens';
end $$;
reset role;

-- ---- 4b. ops.alerts takes the two trial kinds, keeps the old ones, refuses an unknown one ----
do $$
declare k text;
begin
  foreach k in array array['pictures_down', 'pictures_up', 'unusual', 'budget_80', 'budget_100', 'contract_soon',
                           'contract_ended', 'invoice_overdue', 'invoice_past_due', 'test', 'trial_soon', 'trial_ended'] loop
    if test_helpers.state(format($q$insert into ops.alerts (kind, title, dedupe_key) values (%L, 'Test 39', %L)$q$,
                                 k, 'test39:' || k)) <> '' then
      raise exception 'FAIL: ops.alerts refused the kind %', k;
    end if;
  end loop;
  if test_helpers.state($q$insert into ops.alerts (kind, title) values ('trial_whatever', 'Test 39')$q$) <> '23514' then
    raise exception 'CRITICAL: ops.alerts took an unknown kind';
  end if;
  raise notice 'PASS: ops.alerts takes trial_soon and trial_ended, keeps the old kinds and refuses an unknown one';
end $$;

-- ---- 1b. the price book is never overwritten; 14 becomes 7 ----
update accounts.price_book set value = '500' where key = 'trial_tokens';
update accounts.price_book set value = '10'  where key = 'trial_days_default';
\ir ../migrations/20261217120000_trial_end.sql
do $$
begin
  if (select value from accounts.price_book where key = 'trial_tokens') <> '500'::jsonb
     or (select value from accounts.price_book where key = 'trial_days_default') <> '10'::jsonb then
    raise exception 'FAIL: the migration overwrote a price-book value the owner set';
  end if;
  raise notice 'PASS: the owner''s trial_tokens and trial_days_default are kept';
end $$;
update accounts.price_book set value = '14' where key = 'trial_days_default';
delete from accounts.price_book where key = 'trial_tokens';
\ir ../migrations/20261217120000_trial_end.sql
do $$
begin
  if (select value from accounts.price_book where key = 'trial_days_default') <> '7'::jsonb
     or (select value from accounts.price_book where key = 'trial_tokens') <> '1000'::jsonb then
    raise exception 'FAIL: 14 did not become 7, or a missing trial_tokens was not seeded';
  end if;
  raise notice 'PASS: the old default 14 becomes 7, and a missing trial_tokens is seeded';
end $$;

-- ---- 5. another apply changes nothing ----
create table test_helpers.fp (v text);
create function test_helpers.fingerprint() returns text language sql stable as $$
  select md5(string_agg(x, E'\n' order by x)) from (
    select p.oid::regprocedure::text || ' ' || md5(p.prosrc) || ' ' || p.prosecdef || ' ' || p.provolatile::text
           || ' ' || coalesce(array_to_string(p.proconfig, ','), '') || ' ' || coalesce(p.proacl::text, '')
           || ' ' || pg_get_userbyid(p.proowner) as x
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('accounts', 'app_auth')
    union all
    select 'pb ' || key || ' ' || value::text || ' ' || label || ' ' || sort from accounts.price_book
    union all
    select 'con ' || c.oid::text || ' ' || pg_get_constraintdef(c.oid)
      from pg_constraint c where c.conrelid = 'ops.alerts'::regclass
  ) s
$$;
insert into test_helpers.fp select test_helpers.fingerprint();

\ir ../migrations/20261217120000_trial_end.sql

do $$
begin
  if (select v from test_helpers.fp) is distinct from test_helpers.fingerprint() then
    raise exception 'FAIL: another apply changed functions, grants or the price book';
  end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing (functions and grants in accounts and app_auth, the price book)';
end $$;

rollback;
