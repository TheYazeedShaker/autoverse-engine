-- 0040_topups.test.sql
-- Migration 20261217180000_topups.sql (top-ups only with an active contract, kept 6 months; owner's
-- decision of 2026-12-17). Dates are counted from today in Africa/Cairo, as the function counts
-- them, so the test holds on any day.
-- Proves:
--   1. the price book: topup_validity_months = 6 and topup_packs = the proposal's three sizes on a
--      fresh database; a value the owner set is never overwritten, and a missing one is seeded;
--   2. accounts.credits_balance counts unexpired packs only while the live subscription is active
--      or past due:
--      - active and past_due: the packs count (minus what was spent from them), beside the
--        allowance;
--      - trial (live), paused, ended (no live subscription) and cancelled: packs = 0, total = the
--        allowance alone, and the allowance itself is exactly what it was before the migration;
--      - reactivated within 6 months: paused -> active, and ended -> a new active subscription,
--        both count the pack again (what is left of it);
--      - a pack whose expires_on has passed never counts, whatever the status; one expiring today
--        does;
--      - the pack rows are never changed or deleted;
--   3. the function keeps owner, grants (studio_app and service_role EXECUTE, nobody else),
--      SECURITY DEFINER, STABLE and search_path ''; anon is refused; studio_app reads the rule;
--   4. another apply changes nothing (functions and grants in accounts and app_auth, the price
--      book).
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

create function test_helpers.today() returns date language sql stable as $$
  select (now() at time zone 'Africa/Cairo')::date
$$;

create function test_helpers.bal(o text) returns jsonb language sql stable as $$
  select accounts.credits_balance(o::uuid)
$$;

-- ===== fixtures =====
insert into accounts.products (key, name) values ('studio', 'Studio') on conflict (key) do nothing;
insert into accounts.features (key, product_key, label, kind, sort) values
  ('studio.credits_monthly', 'studio', 'Credits a month', 'number', 1)
on conflict (key) do nothing;

insert into accounts.plans (id, name) values ('test40-plan', 'Test plan 40');
insert into accounts.plan_features (plan_id, feature_key, value) values
  ('test40-plan', 'studio.credits_monthly', '5000');

-- One organisation per case.
--   e1 active, e2 past_due, e3 live trial, e4 paused, e5 ended only, e6 cancelled only,
--   e7 paused then reactivated, e8 ended then a new active subscription, e9 active with an expired
--   pack and one expiring today, f1 active with no plan (legacy: no allowance, packs still count).
insert into accounts.organisations (id, name) values
  ('00000000-0000-0000-0000-0000000040e1', 'Org 40 active'),
  ('00000000-0000-0000-0000-0000000040e2', 'Org 40 past due'),
  ('00000000-0000-0000-0000-0000000040e3', 'Org 40 trial'),
  ('00000000-0000-0000-0000-0000000040e4', 'Org 40 paused'),
  ('00000000-0000-0000-0000-0000000040e5', 'Org 40 ended'),
  ('00000000-0000-0000-0000-0000000040e6', 'Org 40 cancelled'),
  ('00000000-0000-0000-0000-0000000040e7', 'Org 40 paused, reactivated'),
  ('00000000-0000-0000-0000-0000000040e8', 'Org 40 ended, new contract'),
  ('00000000-0000-0000-0000-0000000040e9', 'Org 40 active, expired pack'),
  ('00000000-0000-0000-0000-0000000040f1', 'Org 40 active, no plan');

insert into accounts.subscriptions (org_id, plan_id, status, starts_on, trial_ends_on) values
  ('00000000-0000-0000-0000-0000000040e1', 'test40-plan', 'active',    test_helpers.today() - 40,  null),
  ('00000000-0000-0000-0000-0000000040e2', 'test40-plan', 'past_due',  test_helpers.today() - 40,  null),
  ('00000000-0000-0000-0000-0000000040e3', 'test40-plan', 'trial',     test_helpers.today() - 2,   test_helpers.today() + 5),
  ('00000000-0000-0000-0000-0000000040e4', 'test40-plan', 'paused',    test_helpers.today() - 40,  null),
  ('00000000-0000-0000-0000-0000000040e5', 'test40-plan', 'ended',     test_helpers.today() - 400, null),
  ('00000000-0000-0000-0000-0000000040e6', 'test40-plan', 'cancelled', test_helpers.today() - 400, null),
  ('00000000-0000-0000-0000-0000000040e7', 'test40-plan', 'paused',    test_helpers.today() - 40,  null),
  ('00000000-0000-0000-0000-0000000040e8', 'test40-plan', 'ended',     test_helpers.today() - 400, null),
  ('00000000-0000-0000-0000-0000000040e9', 'test40-plan', 'active',    test_helpers.today() - 40,  null),
  ('00000000-0000-0000-0000-0000000040f1', null,          'active',    test_helpers.today() - 40,  null);

