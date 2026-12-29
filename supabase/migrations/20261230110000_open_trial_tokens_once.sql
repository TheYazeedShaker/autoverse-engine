-- 20261230110000_open_trial_tokens_once.sql
-- A trial with no end date gets its tokens once (owner's decision, 2026-12-29): the trial tokens, or the
-- client's own override of them, are the total for the whole trial and never renew. Until now
-- accounts.credits_balance started a new period with the full allowance after 12 months on yearly
-- billing, and after every month on monthly billing.
--
-- One function is replaced: accounts.credits_balance(org), with the same signature, result type, owner,
-- grants, STABLE, SECURITY DEFINER and search_path. It is 20261217180000_topups.sql's function with one
-- change, for the live subscription when its status is 'trial' and trial_ends_on is null:
--   - period_from is the trial's first day (starts_on, else the day it was created), always;
--   - period_to is null: there is no day on which anything renews;
--   - used counts everything since that day that no top-up paid for.
-- Every other contract gets the same answer as before: trials with an end date, ended trials, active,
-- past due, paused, no plan, no contract; overrides and top-ups too. Give the trial an end date, or
-- make it active, and it is counted as any such contract is today.
--
-- WHY period_to IS NULL. Every reader takes it (checked 2026-12-29): the AI Studio works "resets on" out
-- as the day after period_to and says nothing about a reset when there is none; the current admin's
-- client page then says "this period" with no dates, and its Studio analytics names a renewal only for
-- active and past-due contracts. A far-off date would be shown to the client as the day their tokens
-- reset. The function already answers null when there is no live contract.
--
-- accounts.credits_balance is shared with the AI Studio (ADR 0027 decision 10): the keys of its document
-- are unchanged. accounts.record_usage spends from this same answer, so it follows without a change.
--
-- No table, column, policy, grant, row or other function changes. Safe to run twice
-- (supabase/tests/0046). To undo: run section 2 of 20261217180000_topups.sql again.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('once.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('once.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- What must not change about the function: owner, ACL, security definer, volatility, config, result.
create function pg_temp.once_state() returns text language sql stable as $fn$
  select p.oid::regprocedure::text || ' owner=' || pg_catalog.pg_get_userbyid(p.proowner)
         || ' acl=' || coalesce(p.proacl::text, 'default')
         || ' secdef=' || p.prosecdef::text
         || ' vol=' || p.provolatile::text
         || ' config=' || coalesce(p.proconfig::text, 'none')
         || ' result=' || pg_catalog.pg_get_function_result(p.oid)
    from pg_catalog.pg_proc p
   where p.oid = to_regprocedure('accounts.credits_balance(uuid)')
$fn$;
select pg_catalog.set_config('once.state_before', coalesce(pg_temp.once_state(), ''), false);

-- Only the function this file was written from is replaced (or this file's own, on a second run): a
-- change made by hand on the project is never overwritten. Line endings don't count.
do $$
declare
  v_found text;
begin
  select pg_catalog.md5(pg_catalog.replace(p.prosrc, E'\r', '')) into v_found
    from pg_catalog.pg_proc p where p.oid = to_regprocedure('accounts.credits_balance(uuid)');
  if v_found is null or v_found not in ('73717183af3e4176dd354b6f5cc825ce', '24f5099aafe2bf43bf67a612cfbef3fa') then
    raise exception 'open trial: accounts.credits_balance is not the function this file replaces (%)', coalesce(v_found, 'missing');
  end if;
end $$;

-- =================================================================================================
-- 1. accounts.credits_balance(org).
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
  one_period  boolean := false;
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
    -- A trial with no end date gets its tokens once (owner, 2026-12-29): one period from its first
    -- day, with no last day (period_to null), so nothing ever renews.
    one_period := sub.status = 'trial' and sub.trial_ends_on is null;
    if one_period then
      period_from := anchor;
    else
      elapsed := (extract(year from age(today, anchor)) * 12
                + extract(month from age(today, anchor)))::integer;
      if elapsed < 0 then elapsed := 0; end if;
      n := (elapsed / step) * step;
      period_from := (anchor + (n || ' months')::interval)::date;
      period_to   := (anchor + ((n + step) || ' months')::interval)::date - 1;
    end if;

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
       and (one_period or l.at < ((period_to + 1)::timestamp at time zone 'Africa/Cairo'));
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
-- 2. Checks, then the settings from section 0 are restored.
-- =================================================================================================
do $$
declare
  before_ text := pg_catalog.current_setting('once.state_before');
  after_  text := pg_temp.once_state();
  bad     text;
begin
  if before_ is distinct from after_ then
    raise exception 'open trial: accounts.credits_balance changed owner, grants, security, volatility or config: % -> %',
      before_, after_;
  end if;
  select string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; ')
    into bad from app_auth.adopted_exposure();
  if bad is not null then
    raise exception 'open trial: the adopted schemas are exposed: %', bad;
  end if;
end $$;

drop function pg_temp.once_state();
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('once.lock_timeout'), false);
select pg_catalog.set_config('search_path', pg_catalog.current_setting('once.search_path'), false);
