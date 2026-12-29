-- Before merging A15's reads (supabase/migrations/20261230100000_commercial_reads.sql): what it expects
-- of the live project. Read only: run it in the SQL editor. Every row must say ok = true.
-- It returns counts and names of database objects, never a client's name, an amount or a contact.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'none of the fifteen new functions exists yet' as check_name, count(*) = 0 as ok,
         coalesce(string_agg(p.oid::regprocedure::text, ', '), 'none') as found
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where (s.nspname = 'public' and p.proname in ('admin_finance_invoice_totals', 'admin_finance_credit_summary',
           'admin_finance_direct_costs', 'admin_finance_revenue_by_product', 'admin_finance_costs', 'admin_finance_fx_rates',
           'admin_invoices', 'admin_invoice', 'admin_clients', 'admin_client', 'admin_plans', 'admin_price_book'))
      or (s.nspname = 'app_auth' and p.proname in ('text_without_money', 'contract_monthly_value', 'contract_record'))
  union all
  select 2, 'the helpers it calls are there', count(*) = 7, count(*) || ' of 7'
    from unnest(array['app_auth.require_staff(text,text)', 'app_auth.can_see_money()', 'app_auth.can_write(text)',
      'app_auth.check_read_range(date,date,integer)', 'app_auth.text_is_sensitive(text)', 'app_auth.adopted_exposure()',
      'app_auth.browser_table_dml()']) f
   where to_regprocedure(f) is not null
  union all
  -- The six functions the reads call are the ones the tests ran against.
  select 3, 'the six accounts functions are the repository''s', count(*) = 6, count(*) || ' of 6 match'
    from (values
      ('accounts.client_direct_costs(date,date)', '37d400db4f4abdc2cacfd4fe953c9fb0'),
      ('accounts.credit_ledger_summary(date,date)', 'dbff477d9f77093e957389e406bd1483'),
      ('accounts.credits_balance(uuid)', '73717183af3e4176dd354b6f5cc825ce'),
      ('accounts.entitlements(uuid)', 'db0b5b5d22d15f25b6857178e9c2d6df'),
      ('accounts.invoice_totals(date,date)', 'e225645745169d50555dfe5e72892b96'),
      ('accounts.seats(uuid)', 'd30e008c5edd8741382274374347a65c')) v(sig, h)
    join pg_proc p on p.oid = to_regprocedure(v.sig) and md5(p.prosrc) = v.h
  union all
  select 4, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres'
    from pg_roles r where r.rolname = 'postgres'
  union all
  select 5, 'who reads ' || a.area, string_agg(a.role::text, ',' order by a.role::text) = w.roles, string_agg(a.role::text, ',' order by a.role::text)
    from app_auth.role_area_access a
    join (values ('finance', 'advisor,finance,superadmin'), ('prices', 'advisor,finance,superadmin'),
                 ('clients', 'advisor,finance,marketing,ops,read_only,sales,superadmin'),
                 ('plans', 'advisor,finance,marketing,ops,read_only,sales,superadmin')) w(area, roles) on w.area = a.area
   where a.access in ('r', 'rw') group by a.area, w.roles
  union all
  select 6, 'every payment is in its invoice''s currency', count(*) = 0, count(*) || ' not'
    from accounts.payments p join accounts.invoices i on i.id = p.invoice_id where p.currency <> i.currency
  union all
  select 7, 'for information: trials with no end date, and those on a yearly contract', true,
         count(*) || ', ' || count(*) filter (where s.billing_cycle = 'yearly')
    from accounts.subscriptions s where s.status = 'trial' and s.trial_ends_on is null
  union all
  -- accounts.credits_balance starts a new period, with the full allowance, when this one ends.
  select 8, 'for information: the first day such a trial''s tokens start again', true,
         coalesce(min((accounts.credits_balance(s.org_id) ->> 'period_to')::date + 1)::text, 'none')
    from accounts.subscriptions s where s.status = 'trial' and s.trial_ends_on is null and s.plan_id is not null
) x order by n, check_name;
rollback;