-- A 10,000-token pack bought 2 months ago, kept 6 months, on every organisation; e9 also gets one
-- that expired yesterday and one that expires today.
insert into accounts.credit_packs (id, org_id, credits, price, currency, bought_on, expires_on)
overriding system value
select 40000 + row_number() over (order by o.id), o.id, 10000, 300, 'USD',
       test_helpers.today() - 60, (test_helpers.today() - 60 + interval '6 months')::date
  from accounts.organisations o
 where o.name like 'Org 40 %';
insert into accounts.credit_packs (id, org_id, credits, price, currency, bought_on, expires_on)
overriding system value
values (40101, '00000000-0000-0000-0000-0000000040e9', 500, null, null, test_helpers.today() - 200, test_helpers.today() - 1),
       (40102, '00000000-0000-0000-0000-0000000040e9', 700, null, null, test_helpers.today() - 180, test_helpers.today());

-- 1,000 tokens spent from the pack on e7 while it was active, before the pause.
insert into accounts.usage_ledger (org_id, product_key, feature_key, actor, quantity, unit, credits, pack_id, provider, ref)
select '00000000-0000-0000-0000-0000000040e7', 'studio', 'studio.test_action', '00000000-0000-0000-0000-0000000040a1',
       1, 'action', -1000, p.id, 'openai', 'test:t40:00000001'
  from accounts.credit_packs p where p.org_id = '00000000-0000-0000-0000-0000000040e7';

-- The pack rows as they were, to check that reading never changes or deletes one.
create table test_helpers.packs_before as
  select p.id, p.org_id, p.credits, p.bought_on, p.expires_on from accounts.credit_packs p
   where p.id between 40000 and 40200;

-- ---- 1. the price book ----
do $$
begin
  if (select value from accounts.price_book where key = 'topup_validity_months') is distinct from '6'::jsonb then
    raise exception 'FAIL: topup_validity_months is not 6 on a fresh database: %',
      (select value from accounts.price_book where key = 'topup_validity_months');
  end if;
  if (select value from accounts.price_book where key = 'topup_packs') is distinct from
     '[{"tokens": 10000, "price": 300}, {"tokens": 50000, "price": 1350}, {"tokens": 100000, "price": 2500}]'::jsonb then
    raise exception 'FAIL: topup_packs is not the proposal''s three sizes: %',
      (select value from accounts.price_book where key = 'topup_packs');
  end if;
  raise notice 'PASS: the price book holds topup_validity_months 6 and the three top-up sizes';
end $$;

