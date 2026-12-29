-- 20261230100000_commercial_reads.sql
-- A15, DB-6 Commercial link, part 1: the reads (docs/merge-map/order.md A15; data.md section 7 item 7
-- and 5.3; D7, D13, D14; ADR 0032), in the style of A5's wrappers. Read only, and additive only: twelve
-- public functions the admin calls as the signed-in person at /rest/v1/rpc/<name>, and three helpers
-- nobody can call.
--
--   public.admin_finance_invoice_totals      accounts.invoice_totals(), as it is             area finance
--   public.admin_finance_credit_summary      accounts.credit_ledger_summary(), as it is      area finance
--   public.admin_finance_direct_costs        accounts.client_direct_costs(), as it is        area finance
--   public.admin_finance_revenue_by_product  invoice lines by month, currency and kind       area finance
--   public.admin_finance_costs               the cost entries of a range of months           area finance
--   public.admin_finance_fx_rates            the typed monthly rates                         area finance
--   public.admin_invoices                    invoices, with paid and outstanding, paged      area finance
--   public.admin_invoice                     one invoice, its lines and its payments         area finance
--   public.admin_clients                     every client and where its contract stands      area clients
--   public.admin_client                      one client's whole commercial record            area clients
--   public.admin_plans                       the plans, the features and what each includes  area plans
--   public.admin_price_book                  the price book                                  area prices
--
-- Each checks app_auth.require_staff(area, 'r') first (aal2, an active staff profile, a role whose
-- area allows reading; every refusal 42501), then its arguments (22023, HTTP 400; a missing row PT404).
--
-- AMOUNTS (D7 rule 1). The finance and prices areas are read by the money roles alone (owner, finance,
-- advisor). admin_clients, admin_client and admin_plans are read by more roles: every price in them,
-- the credits sold in a top-up, and any free text that talks of money are null unless
-- app_auth.can_see_money(), and money_withheld says so once. The price book's bank details and our own
-- details (the tax id) go only to a role that may change finance (owner and finance; data.md 5.3).
--
-- MONEY IS EXACT. Every amount is the stored numeric in its stored currency. Nothing is converted
-- between currencies here: totals come one row per currency, and the rates are a read of their own.
--
-- THE CURRENT ADMIN STAYS THE ONLY WRITER (D14). Nothing here writes: every function is STABLE. No
-- table, column, policy, trigger, row or existing function is created, changed or dropped, and no table
-- is granted. Who changed a row (updated_by, created_by and the like) is not returned: those columns
-- hold the current admin's own names for people. Safe to run twice (supabase/tests/0045).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('a15.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('a15.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The helpers.
-- =================================================================================================
-- A free text for a reader: whole for a money role; else null when it holds an amount, or a figure next
-- to a word about money (the current admin's list of words). Such a text is withheld whole, not edited.
create or replace function app_auth.text_without_money(p_text text, p_money boolean)
returns text
language sql immutable set search_path = '' as $fn$
  select case
    when p_money is true then p_text
    when app_auth.text_is_sensitive(p_text)
      or (p_text ~ '[0-9]' and p_text ~* ('\m(price|prices|priced|cost|costs|charge|charged|amount|amounts|total|paid|'
           || 'payment|credits|margin|revenue|invoice|bill|billed|refund|discount|pack|packs|dollars?|pounds?|'
           || 'USD|SAR|AED|EUR|GBP|KWD|BHD|QAR|OMR|EGP|JOD)\M')) then null
    else p_text end
$fn$;

-- What a contract is worth a month, in its own currency: the agreed price, else the plan's list price
-- for its cycle, plus its recurring lines that run on that day; on a yearly contract each part is
-- divided by twelve and rounded to the cent, as the current admin's finance page does. 0 unless the
-- contract is active or past due: a trial or a paused contract is not recurring revenue.
create or replace function app_auth.contract_monthly_value(p_subscription uuid, p_day date)
returns numeric
language sql stable set search_path = '' as $fn$
  select case when s.status not in ('active', 'past_due') then 0.00 else
           pg_catalog.round(coalesce(s.price, case s.billing_cycle when 'yearly' then p.price_yearly else p.price_monthly end, 0)
                            / c.months, 2)
           + coalesce((select sum(pg_catalog.round(coalesce(i.unit_price, 0) * i.quantity / c.months, 2))
                         from accounts.subscription_items i
                        where i.subscription_id = s.id and i.recurring
                          and (i.starts_on is null or i.starts_on <= p_day)
                          and (i.ends_on is null or i.ends_on >= p_day)), 0)
         end
    from accounts.subscriptions s
    left join accounts.plans p on p.id = s.plan_id
    cross join lateral (select case s.billing_cycle when 'yearly' then 12 else 1 end as months) c
   where s.id = p_subscription
$fn$;

-- One contract as the reads show it. A trial with no end date (trial_open_ended) runs until somebody ends
-- it; trial_ended says its last day has passed. price is the agreed one (null: the plan's list price).
create or replace function app_auth.contract_record(p_contract accounts.subscriptions, p_day date, p_money boolean)
returns jsonb
language sql stable set search_path = '' as $fn$
  select pg_catalog.jsonb_build_object(
    'id', p_contract.id, 'plan_id', p_contract.plan_id,
    'plan_name', (select p.name from accounts.plans p where p.id = p_contract.plan_id),
    'status', p_contract.status, 'billing_cycle', p_contract.billing_cycle, 'currency', p_contract.currency,
    'price', case when p_money then p_contract.price end,
    'monthly_value', case when p_money then app_auth.contract_monthly_value(p_contract.id, p_day) end,
    'starts_on', p_contract.starts_on, 'renews_on', p_contract.renews_on, 'ends_on', p_contract.ends_on,
    'trial_ends_on', p_contract.trial_ends_on,
    'trial_open_ended', p_contract.status = 'trial' and p_contract.trial_ends_on is null,
    'trial_ended', coalesce(p_contract.status = 'trial' and p_contract.trial_ends_on < p_day, false),
    'auto_pause_on_end', p_contract.auto_pause_on_end, 'auto_paused_for', p_contract.auto_paused_for,
    'notes', app_auth.text_without_money(p_contract.notes, p_money), 'updated_at', p_contract.updated_at)
$fn$;

-- =================================================================================================
-- 2. Finance.
-- =================================================================================================
-- Invoiced and collected in the period; outstanding and overdue as they stand today, whatever the
-- period. One row per client and currency.
create or replace function public.admin_finance_invoice_totals(p_from date, p_to date)
returns table (org_id uuid, currency text, invoiced numeric, collected numeric, outstanding numeric,
               overdue numeric, invoices bigint)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('finance', 'r');
  perform app_auth.check_read_range(p_from, p_to, 400);
  return query select t.org_id, t.currency, t.invoiced, t.collected, t.outstanding, t.overdue, t.invoices
                 from accounts.invoice_totals(p_from, p_to) t;
end $fn$;

comment on function public.admin_finance_invoice_totals(date, date) is
  'A15: accounts.invoice_totals() for staff who read the finance area at aal2.';

create or replace function public.admin_finance_credit_summary(p_from date, p_to date)
returns table (org_id uuid, sold_credits numeric, sold_usd numeric, sold_egp numeric, used_credits numeric,
               cost_usd numeric, expired_credits numeric)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('finance', 'r');
  perform app_auth.check_read_range(p_from, p_to, 400);
  return query select t.org_id, t.sold_credits, t.sold_usd, t.sold_egp, t.used_credits, t.cost_usd, t.expired_credits
                 from accounts.credit_ledger_summary(p_from, p_to) t;
end $fn$;

comment on function public.admin_finance_credit_summary(date, date) is
  'A15: accounts.credit_ledger_summary() for staff who read the finance area at aal2.';

create or replace function public.admin_finance_direct_costs(p_from date, p_to date)
returns table (org_id uuid, ai_usd numeric, other_usd numeric)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('finance', 'r');
  perform app_auth.check_read_range(p_from, p_to, 400);
  return query select t.org_id, t.ai_usd, t.other_usd from accounts.client_direct_costs(p_from, p_to) t;
end $fn$;

comment on function public.admin_finance_direct_costs(date, date) is
  'A15: accounts.client_direct_costs() for staff who read the finance area at aal2.';

-- What was invoiced (before tax), by the month it was issued, its currency and the kind of line. No
-- drafts and no voided invoices.
create or replace function public.admin_finance_revenue_by_product(p_from date, p_to date)
returns table (month date, currency text, kind text, amount numeric)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('finance', 'r');
  perform app_auth.check_read_range(p_from, p_to, 400);
  return query
    select pg_catalog.date_trunc('month', i.issue_date::timestamp)::date, i.currency, l.kind, sum(l.amount)
      from accounts.invoices i
      join accounts.invoice_lines l on l.invoice_id = i.id
     where i.status not in ('void', 'draft') and i.issue_date between p_from and p_to
     group by 1, 2, 3
     order by 1, 2, 3;
end $fn$;

comment on function public.admin_finance_revenue_by_product(date, date) is
  'A15: invoiced lines by month, currency and kind, for staff who read the finance area at aal2.';

-- Costs are kept a month at a time: every entry of every month the range touches, whole. source auto is
-- a figure the daily run reads, manual one a person typed.
create or replace function public.admin_finance_costs(p_from date, p_to date)
returns table (id bigint, month date, category text, amount numeric, currency text, org_id uuid,
               product_key text, note text, source text, recurring boolean, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('finance', 'r');
  perform app_auth.check_read_range(p_from, p_to, 400);
  return query
    select c.id, c.month, c.category, c.amount, c.currency, c.org_id, c.product_key, c.note, c.source,
           c.recurring, c.updated_at
      from accounts.cost_entries c
     where c.month between pg_catalog.date_trunc('month', p_from::timestamp)::date and p_to
     order by c.month desc, c.category, c.id;
end $fn$;

comment on function public.admin_finance_costs(date, date) is
  'A15: the cost entries of the months a range touches, for staff who read the finance area at aal2.';

create or replace function public.admin_finance_fx_rates()
returns table (month date, usd_to_egp numeric, note text, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('finance', 'r');
  return query select r.month, r.usd_to_egp, r.note, r.updated_at from accounts.fx_rates r order by r.month desc;
end $fn$;

comment on function public.admin_finance_fx_rates() is
  'A15: how many Egyptian pounds a dollar buys, month by month as typed, for staff who read the finance area at aal2.';

-- Newest first, by issue date and number. paid leaves voided payments out; outstanding is never below 0.
create or replace function public.admin_invoices(
  p_status text default null, p_org_id uuid default null, p_from date default null, p_to date default null,
  p_limit integer default 50, p_offset integer default 0)
returns table (id uuid, number text, org_id uuid, org_name text, currency text, status text, issue_date date,
               due_date date, period_from date, period_to date, subtotal numeric, tax_rate numeric, tax numeric,
               total numeric, paid numeric, outstanding numeric, auto_drafted boolean, sent_at timestamptz,
               paid_at timestamptz, voided_at timestamptz, total_count bigint)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('finance', 'r');
  if p_status is not null and p_status not in ('draft', 'sent', 'paid', 'partly_paid', 'overdue', 'void') then
    raise exception 'status is not an invoice status' using errcode = '22023';
  end if;
  if p_from > p_to then
    raise exception 'from must not be after to' using errcode = '22023';
  end if;
  if p_limit is null or p_limit not between 1 and 200 then
    raise exception 'limit must be 1 to 200' using errcode = '22023';
  end if;
  if p_offset is null or p_offset not between 0 and 10000 then
    raise exception 'offset must be 0 to 10000' using errcode = '22023';
  end if;
  return query
    select i.id, i.number, i.org_id, o.name, i.currency, i.status, i.issue_date, i.due_date, i.period_from,
           i.period_to, i.subtotal, i.tax_rate, i.tax, i.total, y.paid, greatest(i.total - y.paid, 0),
           i.auto_drafted, i.sent_at, i.paid_at, i.voided_at, count(*) over ()
      from accounts.invoices i
      join accounts.organisations o on o.id = i.org_id
      cross join lateral (select coalesce(sum(p.amount), 0.00) as paid from accounts.payments p
                           where p.invoice_id = i.id and p.voided_at is null) y
     where (p_status is null or i.status = p_status)
       and (p_org_id is null or i.org_id = p_org_id)
       and (p_from is null or i.issue_date >= p_from)
       and (p_to is null or i.issue_date <= p_to)
     order by i.issue_date desc, i.number desc
     limit p_limit offset p_offset;
end $fn$;

comment on function public.admin_invoices(text, uuid, date, date, integer, integer) is
  'A15: a page of invoices with what is paid and still owed, for staff who read the finance area at aal2.';

create or replace function public.admin_invoice(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_answer jsonb;
begin
  perform 1 from app_auth.require_staff('finance', 'r');
  if p_id is null then
    raise exception 'id is required' using errcode = '22023';
  end if;
  select pg_catalog.jsonb_build_object(
           'id', i.id, 'number', i.number, 'currency', i.currency, 'status', i.status,
           'issue_date', i.issue_date, 'due_date', i.due_date, 'period_from', i.period_from, 'period_to', i.period_to,
           'subtotal', i.subtotal, 'tax_rate', i.tax_rate, 'tax', i.tax, 'total', i.total,
           'paid', y.paid, 'outstanding', greatest(i.total - y.paid, 0),
           'notes', i.notes, 'auto_drafted', i.auto_drafted, 'sent_at', i.sent_at, 'paid_at', i.paid_at,
           'voided_at', i.voided_at, 'void_reason', i.void_reason,
           'client', pg_catalog.jsonb_build_object('id', o.id, 'name', o.name, 'name_ar', o.name_ar,
                       'country', o.country, 'billing_email', o.billing_email),
           'lines', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                         'id', l.id, 'description', l.description, 'description_ar', l.description_ar, 'kind', l.kind,
                         'quantity', l.quantity, 'unit_price', l.unit_price, 'amount', l.amount, 'ref', l.ref)
                         order by l.sort, l.id), '[]'::jsonb)
                       from accounts.invoice_lines l where l.invoice_id = i.id),
           'payments', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                         'id', p.id, 'paid_on', p.paid_on, 'amount', p.amount, 'currency', p.currency,
                         'method', p.method, 'reference', p.reference, 'note', p.note,
                         'voided_at', p.voided_at, 'void_reason', p.void_reason, 'recorded_at', p.recorded_at)
                         order by p.paid_on, p.id), '[]'::jsonb)
                          from accounts.payments p where p.invoice_id = i.id))
    into v_answer
    from accounts.invoices i
    join accounts.organisations o on o.id = i.org_id
    cross join lateral (select coalesce(sum(p.amount), 0.00) as paid from accounts.payments p
                         where p.invoice_id = i.id and p.voided_at is null) y
   where i.id = p_id;
  if v_answer is null then
    raise exception 'no such invoice' using errcode = 'PT404';
  end if;
  return v_answer;
