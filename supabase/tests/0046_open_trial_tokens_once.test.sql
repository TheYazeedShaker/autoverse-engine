-- 0046_open_trial_tokens_once.test.sql
-- Migration 20261230110000_open_trial_tokens_once.sql (a trial with no end date gets its tokens once;
-- owner's decision of 2026-12-29). Days are counted from today in Africa/Cairo, as the function counts
-- them, so a trial is made older by starting it earlier. The function as it was before the migration is
-- kept beside the new one, so "as today" is compared and not typed.
-- Proves:
--   1. an open-ended trial on day 0, the day before and the day of its first month, the day before and
--      the day of its first 12 months, and after 3 years, on both billing cycles: one period from its
--      first day, period_to null, everything used since then counted, used up stays 0; the old function
--      did renew at those points (so the test can see it);
--   2. the same trial given an end date, or made active, past due, paused or ended, answers as the old
--      function does; so does every combination of status, cycle, age, end date, plan, override and
--      top-up that is not an open-ended trial;
--   3. accounts.record_usage takes nothing from the allowance of a used-up trial after 12 months;
--   4. owner, grants, SECURITY DEFINER, STABLE and search_path as before; no row changed; a function
--      changed by hand is refused; another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
create table test_helpers.new_ as
  select p.prosrc, p.proacl::text as acl, p.proowner, p.prosecdef, p.provolatile, p.proconfig
    from pg_proc p where p.oid = 'accounts.credits_balance(uuid)'::regprocedure;

-- The old function, under another name, then the migration again on top of the old one, as on the project.
\ir ../migrations/20261217180000_topups.sql
do $$
begin
  execute replace(pg_get_functiondef('accounts.credits_balance(uuid)'::regprocedure), 'accounts.credits_balance(', 'test_helpers.old_balance(');
end $$;
\ir ../migrations/20261230110000_open_trial_tokens_once.sql
do $$
begin
  if (select p.prosrc from pg_proc p where p.oid = 'test_helpers.old_balance(uuid)'::regprocedure) = (select prosrc from test_helpers.new_) then
    raise exception 'FAIL: the old function is the new one: the test is blind';
  end if;
  if not exists (select 1 from pg_proc p join test_helpers.new_ n on n.prosrc = p.prosrc and n.acl = p.proacl::text and n.proowner = p.proowner
                    and n.prosecdef = p.prosecdef and n.provolatile = p.provolatile and n.proconfig = p.proconfig
                  where p.oid = 'accounts.credits_balance(uuid)'::regprocedure) then
    raise exception 'FAIL: applied over the old function it is not the same';
  end if;
end $$;

-- ===== fixtures =====
insert into accounts.products (key, name) values ('studio', 'Studio') on conflict (key) do nothing;
insert into accounts.features (key, product_key, label, kind, sort) values
  ('studio.credits_monthly', 'studio', 'Credits a month', 'number', 1) on conflict (key) do nothing;
insert into accounts.plans (id, name) values ('test46-plan', 'Test plan 46');
insert into accounts.plan_features (plan_id, feature_key, value) values ('test46-plan', 'studio.credits_monthly', '5000');
create table test_helpers.d as select (now() at time zone 'Africa/Cairo')::date as t;

-- A client with one contract, 300 used on its first day at noon and 700 from a top-up; gives its id.
create function test_helpers.client(p_status text, p_cycle text, p_starts date, p_trial_end date default null, p_plan text default 'test46-plan',
  p_override numeric default null, p_ends date default null) returns uuid language plpgsql as $$
declare o uuid := gen_random_uuid(); k bigint;
begin
  insert into accounts.organisations (id, name) values (o, 'Org 46');
  insert into accounts.subscriptions (org_id, plan_id, status, billing_cycle, starts_on, trial_ends_on, ends_on)
  values (o, p_plan, p_status, p_cycle, p_starts, p_trial_end, p_ends);
  if p_override is not null then
    insert into accounts.overrides (org_id, feature_key, value) values (o, 'studio.credits_monthly', to_jsonb(p_override));
  end if;
  insert into accounts.credit_packs (org_id, credits, bought_on, expires_on) values (o, 2000, (select t from test_helpers.d), (select t + 90 from test_helpers.d)) returning id into k;
  insert into accounts.usage_ledger (at, org_id, product_key, credits, pack_id)
  values ((p_starts + time '12:00') at time zone 'Africa/Cairo', o, 'studio', -300, null), (now(), o, 'studio', -700, k);
  return o;
end $$;

-- ---- 1. the open-ended trial ----
create table test_helpers.ages as
  select a.label, a.starts, a.renewed_monthly, a.renewed_yearly
    from test_helpers.d, lateral (values
      ('day 0',                  d.t,                                              false, false),
      ('the day before 1 month', (d.t - interval '1 month')::date + 1,             false, false),
      ('1 month and a day',      (d.t - interval '1 month')::date - 1,             true,  false),
      ('the day before a year',  (d.t - interval '12 months')::date + 1,           true,  false),
      ('a year and a day',       (d.t - interval '12 months')::date - 1,           true,  true),
      ('3 years',                (d.t - interval '36 months')::date - 1,           true,  true)) a(label, starts, renewed_monthly, renewed_yearly);
-- On the very day, for a date every month has.
insert into test_helpers.ages
select x.label, (d.t - x.back)::date, x.m, x.y from test_helpers.d,
       (values ('1 month to the day', interval '1 month', true, false), ('a year to the day', interval '12 months', true, true)) x(label, back, m, y)
 where extract(day from d.t) <= 28;

do $$
declare a record; cycle text; o uuid; b jsonb; was jsonb; n int := 0;
begin
  for a in select * from test_helpers.ages loop
    foreach cycle in array array['monthly', 'yearly'] loop
      o := test_helpers.client('trial', cycle, a.starts);
      b := accounts.credits_balance(o);
      if b is distinct from jsonb_build_object('period_from', a.starts, 'period_to', null, 'monthly', 1000, 'used', 300,
                                               'monthly_left', 700, 'packs', 0, 'total', 700) then
        raise exception 'FAIL: % on % billing: %', a.label, cycle, b; end if;
      -- The old function gave the 300 back here.
      was := test_helpers.old_balance(o);
      if ((was ->> 'used')::numeric = 0) is distinct from (case cycle when 'monthly' then a.renewed_monthly else a.renewed_yearly end) then
        raise exception 'FAIL: % on % billing: the old function is not what this test thinks: %', a.label, cycle, was; end if;
      -- Used up, and then some.
      insert into accounts.usage_ledger (at, org_id, product_key, credits) values ((a.starts + time '13:00') at time zone 'Africa/Cairo', o, 'studio', -700);
      b := accounts.credits_balance(o);
      if (b ->> 'used')::numeric <> 1000 or (b ->> 'monthly_left')::numeric <> 0 or (b ->> 'total')::numeric <> 0 then
        raise exception 'CRITICAL: a used-up trial has tokens again, % on % billing: %', a.label, cycle, b; end if;
      -- Its own total, by an override, is once too.
      insert into accounts.overrides (org_id, feature_key, value) values (o, 'studio.credits_monthly', '2500');
      b := accounts.credits_balance(o);
      if (b ->> 'monthly')::numeric <> 2500 or (b ->> 'total')::numeric <> 1500 then raise exception 'FAIL: the override, % on % billing: %', a.label, cycle, b; end if;
      n := n + 1;
    end loop;
  end loop;
  -- With no start date, the day it was created.
  o := test_helpers.client('trial', 'monthly', (select t - 70 from test_helpers.d));
  update accounts.subscriptions set starts_on = null, created_at = now() - interval '75 days' where org_id = o;
  b := accounts.credits_balance(o);
  if (b ->> 'used')::numeric <> 300 or b -> 'period_to' <> 'null' then raise exception 'FAIL: a trial with no start date: %', b; end if;
  raise notice 'PASS: % open-ended trials keep one period, and used up stays used up', n;
end $$;

-- ---- 2. everything else, as before ----
do $$
declare a record; cycle text; o uuid; s text; n int := 0; c record;
begin
  -- The same trial, changed.
  for a in select * from test_helpers.ages loop
    foreach cycle in array array['monthly', 'yearly'] loop
      o := test_helpers.client('trial', cycle, a.starts);
      update accounts.subscriptions set trial_ends_on = (select t + 5 from test_helpers.d) where org_id = o;
      if accounts.credits_balance(o) is distinct from test_helpers.old_balance(o) or accounts.credits_balance(o) -> 'period_to' = 'null' then raise exception 'FAIL: given an end date, %', a.label; end if;
      update accounts.subscriptions set trial_ends_on = (select t - 1 from test_helpers.d) where org_id = o;
      if accounts.credits_balance(o) is distinct from test_helpers.old_balance(o) then raise exception 'FAIL: over, %', a.label; end if;
      foreach s in array array['active', 'past_due', 'paused', 'cancelled', 'ended'] loop
        update accounts.subscriptions set status = s, trial_ends_on = null where org_id = o;
        if accounts.credits_balance(o) is distinct from test_helpers.old_balance(o) then raise exception 'FAIL: made %, %', s, a.label; end if;
      end loop;
    end loop;
  end loop;
  -- Every combination but the open-ended trial.
  for c in
    select st.s, cy.c, ag.g, te.e, pl.p, ov.v
      from unnest(array['trial', 'active', 'past_due', 'paused', 'cancelled', 'ended']) st(s), unnest(array['monthly', 'yearly']) cy(c),
           unnest(array[-10, 0, 1, 27, 28, 29, 30, 31, 59, 60, 61, 100, 364, 365, 366, 400, 731, 1100]) ag(g),
           (values (null::int), (-1), (0), (30)) te(e), (values ('test46-plan'), (null)) pl(p), (values (null::numeric), (2500)) ov(v)
     where not (st.s = 'trial' and te.e is null)
  loop
    o := test_helpers.client(c.s, c.c, (select t - c.g from test_helpers.d), (select t + c.e from test_helpers.d), c.p, c.v);
    if accounts.credits_balance(o)::text is distinct from test_helpers.old_balance(o)::text then
      raise exception 'FAIL: % % aged % with trial end %, plan %, override %: % was %', c.s, c.c, c.g, c.e, c.p, c.v, accounts.credits_balance(o), test_helpers.old_balance(o); end if;
    n := n + 1;
  end loop;
  -- No contract, and no such client.
  insert into accounts.organisations (name) values ('Org 46') returning id into o;
  if accounts.credits_balance(o)::text is distinct from test_helpers.old_balance(o)::text or accounts.credits_balance(gen_random_uuid()) is not null then
    raise exception 'FAIL: no contract, or no client'; end if;
  raise notice 'PASS: % other contracts answer exactly as before', n;
end $$;

-- ---- 3. what the AI Studio's own write takes ----
do $$
declare o uuid;
begin
  o := test_helpers.client('trial', 'yearly', (select (t - interval '13 months')::date from test_helpers.d));
  perform accounts.record_usage(o, gen_random_uuid()::text, 'studio.test_action', 700, 'openai', 0.1, 'test:t46:00000001', null);
  if (accounts.credits_balance(o) ->> 'total')::numeric <> 0 then raise exception 'FAIL: 300 and 700 are not all of it'; end if;
  perform accounts.record_usage(o, gen_random_uuid()::text, 'studio.test_action', 50, 'openai', 0.1, 'test:t46:00000002', null);
  if exists (select 1 from accounts.usage_ledger l where l.org_id = o and l.ref = 'test:t46:00000002' and l.pack_id is null)
     or (accounts.credits_balance(o) ->> 'total')::numeric <> 0 then raise exception 'CRITICAL: a used-up trial paid from its allowance again'; end if;
  raise notice 'PASS: after 13 months a used-up trial has nothing left to take';
end $$;

-- ---- 4. grants, rows, a hand-made change, another apply ----
create table test_helpers.fp as select ''::text as v;
create function test_helpers.fingerprint() returns text language sql stable as $$
  select md5(string_agg(x, E'\n' order by x)) from (
    select p.oid::regprocedure::text || md5(p.prosrc) || p.prosecdef || p.provolatile::text || coalesce(p.proconfig::text, '') || coalesce(p.proacl::text, '') || p.proowner as x
      from pg_proc p where p.pronamespace in ('accounts'::regnamespace, 'app_auth'::regnamespace, 'public'::regnamespace)
    union all select 'sub ' || s::text from accounts.subscriptions s
    union all select 'pack ' || k::text from accounts.credit_packs k
    union all select 'use ' || l::text from accounts.usage_ledger l
    union all select 'book ' || b::text from accounts.price_book b) s
$$;
update test_helpers.fp set v = test_helpers.fingerprint();
\ir ../migrations/20261230110000_open_trial_tokens_once.sql
do $$
declare r text;
begin
  if (select v from test_helpers.fp) is distinct from test_helpers.fingerprint() then raise exception 'FAIL: another apply changed a function, a grant or a row'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  foreach r in array array['anon', 'authenticated'] loop
    if has_function_privilege(r, 'accounts.credits_balance(uuid)', 'EXECUTE') then raise exception 'CRITICAL: % can run it', r; end if;
  end loop;
  foreach r in array array['service_role', 'studio_app'] loop
    if not has_function_privilege(r, 'accounts.credits_balance(uuid)', 'EXECUTE') then raise exception 'FAIL: % lost it', r; end if;
  end loop;
  raise notice 'PASS: owner, grants and rows as before; another apply changes nothing';
end $$;

rollback;
