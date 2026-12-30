-- 20261231390000_contracts_edit.sql
-- Changing what a client pays for from the new admin (A15; ADR 0032, D7's table; step 4 of the editing plan).
--
--   read   public.admin_contract_to_edit    what the forms start from                                  clients r, and w or prices w
--   write  public.admin_save_contract       a new contract, or its plan, dates, trial, pause, notes    clients w; its amount: also sees money
--   write  public.admin_end_contract        ends it, by the client's name typed in full                clients w
--   write  public.admin_save_charge         an extra charge, new or changed                            clients w; a priced one: also sees money
--   write  public.admin_remove_charge       takes one off that no invoice has                          the same
--   write  public.admin_save_exception      an exception to the plan, new or changed, with a reason    prices w
--   write  public.admin_end_exception       ends one from today                                        prices w
--   write  public.admin_add_topup           a token top-up                                             prices w
--   write  public.admin_correct_topup       takes back what is left of a wrong one, by a second entry  prices w
--
-- WHO. As in the current admin. clients w: owner, operations, sales. prices w: owner, finance. Who changes clients and
-- sees money is the owner alone, so only the owner sets an amount. Every refusal is 42501.
--
-- NOTHING CHANGES FOR A CLIENT WITHOUT SOMEBODY SAYING YES TO IT. A client may be using the AI Studio at this moment,
-- and what looks like a text field can change what it opens: with both dates, the Studio gives a contract its
-- monthly tokens times its months, so another end date is another number of tokens. So the five kinds of change that
-- can do this work out, by the Studio's own functions, what the client can use before and after. Called with
-- p_preview, a function does exactly what it would do, answers with that difference and undoes it. A save has to
-- bring the difference's fingerprint (effect.confirm; null for "nothing changes") and is refused, PT409, when the
-- difference is another one by now. Charges change nothing a client can use.
--
-- A TRIAL NEVER ENDS OR STARTS BILLING BY ITSELF.
--   * It becomes a running contract only when somebody saves it so.
--   * It can't be given a contract's end date: the configurator server ends whatever has one that has passed, and the
--     AI Studio would multiply a trial's tokens by its months. A trial's own last day only closes the Studio, as today.
--   * A running contract never goes back to a trial.
-- And a date that has passed can't be typed: it would end or close something within minutes. Ending is its own act.
--
-- SOMEBODY ELSE SAVED FIRST. The read gives a fingerprint of the contract, its charges, the exceptions and the
-- top-ups together. Every change brings it and answers PT409 when it is another by now. The client's row is locked
-- first, so two changes to one client wait for each other.
--
-- A WRONG TOP-UP IS NEVER DELETED. A second entry of minus the same tokens is written beside it, with the same last
-- day, and two ledger rows move what is left from the first to the second, so both have nothing left. A lone negative
-- top-up would not be enough: the AI Studio counts each one as 0 or more, and spends them one by one. The two rows add
-- up to nothing, and have no product, so the Studio's own list of use doesn't show them. What the client has already
-- used isn't taken back.
--
-- THE HISTORY. One ops.audit_log row for each change, about the client by its name, with the values before and after.
-- Somebody who may not see amounts reads who, what and which client, without the values (app_auth.read_audit_log).
-- Notes only as "changed". No trigger is put on these tables: the current admin and the AI Studio write or read them.
--
-- No table, column, policy, trigger or existing function is changed. Safe to run twice (supabase/tests/0079).
-- To take it back: drop the nine functions and app_auth's ten helpers.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('cte.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('cte.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. Helpers, for the functions below only.
-- =================================================================================================
create or replace function app_auth.contract_history(p_action text, p_org accounts.organisations, p_entity text, p_id text, p_before jsonb, p_after jsonb)
returns void language sql volatile security definer set search_path = '' as $fn$
  insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, before, after, trace_id, area)
  values (auth.uid()::text, p_action, p_org.name, auth.uid(), p_entity, p_id, p_before, p_after,
          nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'clients');
$fn$;

-- What the forms were filled from, as one fingerprint. auto_paused_for is left out: the configurator server writes it.
create or replace function app_auth.contract_state(p_org_id uuid)
returns text language sql stable set search_path = '' as $fn$
  select pg_catalog.md5(pg_catalog.jsonb_build_array(
    (select o.status from accounts.organisations o where o.id = p_org_id),
    (select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(s) - 'auto_paused_for' - 'updated_at' - 'updated_by' order by s.created_at, s.id)
       from accounts.subscriptions s where s.org_id = p_org_id),
    (select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(i) order by i.id)
       from accounts.subscription_items i join accounts.subscriptions s on s.id = i.subscription_id where s.org_id = p_org_id),
    (select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(v) order by v.feature_key) from accounts.overrides v where v.org_id = p_org_id),
    (select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(k) order by k.id) from accounts.credit_packs k where k.org_id = p_org_id))::text)
$fn$;

-- The client, locked for the rest of the transaction, still as the form showed it. NO KEY: a row that only points at
-- the client (a visit to the Studio, an invoice) isn't held up.
create or replace function app_auth.contract_client_locked(p_org_id uuid, p_expected_state text)
returns accounts.organisations language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v accounts.organisations;
begin
  if p_org_id is null or p_expected_state is null then
    raise exception 'org_id and expected_state are required' using errcode = '22023';
  end if;
  select * into v from accounts.organisations o where o.id = p_org_id for no key update;
  if not found then
    raise exception 'no such client' using errcode = 'PT404';
  end if;
  if v.status = 'ended' then
    raise exception 'this client is archived: bring it back first' using errcode = 'PT409';
  end if;
  if app_auth.contract_state(p_org_id) <> p_expected_state then
    raise exception 'somebody else changed this client''s contract, charges, exceptions or top-ups first: look again' using errcode = 'PT409';
  end if;
  return v;
end $fn$;

-- The day the configurator server next drafts an invoice: the contract's day of the month (the last one in a shorter
-- month), or once a year.
create or replace function app_auth.next_billing_day(p_anchor date, p_cycle text, p_today date)
returns date language sql immutable set search_path = '' as $fn$
  select pg_catalog.min(x.day) from (
    select m.first + least(pg_catalog.date_part('day', p_anchor)::integer,
                           pg_catalog.date_part('day', m.first + interval '1 month' - interval '1 day')::integer) - 1 as day
      from (select (pg_catalog.date_trunc('month', greatest(p_anchor, p_today)::timestamp) + pg_catalog.make_interval(months => n))::date as first
              from pg_catalog.generate_series(0, 12) n) m) x
   where x.day >= p_today and x.day >= p_anchor
     and (p_cycle = 'monthly' or pg_catalog.date_part('month', x.day) = pg_catalog.date_part('month', p_anchor))
$fn$;