end $fn$;

comment on function public.admin_invoice(uuid) is
  'A15: one invoice with its lines and payments, for staff who read the finance area at aal2.';

-- =================================================================================================
-- 3. Clients.
-- =================================================================================================
-- Every client, by name, with its live contract, or the last one that finished; contract_record's words.
create or replace function public.admin_clients()
returns table (org_id uuid, name text, name_ar text, kind text, country text, currency text, billing_email text,
               status text, created_at timestamptz, brand_ids text[], subscription_id uuid, plan_id text,
               plan_name text, subscription_status text, billing_cycle text, contract_currency text,
               starts_on date, renews_on date, ends_on date, trial_ends_on date, trial_open_ended boolean,
               trial_ended boolean, price numeric, monthly_value numeric, money_withheld boolean)
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_money boolean;
  v_today date := (pg_catalog.now() at time zone 'Africa/Cairo')::date;
begin
  perform 1 from app_auth.require_staff('clients', 'r');
  v_money := app_auth.can_see_money();
  return query
    select o.id, o.name, o.name_ar, o.kind, o.country, o.currency, o.billing_email, o.status, o.created_at,
           coalesce((select pg_catalog.array_agg(b.brand_id order by b.brand_id)
                       from accounts.organisation_brands b where b.org_id = o.id), '{}'::text[]),
           s.id, s.plan_id, p.name, s.status, s.billing_cycle, s.currency, s.starts_on, s.renews_on, s.ends_on,
           s.trial_ends_on,
           coalesce(s.status = 'trial' and s.trial_ends_on is null, false),
           coalesce(s.status = 'trial' and s.trial_ends_on < v_today, false),
           case when v_money then s.price end,
           case when v_money then app_auth.contract_monthly_value(s.id, v_today) end,
           not v_money
      from accounts.organisations o
      left join lateral (select x.* from accounts.subscriptions x where x.org_id = o.id
                          order by x.status in ('ended', 'cancelled'), x.created_at desc, x.id limit 1) s on true
      left join accounts.plans p on p.id = s.plan_id
     order by o.name, o.id;
