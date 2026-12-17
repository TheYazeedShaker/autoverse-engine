-- 20261217180000_topups.sql
-- Top-ups only with an active contract, kept 6 months (owner's decision, 2026-12-17):
--   - a top-up (credit pack) can be bought or used only while the client's contract is active, that
--     is while the live subscription's status is 'active' or 'past_due' (not 'trial', 'paused',
--     'ended' or 'cancelled');
--   - each top-up is kept 6 months from its purchase date. If the contract lapses its tokens are
--     frozen, not lost: reactivated before the pack's expires_on, what is left counts again;
--   - the plan's own allowance is unchanged (this file does not touch it);
--   - sizes and prices from the proposal, as price-book rows the owner can edit.
--
-- What this does, in order:
--   0. a 1 s lock timeout and an empty search_path, restored at the end (as in trial_end);
--   1. the price book (accounts.price_book), rows only, each inserted only if the key is missing
--      (on conflict do nothing: a value the owner set is never overwritten):
--      - topup_validity_months = 6: how long a top-up is kept, from its purchase date (the admin
--        fills a new pack's expiry with it; the date stays editable);
--      - topup_packs = [{tokens 10000, price 300}, {tokens 50000, price 1350},
--        {tokens 100000, price 2500}], prices in USD: the three sizes the admin offers;
--   2. accounts.credits_balance(org), replaced with the same signature, result type, STABLE,
--      SECURITY DEFINER, search_path '' and owner (CREATE OR REPLACE keeps its grants). It is
--      trial_end's function with one change: "packs" counts unexpired packs (expires_on >= today,
--      Africa/Cairo) only when the live subscription (status not 'ended' or 'cancelled') is
--      'active' or 'past_due'. Otherwise "packs" is 0 and "total" is the allowance alone. The pack
--      rows are never changed or deleted. Every other key, the allowance, the period, overrides and
--      the trial rules are exactly as before;
--   3. checks: the function keeps its owner, ACL, SECURITY DEFINER, volatility and search_path
--      (compared before and after; any difference rolls the whole file back), and DB-1's assert.
--
-- Left as it is, on the owner's instruction (everything else untouched): accounts.entitlements,
-- the alert kinds (ops.alerts.alerts_kind_check), every table and policy, and
-- accounts.record_usage, which still draws on unexpired packs whatever the status once the monthly
-- allowance is used. A caller that reserves against this balance never reaches a frozen pack; the
-- Studio reserves against its own term balance (its migrations 0019 and 0021), which can be larger
-- than this month's allowance, so a term client's paused contract can still settle the excess from a
-- frozen pack. Closing that means changing record_usage: left for the owner to decide.
--
-- accounts.credits_balance is shared with the AI Studio (ADR 0027 decision 10): its shape (the
-- keys of its document) is unchanged; only the value of "packs" (and so "total") changes for a
-- client whose contract is not active.
--
-- No new table, column, policy, grant or function. Safe to run twice: the rows are guarded and the
-- function is replaced by an identical one. supabase/tests/0040 applies it a second time and
-- compares.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('topups.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('topups.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- What must not change about the function: owner, ACL, security definer, volatility, config.
create function pg_temp.topups_state() returns text language sql stable as $fn$
  select string_agg(
           p.oid::regprocedure::text || ' owner=' || pg_catalog.pg_get_userbyid(p.proowner)
           || ' acl=' || coalesce(p.proacl::text, 'default')
           || ' secdef=' || p.prosecdef::text
           || ' vol=' || p.provolatile::text
           || ' config=' || coalesce(p.proconfig::text, 'none')
           || ' result=' || pg_catalog.pg_get_function_result(p.oid),
           E'\n' order by p.oid::regprocedure::text)
    from pg_catalog.pg_proc p
   where p.oid = to_regprocedure('accounts.credits_balance(uuid)')
$fn$;

select pg_catalog.set_config('topups.state_before', pg_temp.topups_state(), false);

-- =================================================================================================
-- 1. The price book.
-- =================================================================================================
insert into accounts.price_book (key, value, label, sort)
values ('topup_validity_months', pg_catalog.to_jsonb(6), 'Months a top-up is kept from its purchase date', 130)
on conflict (key) do nothing;

insert into accounts.price_book (key, value, label, sort)
values ('topup_packs',
        '[{"tokens": 10000, "price": 300}, {"tokens": 50000, "price": 1350}, {"tokens": 100000, "price": 2500}]'::jsonb,
        'Top-up sizes (tokens) and prices (USD)', 131)
on conflict (key) do nothing;

-- =================================================================================================
-- 2. accounts.credits_balance(org).
-- =================================================================================================
create or replace function accounts.credits_balance(org uuid) returns jsonb
    language plpgsql stable security definer
    set search_path to ''
    as $$
declare
  sub         record;
  has_sub     boolean := false;
  today       date := (now() at time zone 'Africa/Cairo')::date;
  anchor      date;
  step        integer;
  elapsed     integer;
  n           integer;
  period_from date;
  period_to   date;
  allowance   numeric := 0;
  over_ride   numeric;
  used        numeric := 0;
  in_packs    numeric := 0;
  packs_open  boolean := false;
begin
  if not exists (select 1 from accounts.organisations o where o.id = org) then
    return null;
  end if;

  select s.* into sub
    from accounts.subscriptions s
   where s.org_id = org
     and s.status not in ('ended', 'cancelled')
   limit 1;
  has_sub := found;

  -- Top-ups count only while the live subscription is active or past due (owner, 2026-12-17). Read
  -- here, before an ended trial is turned into "no subscription" below: a trial never opens them.
  packs_open := has_sub and sub.status in ('active', 'past_due');

  -- A trial whose last day has passed counts as an ended subscription:
  -- no allowance and no period. On trial_ends_on itself it still works.
  if has_sub and sub.status = 'trial'
     and sub.trial_ends_on is not null and sub.trial_ends_on < today then
    has_sub := false;
  end if;

  if has_sub then
    anchor := coalesce(sub.starts_on, sub.created_at::date);
    step   := case when sub.billing_cycle = 'yearly' then 12 else 1 end;
    elapsed := (extract(year from age(today, anchor)) * 12
              + extract(month from age(today, anchor)))::integer;
    if elapsed < 0 then elapsed := 0; end if;
    n := (elapsed / step) * step;
    period_from := (anchor + (n || ' months')::interval)::date;
    period_to   := (anchor + ((n + step) || ' months')::interval)::date - 1;

    if sub.status = 'trial' and sub.plan_id is not null then
      -- A trial gives the price book's trial tokens, whatever the plan says.
      -- With no plan it stays legacy, as entitlements() answers it: 0.
      select (pb.value)::text::numeric into allowance
        from accounts.price_book pb
       where pb.key = 'trial_tokens'
         and jsonb_typeof(pb.value) = 'number';
      allowance := coalesce(allowance, 1000);
    elsif sub.plan_id is not null then
      select (pf.value)::text::numeric into allowance
        from accounts.plan_features pf
       where pf.plan_id = sub.plan_id
         and pf.feature_key = 'studio.credits_monthly'
         and jsonb_typeof(pf.value) = 'number';
      allowance := coalesce(allowance, 0);
    end if;

    -- An override of the allowance wins, the same way it does anywhere.
    select (ov.value)::text::numeric into over_ride
      from accounts.overrides ov
     where ov.org_id = org
       and ov.feature_key = 'studio.credits_monthly'
       and jsonb_typeof(ov.value) = 'number'
       and (ov.expires_on is null or ov.expires_on >= today);
    if over_ride is not null then allowance := over_ride; end if;

    select greatest(coalesce(-sum(l.credits), 0), 0) into used
      from accounts.usage_ledger l
     where l.org_id = org
       and l.pack_id is null
       and l.credits is not null
       and l.at >= (period_from::timestamp at time zone 'Africa/Cairo')
       and l.at <  ((period_to + 1)::timestamp at time zone 'Africa/Cairo');
  end if;

  -- Unexpired top-ups, only while the contract is active or past due. Otherwise they are frozen:
  -- the rows stay, and they count again if the contract is reactivated before they expire.
  if packs_open then
    select coalesce(sum(p.credits + coalesce(spent.credits, 0)), 0) into in_packs
      from accounts.credit_packs p
      left join (
        select l.pack_id, sum(l.credits) as credits
          from accounts.usage_ledger l
         where l.pack_id is not null
         group by l.pack_id
      ) spent on spent.pack_id = p.id
     where p.org_id = org
       and p.expires_on >= today;
  end if;

  return jsonb_build_object(
    'period_from',  period_from,
    'period_to',    period_to,
    'monthly',      allowance,
    'used',         used,
    'monthly_left', greatest(allowance - used, 0),
    'packs',        greatest(in_packs, 0),
    'total',        greatest(allowance - used, 0) + greatest(in_packs, 0)
  );
end;
$$;

-- =================================================================================================
-- 3. Checks, then the settings from section 0 are restored.
-- =================================================================================================
do $$
declare
  before_ text := pg_catalog.current_setting('topups.state_before');
  after_  text := pg_temp.topups_state();
  bad     text;
begin
  if before_ is null or before_ = '' then
    raise exception 'top-ups: accounts.credits_balance(uuid) did not exist before this file';
  end if;
  if before_ is distinct from after_ then
    raise exception 'top-ups: accounts.credits_balance changed owner, grants, security, volatility or config: % -> %',
      before_, after_;
  end if;

  select string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; ')
    into bad from app_auth.adopted_exposure();
  if bad is not null then
    raise exception 'top-ups: the adopted schemas are exposed: %', bad;
  end if;
  raise notice 'top-ups: credits_balance replaced, owner, grants and security unchanged';
end $$;

drop function pg_temp.topups_state();
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('topups.lock_timeout'), false);
select pg_catalog.set_config('search_path', pg_catalog.current_setting('topups.search_path'), false);