-- ---- 2. credits_balance ----
do $$
declare b jsonb; o text;
begin
  -- Active and past due: the pack counts beside the allowance.
  foreach o in array array['00000000-0000-0000-0000-0000000040e1', '00000000-0000-0000-0000-0000000040e2'] loop
    b := test_helpers.bal(o);
    if (b ->> 'packs')::numeric <> 10000 or (b ->> 'monthly')::numeric <> 5000
       or (b ->> 'total')::numeric <> 15000 then
      raise exception 'FAIL: an active or past-due contract does not count its top-up: % %', o, b;
    end if;
  end loop;
  raise notice 'PASS: active and past_due count unexpired top-ups';

  -- A live trial: the trial tokens, no packs.
  b := test_helpers.bal('00000000-0000-0000-0000-0000000040e3');
  if (b ->> 'packs')::numeric <> 0 or (b ->> 'monthly')::numeric <> 1000 or (b ->> 'total')::numeric <> 1000 then
    raise exception 'FAIL: a trial counted a top-up: %', b;
  end if;
  raise notice 'PASS: a trial does not count top-ups (its trial tokens are unchanged)';

  -- Paused: the allowance as before (the status only gates packs), no packs.
  b := test_helpers.bal('00000000-0000-0000-0000-0000000040e4');
  if (b ->> 'packs')::numeric <> 0 or (b ->> 'monthly')::numeric <> 5000 or (b ->> 'total')::numeric <> 5000
     or b ->> 'period_from' is null then
    raise exception 'FAIL: a paused contract counted a top-up, or lost its allowance: %', b;
  end if;
  raise notice 'PASS: a paused contract does not count top-ups; its allowance is unchanged';

  -- Ended and cancelled (no live subscription): nothing.
  foreach o in array array['00000000-0000-0000-0000-0000000040e5', '00000000-0000-0000-0000-0000000040e6'] loop
    b := test_helpers.bal(o);
    if (b ->> 'packs')::numeric <> 0 or (b ->> 'total')::numeric <> 0 or b ->> 'period_from' is not null then
      raise exception 'FAIL: an ended or cancelled contract counted a top-up: % %', o, b;
    end if;
  end loop;
  raise notice 'PASS: ended and cancelled contracts do not count top-ups';

  -- An active subscription with no plan: no allowance, the pack counts.
  b := test_helpers.bal('00000000-0000-0000-0000-0000000040f1');
  if (b ->> 'packs')::numeric <> 10000 or (b ->> 'monthly')::numeric <> 0 or (b ->> 'total')::numeric <> 10000 then
    raise exception 'FAIL: an active contract with no plan: %', b;
  end if;
  raise notice 'PASS: an active contract with no plan counts its top-up';

  -- Expired yesterday: never counts. Expiring today: counts.
  b := test_helpers.bal('00000000-0000-0000-0000-0000000040e9');
  if (b ->> 'packs')::numeric <> 10700 then
    raise exception 'FAIL: an expired pack counted, or one expiring today did not (expected 10700): %', b;
  end if;
  update accounts.subscriptions set status = 'paused' where org_id = '00000000-0000-0000-0000-0000000040e9';
  if (test_helpers.bal('00000000-0000-0000-0000-0000000040e9') ->> 'packs')::numeric <> 0 then
    raise exception 'FAIL: a paused contract counted its packs';
  end if;
  update accounts.subscriptions set status = 'active' where org_id = '00000000-0000-0000-0000-0000000040e9';
  raise notice 'PASS: an expired pack never counts; one expiring today does';
end $$;

-- Reactivated within 6 months.
do $$
declare b jsonb;
begin
  -- Paused, with 9,000 left on its pack: frozen.
  b := test_helpers.bal('00000000-0000-0000-0000-0000000040e7');
  if (b ->> 'packs')::numeric <> 0 then
    raise exception 'FAIL: a paused contract counted its top-up: %', b;
  end if;
  -- Reactivated: what is left counts again.
  update accounts.subscriptions set status = 'active' where org_id = '00000000-0000-0000-0000-0000000040e7';
  b := test_helpers.bal('00000000-0000-0000-0000-0000000040e7');
  if (b ->> 'packs')::numeric <> 9000 or (b ->> 'total')::numeric <> 14000 then
    raise exception 'FAIL: a reactivated contract did not get its top-up back (expected 9000 left): %', b;
  end if;

  -- Ended, then a new active contract within the pack's 6 months: the pack counts again.
  if (test_helpers.bal('00000000-0000-0000-0000-0000000040e8') ->> 'packs')::numeric <> 0 then
    raise exception 'FAIL: an ended contract counted its top-up';
  end if;
  insert into accounts.subscriptions (org_id, plan_id, status, starts_on)
  values ('00000000-0000-0000-0000-0000000040e8', 'test40-plan', 'active', test_helpers.today());
  b := test_helpers.bal('00000000-0000-0000-0000-0000000040e8');
  if (b ->> 'packs')::numeric <> 10000 or (b ->> 'monthly')::numeric <> 5000 then
    raise exception 'FAIL: a new contract did not get the frozen top-up back: %', b;
  end if;
  -- After the pack's own expiry, reactivating does not bring it back.
  update accounts.credit_packs set expires_on = test_helpers.today() - 1
   where org_id = '00000000-0000-0000-0000-0000000040e8';
  if (test_helpers.bal('00000000-0000-0000-0000-0000000040e8') ->> 'packs')::numeric <> 0 then
    raise exception 'FAIL: a top-up past its 6 months came back';
  end if;
  update accounts.credit_packs p set expires_on = b4.expires_on
    from test_helpers.packs_before b4 where b4.id = p.id and p.org_id = '00000000-0000-0000-0000-0000000040e8';
  raise notice 'PASS: reactivated within 6 months (paused -> active, ended -> new contract), the rest of a top-up counts again; past its expiry it does not';