-- What the client can use now, and what will happen to it without anybody doing anything.
-- tokens: the AI Studio's own balance where it is installed (it alone knows a contract's whole term), else the
-- admin's. pause_on: the day its configurators go off by "pause when the contract ends" (an ended contract too).
create or replace function app_auth.client_use(p_org_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_today  date := (pg_catalog.now() at time zone 'Africa/Cairo')::date;
  v_ent    jsonb := accounts.entitlements(p_org_id);
  v_studio pg_catalog.regprocedure := pg_catalog.to_regprocedure('studio.credits_balance(text)');
  v_tokens jsonb;
  v_text   text;
  v_bills  boolean := false;
  v_next   date;
  v_pause  date;
  v        accounts.subscriptions;
begin
  if v_studio is not null then
    execute 'select studio.credits_balance($1)' into v_text using p_org_id::text;
    v_tokens := nullif(v_text::jsonb, '{}'::jsonb);
  end if;
  v_tokens := coalesce(v_tokens, accounts.credits_balance(p_org_id));
  select * into v from accounts.subscriptions s where s.org_id = p_org_id and s.status not in ('ended', 'cancelled');
  if found and v.status in ('active', 'past_due') then
    v_bills := coalesce(v.price, (select case v.billing_cycle when 'yearly' then p.price_yearly else p.price_monthly end
                                    from accounts.plans p where p.id = v.plan_id), 0) > 0
            or exists (select 1 from accounts.subscription_items i where i.subscription_id = v.id and i.unit_price > 0
                         and (i.ends_on is null or i.ends_on >= v_today));
    if v_bills then
      v_next := app_auth.next_billing_day(coalesce(v.starts_on, v.created_at::date), v.billing_cycle, v_today);
    end if;
  end if;
  select pg_catalog.min(greatest(s.ends_on + 1, v_today)) into v_pause from accounts.subscriptions s
   where s.org_id = p_org_id and s.status <> 'cancelled' and s.auto_pause_on_end and s.ends_on is not null
     and s.auto_paused_for is distinct from s.ends_on;
  return pg_catalog.jsonb_build_object(
    'status', v_ent -> 'status', 'managed', v_ent -> 'managed', 'trial_ended', coalesce(v_ent -> 'trial_ended', 'false'::jsonb),
    'features', coalesce(v_ent -> 'features', '{}'::jsonb), 'tokens', v_tokens,
    'bills', v_bills, 'next_invoice_on', v_next, 'configurators_pause_on', v_pause);
end $fn$;

-- The difference between two of those. confirm: its fingerprint, null when the client notices nothing. What the client
-- uses while somebody reads the question isn't part of it, or no answer would ever fit.
create or replace function app_auth.use_difference(p_before jsonb, p_after jsonb)
returns jsonb language plpgsql stable set search_path = '' as $fn$
declare
  c_fixed    constant text[] := array['monthly', 'allowance', 'term', 'term_months', 'period_from', 'period_to'];
  c_plain    constant text[] := array['status', 'managed', 'trial_ended', 'bills', 'next_invoice_on', 'configurators_pause_on'];
  v_features jsonb;
  v_same     jsonb;
  v_other    jsonb;
begin
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key', k.key,
           'before', p_before -> 'features' -> k.key, 'after', p_after -> 'features' -> k.key) order by k.key), '[]'::jsonb) into v_features
    from (select pg_catalog.jsonb_object_keys(p_before -> 'features') as key
          union select pg_catalog.jsonb_object_keys(p_after -> 'features')) k
   where p_before -> 'features' -> k.key is distinct from p_after -> 'features' -> k.key;
  select pg_catalog.jsonb_build_object(
           'plain', (select pg_catalog.jsonb_object_agg(k, p_before -> k) from pg_catalog.unnest(c_plain) k),
           'tokens', (select pg_catalog.jsonb_object_agg(k, p_before -> 'tokens' -> k) from pg_catalog.unnest(c_fixed) k), 'packs', 0),
         pg_catalog.jsonb_build_object(
           'plain', (select pg_catalog.jsonb_object_agg(k, p_after -> k) from pg_catalog.unnest(c_plain) k),
           'tokens', (select pg_catalog.jsonb_object_agg(k, p_after -> 'tokens' -> k) from pg_catalog.unnest(c_fixed) k),
           'packs', pg_catalog.trim_scale(coalesce((p_after #>> '{tokens,packs}')::numeric, 0) - coalesce((p_before #>> '{tokens,packs}')::numeric, 0)))
    into v_same, v_other;
  return pg_catalog.jsonb_build_object(
    'confirm', case when v_same <> v_other or v_features <> '[]'::jsonb then pg_catalog.md5(pg_catalog.jsonb_build_array(v_same, v_other, v_features)::text) end,
    'features', v_features,
    'before', p_before - 'features', 'after', p_after - 'features');
end $fn$;

create or replace function app_auth.check_confirmed(p_effect jsonb, p_confirmed text)
returns void language plpgsql immutable set search_path = '' as $fn$
begin
  if p_effect ->> 'confirm' is distinct from p_confirmed then
    raise exception 'what this does to the client isn''t what you said yes to: look at it again' using errcode = 'PT409';
  end if;
end $fn$;

-- A day out of a form: null, or YYYY-MM-DD from 2020 to 2100.
create or replace function app_auth.form_day(p_value jsonb, p_name text)
returns date language plpgsql immutable set search_path = '' as $fn$
declare
  v date;
begin
  if p_value is null or pg_catalog.jsonb_typeof(p_value) = 'null' then
    return null;
  end if;
  if pg_catalog.jsonb_typeof(p_value) = 'string' and p_value #>> '{}' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    begin
      v := (p_value #>> '{}')::date;
    exception when datetime_field_overflow or invalid_datetime_format then
      v := null;
    end;
  end if;
  if v is null or v < date '2020-01-01' or v > date '2100-12-31' then
    raise exception '% must be a day, from 2020 to 2100', p_name using errcode = '22023';
  end if;
  return v;
end $fn$;

-- An amount out of a form: null, or 0 or more with at most 2 decimals.
create or replace function app_auth.form_amount(p_value jsonb, p_name text)
returns numeric language plpgsql immutable set search_path = '' as $fn$
declare
  v numeric;
begin
  if p_value is null or pg_catalog.jsonb_typeof(p_value) = 'null' then
    return null;
  end if;
  if pg_catalog.jsonb_typeof(p_value) <> 'number' then
    raise exception '% must be a number', p_name using errcode = '22023';
  end if;
  v := (p_value #>> '{}')::numeric;
  if v < 0 or v > 9999999999.99 or v <> pg_catalog.round(v, 2) then
    raise exception '% must be 0 or more, with at most 2 decimals', p_name using errcode = '22023';
  end if;
  return v;
end $fn$;

-- On an invoice that isn't void. The configurator server writes the reference when it drafts.
create or replace function app_auth.charge_invoiced(p_id bigint)
returns boolean language sql stable security definer set search_path = '' as $fn$
  select exists (select 1 from accounts.invoice_lines n join accounts.invoices v on v.id = n.invoice_id
                  where n.ref = 'item:' || p_id and v.status <> 'void')
$fn$;

-- =================================================================================================
-- 2. What the forms start from. The page's own read (admin_client) stays as it is.
-- =================================================================================================
create or replace function public.admin_contract_to_edit(p_org_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_today   date := (pg_catalog.now() at time zone 'Africa/Cairo')::date;
  v_clients boolean;
  v_prices  boolean;
  v_money   boolean;
  v_org     accounts.organisations;
  v_sub     accounts.subscriptions;
begin
  perform 1 from app_auth.require_staff('clients', 'r');
  v_clients := app_auth.can_write('clients');
  v_prices  := app_auth.can_write('prices');
  if not (v_clients or v_prices) then
    perform 1 from app_auth.require_staff('clients', 'w');   -- refuses, in the words every refusal has
  end if;
  if p_org_id is null then
    raise exception 'org_id is required' using errcode = '22023';
  end if;
  v_money := app_auth.can_see_money();
  select * into v_org from accounts.organisations o where o.id = p_org_id;
  if not found then
    raise exception 'no such client' using errcode = 'PT404';
  end if;
  select * into v_sub from accounts.subscriptions s where s.org_id = p_org_id and s.status not in ('ended', 'cancelled');
  return pg_catalog.jsonb_build_object(
    'state', app_auth.contract_state(p_org_id),
    'today', v_today,
    'client', pg_catalog.jsonb_build_object('id', v_org.id, 'name', v_org.name, 'currency', v_org.currency, 'archived', v_org.status = 'ended'),
    'may', pg_catalog.jsonb_build_object('contract', v_clients, 'amount', v_clients and v_money, 'exceptions', v_prices, 'topups', v_prices),
    'contract', case when v_sub.id is not null then app_auth.contract_record(v_sub, v_today, v_money)
      || pg_catalog.jsonb_build_object('notes_withheld', v_sub.notes is not null and app_auth.text_without_money(v_sub.notes, v_money) is null) end,
    'use', app_auth.client_use(p_org_id) - 'features',
    -- priced: this person can't see or change its price. invoiced: only its last day can change.
    'charges', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', i.id, 'kind', i.kind, 'ref', i.ref, 'label', app_auth.text_without_money(i.label, v_money), 'quantity', i.quantity,
        'unit_price', case when v_money then i.unit_price end, 'priced', i.unit_price is not null, 'recurring', i.recurring,
        'starts_on', i.starts_on, 'ends_on', i.ends_on, 'invoiced', app_auth.charge_invoiced(i.id)) order by i.kind, i.id), '[]'::jsonb)
      from accounts.subscription_items i where i.subscription_id = v_sub.id),
    'exceptions', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'key', v.feature_key, 'value', v.value, 'reason', app_auth.text_without_money(v.reason, v_money), 'expires_on', v.expires_on,
        'ended', coalesce(v.expires_on < v_today, false)) order by v.feature_key), '[]'::jsonb)
      from accounts.overrides v where v.org_id = p_org_id),
    -- left: what is left of it. corrects: the wrong one that this entry takes back.
    'topups', case when v_prices then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', k.id, 'tokens', k.credits, 'left', k.credits + coalesce(l.credits, 0), 'price', k.price, 'currency', k.currency,
        'bought_on', k.bought_on, 'expires_on', k.expires_on, 'note', k.note,
        'corrects', (select (u.details ->> 'corrects')::bigint from accounts.usage_ledger u
                      where u.pack_id = k.id and u.ref = 'topup-correction:' || k.id limit 1),
        'invoiced', exists (select 1 from accounts.invoice_lines n join accounts.invoices v on v.id = n.invoice_id
                             where n.ref = 'pack:' || k.id and v.status <> 'void')) order by k.id desc), '[]'::jsonb)
      from accounts.credit_packs k
      left join lateral (select pg_catalog.sum(u.credits) as credits from accounts.usage_ledger u where u.pack_id = k.id) l on true
     where k.org_id = p_org_id) end,
    'topups_open', coalesce(v_sub.status in ('active', 'past_due'), false),
    'plans', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', p.id, 'name', p.name, 'active', p.active,
        'price_monthly', case when v_money then p.price_monthly end, 'price_yearly', case when v_money then p.price_yearly end,
        'currency', p.currency) order by p.sort, p.id), '[]'::jsonb)
      from accounts.plans p where p.active or p.id = v_sub.plan_id),
    'features', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key', f.key, 'product_key', f.product_key, 'label', f.label,
        'kind', f.kind, 'choices', f.choices, 'help', f.help,
        'plan_value', (select pf.value from accounts.plan_features pf where pf.plan_id = v_sub.plan_id and pf.feature_key = f.key)) order by f.sort, f.key), '[]'::jsonb)
      from accounts.features f),
    'defaults', (select pg_catalog.jsonb_object_agg(b.key, b.value) from accounts.price_book b
      where b.key in ('trial_days_default', 'trial_tokens', 'topup_validity_months') or (b.key = 'topup_packs' and v_prices)));