end $fn$;

comment on function public.admin_clients() is
  'A15: every client and where its contract stands, for staff who read the clients area at aal2. Amounts only for the money roles.';

-- One client: its details, brands, contract, past contracts (newest 50), bill lines, exceptions, top-ups,
-- the cars its Studio may use, its seats, what it may use (accounts.entitlements) and its token balance
-- (accounts.credits_balance), exactly as those two answer. On a trial the balance's monthly is the
-- trial's whole allowance, for the period period_from to period_to (a year on a yearly contract).
create or replace function public.admin_client(p_org_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_money  boolean;
  v_today  date := (pg_catalog.now() at time zone 'Africa/Cairo')::date;
  v_org    accounts.organisations;
  v_live   accounts.subscriptions;
begin
  perform 1 from app_auth.require_staff('clients', 'r');
  if p_org_id is null then
    raise exception 'org_id is required' using errcode = '22023';
  end if;
  v_money := app_auth.can_see_money();
  select * into v_org from accounts.organisations o where o.id = p_org_id;
  if not found then
    raise exception 'no such client' using errcode = 'PT404';
  end if;
  select * into v_live from accounts.subscriptions s
   where s.org_id = p_org_id and s.status not in ('ended', 'cancelled');

  return pg_catalog.jsonb_build_object(
    'today', v_today,
    'money_withheld', not v_money,
    'client', pg_catalog.jsonb_build_object(
      'id', v_org.id, 'name', v_org.name, 'name_ar', v_org.name_ar, 'kind', v_org.kind, 'country', v_org.country,
      'currency', v_org.currency, 'billing_email', v_org.billing_email, 'status', v_org.status,
      'notes', app_auth.text_without_money(v_org.notes, v_money), 'created_at', v_org.created_at),
    'brands', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                  'brand_id', b.brand_id, 'brand_uuid', b.brand_uuid, 'market', b.market) order by b.brand_id), '[]'::jsonb)
                 from accounts.organisation_brands b where b.org_id = p_org_id),
    'subscription', case when v_live.id is not null then app_auth.contract_record(v_live, v_today, v_money) end,
    'past_subscriptions', (select coalesce(pg_catalog.jsonb_agg(app_auth.contract_record(x, v_today, v_money)
                  order by x.created_at desc, x.id), '[]'::jsonb)
                from (select s.* from accounts.subscriptions s
                       where s.org_id = p_org_id and s.status in ('ended', 'cancelled')
                       order by s.created_at desc, s.id limit 50) x),
    'items', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                  'id', i.id, 'kind', i.kind, 'ref', i.ref, 'label', app_auth.text_without_money(i.label, v_money),
                  'quantity', i.quantity, 'unit_price', case when v_money then i.unit_price end,
                  'recurring', i.recurring, 'starts_on', i.starts_on, 'ends_on', i.ends_on)
                  order by i.kind, i.id), '[]'::jsonb)
                from accounts.subscription_items i where i.subscription_id = v_live.id),
    'overrides', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                  'feature_key', v.feature_key, 'value', v.value, 'reason', app_auth.text_without_money(v.reason, v_money),
                  'expires_on', v.expires_on, 'created_at', v.created_at) order by v.feature_key), '[]'::jsonb)
                    from accounts.overrides v where v.org_id = p_org_id),
    'packs', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                  'id', k.id, 'credits', case when v_money then k.credits end,
                  'price', case when v_money then k.price end, 'currency', k.currency,
                  'bought_on', k.bought_on, 'expires_on', k.expires_on,
                  'note', app_auth.text_without_money(k.note, v_money)) order by k.expires_on desc, k.id desc), '[]'::jsonb)
                from accounts.credit_packs k where k.org_id = p_org_id),
    'access', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                  'brand_id', a.brand_id, 'model_id', a.model_id) order by a.brand_id, a.model_id), '[]'::jsonb)
                 from accounts.configurator_access a where a.org_id = p_org_id),
    'seats', accounts.seats(p_org_id),
    'entitlements', case when v_money then accounts.entitlements(p_org_id)
                         else accounts.entitlements(p_org_id) - 'price' end,
    'credits', accounts.credits_balance(p_org_id));
