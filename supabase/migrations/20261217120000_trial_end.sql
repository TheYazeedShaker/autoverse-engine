-- 20261217120000_trial_end.sql
-- Trials that end on their own (owner's decision, 2026-12-17): a Studio trial lasts 1 week and
-- gives 1,000 tokens; when it ends, the client can no longer generate, without anyone switching it
-- off. Until now trial_ends_on was only a label: accounts.entitlements ignored it, so a
-- subscription left on 'trial' ran forever.
--
-- What this does, in order:
--   0. a 1 s lock timeout and an empty search_path, restored at the end (as in DB-1 and since);
--   1. the price book (accounts.price_book), rows only:
--      - trial_tokens = 1000, inserted only if the key is missing (on conflict do nothing): a value
--        the owner set is never overwritten;
--      - trial_days_default = 7, inserted if the key is missing, or changed from 14 (the old seeded
--        default) to 7. Any other value is the owner's and stays;
--   2. accounts.entitlements(org), replaced with the same signature, result type, STABLE,
--      SECURITY DEFINER, search_path '' and owner; CREATE OR REPLACE keeps its grants. The one
--      change, for the live subscription when its status is 'trial':
--      - trial_ends_on before today (Africa/Cairo, as the function already counts days): the
--        document is exactly the one an 'ended' subscription gets (every feature named and off,
--        overrides ignored; a subscription with no plan gets the legacy document, as an ended one
--        does), plus "trial_ended": true. On the end date itself the trial still works;
--      - otherwise (not ended, or no trial_ends_on): the plan's features as before, with
--        studio.credits_monthly set to the price book's trial_tokens (1000 when the row is missing
--        or not a number). An unexpired override of studio.credits_monthly still wins, as every
--        override does;
--      - every other status answers exactly as before, and the key trial_ended appears only on an
--        ended trial;
--   3. accounts.credits_balance(org), replaced the same way, so the balance the Studio spends from
--      agrees with the document:
--      - a live trial with a plan: the monthly allowance is trial_tokens (an unexpired override
--        still wins); with no plan it stays 0, as before (entitlements answers it as legacy);
--      - an ended trial: exactly an ended subscription's balance (no allowance, no period; credit
--        packs still count, as they do for an ended subscription);
--      - every other status as before;
--   4. ops.alerts.alerts_kind_check gains trial_soon and trial_ended, the admin's two new alert
--      kinds (a trial ending in 2 days; a trial that has ended). The check is restated with the
--      baseline's ten kinds plus those two, only when they are missing, so the second run does
--      nothing. No kind is removed, so every existing row still passes;
--   5. checks: both functions keep their owner, ACL, SECURITY DEFINER, volatility and search_path
--      (compared before and after; any difference rolls the whole file back), and DB-1's assert.
--
-- accounts.entitlements and accounts.credits_balance are shared with the AI Studio (ADR 0027
-- decision 10); this changes their behaviour on the owner's instruction of 2026-12-17, not their
-- shape: the keys of credits_balance's document are unchanged, and entitlements' gains
-- trial_ended only on an ended trial. The Studio already stops generating when the features are
-- off and the balance is 0.
--
-- No new table, column, policy, grant or function. Safe to run twice: the rows are guarded and the
-- functions are replaced by identical ones. supabase/tests/0039 applies it a second time and
-- compares.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('trial_end.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('trial_end.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- What must not change about the two functions: owner, ACL, security definer, volatility, config.
create function pg_temp.trial_end_state() returns text language sql stable as $fn$
  select string_agg(
           p.oid::regprocedure::text || ' owner=' || pg_catalog.pg_get_userbyid(p.proowner)
           || ' acl=' || coalesce(p.proacl::text, 'default')
           || ' secdef=' || p.prosecdef::text
           || ' vol=' || p.provolatile::text
           || ' config=' || coalesce(p.proconfig::text, 'none')
           || ' result=' || pg_catalog.pg_get_function_result(p.oid),
           E'\n' order by p.oid::regprocedure::text)
    from pg_catalog.pg_proc p
   where p.oid in (to_regprocedure('accounts.entitlements(uuid)'),
                   to_regprocedure('accounts.credits_balance(uuid)'))
$fn$;

select pg_catalog.set_config('trial_end.state_before', pg_temp.trial_end_state(), false);

-- =================================================================================================
-- 1. The price book.
-- =================================================================================================
insert into accounts.price_book (key, value, label, sort)
values ('trial_tokens', pg_catalog.to_jsonb(1000), 'Tokens a trial gives', 125)
on conflict (key) do nothing;

insert into accounts.price_book (key, value, label, sort)
values ('trial_days_default', pg_catalog.to_jsonb(7), 'Days a trial runs by default', 120)
on conflict (key) do update
  set value = excluded.value, updated_by = 'migration 20261217120000_trial_end'
  where accounts.price_book.value = pg_catalog.to_jsonb(14);

-- =================================================================================================
-- 2. accounts.entitlements(org).
-- =================================================================================================
create or replace function accounts.entitlements(org uuid) returns jsonb
    language plpgsql stable security definer
    set search_path to ''
    as $$
declare
  org_row     record;
  sub         record;
  has_sub     boolean := false;
  today       date := (now() at time zone 'Africa/Cairo')::date;
  features    jsonb := '{}'::jsonb;
  plan_name   text;
  row_        record;
  trial_over  boolean := false;
  trial_cred  jsonb;
begin
  select o.id, o.name, o.status into org_row
    from accounts.organisations o
   where o.id = org;
  if not found then
    return null;
  end if;

  -- The live one if there is one, otherwise the most recent finished
  -- one, so that "they used to be a client" is distinguishable from
  -- "they never were".
  select s.* into sub
    from accounts.subscriptions s
   where s.org_id = org
   order by (case when s.status in ('ended', 'cancelled') then 1 else 0 end),
            s.starts_on desc nulls last,
            s.created_at desc
   limit 1;
  has_sub := found;

  -- A trial whose last day has passed answers as an ended subscription.
  -- On trial_ends_on itself the trial still works.
  trial_over := has_sub
            and sub.status = 'trial'
            and sub.trial_ends_on is not null
            and sub.trial_ends_on < today;

  if not has_sub or sub.plan_id is null then
    return jsonb_build_object(
      'org',       org,
      'org_name',  org_row.name,
      'managed',   false,
      'legacy',    true,
      'status',    case when has_sub then sub.status else null end,
      'plan_id',   null,
      'plan_name', null,
      'starts_on', case when has_sub then sub.starts_on else null end,
      'ends_on',   case when has_sub then sub.ends_on else null end,
      'features',  '{}'::jsonb
    ) || case when trial_over then '{"trial_ended": true}'::jsonb else '{}'::jsonb end;
  end if;

  select p.name into plan_name from accounts.plans p where p.id = sub.plan_id;

  if sub.status in ('ended', 'cancelled') or trial_over then
    -- Every key named and off, so that nothing downstream can mistake an
    -- empty document for a missing one.
    for row_ in select f.key, f.kind from accounts.features f loop
      features := jsonb_set(
        features,
        array[row_.key],
        case row_.kind
          when 'flag'   then 'false'::jsonb
          when 'number' then '0'::jsonb
          else 'null'::jsonb
        end,
        true
      );
    end loop;
  else
    for row_ in
      select pf.feature_key as key, pf.value as value
        from accounts.plan_features pf
       where pf.plan_id = sub.plan_id
    loop
      -- A row with no value is "no limit", and the document has to say
      -- so out loud: jsonb_set with a SQL NULL would wipe the whole
      -- document rather than set one key to JSON null.
      features := jsonb_set(features, array[row_.key], coalesce(row_.value, 'null'::jsonb), true);
    end loop;

    -- A trial gives the price book's trial tokens, whatever the plan says.
    -- An override (below) still wins.
    if sub.status = 'trial' then
      select pb.value into trial_cred
        from accounts.price_book pb
       where pb.key = 'trial_tokens'
         and jsonb_typeof(pb.value) = 'number';
      features := jsonb_set(features, array['studio.credits_monthly'],
                            coalesce(trial_cred, '1000'::jsonb), true);
    end if;

    for row_ in
      select ov.feature_key as key, ov.value as value
        from accounts.overrides ov
       where ov.org_id = org
         and (ov.expires_on is null or ov.expires_on >= today)
    loop
      features := jsonb_set(features, array[row_.key], coalesce(row_.value, 'null'::jsonb), true);
    end loop;
  end if;

  return jsonb_build_object(
    'org',           org,
    'org_name',      org_row.name,
    'managed',       true,
    'legacy',        false,
    'status',        sub.status,
    'plan_id',       sub.plan_id,
    'plan_name',     plan_name,
    'billing_cycle', sub.billing_cycle,
    'currency',      sub.currency,
    'price',         sub.price,
    'starts_on',     sub.starts_on,
    'renews_on',     sub.renews_on,
    'ends_on',       sub.ends_on,
    'trial_ends_on', sub.trial_ends_on,
    'features',      features
  ) || case when trial_over then '{"trial_ended": true}'::jsonb else '{}'::jsonb end;
end;
$$;

-- =================================================================================================
-- 3. accounts.credits_balance(org).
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
-- 4. ops.alerts: the two trial kinds.
-- =================================================================================================
do $alerts$
declare
  def text;
begin
  select pg_catalog.pg_get_constraintdef(c.oid) into def
    from pg_catalog.pg_constraint c
   where c.conrelid = 'ops.alerts'::regclass and c.conname = 'alerts_kind_check';
  if def is not null and def like '%''trial_soon''%' and def like '%''trial_ended''%' then
    return;
  end if;
  -- The list below is restated, so a live check holding a kind it doesn't name would lose it.
  -- Refuse rather than drop anything.
  if def is not null and exists (
    select 1 from regexp_matches(def, '''([^'']+)''', 'g') m(k)
     where m.k[1] not in ('pictures_down', 'pictures_up', 'unusual', 'budget_80', 'budget_100',
                          'contract_soon', 'contract_ended', 'invoice_overdue', 'invoice_past_due', 'test',
                          'studio_error', 'studio_credit')
  ) then
    raise exception 'trial end: ops.alerts.alerts_kind_check allows a kind the baseline does not (%); add it to this file''s list first', def;
  end if;
  alter table ops.alerts drop constraint if exists alerts_kind_check;
  alter table ops.alerts add constraint alerts_kind_check check (kind = any (array[
    'pictures_down', 'pictures_up', 'unusual', 'budget_80', 'budget_100',
    'contract_soon', 'contract_ended', 'invoice_overdue', 'invoice_past_due', 'test',
    'studio_error', 'studio_credit', 'trial_soon', 'trial_ended'
  ]::text[]));
end
$alerts$;

-- =================================================================================================
-- 5. Checks, then the settings from section 0 are restored.
-- =================================================================================================
do $$
declare
  before_ text := pg_catalog.current_setting('trial_end.state_before');
  after_  text := pg_temp.trial_end_state();
  bad     text;
begin
  -- On a fresh database the functions exist (the baseline made them), so both states are set.
  if before_ is distinct from after_ then
    raise exception 'trial end: accounts.entitlements or accounts.credits_balance changed owner, grants, security, volatility or config: % -> %',
      before_, after_;
  end if;

  select string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; ')
    into bad from app_auth.adopted_exposure();
  if bad is not null then
    raise exception 'trial end: the adopted schemas are exposed: %', bad;
  end if;
  raise notice 'trial end: entitlements and credits_balance replaced, owner, grants and security unchanged';
end $$;

drop function pg_temp.trial_end_state();
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('trial_end.lock_timeout'), false);
select pg_catalog.set_config('search_path', pg_catalog.current_setting('trial_end.search_path'), false);