end $$;

-- The rows stay: nothing changed or deleted by reading.
do $$
begin
  if exists (
    select b4.id from test_helpers.packs_before b4
      left join accounts.credit_packs p on p.id = b4.id
     where p.id is null or (p.org_id, p.credits, p.bought_on, p.expires_on) is distinct from (b4.org_id, b4.credits, b4.bought_on, b4.expires_on)
  ) then
    raise exception 'FAIL: a pack row was changed or deleted';
  end if;
  raise notice 'PASS: every pack row stays as it was';
end $$;

-- ---- 3. owner, grants, security ----
do $$
declare f record;
begin
  select p.oid, p.prosecdef, p.provolatile, p.proconfig, pg_get_userbyid(p.proowner) as owner into f
    from pg_proc p where p.oid = 'accounts.credits_balance(uuid)'::regprocedure;
  if not f.prosecdef or f.provolatile <> 's' or f.proconfig is distinct from array['search_path=""'] or f.owner <> 'postgres' then
    raise exception 'FAIL: credits_balance lost its definer, volatility, search_path or owner (%, %, %, %)',
      f.prosecdef, f.provolatile, f.proconfig, f.owner;
  end if;
  if not has_function_privilege('studio_app', f.oid, 'EXECUTE') or not has_function_privilege('service_role', f.oid, 'EXECUTE') then
    raise exception 'CRITICAL: credits_balance lost studio_app''s or service_role''s EXECUTE';
  end if;
  if has_function_privilege('anon', f.oid, 'EXECUTE') or has_function_privilege('authenticated', f.oid, 'EXECUTE') then
    raise exception 'CRITICAL: credits_balance is executable by anon or authenticated';
  end if;
  raise notice 'PASS: credits_balance keeps owner, SECURITY DEFINER, STABLE, search_path '''' and grants';
end $$;

set local role anon;
do $$
begin
  if test_helpers.state($q$select accounts.credits_balance('00000000-0000-0000-0000-0000000040e1')$q$) <> '42501' then
    raise exception 'CRITICAL: anon could call credits_balance';
  end if;
  raise notice 'PASS: anon is refused';
end $$;
reset role;

set local role studio_app;
do $$
begin
  if (accounts.credits_balance('00000000-0000-0000-0000-0000000040e1') ->> 'packs')::numeric <> 10000
     or (accounts.credits_balance('00000000-0000-0000-0000-0000000040e4') ->> 'packs')::numeric <> 0 then
    raise exception 'FAIL: studio_app does not see the rule';
  end if;
  raise notice 'PASS: studio_app sees an active contract''s top-up and a paused one''s frozen';
end $$;
reset role;

-- ---- 1b. the price book is never overwritten; a missing row is seeded ----
update accounts.price_book set value = '12' where key = 'topup_validity_months';
update accounts.price_book set value = '[{"tokens": 5000, "price": 200}]' where key = 'topup_packs';
\ir ../migrations/20261217180000_topups.sql
do $$
begin
  if (select value from accounts.price_book where key = 'topup_validity_months') <> '12'::jsonb
     or (select value from accounts.price_book where key = 'topup_packs') <> '[{"tokens": 5000, "price": 200}]'::jsonb then
    raise exception 'FAIL: the migration overwrote a price-book value the owner set';
  end if;
  raise notice 'PASS: the owner''s topup_validity_months and topup_packs are kept';
end $$;
delete from accounts.price_book where key in ('topup_validity_months', 'topup_packs');
\ir ../migrations/20261217180000_topups.sql
do $$
begin
  if (select value from accounts.price_book where key = 'topup_validity_months') <> '6'::jsonb
     or jsonb_array_length((select value from accounts.price_book where key = 'topup_packs')) <> 3 then
    raise exception 'FAIL: a missing top-up row was not seeded';
  end if;
  raise notice 'PASS: missing top-up rows are seeded';
end $$;

-- ---- 4. another apply changes nothing ----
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
  ) s
$$;
insert into test_helpers.fp select test_helpers.fingerprint();

\ir ../migrations/20261217180000_topups.sql

do $$
begin
  if (select v from test_helpers.fp) is distinct from test_helpers.fingerprint() then
    raise exception 'FAIL: another apply changed functions, grants or the price book';
  end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing (functions and grants in accounts and app_auth, the price book)';
end $$;

rollback;