end $fn$;

comment on function public.admin_client(uuid) is
  'A15: one client''s commercial record, for staff who read the clients area at aal2. Amounts only for the money roles.';

-- =================================================================================================
-- 4. Plans and the price book.
-- =================================================================================================
-- The plans with what each includes (features: key to value; null means no limit) and how many
-- unfinished contracts are on it, and the feature list with its products. The names are the owner's own.
create or replace function public.admin_plans()
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_money boolean;
begin
  perform 1 from app_auth.require_staff('plans', 'r');
  v_money := app_auth.can_see_money();
  return pg_catalog.jsonb_build_object(
    'money_withheld', not v_money,
    'plans', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                 'id', p.id, 'name', p.name, 'description', app_auth.text_without_money(p.description, v_money),
                 'price_monthly', case when v_money then p.price_monthly end,
                 'price_yearly', case when v_money then p.price_yearly end,
                 'currency', case when v_money then p.currency end,
                 'active', p.active, 'sort', p.sort, 'updated_at', p.updated_at,
                 'contracts', (select count(*) from accounts.subscriptions s
                                where s.plan_id = p.id and s.status not in ('ended', 'cancelled')),
                 'features', (select coalesce(pg_catalog.jsonb_object_agg(f.feature_key, f.value), '{}'::jsonb)
                                from accounts.plan_features f where f.plan_id = p.id))
                 order by p.sort, p.id), '[]'::jsonb) from accounts.plans p),
    'products', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key', d.key, 'name', d.name)
                 order by d.sort, d.key), '[]'::jsonb) from accounts.products d),
    'features', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                 'key', f.key, 'product_key', f.product_key, 'label', f.label, 'label_ar', f.label_ar,
                 'kind', f.kind, 'choices', f.choices, 'help', f.help) order by f.sort, f.key), '[]'::jsonb)
                   from accounts.features f));
