-- 0045_commercial_reads.test.sql
-- Migration 20261230100000_commercial_reads.sql (A15 part 1: the twelve commercial reads). Runs with
-- either default privileges, like 0034: it reads as a Data API role only through the twelve.
-- Proves:
--   1. each refuses with 42501: aal1, no aal, a switched-off profile, no profile, a brand user, a
--      non-user token, no sub, empty claims, anon and the service role; and each of the ten roles is
--      allowed or refused as the owner's table says (typed here, and compared with A2's table);
--   2. finance: the three wrappers give exactly their function's rows; invoices, one invoice, revenue by
--      product, costs and rates against figures worked out by hand (two currencies, never mixed, a voided
--      payment, a voided invoice, a draft);
--   3. clients: the contract, monthly value, and a trial with no end date on a yearly cycle, whose tokens
--      are one fixed total; past, ended-trial and no-contract clients;
--   4. amounts: whole for owner, finance and advisor; for every other reader null, everywhere, free text
--      included, and money_withheld says so; the bank and tax details only for owner and finance;
--   5. the refused arguments (22023, PT404), after the access check, with no name or amount in a message;
--   6. nothing is written by any of them; owners, SECURITY DEFINER, STABLE, search_path, EXECUTE; no
--      table grant; another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;

create function test_helpers.state(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return '';
exception when others then
  return sqlstate;
end $$;

-- ===== fixtures =====
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000045a0'), ('00000000-0000-0000-0000-0000000045a1'), ('00000000-0000-0000-0000-0000000045c0'), ('00000000-0000-0000-0000-0000000045b0'), ('00000000-0000-0000-0000-0000000045b1'), ('00000000-0000-0000-0000-0000000045b2'), ('00000000-0000-0000-0000-0000000045b3'), ('00000000-0000-0000-0000-0000000045b4'), ('00000000-0000-0000-0000-0000000045b5'), ('00000000-0000-0000-0000-0000000045b6'), ('00000000-0000-0000-0000-0000000045b7'), ('00000000-0000-0000-0000-0000000045b8'), ('00000000-0000-0000-0000-0000000045b9');
insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-0000000045f1', 'brand-45', 'Brand 45', 'draft');
insert into public.models (id, brand_id, slug, name_en, name_ar) values
  ('00000000-0000-0000-0000-0000000045f2', '00000000-0000-0000-0000-0000000045f1', 'model-45', 'Model 45', 'Model 45');
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000045a1', '00000000-0000-0000-0000-0000000045f1', 'brand_admin', null, true, 'Brand Person 45'),
  ('00000000-0000-0000-0000-0000000045c0', null, null, 'superadmin', false, 'Off Person 45'),
  ('00000000-0000-0000-0000-0000000045b0', null, null, 'superadmin', true, 'Staff superadmin 45'),
  ('00000000-0000-0000-0000-0000000045b1', null, null, 'ops', true, 'Staff ops 45'),
  ('00000000-0000-0000-0000-0000000045b2', null, null, 'sales', true, 'Staff sales 45'),
  ('00000000-0000-0000-0000-0000000045b3', null, null, 'finance', true, 'Staff finance 45'),
  ('00000000-0000-0000-0000-0000000045b4', null, null, 'artist', true, 'Staff artist 45'),
  ('00000000-0000-0000-0000-0000000045b5', null, null, 'tech', true, 'Staff tech 45'),
  ('00000000-0000-0000-0000-0000000045b6', null, null, 'advisor', true, 'Staff advisor 45'),
  ('00000000-0000-0000-0000-0000000045b7', null, null, 'marketing', true, 'Staff marketing 45'),
  ('00000000-0000-0000-0000-0000000045b8', null, null, 'hr', true, 'Staff hr 45'),
  ('00000000-0000-0000-0000-0000000045b9', null, null, 'read_only', true, 'Staff read_only 45');

create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into test_helpers.personas values
  ('no profile', '{"sub":"00000000-0000-0000-0000-0000000045a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin', '{"sub":"00000000-0000-0000-0000-0000000045c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin', '{"sub":"00000000-0000-0000-0000-0000000045b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal', '{"sub":"00000000-0000-0000-0000-0000000045b0","role":"authenticated"}', null),
  ('superadmin, anon role', '{"sub":"00000000-0000-0000-0000-0000000045b0","role":"anon","aal":"aal2"}', null),
  ('aal2, no sub', '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims', '{}', null),
  ('brand user', '{"sub":"00000000-0000-0000-0000-0000000045a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin', '{"sub":"00000000-0000-0000-0000-0000000045b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops', '{"sub":"00000000-0000-0000-0000-0000000045b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales', '{"sub":"00000000-0000-0000-0000-0000000045b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance', '{"sub":"00000000-0000-0000-0000-0000000045b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist', '{"sub":"00000000-0000-0000-0000-0000000045b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech', '{"sub":"00000000-0000-0000-0000-0000000045b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor', '{"sub":"00000000-0000-0000-0000-0000000045b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing', '{"sub":"00000000-0000-0000-0000-0000000045b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr', '{"sub":"00000000-0000-0000-0000-0000000045b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only', '{"sub":"00000000-0000-0000-0000-0000000045b9","role":"authenticated","aal":"aal2"}', 'read_only');

create function test_helpers.be(p_who text) returns void language plpgsql as $$
begin
  if p_who in ('anon', 'service_role') then
    perform set_config('request.jwt.claims', format('{"role":"%s"}', p_who), true);
    execute format('set local role %I', p_who);
  else
    perform set_config('request.jwt.claims', (select claims from test_helpers.personas where who = p_who), true);
    execute 'set local role authenticated';
  end if;
end $$;
create function test_helpers.back() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;
grant select on test_helpers.personas to anon, authenticated, service_role;
grant execute on all functions in schema test_helpers to anon, authenticated, service_role;

-- ===== commercial fixtures =====
-- 777 is in every amount and every text about money that a role without money must not get.
insert into accounts.products (key, name, sort) values ('studio', 'AI Studio', 1) on conflict (key) do nothing;
insert into accounts.features (key, product_key, label, kind, sort) values
  ('studio.enabled', 'studio', 'AI Studio', 'flag', 1), ('studio.credits_monthly', 'studio', 'Credits a month', 'number', 2),
  ('studio.seats', 'studio', 'Seats', 'number', 3) on conflict (key) do nothing;
insert into accounts.plans (id, name, description, price_monthly, price_yearly, currency, sort) values
  ('starter', 'Starter', 'From 777 dollars', 577.70, 5777.00, 'USD', 10), ('growth', 'Growth', 'For more than one car', 1777.10, 17771.00, 'USD', 20);
insert into accounts.plan_features (plan_id, feature_key, value) values
  ('starter', 'studio.enabled', 'false'), ('starter', 'studio.seats', '2'),
  ('growth', 'studio.enabled', 'true'), ('growth', 'studio.credits_monthly', '5000'), ('growth', 'studio.seats', null);
insert into accounts.price_book (key, value, label, sort) values
  ('extra_seat', '40.5', 'Extra seat', 90), ('invoice_from', '{"tax_id":"TAX-45"}', 'Our own details', 240),
  ('invoice_bank_usd', '{"iban":"IBAN-45"}', 'Dollar bank details', 250);
insert into accounts.organisations (id, name, kind, currency, billing_email, status, notes) values
  ('45000000-0000-0000-0000-00000000000a', 'A Yearly', 'client', 'USD', 'billing-45@client.test', 'active', 'Asked for a discount of 777'),
  ('45000000-0000-0000-0000-00000000000b', 'B Open trial', 'client', 'USD', null, 'trial', 'Met in 2026'),
  ('45000000-0000-0000-0000-00000000000c', 'C Left', 'client', 'USD', null, 'ended', null),
  ('45000000-0000-0000-0000-00000000000d', 'D Late', 'client', 'EGP', null, 'active', null),
  ('45000000-0000-0000-0000-00000000000e', 'E Trial over', 'client', 'USD', null, 'trial', null),
  ('45000000-0000-0000-0000-00000000000f', 'F Nothing yet', 'client', 'USD', null, 'active', null),
  ('45000000-0000-0000-0000-000000000010', 'G House', 'internal', 'USD', null, 'active', null),
  ('45000000-0000-0000-0000-000000000011', 'H Dated trial', 'client', 'USD', null, 'trial', null);
insert into accounts.organisation_brands (org_id, brand_id, market) values
  ('45000000-0000-0000-0000-00000000000a', 'brand-45-b', 'eg'), ('45000000-0000-0000-0000-00000000000a', 'brand-45-a', null);
-- Days are counted from today in Cairo.
create table test_helpers.d as select (now() at time zone 'Africa/Cairo')::date as t;
insert into accounts.subscriptions (id, org_id, plan_id, status, billing_cycle, currency, price, starts_on, renews_on, ends_on, trial_ends_on, notes, created_at, updated_by)
select ('45000000-0000-0000-0001-0000000000' || x.id)::uuid, ('45000000-0000-0000-0000-0000000000' || x.org)::uuid, x.plan, x.status, x.cycle, x.cur, x.price,
       d.t + x.starts, d.t + x.renews, d.t + x.ends, d.t + x.trial, x.notes, now() + x.starts * interval '1 day', 'Person Fortyfive'
  from test_helpers.d, (values
    ('0a', '0a', 'growth',  'active',    'yearly',  'USD', 10777.00, -100, 265,       null, null::int, 'Price agreed: 777'),
    ('a1', '0a', 'starter', 'ended',     'monthly', 'USD', 377.70,   -300, null,      -101, null,      null),
    ('0b', '0b', 'growth',  'trial',     'yearly',  'USD', null,     -40,  null,      null, null,      'Billed yearly on purpose'),
    ('0c', '0c', 'starter', 'cancelled', 'monthly', 'USD', null,     -200, null,      -20,  null,      null),
    ('0d', '0d', 'starter', 'past_due',  'monthly', 'EGP', null,     -90,  null,      null, null,      null),
    ('0e', '0e', 'growth',  'trial',     'monthly', 'USD', null,     -10,  null,      null, -1,        null),
    ('11', '11', 'growth',  'trial',     'monthly', 'USD', null,     -3,   null,      null, 0,         null)
  ) x(id, org, plan, status, cycle, cur, price, starts, renews, ends, trial, notes);
insert into accounts.subscription_items (subscription_id, kind, ref, label, quantity, unit_price, recurring, starts_on, ends_on, created_by)
select '45000000-0000-0000-0001-00000000000a', x.kind, x.ref, x.label, x.q, x.price, x.rec, d.t + x.s, d.t + x.e, 'Person Fortyfive'
  from test_helpers.d, (values
    ('configurator', 'brand-45-a/one', 'Car one', 2, 277.70, true, -100, null::int), ('addon', 'extra_seat', 'Extra seat, cost 777', 1, 77.77, true, null, 0),
    ('addon', 'old', 'Finished', 1, 1777.00, true, null, -1), ('addon', 'later', 'Not yet', 1, 1777.00, true, 1, null),
    ('production', 'film', 'One film', 1, 7770.00, false, null, null)) x(kind, ref, label, q, price, rec, s, e);
insert into accounts.overrides (org_id, feature_key, value, reason, created_by) values
  ('45000000-0000-0000-0000-00000000000b', 'studio.credits_monthly', '3000', 'One fixed total for the trial', 'Person Fortyfive'),
  ('45000000-0000-0000-0000-00000000000a', 'studio.seats', '9', 'Paid 777 for it', 'Person Fortyfive');
insert into accounts.credit_packs (id, org_id, credits, price, currency, bought_on, expires_on, note, created_by) overriding system value
select x.id, ('45000000-0000-0000-0000-0000000000' || x.org)::uuid, x.credits, x.price, x.cur, d.t - 5, d.t + x.e, x.note, 'Person Fortyfive'
  from test_helpers.d, (values (4501, '0a', 8123, 777.77, 'USD', 170, 'Pack for 777'), (4502, '0a', 100, 7770.00, 'EGP', -1, null),
                               (4503, '0b', 600, 77.70, 'USD', 170, null)) x(id, org, credits, price, cur, e, note);
insert into accounts.usage_ledger (at, org_id, product_key, feature_key, actor, credits, pack_id, provider_cost_usd) values
  (now() - interval '2 days', '45000000-0000-0000-0000-00000000000a', 'studio', 'studio.enabled', 'Person Fortyfive', -40.5, null, 1.234567),
  (now() - interval '2 days', '45000000-0000-0000-0000-00000000000a', 'studio', 'studio.enabled', 'Person Fortyfive', -123, 4501, 2.5),
  (now() - interval '35 days', '45000000-0000-0000-0000-00000000000b', 'studio', 'studio.enabled', 'Person Fortyfive', -250, null, 3);
insert into accounts.configurator_access (org_id, brand_id, model_id) values ('45000000-0000-0000-0000-00000000000a', 'brand-45-a', 'one');
-- Lines go on while an invoice is a draft; its status follows. Numbers are of a year nobody uses.
insert into accounts.invoices (id, number, org_id, currency, issue_date, due_date, subtotal, tax_rate, tax, total, created_by)
select ('45000000-0000-0000-0002-00000000000' || x.n)::uuid, 'NM-2045-000' || x.n, ('45000000-0000-0000-0000-0000000000' || x.org)::uuid, x.cur,
       d.t + x.i, d.t + x.i + 14, x.sub, x.rate, x.tax, x.total, 'Person Fortyfive'
  from test_helpers.d, (values (1, '0a', 'USD', -20, 1000.10, 0.14, 140.01, 1140.11), (2, '0a', 'EGP', -10, 5000.00, 0, 0, 5000.00),
    (3, '0a', 'USD', -10, 900.00, 0, 0, 900.00), (4, '0d', 'EGP', -9, 300.33, 0, 0, 300.33), (5, '0d', 'EGP', -8, 50.00, 0, 0, 50.00)
  ) x(n, org, cur, i, sub, rate, tax, total);
insert into accounts.invoice_lines (invoice_id, sort, description, kind, quantity, unit_price, amount, ref)
select ('45000000-0000-0000-0002-00000000000' || x.n)::uuid, x.sort, x.words, x.kind, x.q, x.price, x.q * x.price, x.ref
  from (values (1, 2, 'Extra', 'addon', 1, 100.10, null), (1, 1, 'Growth plan', 'plan', 1, 900.00, 'plan:growth'), (2, 1, 'Film', 'production', 2, 2500.00, null),
               (3, 1, 'Mistake', 'other', 1, 900.00, null), (4, 1, 'Starter plan', 'plan', 1, 300.33, null), (5, 1, 'Draft', 'plan', 1, 50.00, null)) x(n, sort, words, kind, q, price, ref);
update accounts.invoices i set status = x.status, void_reason = x.why
  from (values (1, 'overdue', null), (2, 'partly_paid', null), (3, 'void', 'Wrong client'), (4, 'paid', null)) x(n, status, why) where i.number = 'NM-2045-000' || x.n;
insert into accounts.payments (id, invoice_id, paid_on, amount, currency, voided_at, void_reason, recorded_by) overriding system value
select x.id, ('45000000-0000-0000-0002-00000000000' || x.n)::uuid, d.t + x.p, x.amount, 'EGP', case when x.why is not null then now() end, x.why, 'Person Fortyfive'
  from test_helpers.d, (values (4501, 2, -3, 1999.99, null), (4502, 2, -4, 3000.00, 'Bounced'), (4503, 4, -2, 300.33, null)) x(id, n, p, amount, why);
insert into accounts.cost_entries (month, category, amount, currency, org_id, source, updated_by)
select (date_trunc('month', d.t) - x.back * interval '1 month')::date, x.cat, x.amount, x.cur, x.org::uuid, x.src, 'Person Fortyfive'
  from test_helpers.d, (values (0, 'aws', 812.40, 'USD', null, 'auto'), (0, 'salaries', 9000.00, 'EGP', null, 'manual'),
    (0, 'production', 45.05, 'USD', '45000000-0000-0000-0000-00000000000a', 'manual'), (6, 'other', 10.00, 'USD', null, 'manual')) x(back, cat, amount, cur, org, src);
insert into accounts.fx_rates (month, usd_to_egp, updated_by)
select (date_trunc('month', d.t) - g * interval '1 month')::date, 50.123456 - g, 'Person Fortyfive' from test_helpers.d, generate_series(0, 1) g;
-- ===== end of the commercial fixtures =====

-- What a call gives, as text, for the signed-in persona, its times left out (their digits can be anything).
create function test_helpers.said(call text) returns text language plpgsql as $$
declare t text;
begin
  execute format('select string_agg(to_jsonb(x)::text, chr(10)) from (%s) x', call) into t;
  return coalesce(regexp_replace(t, '[0-9]{4}-[0-9]{2}-[0-9]{2}T[^"]*', 'a time', 'g'), '');
end $$;
create table test_helpers.calls (area text, name text, call text, allowed text[]);
insert into test_helpers.calls
select v.area, v.name, v.call, case when v.area in ('clients', 'plans') then array['superadmin', 'ops', 'sales', 'finance', 'advisor', 'marketing', 'read_only']
                                    else array['superadmin', 'finance', 'advisor'] end
  from (values
    ('finance', 'admin_finance_invoice_totals',     'select * from public.admin_finance_invoice_totals(current_date - 60, current_date + 1)'),
    ('finance', 'admin_finance_credit_summary',     'select * from public.admin_finance_credit_summary(current_date - 60, current_date + 1)'),
    ('finance', 'admin_finance_direct_costs',       'select * from public.admin_finance_direct_costs(current_date - 60, current_date + 1)'),
    ('finance', 'admin_finance_revenue_by_product', 'select * from public.admin_finance_revenue_by_product(current_date - 60, current_date + 1)'),
    ('finance', 'admin_finance_costs',              'select * from public.admin_finance_costs(current_date - 60, current_date + 1)'),
    ('finance', 'admin_finance_fx_rates',           'select * from public.admin_finance_fx_rates()'),
    ('finance', 'admin_invoices',                   'select * from public.admin_invoices()'),
    ('finance', 'admin_invoice',                    $q$select public.admin_invoice('45000000-0000-0000-0002-000000000001')$q$),
    ('clients', 'admin_clients',                    'select * from public.admin_clients()'),
    ('clients', 'admin_client',                     $q$select public.admin_client('45000000-0000-0000-0000-00000000000a')$q$),
    ('plans',   'admin_plans',                      'select public.admin_plans()'),
    ('prices',  'admin_price_book',                 'select * from public.admin_price_book()')) v(area, name, call);

-- Every row of accounts and the change log's length, before any call: section 6 compares.
create function test_helpers.accounts_rows() returns text language plpgsql as $$
declare t record; h text; everything text := '';
begin
  for t in select c.oid::regclass::text as rel from pg_class c where c.relnamespace = 'accounts'::regnamespace and c.relkind = 'r' order by 1 loop
    execute format('select md5(string_agg(x::text, chr(10) order by x::text)) from %s x', t.rel) into h;
    everything := everything || t.rel || '=' || coalesce(h, 'empty') || chr(10);
  end loop;
  return everything || (select count(*) from ops.audit_log);
end $$;
create table test_helpers.before_ as select test_helpers.accounts_rows() as v;
grant execute on function test_helpers.said(text) to anon, authenticated, service_role;

-- ---- 1. who may call ----
do $$
declare c record; p record; st text; want boolean; n int := 0;
begin
  for c in select * from test_helpers.calls loop
    for p in select who, role from test_helpers.personas union all values ('anon', null), ('service_role', null) loop
      want := coalesce(p.role = any (c.allowed), false);
      if p.role is not null and want is distinct from (select x.access in ('r', 'rw') from app_auth.role_area_access x
                                                        where x.role::text = p.role and x.area = c.area) then
        raise exception 'FAIL: the owner''s table for % and % is not the one this test types', p.role, c.area;
      end if;
      perform test_helpers.be(p.who);
      st := test_helpers.state(c.call);
      perform test_helpers.back();
      if want and st <> '' then raise exception 'FAIL: % refused % (state %)', c.name, p.who, st; end if;
      if not want and st <> '42501' then
        raise exception 'CRITICAL: % let % read (state %)', c.name, p.who, coalesce(nullif(st, ''), 'ok');
      end if;
      n := n + 1;
    end loop;
  end loop;
  if n <> 12 * 20 then raise exception 'FAIL: % calls tried, not 240', n; end if;
  raise notice 'PASS: % callers allowed or refused as the owner''s table says', n;
end $$;

-- ---- 2. finance ----
do $$
declare w record; got text; want text; j jsonb; t date := (select d.t from test_helpers.d); a uuid := '45000000-0000-0000-0000-00000000000a';
begin
  -- The wrappers: their function's rows, no more and no less.
  for w in select * from (values ('admin_finance_invoice_totals', 'invoice_totals'), ('admin_finance_credit_summary', 'credit_ledger_summary'),
                                 ('admin_finance_direct_costs', 'client_direct_costs')) x(mine, theirs) loop
    execute format('select string_agg(x::text, chr(10) order by x::text) from accounts.%I($1, $2) x', w.theirs) into want using t - 30, t;
    perform test_helpers.be('finance');
    execute format('select string_agg(x::text, chr(10) order by x::text) from public.%I($1, $2) x', w.mine) into got using t - 30, t;
    perform test_helpers.back();
    if want is null or got is distinct from want then raise exception 'FAIL: % is not the answer of %: % / %', w.mine, w.theirs, got, want; end if;
  end loop;

  perform test_helpers.be('advisor');
  -- By hand. USD: one overdue invoice of 1140.11. EGP: 5000 invoiced, 1999.99 paid (the voided 3000 is not).
  select string_agg(concat_ws(' ', currency, invoiced, collected, outstanding, overdue, invoices), ', ' order by currency) into got
    from public.admin_finance_invoice_totals(t - 30, t) where org_id = a;
  if got <> 'EGP 5000.00 1999.99 3000.01 0 1, USD 1140.11 0 1140.11 1140.11 1' then raise exception 'FAIL: invoice totals %', got; end if;
  select concat_ws(' ', sold_credits, sold_usd, sold_egp, used_credits, cost_usd, expired_credits) into got
    from public.admin_finance_credit_summary(t - 30, t) where org_id = a;
  if got <> '8223.0000 777.77 7770.00 163.5000 3.734567 100.0000' then raise exception 'FAIL: credit summary %', got; end if;

  select string_agg(concat_ws(' ', number, status, total, paid, outstanding, total_count), ', ') into got from public.admin_invoices();
  if got <> 'NM-2045-0005 draft 50.00 0.00 50.00 5, NM-2045-0004 paid 300.33 300.33 0.00 5, NM-2045-0003 void 900.00 0.00 900.00 5, '
         || 'NM-2045-0002 partly_paid 5000.00 1999.99 3000.01 5, NM-2045-0001 overdue 1140.11 0.00 1140.11 5' then raise exception 'FAIL: invoices %', got; end if;
  select string_agg(number, ',') into got from public.admin_invoices(p_org_id => a, p_from => t - 10, p_to => t, p_limit => 1, p_offset => 1);
  if got <> 'NM-2045-0002' then raise exception 'FAIL: the filters or the paging: %', got; end if;
  select string_agg(number, ',') into got from public.admin_invoices(p_status => 'paid');
  if got <> 'NM-2045-0004' then raise exception 'FAIL: the status filter: %', got; end if;

  j := public.admin_invoice('45000000-0000-0000-0002-000000000002');
  if j ->> 'paid' <> '1999.99' or j ->> 'outstanding' <> '3000.01' or j ->> 'currency' <> 'EGP' or j #>> '{client,name}' <> 'A Yearly'
     or jsonb_array_length(j -> 'payments') <> 2 or j #>> '{payments,0,void_reason}' <> 'Bounced' or j #>> '{lines,0,amount}' <> '5000.00' then
    raise exception 'FAIL: one invoice %', j; end if;
  j := public.admin_invoice('45000000-0000-0000-0002-000000000001');
  if j #>> '{lines,0,ref}' <> 'plan:growth' or j ->> 'tax_rate' <> '0.1400' or j ->> 'tax' <> '140.01' then raise exception 'FAIL: the lines or the tax %', j; end if;

  -- Issued invoices only: no draft (50) and no voided one (900).
  select string_agg(x, ', ' order by x) into got from (select concat_ws(' ', currency, kind, sum(amount)) x
    from public.admin_finance_revenue_by_product(t - 30, t) group by currency, kind) s;
  if got <> 'EGP plan 300.33, EGP production 5000.00, USD addon 100.10, USD plan 900.00' then raise exception 'FAIL: revenue by product %', got; end if;
  -- The whole of every month the range touches, and no other month.
  select string_agg(concat_ws(' ', month = date_trunc('month', t)::date, category, amount, currency, source), ', ') into got from public.admin_finance_costs(t, t);
  if got <> 't aws 812.40 USD auto, t production 45.05 USD manual, t salaries 9000.00 EGP manual' then raise exception 'FAIL: costs %', got; end if;
  select string_agg(usd_to_egp::text, ',') into got from public.admin_finance_fx_rates();
  if got <> '50.123456,49.123456' then raise exception 'FAIL: rates %', got; end if;
  perform test_helpers.back();
  raise notice 'PASS: the finance reads give the current functions'' rows and the figures worked out by hand';
end $$;

-- ---- 3. clients and trials ----
do $$
declare got text; j jsonb; t date := (select d.t from test_helpers.d); org text := '45000000-0000-0000-0000-0000000000';
begin
  perform test_helpers.be('superadmin');
  -- A: 10777/12 = 898.08, 2 x 277.70/12 = 46.28, 77.77/12 = 6.48 (its last day is today). D: Starter's list price.
  select string_agg(concat_ws(' ', left(name, 1), coalesce(subscription_status, 'none'), coalesce(plan_name, '-'), coalesce(price::text, '-'),
                    coalesce(monthly_value::text, '-'), contract_currency, trial_open_ended, trial_ended), ', ') into got from public.admin_clients();
  if got <> 'A active Growth 10777.00 950.84 USD f f, B trial Growth - 0.00 USD t f, C cancelled Starter - 0.00 USD f f, D past_due Starter - 577.70 EGP f f, '
         || 'E trial Growth - 0.00 USD f t, F none - - - f f, G none - - - f f, H trial Growth - 0.00 USD f f' then raise exception 'FAIL: clients %', got; end if;
  if (select brand_ids from public.admin_clients() where name = 'A Yearly') <> array['brand-45-a', 'brand-45-b'] then raise exception 'FAIL: brands'; end if;

  -- The trial with no end date, on a yearly cycle: 3000 in all, 250 used 35 days ago still counted, a top-up shut out.
  j := public.admin_client((org || '0b')::uuid);
  if j #>> '{subscription,trial_ends_on}' is not null or j #>> '{subscription,renews_on}' is not null or j #>> '{subscription,trial_open_ended}' <> 'true'
     or j #>> '{subscription,trial_ended}' <> 'false' or j #>> '{subscription,billing_cycle}' <> 'yearly' or j #>> '{entitlements,features,studio.enabled}' <> 'true'
     or (j #>> '{credits,monthly}')::numeric <> 3000 or (j #>> '{credits,used}')::numeric <> 250 or (j #>> '{credits,total}')::numeric <> 2750
     or (j #>> '{credits,packs}')::numeric <> 0 or (j #>> '{credits,period_from}')::date <> t - 40
     or (j #>> '{credits,period_to}')::date <> (t - 40 + interval '1 year')::date - 1 then raise exception 'FAIL: the open trial %', j; end if;
  j := public.admin_client((org || '0e')::uuid);
  if j #>> '{subscription,trial_ended}' <> 'true' or j #>> '{entitlements,trial_ended}' <> 'true' or (j #>> '{credits,total}')::numeric <> 0 then
    raise exception 'FAIL: the trial that is over %', j; end if;
  j := public.admin_client((org || '11')::uuid);
  if j #>> '{subscription,trial_ended}' <> 'false' or (j #>> '{credits,monthly}')::numeric <> 1000 then raise exception 'FAIL: a trial on its last day %', j; end if;
  j := public.admin_client((org || '0c')::uuid);
  if j -> 'subscription' <> 'null' or j #>> '{past_subscriptions,0,status}' <> 'cancelled' then raise exception 'FAIL: a client who left %', j; end if;
  j := public.admin_client((org || '0f')::uuid);
  if j -> 'subscription' <> 'null' or j -> 'items' <> '[]' or j -> 'past_subscriptions' <> '[]' then raise exception 'FAIL: a client with nothing yet %', j; end if;
  -- One contract, whole.
  j := public.admin_client((org || '0a')::uuid);
  if j #>> '{subscription,price}' <> '10777.00' or j #>> '{subscription,monthly_value}' <> '950.84' or j #>> '{past_subscriptions,0,price}' <> '377.70'
     or jsonb_array_length(j -> 'past_subscriptions') <> 1 or jsonb_array_length(j -> 'items') <> 5 or jsonb_array_length(j -> 'packs') <> 2
     or (j #>> '{credits,packs}')::numeric <> 8000 or (j #>> '{credits,used}')::numeric <> 40.5 or j #>> '{overrides,0,value}' <> '9'
     or j #>> '{seats,allowed}' <> '9' or j #>> '{brands,1,market}' <> 'eg' or j #>> '{access,0,model_id}' <> 'one' then raise exception 'FAIL: one client %', j; end if;
  perform test_helpers.back();
  if j -> 'entitlements' is distinct from accounts.entitlements((org || '0a')::uuid) or j -> 'credits' is distinct from accounts.credits_balance((org || '0a')::uuid) then
    raise exception 'FAIL: not what accounts answers'; end if;
  raise notice 'PASS: contracts, monthly values and trials, the open-ended yearly one included';
end $$;

-- ---- 4. amounts ----
do $$
declare p record; c record; got text; j jsonb; n int;
begin
  for p in select who, role in ('superadmin', 'finance', 'advisor') as money from test_helpers.personas
            where role in ('superadmin', 'ops', 'sales', 'finance', 'advisor', 'marketing', 'read_only') loop
    for c in select * from test_helpers.calls where area in ('clients', 'plans') loop
      perform test_helpers.be(p.who);
      got := test_helpers.said(c.call);
      perform test_helpers.back();
      if got ~ 'Fortyfive' then raise exception 'CRITICAL: % names who changed a row', c.name; end if;
      if p.money and (got !~ '777' or got ~ '"money_withheld": true') then raise exception 'FAIL: % doesn''t give % the amounts: the test is blind', c.name, p.who; end if;
      if not p.money and got ~ '777' then raise exception 'CRITICAL: % gave % an amount: %', c.name, p.who, got; end if;
      if not p.money and (got !~ '"money_withheld": true' or got ~ '"money_withheld": false') then raise exception 'FAIL: % doesn''t tell % what is withheld', c.name, p.who; end if;
    end loop;
    continue when p.money;
    perform test_helpers.be(p.who);
    j := public.admin_client('45000000-0000-0000-0000-00000000000a');
    select count(*) into n from public.admin_clients() where price is not null or monthly_value is not null or money_withheld is not true;
    perform test_helpers.back();
    if n > 0 or j #> '{packs,0,credits}' <> 'null' or j #> '{packs,0,price}' <> 'null' or j #> '{items,0,unit_price}' <> 'null' or j -> 'entitlements' ? 'price'
       or j #> '{subscription,price}' <> 'null' or j #> '{subscription,monthly_value}' <> 'null' then raise exception 'CRITICAL: % got an amount %', p.who, j; end if;
    -- What is not money stays.
    if j #>> '{subscription,plan_name}' <> 'Growth' or j #>> '{items,1,label}' is distinct from 'Finished' or j #>> '{overrides,0,value}' <> '9' or j #>> '{credits,packs}' is null then
      raise exception 'FAIL: % lost something that is not an amount %', p.who, j; end if;
  end loop;
  -- The price book: the figures for all three roles, our bank and tax details for two.
  for p in select who from test_helpers.personas where role in ('superadmin', 'finance', 'advisor') loop
    perform test_helpers.be(p.who);
    got := test_helpers.said('select * from public.admin_price_book()');
    select count(*) into n from public.admin_price_book() where value_withheld;
    perform test_helpers.back();
    if got !~ '40[.]5' or got !~ '1350' then raise exception 'FAIL: % is missing a price', p.who; end if;
    if p.who = 'advisor' and (got ~ 'IBAN-45|TAX-45' or n <> 2) then raise exception 'CRITICAL: the bank or tax details reached %', p.who; end if;
    if p.who <> 'advisor' and (got !~ 'IBAN-45' or got !~ 'TAX-45' or n <> 0) then raise exception 'FAIL: % is missing the bank details', p.who; end if;
  end loop;
  -- The rule for free text.
  foreach got in array array['USD 5', 'paid 300', '3 packs', 'Price: 12', 'ask a@b.co', '200 dollars'] loop
    if app_auth.text_without_money(got, false) is not null or app_auth.text_without_money(got, null) is not null or app_auth.text_without_money(got, true) <> got then
      raise exception 'CRITICAL: the text rule on %', got; end if;
  end loop;
  foreach got in array array['Met in 2026', 'Avocosts 12', 'No discount', 'Model 8'] loop
    if app_auth.text_without_money(got, false) is distinct from got then raise exception 'FAIL: % was withheld', got; end if;
  end loop;
  raise notice 'PASS: amounts reach owner, finance and advisor only; bank and tax details owner and finance only';
end $$;

-- ---- 5. refused arguments ----
create function test_helpers.refusal(stmt text) returns text language plpgsql as $$
declare m text; d text; h text;
begin
  execute stmt;
  return '';
exception when others then
  get stacked diagnostics m = message_text, d = pg_exception_detail, h = pg_exception_hint;
  return sqlstate || ' ' || m || d || h;
end $$;
grant execute on function test_helpers.refusal(text) to authenticated;
do $$
declare c record; said text; n int := 0;
begin
  for c in
    select format('select * from public.%s(%s)', f, a) as call, '22023' as want
      from unnest(array['admin_finance_invoice_totals', 'admin_finance_credit_summary', 'admin_finance_direct_costs', 'admin_finance_revenue_by_product', 'admin_finance_costs']) f,
           unnest(array['null, current_date', 'current_date, null', 'current_date, current_date - 1', 'current_date - 400, current_date', $q$'infinity', 'infinity'$q$]) a
    union all select 'select * from public.admin_invoices(' || a || ')', '22023'
      from unnest(array[$q$p_status => 'NM-2045'$q$, 'p_limit => 0', 'p_limit => 201', 'p_limit => null', 'p_offset => -1', 'p_offset => 10001', 'p_from => current_date, p_to => current_date - 1']) a
    union all values ('select public.admin_invoice(null)', '22023'), ('select public.admin_client(null)', '22023'),
      ('select public.admin_invoice(gen_random_uuid())', 'PT404'), ('select public.admin_client(gen_random_uuid())', 'PT404')
  loop
    perform test_helpers.be('finance');
    said := test_helpers.refusal(c.call);
    perform test_helpers.back();
    if left(said, 5) <> c.want then raise exception 'FAIL: % gave %, not %', c.call, coalesce(nullif(said, ''), 'an answer'), c.want; end if;
    if said ~ 'NM-2045|Yearly|777' then raise exception 'CRITICAL: a refusal repeats what it was given or found: %', said; end if;
    -- A caller who may not read hears only that.
    perform test_helpers.be('hr');
    said := test_helpers.refusal(c.call);
    perform test_helpers.back();
    if left(said, 5) <> '42501' then raise exception 'CRITICAL: the arguments are checked before the caller: %', said; end if;
    n := n + 1;
  end loop;
  perform test_helpers.be('finance');
  if test_helpers.refusal('select * from public.admin_finance_costs(current_date - 399, current_date)') <> '' then raise exception 'FAIL: 400 days are refused'; end if;
  perform test_helpers.back();
  raise notice 'PASS: % bad arguments refused, after the access check, with nothing private in the message', n;
end $$;

-- ---- 6. nothing written; owners, SECURITY DEFINER, STABLE, search_path, EXECUTE ----
do $$
declare bad text; n int;
begin
  if (select v from test_helpers.before_) is distinct from test_helpers.accounts_rows() then raise exception 'CRITICAL: a read changed a row'; end if;
  select count(*), string_agg(p.oid::regprocedure::text, ', ') filter (where
           p.prosecdef <> x.open or has_function_privilege('authenticated', p.oid, 'EXECUTE') <> x.open
           or pg_get_userbyid(p.proowner) <> 'postgres' or p.provolatile = 'v' or coalesce(array_to_string(p.proconfig, ','), '') <> 'search_path=""'
           or has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('service_role', p.oid, 'EXECUTE')) into n, bad
    from (select 'public' as s, name, true as open from test_helpers.calls
          union all select 'app_auth', unnest(array['text_without_money', 'contract_monthly_value', 'contract_record']), false) x
    join pg_proc p on p.proname = x.name and p.pronamespace = x.s::regnamespace;
  if n <> 15 or bad is not null then raise exception 'CRITICAL: % functions, not as the migration says: %', n, bad; end if;
  if exists (select 1 from app_auth.browser_table_dml()) or exists (select 1 from app_auth.adopted_exposure()) then
    raise exception 'CRITICAL: a table is open to a browser role'; end if;
  raise notice 'PASS: no row changed; owners, EXECUTE and search_path as the migration says; the tables stay closed';
end $$;

create table test_helpers.fp (k text primary key, v text);
create function test_helpers.fingerprint() returns text language sql stable as $$
  select md5(string_agg(x, E'\n' order by x)) from (
    select p.oid::regprocedure::text || ' ' || md5(p.prosrc) || ' ' || p.prosecdef || ' ' || p.provolatile::text
           || ' ' || coalesce(array_to_string(p.proconfig, ','), '') || ' ' || coalesce(p.proacl::text, '')
           || ' ' || pg_get_userbyid(p.proowner) || ' ' || pg_get_function_result(p.oid) as x
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts')
    union all
    select 'acl ' || c.oid::regclass || ' ' || coalesce(c.relacl::text, '') || ' ' || c.relrowsecurity
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts') and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
    union all
    select 'policy ' || polrelid::regclass || ' ' || polname
      from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts')
  ) s
$$;
insert into test_helpers.fp select 'catalogue', test_helpers.fingerprint();

\ir ../migrations/20261230100000_commercial_reads.sql

do $$
begin
  if (select v from test_helpers.fp where k = 'catalogue') is distinct from test_helpers.fingerprint() then
    raise exception 'FAIL: another apply changed functions, grants or policies';
  end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
