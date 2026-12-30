-- Before merging supabase/migrations/20261231390000_contracts_edit.sql (changing a client's contract, charges, exceptions
-- and top-ups): what it expects of the live project. Read only: run it in the SQL editor. Every row must say ok = true.
-- It returns roles, counts and names of database objects, never a client, an amount or a number of tokens. Nothing is changed.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'its functions aren''t there yet' as check_name, count(*) = 0 as ok,
         coalesce(string_agg(p.proname, ', '), 'none') as found
    from pg_proc p where (p.pronamespace = 'public'::regnamespace and p.proname in ('admin_contract_to_edit', 'admin_save_contract',
      'admin_end_contract', 'admin_save_charge', 'admin_remove_charge', 'admin_save_exception', 'admin_end_exception', 'admin_add_topup', 'admin_correct_topup'))
      or (p.pronamespace = 'app_auth'::regnamespace and p.proname in ('contract_history', 'contract_state', 'contract_client_locked', 'next_billing_day',
      'client_use', 'use_difference', 'check_confirmed', 'form_day', 'form_amount', 'charge_invoiced'))
  union all
  select 2, 'the functions it calls are there', count(*) = 11, count(*) || ' of 11'
    from unnest(array['app_auth.require_staff(text,text)', 'app_auth.take_staff_write()', 'app_auth.audit_context(text)', 'app_auth.can_see_money()',
      'app_auth.can_write(text)', 'app_auth.text_without_money(text,boolean)', 'app_auth.readable_person_name(uuid)',
      'app_auth.contract_record(accounts.subscriptions,date,boolean)', 'app_auth.adopted_exposure()', 'accounts.entitlements(uuid)',
      'accounts.credits_balance(uuid)']) f where to_regprocedure(f) is not null
  union all
  select 3, 'the tables have the columns it uses', count(*) = 53, count(*) || ' of 53'
    from information_schema.columns c
    join (values ('accounts', 'organisations', array['id', 'name', 'kind', 'status', 'currency']),
                 ('accounts', 'subscriptions', array['id', 'org_id', 'plan_id', 'status', 'billing_cycle', 'currency', 'price', 'starts_on', 'renews_on',
                    'ends_on', 'trial_ends_on', 'auto_pause_on_end', 'auto_paused_for', 'notes', 'created_at', 'updated_at', 'updated_by']),
                 ('accounts', 'subscription_items', array['id', 'subscription_id', 'kind', 'ref', 'label', 'quantity', 'unit_price', 'recurring', 'starts_on', 'ends_on']),
                 ('accounts', 'overrides', array['org_id', 'feature_key', 'value', 'reason', 'expires_on', 'created_by']),
                 ('accounts', 'credit_packs', array['id', 'org_id', 'credits', 'price', 'currency', 'bought_on', 'expires_on', 'note', 'created_by']),
                 ('accounts', 'usage_ledger', array['org_id', 'actor', 'credits', 'pack_id', 'ref', 'details'])) w(s, t, cols)
      on c.table_schema = w.s and c.table_name = w.t and c.column_name = any (w.cols)
  union all
  select 4, 'who may change ' || w.area, string_agg(a.role::text, ', ' order by a.role::text) = w.roles, string_agg(a.role::text, ', ' order by a.role::text)
    from (values ('clients', 'ops, sales, superadmin'), ('prices', 'finance, superadmin')) w(area, roles)
    join app_auth.role_area_access a on a.area = w.area and a.access = 'rw' group by w.area, w.roles
  union all
  select 5, 'no trigger of these tables does anything else', count(*) = 0, coalesce(string_agg(g.tgrelid::regclass || '.' || g.tgname, ', '), 'none')
    from pg_trigger g where not g.tgisinternal and g.tgname <> 'subscriptions_set_updated_at'
     and g.tgrelid in ('accounts.subscriptions'::regclass, 'accounts.subscription_items'::regclass, 'accounts.overrides'::regclass, 'accounts.credit_packs'::regclass)
  union all
  select 6, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres' from pg_roles r where r.rolname = 'postgres'
  union all
  -- With it, the question before a save shows the tokens as the AI Studio counts them; without it, as the admin does.
  select 7, 'the AI Studio''s own balance can be asked',
         case when to_regprocedure('studio.credits_balance(text)') is null then true
              else has_schema_privilege('postgres', 'studio', 'USAGE') and has_function_privilege('postgres', 'studio.credits_balance(text)', 'EXECUTE') end,
         case when to_regprocedure('studio.credits_balance(text)') is null then 'it isn''t installed: the admin''s own is used' else 'yes' end
  union all
  select 8, 'a client has one contract at most that isn''t over', count(*) = 0, count(*) || ' have more'
    from (select 1 from accounts.subscriptions s where s.status not in ('ended', 'cancelled') group by s.org_id having count(*) > 1) x
  union all
  select 9, 'no top-up is below 0 yet, and no use is a correction', (select count(*) from accounts.credit_packs where credits < 0) = 0 and count(*) = 0,
         count(*)::text from accounts.usage_ledger where unit = 'correction'
  union all
  select 10, 'nothing is exposed today', count(*) = 0, count(*) || ' findings' from app_auth.adopted_exposure()
  union all
  select 11, 'for information: contracts running, trials, charges, exceptions, top-ups', true,
         (select count(*) from accounts.subscriptions where status in ('active', 'past_due')) || ', ' || (select count(*) from accounts.subscriptions where status = 'trial') || ', '
         || (select count(*) from accounts.subscription_items) || ', ' || (select count(*) from accounts.overrides) || ', ' || (select count(*) from accounts.credit_packs)
) x order by n, check_name;
rollback;