end $fn$;

comment on function public.admin_plans() is
  'A15: the plans, the features and what each plan includes, for staff who read the plans area at aal2. Prices only for the money roles.';

-- value is null, and value_withheld true, for a row that is not a plain figure or the top-up sizes (our
-- own details and the bank details), unless the caller may change finance.
create or replace function public.admin_price_book()
returns table (key text, value jsonb, value_withheld boolean, label text, sort integer, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_all boolean;
begin
  perform 1 from app_auth.require_staff('prices', 'r');
  v_all := app_auth.can_write('finance');
  return query
    select b.key, case when x.open then b.value end, not x.open, b.label, b.sort, b.updated_at
      from accounts.price_book b
      cross join lateral (select v_all or pg_catalog.jsonb_typeof(b.value) = 'number' or b.key = 'topup_packs' as open) x
     order by b.sort, b.key;
end $fn$;

comment on function public.admin_price_book() is
  'A15: the price book, for staff who read the prices area at aal2. Bank and company details only for a role that may change finance.';

-- =================================================================================================
-- 5. Owners and EXECUTE, by name. The reads: authenticated only. The helpers: their owner only.
-- =================================================================================================
alter function app_auth.text_without_money(text, boolean)                      owner to postgres;
alter function app_auth.contract_monthly_value(uuid, date)                     owner to postgres;
alter function app_auth.contract_record(accounts.subscriptions, date, boolean) owner to postgres;
alter function public.admin_finance_invoice_totals(date, date)                 owner to postgres;
alter function public.admin_finance_credit_summary(date, date)                 owner to postgres;
alter function public.admin_finance_direct_costs(date, date)                   owner to postgres;
alter function public.admin_finance_revenue_by_product(date, date)             owner to postgres;
alter function public.admin_finance_costs(date, date)                          owner to postgres;
alter function public.admin_finance_fx_rates()                                 owner to postgres;
alter function public.admin_invoices(text, uuid, date, date, integer, integer) owner to postgres;
alter function public.admin_invoice(uuid)                                      owner to postgres;
alter function public.admin_clients()                                          owner to postgres;
alter function public.admin_client(uuid)                                       owner to postgres;
alter function public.admin_plans()                                            owner to postgres;
alter function public.admin_price_book()                                       owner to postgres;

revoke execute on function app_auth.text_without_money(text, boolean)                      from public, anon, authenticated, service_role;
revoke execute on function app_auth.contract_monthly_value(uuid, date)                     from public, anon, authenticated, service_role;
revoke execute on function app_auth.contract_record(accounts.subscriptions, date, boolean) from public, anon, authenticated, service_role;

revoke execute on function public.admin_finance_invoice_totals(date, date)                 from public, anon, service_role;
revoke execute on function public.admin_finance_credit_summary(date, date)                 from public, anon, service_role;
revoke execute on function public.admin_finance_direct_costs(date, date)                   from public, anon, service_role;
revoke execute on function public.admin_finance_revenue_by_product(date, date)             from public, anon, service_role;
revoke execute on function public.admin_finance_costs(date, date)                          from public, anon, service_role;
revoke execute on function public.admin_finance_fx_rates()                                 from public, anon, service_role;
revoke execute on function public.admin_invoices(text, uuid, date, date, integer, integer) from public, anon, service_role;
revoke execute on function public.admin_invoice(uuid)                                      from public, anon, service_role;
revoke execute on function public.admin_clients()                                          from public, anon, service_role;
revoke execute on function public.admin_client(uuid)                                       from public, anon, service_role;
revoke execute on function public.admin_plans()                                            from public, anon, service_role;
revoke execute on function public.admin_price_book()                                       from public, anon, service_role;
grant  execute on function public.admin_finance_invoice_totals(date, date)                 to authenticated;
grant  execute on function public.admin_finance_credit_summary(date, date)                 to authenticated;
grant  execute on function public.admin_finance_direct_costs(date, date)                   to authenticated;
grant  execute on function public.admin_finance_revenue_by_product(date, date)             to authenticated;
grant  execute on function public.admin_finance_costs(date, date)                          to authenticated;
grant  execute on function public.admin_finance_fx_rates()                                 to authenticated;
grant  execute on function public.admin_invoices(text, uuid, date, date, integer, integer) to authenticated;
grant  execute on function public.admin_invoice(uuid)                                      to authenticated;
grant  execute on function public.admin_clients()                                          to authenticated;
grant  execute on function public.admin_client(uuid)                                       to authenticated;
grant  execute on function public.admin_plans()                                            to authenticated;
grant  execute on function public.admin_price_book()                                       to authenticated;

-- =================================================================================================
-- 6. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad    text := '';
  v_bypass boolean;
  t        record;
  f        record;
begin
  -- 6a. postgres reads every table past row-level security, so no row is silently missing.
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  for t in
    select c.oid, c.oid::pg_catalog.regclass::text as rel, c.relowner, c.relrowsecurity, c.relforcerowsecurity
      from pg_catalog.unnest(array['organisations', 'organisation_brands', 'subscriptions', 'subscription_items',
             'overrides', 'credit_packs', 'plans', 'plan_features', 'features', 'products', 'price_book', 'invoices',
             'invoice_lines', 'payments', 'cost_entries', 'fx_rates', 'usage_ledger', 'members', 'configurator_access']) n
      join pg_catalog.pg_class c on c.oid = ('accounts.' || n)::pg_catalog.regclass
  loop
    if not pg_catalog.has_table_privilege('postgres', t.oid, 'SELECT') then
      v_bad := v_bad || 'postgres can''t read ' || t.rel || '; ';
    end if;
    if t.relrowsecurity and not v_bypass
       and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.rel || ' would hide rows from postgres; ';
    end if;
  end loop;
  -- 6b. It can run the six functions the reads call.
  for f in
    select s as sig from pg_catalog.unnest(array['accounts.invoice_totals(date,date)', 'accounts.credit_ledger_summary(date,date)',
      'accounts.client_direct_costs(date,date)', 'accounts.entitlements(uuid)', 'accounts.credits_balance(uuid)',
      'accounts.seats(uuid)']) s
  loop
    if not pg_catalog.has_function_privilege('postgres', f.sig::pg_catalog.regprocedure, 'EXECUTE') then
      v_bad := v_bad || 'postgres can''t run ' || f.sig || '; ';
    end if;
  end loop;
  -- 6c. Who may run the new functions, whose they are, their search_path, and that the reads only read.
  for f in
    select v.sig, v.want_auth, p.oid, pg_catalog.pg_get_userbyid(p.proowner) as owner, p.provolatile,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from (values
        ('app_auth.text_without_money(text,boolean)', false),
        ('app_auth.contract_monthly_value(uuid,date)', false),
        ('app_auth.contract_record(accounts.subscriptions,date,boolean)', false),
        ('public.admin_finance_invoice_totals(date,date)', true),
        ('public.admin_finance_credit_summary(date,date)', true),
        ('public.admin_finance_direct_costs(date,date)', true),
        ('public.admin_finance_revenue_by_product(date,date)', true),
        ('public.admin_finance_costs(date,date)', true),
        ('public.admin_finance_fx_rates()', true),
        ('public.admin_invoices(text,uuid,date,date,integer,integer)', true),
        ('public.admin_invoice(uuid)', true),
        ('public.admin_clients()', true),
        ('public.admin_client(uuid)', true),
        ('public.admin_plans()', true),
        ('public.admin_price_book()', true)
      ) v(sig, want_auth)
      join pg_catalog.pg_proc p on p.oid = v.sig::pg_catalog.regprocedure
  loop
    if pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE') then
      v_bad := v_bad || 'anon or service_role can execute ' || f.sig || '; ';
    end if;
    if pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') is distinct from f.want_auth then
      v_bad := v_bad || 'authenticated EXECUTE on ' || f.sig || ' is not ' || f.want_auth || '; ';
    end if;
    if f.owner <> 'postgres' or f.config <> 'search_path=""' or f.provolatile = 'v' then
      v_bad := v_bad || f.sig || ' is owned by ' || f.owner || ', ' || f.provolatile || ', with ' || f.config || '; ';
    end if;
  end loop;
  -- 6d. DB-1's assert still holds.
  select v_bad || coalesce(string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; '), '')
    into v_bad from app_auth.adopted_exposure();
  if v_bad <> '' then
    raise exception 'A15: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 7. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('a15.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('a15.lock_timeout'), false);