end $fn$;

comment on function public.admin_contract_to_edit(uuid) is
  'A15: a client''s contract, charges, exceptions and top-ups as their forms need them, for staff who may change clients or prices at aal2. Amounts only for who may see them.';

-- =================================================================================================
-- 3. The contract.
-- =================================================================================================
-- p_fields holds only what the person changed; for a client without a contract it makes one. The currency is the
-- client's when it is made, and stays.
create or replace function public.admin_save_contract(
  p_org_id uuid, p_fields jsonb, p_expected_state text, p_confirmed text, p_preview boolean, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  c_fields constant text[] := array['plan_id', 'status', 'billing_cycle', 'starts_on', 'renews_on', 'ends_on', 'trial_ends_on', 'auto_pause_on_end', 'price', 'notes'];
  v_today  date := (pg_catalog.now() at time zone 'Africa/Cairo')::date;
  v_money  boolean;
  v_org    accounts.organisations;
  v_was    accounts.subscriptions;
  v        accounts.subscriptions;
  v_new    boolean;
  v_before jsonb;
  v_effect jsonb;
  v_keys   text[];
begin
  perform 1 from app_auth.require_staff('clients', 'w');
  if p_preview is null then
    raise exception 'preview must be true or false' using errcode = '22023';
  end if;
  if not p_preview then perform app_auth.take_staff_write(); end if;
  perform app_auth.audit_context(p_trace_id);
  v_money := app_auth.can_see_money();
  if p_fields is null or pg_catalog.jsonb_typeof(p_fields) <> 'object' or p_fields = '{}'::jsonb then
    raise exception 'nothing to save' using errcode = '22023';
  end if;
  if exists (select 1 from pg_catalog.jsonb_object_keys(p_fields) k where k <> all (c_fields)) then
    raise exception 'a field that can''t be changed here' using errcode = '22023';
  end if;
  if p_fields ? 'price' and not v_money then
    raise exception 'not allowed: only the owner sets a contract''s amount' using errcode = '42501';
  end if;
  if p_fields ? 'status' and coalesce(p_fields ->> 'status', '') not in ('trial', 'active', 'past_due', 'paused') then
    raise exception 'status must be trial, active, past_due or paused' using errcode = '22023';
  end if;
  if p_fields ? 'billing_cycle' and coalesce(p_fields ->> 'billing_cycle', '') not in ('monthly', 'yearly') then
    raise exception 'billing_cycle must be monthly or yearly' using errcode = '22023';
  end if;
  if p_fields ? 'auto_pause_on_end' and pg_catalog.jsonb_typeof(p_fields -> 'auto_pause_on_end') <> 'boolean' then
    raise exception 'auto_pause_on_end must be true or false' using errcode = '22023';
  end if;
  if p_fields ? 'plan_id' and pg_catalog.jsonb_typeof(p_fields -> 'plan_id') <> 'string' then
    raise exception 'a contract needs a plan' using errcode = '22023';
  end if;
  if p_fields ? 'notes' and (pg_catalog.jsonb_typeof(p_fields -> 'notes') not in ('string', 'null') or pg_catalog.length(p_fields ->> 'notes') > 2000) then
    raise exception 'notes must be at most 2000 characters' using errcode = '22023';
  end if;

  begin
    v_org := app_auth.contract_client_locked(p_org_id, p_expected_state);
    select * into v_was from accounts.subscriptions s where s.org_id = p_org_id and s.status not in ('ended', 'cancelled') for update;
    v_new := not found;
    v := v_was;
    if v_new then
      if not (p_fields ? 'plan_id' and p_fields ? 'status') then
        raise exception 'a new contract needs a plan, and whether it is a trial' using errcode = '22023';
      end if;
      if p_fields ->> 'status' not in ('trial', 'active') then
        raise exception 'a new contract is a trial or running' using errcode = '22023';
      end if;
      v.id := pg_catalog.gen_random_uuid(); v.org_id := p_org_id; v.currency := v_org.currency; v.billing_cycle := 'monthly';
      v.starts_on := v_today; v.auto_pause_on_end := false; v.created_at := pg_catalog.now();
    end if;
    if p_fields ? 'plan_id'           then v.plan_id := p_fields ->> 'plan_id'; end if;
    if p_fields ? 'status'            then v.status := p_fields ->> 'status'; end if;
    if p_fields ? 'billing_cycle'     then v.billing_cycle := p_fields ->> 'billing_cycle'; end if;
    if p_fields ? 'starts_on'         then v.starts_on := app_auth.form_day(p_fields -> 'starts_on', 'starts_on'); end if;
    if p_fields ? 'renews_on'         then v.renews_on := app_auth.form_day(p_fields -> 'renews_on', 'renews_on'); end if;
    if p_fields ? 'ends_on'           then v.ends_on := app_auth.form_day(p_fields -> 'ends_on', 'ends_on'); end if;
    if p_fields ? 'trial_ends_on'     then v.trial_ends_on := app_auth.form_day(p_fields -> 'trial_ends_on', 'trial_ends_on'); end if;
    if p_fields ? 'auto_pause_on_end' then v.auto_pause_on_end := (p_fields ->> 'auto_pause_on_end')::boolean; end if;
    if p_fields ? 'price'             then v.price := app_auth.form_amount(p_fields -> 'price', 'price'); end if;
    if p_fields ? 'notes'             then v.notes := nullif(pg_catalog.btrim(p_fields ->> 'notes', E' \t\r\n'), ''); end if;

    if v.plan_id is distinct from v_was.plan_id and not exists (select 1 from accounts.plans p where p.id = v.plan_id and p.active) then
      raise exception 'no such plan, or it is hidden' using errcode = 'PT404';
    end if;
    if v.starts_on is null and v_was.starts_on is not null or v_new and v.starts_on is null then
      raise exception 'a contract needs its first day' using errcode = '22023';
    end if;
    if not v_new and v.status is distinct from v_was.status then
      if v.status = 'trial' then
        raise exception 'a contract that is running can''t go back to a trial: end it and start a trial' using errcode = 'PT409';
      end if;
      if v.status = 'past_due' then
        raise exception 'late paying is set by a late invoice, not by hand' using errcode = 'PT409';
      end if;
    end if;
    if v.ends_on is distinct from v_was.ends_on and v.ends_on is not null then
      if v.status = 'trial' then
        raise exception 'a trial has its own last day, not a contract''s: it never ends by itself' using errcode = '22023';
      end if;
      if v.ends_on < v_today then
        raise exception 'that last day has passed: end the contract instead' using errcode = '22023';
      end if;
    end if;
    if v.trial_ends_on is distinct from v_was.trial_ends_on and v.trial_ends_on is not null then
      if v.status <> 'trial' then
        raise exception 'only a trial has a trial''s last day' using errcode = '22023';
      end if;
      if v.trial_ends_on < v_today then
        raise exception 'that last day has passed: end the trial instead' using errcode = '22023';
      end if;
    end if;
    -- Only what this change makes wrong: an older contract can be as it is.
    if (v.starts_on, v.ends_on) is distinct from (v_was.starts_on, v_was.ends_on) and v.ends_on < v.starts_on
       or (v.starts_on, v.trial_ends_on) is distinct from (v_was.starts_on, v_was.trial_ends_on) and v.status = 'trial' and v.trial_ends_on < v.starts_on then
      raise exception 'a contract can''t end before it starts' using errcode = '22023';
    end if;
    if v.auto_pause_on_end and v.ends_on is null and (v_new or (v.auto_pause_on_end, v.ends_on) is distinct from (v_was.auto_pause_on_end, v_was.ends_on)) then
      raise exception 'pausing at the end needs a last day' using errcode = '22023';
    end if;
    if v.notes is distinct from v_was.notes and v_was.notes is not null and app_auth.text_without_money(v_was.notes, v_money) is null then
      raise exception 'these notes hold an amount you can''t see, so you can''t change them' using errcode = 'PT409';
    end if;
    -- Another last day makes the pause due again, as in the current admin.
    if v.ends_on is distinct from v_was.ends_on then v.auto_paused_for := null; end if;

    select pg_catalog.array_agg(k order by k) into v_keys from pg_catalog.unnest(c_fields) k
     where pg_catalog.to_jsonb(v) -> k is distinct from pg_catalog.to_jsonb(v_was) -> k;
    if v_keys is null then
      return pg_catalog.jsonb_build_object('id', v.id, 'saved', false, 'changed', false, 'state', p_expected_state,
        'effect', app_auth.use_difference(app_auth.client_use(p_org_id), app_auth.client_use(p_org_id)));
    end if;

    v_before := app_auth.client_use(p_org_id);
    v.updated_by := coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff');
    if v_new then
      v.updated_at := pg_catalog.now();
      insert into accounts.subscriptions select v.*;
    else
      update accounts.subscriptions s
         set plan_id = v.plan_id, status = v.status, billing_cycle = v.billing_cycle, starts_on = v.starts_on, renews_on = v.renews_on,
             ends_on = v.ends_on, trial_ends_on = v.trial_ends_on, auto_pause_on_end = v.auto_pause_on_end, auto_paused_for = v.auto_paused_for,
             price = v.price, notes = v.notes, updated_by = v.updated_by
       where s.id = v.id;
    end if;
    perform app_auth.contract_history(case when v_new then 'contract.added' else 'contract.changed' end, v_org, 'accounts.subscriptions', v.id::text,
      case when not v_new then (select pg_catalog.jsonb_object_agg(k, pg_catalog.to_jsonb(v_was) -> k) from pg_catalog.unnest(v_keys) k where k <> 'notes') end,
      coalesce((select pg_catalog.jsonb_object_agg(k, pg_catalog.to_jsonb(v) -> k) from pg_catalog.unnest(v_keys) k where k <> 'notes'), '{}'::jsonb)
        || case when v_new then pg_catalog.jsonb_build_object('currency', v.currency) else '{}'::jsonb end
        || case when 'notes' = any (v_keys) then '{"_changed":["notes"]}'::jsonb else '{}'::jsonb end);
    v_effect := app_auth.use_difference(v_before, app_auth.client_use(p_org_id));
    if p_preview then
      raise exception 'preview' using errcode = 'PV200';   -- undoes everything since "begin"
    end if;
    perform app_auth.check_confirmed(v_effect, p_confirmed);
  exception when sqlstate 'PV200' then
    return pg_catalog.jsonb_build_object('saved', false, 'changed', true, 'state', p_expected_state, 'effect', v_effect);
  end;
  return pg_catalog.jsonb_build_object('id', v.id, 'saved', true, 'changed', true, 'state', app_auth.contract_state(p_org_id), 'effect', v_effect);
end $fn$;

comment on function public.admin_save_contract(uuid, jsonb, text, text, boolean, text) is
  'A15: makes or changes a client''s contract, for staff who may change clients at aal2; its amount only for who also sees money. p_preview answers what it would do to the client and saves nothing; a save must confirm that. PT409 when somebody else changed it first.';

create or replace function public.admin_end_contract(
  p_org_id uuid, p_typed_name text, p_expected_state text, p_confirmed text, p_preview boolean, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_org    accounts.organisations;
  v_was    accounts.subscriptions;
  v_before jsonb;
  v_effect jsonb;
begin
  perform 1 from app_auth.require_staff('clients', 'w');
  if p_preview is null then
    raise exception 'preview must be true or false' using errcode = '22023';
  end if;
  if not p_preview then perform app_auth.take_staff_write(); end if;
  perform app_auth.audit_context(p_trace_id);
  if not p_preview and nullif(pg_catalog.btrim(p_typed_name), '') is null then
    raise exception 'type the client''s name to end its contract' using errcode = '22023';
  end if;
  begin
    v_org := app_auth.contract_client_locked(p_org_id, p_expected_state);
    if not p_preview and pg_catalog.btrim(p_typed_name) <> pg_catalog.btrim(v_org.name) then
      raise exception 'the name you typed is not this client''s name' using errcode = '22023';
    end if;
    select * into v_was from accounts.subscriptions s where s.org_id = p_org_id and s.status not in ('ended', 'cancelled') for update;
    if not found then
      raise exception 'this client has no contract to end' using errcode = 'PT409';
    end if;
    v_before := app_auth.client_use(p_org_id);
    -- Its dates and its pause stay, as in the current admin: effect.configurators_pause_on says what they still do.
    update accounts.subscriptions s set status = 'ended', updated_by = coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff') where s.id = v_was.id;
    perform app_auth.contract_history('contract.ended', v_org, 'accounts.subscriptions', v_was.id::text,
      pg_catalog.jsonb_build_object('status', v_was.status), '{"status":"ended"}');
    v_effect := app_auth.use_difference(v_before, app_auth.client_use(p_org_id));
    if p_preview then
      raise exception 'preview' using errcode = 'PV200';
    end if;
    perform app_auth.check_confirmed(v_effect, p_confirmed);
  exception when sqlstate 'PV200' then
    return pg_catalog.jsonb_build_object('saved', false, 'changed', true, 'state', p_expected_state, 'effect', v_effect);
  end;
  return pg_catalog.jsonb_build_object('id', v_was.id, 'saved', true, 'changed', true, 'state', app_auth.contract_state(p_org_id), 'effect', v_effect);
end $fn$;

comment on function public.admin_end_contract(uuid, text, text, text, boolean, text) is
  'A15: ends a client''s contract, its name typed in full, for staff who may change clients at aal2. The AI Studio closes for the client at once. Nothing is deleted.';

-- =================================================================================================
-- 4. Extra charges. They change what is invoiced, never what the client can use.
-- =================================================================================================
create or replace function public.admin_save_charge(p_org_id uuid, p_id bigint, p_fields jsonb, p_expected_state text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  c_fields constant text[] := array['kind', 'ref', 'label', 'quantity', 'unit_price', 'recurring', 'starts_on', 'ends_on'];
  v_money  boolean;
  v_org    accounts.organisations;
  v_sub    accounts.subscriptions;
  v_was    accounts.subscription_items;
  v        accounts.subscription_items;
  v_keys   text[];
begin
  perform 1 from app_auth.require_staff('clients', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  v_money := app_auth.can_see_money();
  if p_fields is null or pg_catalog.jsonb_typeof(p_fields) <> 'object' or p_fields = '{}'::jsonb then
    raise exception 'nothing to save' using errcode = '22023';
  end if;
  if exists (select 1 from pg_catalog.jsonb_object_keys(p_fields) k where k <> all (c_fields)) then
    raise exception 'a field that can''t be changed here' using errcode = '22023';
  end if;
  if p_fields ? 'unit_price' and not v_money then
    raise exception 'not allowed: only the owner sets a charge''s amount' using errcode = '42501';
  end if;
  if p_fields ? 'kind' and coalesce(p_fields ->> 'kind', '') not in ('configurator', 'addon', 'production') then
    raise exception 'kind must be configurator, addon or production' using errcode = '22023';
  end if;
  if p_fields ? 'recurring' and pg_catalog.jsonb_typeof(p_fields -> 'recurring') <> 'boolean' then
    raise exception 'recurring must be true or false' using errcode = '22023';
  end if;
  if p_fields ? 'quantity' and (pg_catalog.jsonb_typeof(p_fields -> 'quantity') <> 'number' or p_fields ->> 'quantity' !~ '^[1-9][0-9]{0,4}$') then
    raise exception 'quantity must be a whole number from 1 to 99999' using errcode = '22023';
  end if;
  if exists (select 1 from pg_catalog.unnest(array['ref', 'label']) k where p_fields ? k
              and (pg_catalog.jsonb_typeof(p_fields -> k) not in ('string', 'null') or pg_catalog.length(p_fields ->> k) > 200 or p_fields ->> k ~ '[[:cntrl:]]')) then
    raise exception 'ref and label must be on one line of at most 200 characters' using errcode = '22023';
  end if;

  v_org := app_auth.contract_client_locked(p_org_id, p_expected_state);
  select * into v_sub from accounts.subscriptions s where s.org_id = p_org_id and s.status not in ('ended', 'cancelled') for update;
  if not found then
    raise exception 'this client has no contract to charge on' using errcode = 'PT409';
  end if;
  if p_id is not null then
    select * into v_was from accounts.subscription_items i where i.id = p_id and i.subscription_id = v_sub.id for update;
    if not found then
      raise exception 'no such charge on this contract' using errcode = 'PT404';
    end if;
    if v_was.unit_price is not null and not v_money then
      raise exception 'this charge has an amount, so only the owner changes it' using errcode = 'PT409';
    end if;
  elsif not p_fields ? 'kind' then
    raise exception 'a charge needs its kind' using errcode = '22023';
  end if;
  v := v_was;
  if p_id is null then v.quantity := 1; v.recurring := true; end if;
  if p_fields ? 'kind'       then v.kind := p_fields ->> 'kind'; end if;
  if p_fields ? 'ref'        then v.ref := nullif(pg_catalog.btrim(p_fields ->> 'ref'), ''); end if;
  if p_fields ? 'label'      then v.label := nullif(pg_catalog.btrim(p_fields ->> 'label'), ''); end if;
  if p_fields ? 'quantity'   then v.quantity := (p_fields ->> 'quantity')::integer; end if;
  if p_fields ? 'unit_price' then v.unit_price := app_auth.form_amount(p_fields -> 'unit_price', 'unit_price'); end if;
  if p_fields ? 'recurring'  then v.recurring := (p_fields ->> 'recurring')::boolean; end if;
  if p_fields ? 'starts_on'  then v.starts_on := app_auth.form_day(p_fields -> 'starts_on', 'starts_on'); end if;
  if p_fields ? 'ends_on'    then v.ends_on := app_auth.form_day(p_fields -> 'ends_on', 'ends_on'); end if;
  if v.label is null and v.ref is null then
    raise exception 'a charge needs a name' using errcode = '22023';
  end if;
  if v.ends_on < v.starts_on then
    raise exception 'a charge can''t end before it starts' using errcode = '22023';
  end if;
  select pg_catalog.array_agg(k order by k) into v_keys from pg_catalog.unnest(c_fields) k
   where pg_catalog.to_jsonb(v) -> k is distinct from pg_catalog.to_jsonb(v_was) -> k;
  if v_keys is null then
    return pg_catalog.jsonb_build_object('id', p_id, 'changed', false, 'state', p_expected_state);
  end if;
  if p_id is not null and v_keys <> array['ends_on'] and app_auth.charge_invoiced(p_id) then
    raise exception 'this charge is on an invoice: only its last day can change. Add a new one instead' using errcode = 'PT409';
  end if;
  if p_id is null then
    insert into accounts.subscription_items (subscription_id, kind, ref, label, quantity, unit_price, recurring, starts_on, ends_on, created_by)
    values (v_sub.id, v.kind, v.ref, v.label, v.quantity, v.unit_price, v.recurring, v.starts_on, v.ends_on,
            coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff'))
    returning id into v.id;
  else
    update accounts.subscription_items i
       set kind = v.kind, ref = v.ref, label = v.label, quantity = v.quantity, unit_price = v.unit_price, recurring = v.recurring,
           starts_on = v.starts_on, ends_on = v.ends_on
     where i.id = p_id;
  end if;
  perform app_auth.contract_history(case when p_id is null then 'charge.added' else 'charge.changed' end, v_org, 'accounts.subscription_items', v.id::text,
    case when p_id is not null then (select pg_catalog.jsonb_object_agg(k, pg_catalog.to_jsonb(v_was) -> k) from pg_catalog.unnest(v_keys) k) end,
    (select pg_catalog.jsonb_object_agg(k, pg_catalog.to_jsonb(v) -> k) from pg_catalog.unnest(v_keys) k));
  return pg_catalog.jsonb_build_object('id', v.id, 'changed', true, 'state', app_auth.contract_state(p_org_id));
end $fn$;

comment on function public.admin_save_charge(uuid, bigint, jsonb, text, text) is
  'A15: adds or changes an extra charge on a client''s contract, for staff who may change clients at aal2; one with an amount only for who also sees money. Once it is on an invoice only its last day can change.';

create or replace function public.admin_remove_charge(p_org_id uuid, p_id bigint, p_expected_state text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_org accounts.organisations;
  v_was accounts.subscription_items;
begin
  perform 1 from app_auth.require_staff('clients', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_id is null then
    raise exception 'id is required' using errcode = '22023';
  end if;
  v_org := app_auth.contract_client_locked(p_org_id, p_expected_state);
  select i.* into v_was from accounts.subscription_items i join accounts.subscriptions s on s.id = i.subscription_id
   where i.id = p_id and s.org_id = p_org_id and s.status not in ('ended', 'cancelled') for update of i;
  if not found then
    raise exception 'no such charge on this contract' using errcode = 'PT404';
  end if;
  if v_was.unit_price is not null and not app_auth.can_see_money() then
    raise exception 'this charge has an amount, so only the owner removes it' using errcode = 'PT409';
  end if;
  if app_auth.charge_invoiced(p_id) then
    raise exception 'this charge is on an invoice, so it can''t be removed: give it a last day' using errcode = 'PT409';
  end if;
  delete from accounts.subscription_items i where i.id = p_id;
  perform app_auth.contract_history('charge.removed', v_org, 'accounts.subscription_items', p_id::text,
    pg_catalog.to_jsonb(v_was) - array['id', 'subscription_id', 'created_at', 'created_by'], null);
  return pg_catalog.jsonb_build_object('id', p_id, 'removed', true, 'state', app_auth.contract_state(p_org_id));
end $fn$;

comment on function public.admin_remove_charge(uuid, bigint, text, text) is
  'A15: removes an extra charge that no invoice has, and records it, for staff who may change clients at aal2; one with an amount only for who also sees money.';

-- =================================================================================================
-- 5. Exceptions to the plan.
-- =================================================================================================
create or replace function public.admin_save_exception(
  p_org_id uuid, p_key text, p_value jsonb, p_reason text, p_expires_on date, p_expected_state text, p_confirmed text, p_preview boolean, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_today  date := (pg_catalog.now() at time zone 'Africa/Cairo')::date;
  v_reason text := nullif(pg_catalog.btrim(p_reason, E' \t\r\n'), '');
  v_value  jsonb := nullif(p_value, 'null'::jsonb);
  v_org    accounts.organisations;
  v_f      accounts.features;
  v_was    accounts.overrides;
  v_had    boolean;
  v_before jsonb;
  v_effect jsonb;
begin
  perform 1 from app_auth.require_staff('prices', 'w');
  if p_preview is null then
    raise exception 'preview must be true or false' using errcode = '22023';
  end if;
  if not p_preview then perform app_auth.take_staff_write(); end if;
  perform app_auth.audit_context(p_trace_id);
  select * into v_f from accounts.features f where f.key = p_key;
  if not found then
    raise exception 'no such feature' using errcode = 'PT404';
  end if;
  -- An empty number or choice means "no limit", but not for tokens: there the balance would go back to the plan's.
  if v_f.kind = 'flag' and pg_catalog.jsonb_typeof(v_value) is distinct from 'boolean' then
    raise exception 'this one is on or off' using errcode = '22023';
  elsif v_f.kind = 'number' and v_value is null and p_key = 'studio.credits_monthly' then
    raise exception 'tokens need a number' using errcode = '22023';
  elsif v_f.kind = 'number' and v_value is not null
        and (pg_catalog.jsonb_typeof(v_value) <> 'number' or (v_value #>> '{}')::numeric < 0 or (v_value #>> '{}')::numeric > 1000000000) then
    raise exception 'this one is a number of 0 or more, or empty for no limit' using errcode = '22023';
  elsif v_f.kind = 'choice' and v_value is not null and not coalesce(v_f.choices @> pg_catalog.jsonb_build_array(v_value), false) then
    raise exception 'this one is one of its choices' using errcode = '22023';
  end if;
  if v_reason is null or pg_catalog.length(v_reason) > 500 then
    raise exception 'an exception needs a reason of at most 500 characters' using errcode = '22023';
  end if;
  if p_expires_on < v_today or p_expires_on > date '2100-12-31' then
    raise exception 'the last day must be today or later' using errcode = '22023';
  end if;
  begin
    v_org := app_auth.contract_client_locked(p_org_id, p_expected_state);
    select * into v_was from accounts.overrides o where o.org_id = p_org_id and o.feature_key = p_key for update;
    v_had := found;
    v_before := app_auth.client_use(p_org_id);
    if v_had and (v_was.value, v_was.reason, v_was.expires_on) is not distinct from (v_value, v_reason, p_expires_on) then
      return pg_catalog.jsonb_build_object('key', p_key, 'saved', false, 'changed', false, 'state', p_expected_state,
        'effect', app_auth.use_difference(v_before, v_before));
    end if;
    insert into accounts.overrides (org_id, feature_key, value, reason, expires_on, created_by)
    values (p_org_id, p_key, v_value, v_reason, p_expires_on, coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff'))
    on conflict (org_id, feature_key) do update
       set value = excluded.value, reason = excluded.reason, expires_on = excluded.expires_on, created_by = excluded.created_by;
    perform app_auth.contract_history(case when v_had then 'exception.changed' else 'exception.added' end, v_org, 'accounts.overrides', p_org_id || ':' || p_key,
      case when v_had then pg_catalog.jsonb_build_object('feature', p_key, 'value', v_was.value, 'reason', v_was.reason, 'expires_on', v_was.expires_on) end,
      pg_catalog.jsonb_build_object('feature', p_key, 'value', v_value, 'reason', v_reason, 'expires_on', p_expires_on));
    v_effect := app_auth.use_difference(v_before, app_auth.client_use(p_org_id));
    if p_preview then
      raise exception 'preview' using errcode = 'PV200';
    end if;
    perform app_auth.check_confirmed(v_effect, p_confirmed);
  exception when sqlstate 'PV200' then
    return pg_catalog.jsonb_build_object('key', p_key, 'saved', false, 'changed', true, 'state', p_expected_state, 'effect', v_effect);
  end;
  return pg_catalog.jsonb_build_object('key', p_key, 'saved', true, 'changed', true, 'state', app_auth.contract_state(p_org_id), 'effect', v_effect);
end $fn$;

comment on function public.admin_save_exception(uuid, text, jsonb, text, date, text, text, boolean, text) is
  'A15: gives a client something its plan doesn''t, or changes that, with a reason, for staff who may change prices at aal2. p_preview and the confirmation as for a contract.';

-- Its last day becomes yesterday, so the page can still say what it was and why.
create or replace function public.admin_end_exception(
  p_org_id uuid, p_key text, p_expected_state text, p_confirmed text, p_preview boolean, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_today  date := (pg_catalog.now() at time zone 'Africa/Cairo')::date;
  v_org    accounts.organisations;
  v_was    accounts.overrides;
  v_before jsonb;
  v_effect jsonb;
begin
  perform 1 from app_auth.require_staff('prices', 'w');
  if p_preview is null then
    raise exception 'preview must be true or false' using errcode = '22023';
  end if;
  if not p_preview then perform app_auth.take_staff_write(); end if;
  perform app_auth.audit_context(p_trace_id);
  begin
    v_org := app_auth.contract_client_locked(p_org_id, p_expected_state);
    select * into v_was from accounts.overrides o where o.org_id = p_org_id and o.feature_key = p_key for update;
    if not found then
      raise exception 'no such exception' using errcode = 'PT404';
    end if;
    if v_was.expires_on < v_today then
      raise exception 'this exception has ended already' using errcode = 'PT409';
    end if;
    v_before := app_auth.client_use(p_org_id);
    update accounts.overrides o set expires_on = v_today - 1 where o.org_id = p_org_id and o.feature_key = p_key;
    perform app_auth.contract_history('exception.ended', v_org, 'accounts.overrides', p_org_id || ':' || p_key,
      pg_catalog.jsonb_build_object('feature', p_key, 'value', v_was.value, 'reason', v_was.reason, 'expires_on', v_was.expires_on),
      pg_catalog.jsonb_build_object('feature', p_key, 'expires_on', v_today - 1));
    v_effect := app_auth.use_difference(v_before, app_auth.client_use(p_org_id));
    if p_preview then
      raise exception 'preview' using errcode = 'PV200';
    end if;
    perform app_auth.check_confirmed(v_effect, p_confirmed);
  exception when sqlstate 'PV200' then
    return pg_catalog.jsonb_build_object('key', p_key, 'saved', false, 'changed', true, 'state', p_expected_state, 'effect', v_effect);
  end;
  return pg_catalog.jsonb_build_object('key', p_key, 'saved', true, 'changed', true, 'state', app_auth.contract_state(p_org_id), 'effect', v_effect);
end $fn$;

comment on function public.admin_end_exception(uuid, text, text, text, boolean, text) is
  'A15: ends a client''s exception from today, for staff who may change prices at aal2. The row stays, with its reason.';

-- =================================================================================================
-- 6. Token top-ups.
-- =================================================================================================
-- p_bought_on null is today, p_expires_on null the price book's months after it.
create or replace function public.admin_add_topup(
  p_org_id uuid, p_tokens bigint, p_price numeric, p_bought_on date, p_expires_on date, p_note text,
  p_expected_state text, p_confirmed text, p_preview boolean, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_today   date := (pg_catalog.now() at time zone 'Africa/Cairo')::date;
  v_bought  date := coalesce(p_bought_on, v_today);
  v_expires date;
  v_months  integer;
  v_note    text := nullif(pg_catalog.btrim(p_note, E' \t\r\n'), '');
  v_org     accounts.organisations;
  v_sub     accounts.subscriptions;
  v_id      bigint;
  v_before  jsonb;
  v_effect  jsonb;
begin
  perform 1 from app_auth.require_staff('prices', 'w');
  if p_preview is null then
    raise exception 'preview must be true or false' using errcode = '22023';
  end if;
  if not p_preview then perform app_auth.take_staff_write(); end if;
  perform app_auth.audit_context(p_trace_id);
  if p_tokens is null or p_tokens < 1 or p_tokens > 100000000 then
    raise exception 'tokens must be a whole number from 1 to 100000000' using errcode = '22023';
  end if;
  if p_price is null or p_price < 0 or p_price > 9999999999.99 or p_price <> pg_catalog.round(p_price, 2) then
    raise exception 'price must be 0 or more, with at most 2 decimals' using errcode = '22023';
  end if;
  if v_bought > v_today or v_bought < v_today - 366 then
    raise exception 'the day it was bought must be in the last year' using errcode = '22023';
  end if;
  if pg_catalog.length(v_note) > 500 then
    raise exception 'note must be at most 500 characters' using errcode = '22023';
  end if;
  select (b.value #>> '{}')::numeric::integer into v_months from accounts.price_book b
   where b.key = 'topup_validity_months' and pg_catalog.jsonb_typeof(b.value) = 'number' and (b.value #>> '{}')::numeric between 1 and 120;
  v_expires := coalesce(p_expires_on, (v_bought + pg_catalog.make_interval(months => coalesce(v_months, 6)))::date);
  if v_expires < v_today or v_expires > date '2100-12-31' then
    raise exception 'its last day must be today or later' using errcode = '22023';
  end if;
  begin
    v_org := app_auth.contract_client_locked(p_org_id, p_expected_state);
    select * into v_sub from accounts.subscriptions s where s.org_id = p_org_id and s.status not in ('ended', 'cancelled') for update;
    if not found or v_sub.status not in ('active', 'past_due') then
      raise exception 'a top-up can only be added while the contract is running or late paying' using errcode = 'PT409';
    end if;
    v_before := app_auth.client_use(p_org_id);
    insert into accounts.credit_packs (org_id, credits, price, currency, bought_on, expires_on, note, created_by)
    values (p_org_id, p_tokens, p_price, v_sub.currency, v_bought, v_expires, v_note, coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff'))
    returning id into v_id;
    perform app_auth.contract_history('topup.added', v_org, 'accounts.credit_packs', v_id::text, null,
      pg_catalog.jsonb_build_object('tokens', p_tokens, 'price', p_price, 'currency', v_sub.currency, 'bought_on', v_bought, 'expires_on', v_expires, 'note', v_note));
    v_effect := app_auth.use_difference(v_before, app_auth.client_use(p_org_id));
    if p_preview then
      raise exception 'preview' using errcode = 'PV200';
    end if;
    perform app_auth.check_confirmed(v_effect, p_confirmed);
  exception when sqlstate 'PV200' then
    return pg_catalog.jsonb_build_object('saved', false, 'changed', true, 'state', p_expected_state, 'expires_on', v_expires, 'effect', v_effect);
  end;
  return pg_catalog.jsonb_build_object('id', v_id, 'saved', true, 'changed', true, 'state', app_auth.contract_state(p_org_id), 'expires_on', v_expires, 'effect', v_effect);
end $fn$;

comment on function public.admin_add_topup(uuid, bigint, numeric, date, date, text, text, text, boolean, text) is
  'A15: a token top-up for a client whose contract is running or late paying, for staff who may change prices at aal2. It can''t be undone, only corrected by a second entry.';

-- p_tokens: how many to take back, at most what is left of it. p_price: how much of its price, at most what earlier
-- corrections left of it.
create or replace function public.admin_correct_topup(
  p_org_id uuid, p_id bigint, p_tokens bigint, p_price numeric, p_reason text,
  p_expected_state text, p_confirmed text, p_preview boolean, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_today  date := (pg_catalog.now() at time zone 'Africa/Cairo')::date;
  v_reason text := nullif(pg_catalog.btrim(p_reason, E' \t\r\n'), '');
  v_org    accounts.organisations;
  v_was    accounts.credit_packs;
  v_left   numeric;
  v_paid   numeric;
  v_id     bigint;
  v_before jsonb;
  v_effect jsonb;
begin
  perform 1 from app_auth.require_staff('prices', 'w');
  if p_preview is null then
    raise exception 'preview must be true or false' using errcode = '22023';
  end if;
  if not p_preview then perform app_auth.take_staff_write(); end if;
  perform app_auth.audit_context(p_trace_id);
  if p_id is null or p_tokens is null or p_tokens < 0 or p_price is null or p_price < 0 or p_price <> pg_catalog.round(p_price, 2) or (p_tokens = 0 and p_price = 0) then
    raise exception 'say how many tokens, or how much of the price, to take back' using errcode = '22023';
  end if;
  if v_reason is null or pg_catalog.length(v_reason) > 400 then
    raise exception 'a correction needs a reason of at most 400 characters' using errcode = '22023';
  end if;
  begin
    v_org := app_auth.contract_client_locked(p_org_id, p_expected_state);
    -- The lock accounts.record_usage takes, so nothing is spent from it meanwhile.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('accounts.record_usage:' || p_org_id::text, 0));
    select * into v_was from accounts.credit_packs k where k.id = p_id and k.org_id = p_org_id for update;
    if not found then
      raise exception 'no such top-up of this client' using errcode = 'PT404';
    end if;
    if exists (select 1 from accounts.usage_ledger u where u.pack_id = p_id and u.ref = 'topup-correction:' || p_id) then
      raise exception 'this entry is a correction itself: add a top-up instead' using errcode = 'PT409';
    end if;
    if v_was.expires_on < v_today then
      raise exception 'this top-up has run out: there is nothing left to take back' using errcode = 'PT409';
    end if;
    v_left := v_was.credits + coalesce((select pg_catalog.sum(u.credits) from accounts.usage_ledger u where u.pack_id = p_id), 0);
    if p_tokens > v_left then
      raise exception 'only % tokens of it are left: what the client has used can''t be taken back', pg_catalog.trim_scale(greatest(v_left, 0)) using errcode = 'PT409';
    end if;
    v_paid := coalesce(v_was.price, 0) + coalesce((select pg_catalog.sum(k.price) from accounts.credit_packs k
      join accounts.usage_ledger u on u.pack_id = k.id and u.ref = 'topup-correction:' || k.id
     where k.org_id = p_org_id and (u.details ->> 'corrects')::bigint = p_id), 0);
    if p_price > v_paid then
      raise exception 'that is more than its price' using errcode = 'PT409';
    end if;
    v_before := app_auth.client_use(p_org_id);
    insert into accounts.credit_packs (org_id, credits, price, currency, bought_on, expires_on, note, created_by)
    values (p_org_id, -p_tokens, -p_price, v_was.currency, v_today, v_was.expires_on, 'Corrects top-up ' || p_id || ': ' || v_reason,
            coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff'))
    returning id into v_id;
    -- Out of the wrong one, into its correction: nothing is left of either, and together they are 0.
    insert into accounts.usage_ledger (org_id, actor, quantity, unit, credits, pack_id, ref, details) values
      (p_org_id, auth.uid()::text, 0, 'correction', -p_tokens, p_id, 'topup-corrected:' || v_id, pg_catalog.jsonb_build_object('corrected_by', v_id)),
      (p_org_id, auth.uid()::text, 0, 'correction', p_tokens, v_id, 'topup-correction:' || v_id, pg_catalog.jsonb_build_object('corrects', p_id));
    perform app_auth.contract_history('topup.corrected', v_org, 'accounts.credit_packs', v_id::text,
      pg_catalog.jsonb_build_object('topup', p_id, 'tokens', v_was.credits, 'price', v_was.price, 'left', v_left),
      pg_catalog.jsonb_build_object('tokens', -p_tokens, 'price', -p_price, 'currency', v_was.currency, 'reason', v_reason));
    v_effect := app_auth.use_difference(v_before, app_auth.client_use(p_org_id));
    if p_preview then
      raise exception 'preview' using errcode = 'PV200';
    end if;
    perform app_auth.check_confirmed(v_effect, p_confirmed);
  exception when sqlstate 'PV200' then
    return pg_catalog.jsonb_build_object('saved', false, 'changed', true, 'state', p_expected_state, 'effect', v_effect);
  end;
  return pg_catalog.jsonb_build_object('id', v_id, 'saved', true, 'changed', true, 'state', app_auth.contract_state(p_org_id), 'effect', v_effect);
end $fn$;

comment on function public.admin_correct_topup(uuid, bigint, bigint, numeric, text, text, text, boolean, text) is
  'A15: takes back what is left of a wrong top-up by a second entry, with a reason, for staff who may change prices at aal2. Neither entry is ever deleted.';

-- =================================================================================================
-- 7. Owners and EXECUTE, by name: the nine for authenticated only, the helpers for nobody.
-- =================================================================================================
alter function public.admin_contract_to_edit(uuid) owner to postgres;
alter function public.admin_save_contract(uuid, jsonb, text, text, boolean, text) owner to postgres;
alter function public.admin_end_contract(uuid, text, text, text, boolean, text) owner to postgres;
alter function public.admin_save_charge(uuid, bigint, jsonb, text, text) owner to postgres;
alter function public.admin_remove_charge(uuid, bigint, text, text) owner to postgres;
alter function public.admin_save_exception(uuid, text, jsonb, text, date, text, text, boolean, text) owner to postgres;
alter function public.admin_end_exception(uuid, text, text, text, boolean, text) owner to postgres;
alter function public.admin_add_topup(uuid, bigint, numeric, date, date, text, text, text, boolean, text) owner to postgres;
alter function public.admin_correct_topup(uuid, bigint, bigint, numeric, text, text, text, boolean, text) owner to postgres;
alter function app_auth.contract_history(text, accounts.organisations, text, text, jsonb, jsonb) owner to postgres;
alter function app_auth.contract_state(uuid) owner to postgres;
alter function app_auth.contract_client_locked(uuid, text) owner to postgres;
alter function app_auth.next_billing_day(date, text, date) owner to postgres;
alter function app_auth.client_use(uuid) owner to postgres;
alter function app_auth.use_difference(jsonb, jsonb) owner to postgres;
alter function app_auth.check_confirmed(jsonb, text) owner to postgres;
alter function app_auth.form_day(jsonb, text) owner to postgres;
alter function app_auth.form_amount(jsonb, text) owner to postgres;
alter function app_auth.charge_invoiced(bigint) owner to postgres;

revoke execute on function public.admin_contract_to_edit(uuid) from public, anon, service_role;
revoke execute on function public.admin_save_contract(uuid, jsonb, text, text, boolean, text) from public, anon, service_role;
revoke execute on function public.admin_end_contract(uuid, text, text, text, boolean, text) from public, anon, service_role;
revoke execute on function public.admin_save_charge(uuid, bigint, jsonb, text, text) from public, anon, service_role;
revoke execute on function public.admin_remove_charge(uuid, bigint, text, text) from public, anon, service_role;
revoke execute on function public.admin_save_exception(uuid, text, jsonb, text, date, text, text, boolean, text) from public, anon, service_role;
revoke execute on function public.admin_end_exception(uuid, text, text, text, boolean, text) from public, anon, service_role;
revoke execute on function public.admin_add_topup(uuid, bigint, numeric, date, date, text, text, text, boolean, text) from public, anon, service_role;
revoke execute on function public.admin_correct_topup(uuid, bigint, bigint, numeric, text, text, text, boolean, text) from public, anon, service_role;
revoke execute on function app_auth.contract_history(text, accounts.organisations, text, text, jsonb, jsonb) from public, anon, authenticated, service_role;
revoke execute on function app_auth.contract_state(uuid) from public, anon, authenticated, service_role;
revoke execute on function app_auth.contract_client_locked(uuid, text) from public, anon, authenticated, service_role;
revoke execute on function app_auth.next_billing_day(date, text, date) from public, anon, authenticated, service_role;
revoke execute on function app_auth.client_use(uuid) from public, anon, authenticated, service_role;
revoke execute on function app_auth.use_difference(jsonb, jsonb) from public, anon, authenticated, service_role;
revoke execute on function app_auth.check_confirmed(jsonb, text) from public, anon, authenticated, service_role;
revoke execute on function app_auth.form_day(jsonb, text) from public, anon, authenticated, service_role;
revoke execute on function app_auth.form_amount(jsonb, text) from public, anon, authenticated, service_role;
revoke execute on function app_auth.charge_invoiced(bigint) from public, anon, authenticated, service_role;

grant execute on function public.admin_contract_to_edit(uuid) to authenticated;
grant execute on function public.admin_save_contract(uuid, jsonb, text, text, boolean, text) to authenticated;
grant execute on function public.admin_end_contract(uuid, text, text, text, boolean, text) to authenticated;
grant execute on function public.admin_save_charge(uuid, bigint, jsonb, text, text) to authenticated;
grant execute on function public.admin_remove_charge(uuid, bigint, text, text) to authenticated;
grant execute on function public.admin_save_exception(uuid, text, jsonb, text, date, text, text, boolean, text) to authenticated;
grant execute on function public.admin_end_exception(uuid, text, text, text, boolean, text) to authenticated;
grant execute on function public.admin_add_topup(uuid, bigint, numeric, date, date, text, text, text, boolean, text) to authenticated;
grant execute on function public.admin_correct_topup(uuid, bigint, bigint, numeric, text, text, text, boolean, text) to authenticated;

-- =================================================================================================
-- 8. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad    text := '';
  v_bypass boolean;
  t        record;
begin
  -- 8a. postgres reaches the tables past row-level security, so no row is silently missing.
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  for t in
    select c.oid, w.rel, c.relowner, c.relrowsecurity, c.relforcerowsecurity, p.priv
      from (values ('accounts.organisations', 'SELECT,UPDATE'), ('accounts.subscriptions', 'SELECT,INSERT,UPDATE'),
                   ('accounts.subscription_items', 'SELECT,INSERT,UPDATE,DELETE'), ('accounts.overrides', 'SELECT,INSERT,UPDATE'),
                   ('accounts.credit_packs', 'SELECT,INSERT,UPDATE'), ('accounts.usage_ledger', 'SELECT,INSERT'), ('accounts.plans', 'SELECT'),
                   ('accounts.plan_features', 'SELECT'), ('accounts.features', 'SELECT'), ('accounts.price_book', 'SELECT'),
                   ('accounts.invoices', 'SELECT'), ('accounts.invoice_lines', 'SELECT'), ('ops.audit_log', 'INSERT')) w(rel, privs)
      cross join lateral pg_catalog.unnest(pg_catalog.string_to_array(w.privs, ',')) p(priv)
      join pg_catalog.pg_class c on c.oid = w.rel::pg_catalog.regclass
  loop
    if not pg_catalog.has_table_privilege('postgres', t.oid, t.priv) then
      v_bad := v_bad || 'postgres lacks ' || t.priv || ' on ' || t.rel || '; ';
    end if;
    if t.relrowsecurity and not v_bypass and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.rel || ' would hide rows from postgres; ';
    end if;
  end loop;
  -- 8b. A change sets nothing else off.
  select v_bad || coalesce(string_agg(g.tgrelid::pg_catalog.regclass || ' has the trigger ' || g.tgname || '; ', ''), '') into v_bad
    from pg_catalog.pg_trigger g
   where g.tgrelid in ('accounts.subscriptions'::pg_catalog.regclass, 'accounts.subscription_items'::pg_catalog.regclass,
                       'accounts.overrides'::pg_catalog.regclass, 'accounts.credit_packs'::pg_catalog.regclass)
     and not g.tgisinternal and g.tgname <> 'subscriptions_set_updated_at';
  -- 8c. The AI Studio's own balance, where it is installed: postgres may ask it.
  if pg_catalog.to_regprocedure('studio.credits_balance(text)') is not null
     and not (pg_catalog.has_schema_privilege('postgres', 'studio', 'USAGE') and pg_catalog.has_function_privilege('postgres', 'studio.credits_balance(text)', 'EXECUTE')) then
    v_bad := v_bad || 'postgres can''t run studio.credits_balance; ';
  end if;
  -- 8d. Who may run them, whose they are, and their search_path.
  select v_bad || coalesce(string_agg(p.oid::pg_catalog.regprocedure || ' has another owner, search_path or EXECUTE; ', ''), '') into v_bad
    from pg_catalog.pg_proc p
   where p.pronamespace = 'public'::pg_catalog.regnamespace and p.proname in ('admin_contract_to_edit', 'admin_save_contract', 'admin_end_contract',
           'admin_save_charge', 'admin_remove_charge', 'admin_save_exception', 'admin_end_exception', 'admin_add_topup', 'admin_correct_topup')
     and (pg_catalog.pg_get_userbyid(p.proowner) <> 'postgres' or not p.prosecdef or pg_catalog.array_to_string(p.proconfig, ',') is distinct from 'search_path=""'
          or pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') or pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE')
          or not pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE'));
  select v_bad || coalesce(string_agg(p.oid::pg_catalog.regprocedure || ' can be run from outside; ', ''), '') into v_bad
    from pg_catalog.pg_proc p, pg_catalog.unnest(array['anon', 'authenticated', 'service_role']) r
   where p.pronamespace = 'app_auth'::pg_catalog.regnamespace and p.proname in ('contract_history', 'contract_state', 'contract_client_locked', 'next_billing_day',
           'client_use', 'use_difference', 'check_confirmed', 'form_day', 'form_amount', 'charge_invoiced')
     and pg_catalog.has_function_privilege(r, p.oid, 'EXECUTE');
  -- 8e. DB-1's assert still holds.
  select v_bad || coalesce(string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; '), '')
    into v_bad from app_auth.adopted_exposure();
  if v_bad <> '' then
    raise exception 'contracts: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 9. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('cte.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('cte.lock_timeout'), false);
