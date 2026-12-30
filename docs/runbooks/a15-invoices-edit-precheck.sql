-- Before merging supabase/migrations/20261231400000_invoices_edit.sql (invoices and payments): what it expects of the live
-- project. Read only: run it in the SQL editor. Every row must say ok = true. It returns roles, counts and names of
-- database objects, never a client, a number, an address or an amount.
begin transaction read only;
select check_name, ok, found from (
  select 1 as n, 'its functions and its table aren''t there yet' as check_name,
         count(*) = 0 and to_regclass('accounts.invoice_sends') is null as ok, coalesce(string_agg(p.proname, ', '), 'none') as found
    from pg_proc p where (p.pronamespace = 'public'::regnamespace and p.proname in ('admin_invoice_form', 'admin_invoice_to_edit', 'admin_save_invoice',
           'admin_void_invoice', 'admin_record_payment', 'admin_void_payment', 'admin_send_invoice', 'admin_settle_invoice_send', 'admin_ask_money_run'))
      or (p.pronamespace = 'app_auth'::regnamespace and p.proname in ('invoice_book', 'invoice_locked', 'invoice_paid', 'invoice_facts', 'invoice_history', 'invoice_text', 'invoice_not_sent'))
      or (p.pronamespace = 'accounts'::regnamespace and p.proname in ('take_invoice_send', 'finish_invoice_send'))
  union all
  select 2, 'the functions it calls are there', count(*) = 10, count(*) || ' of 10'
    from unnest(array['app_auth.require_staff(text,text)', 'app_auth.take_staff_write()', 'app_auth.audit_context(text)', 'app_auth.readable_person_name(uuid)',
      'app_auth.adopted_exposure()', 'public.admin_invoice(uuid)', 'accounts.open_invoice(uuid,text,date,date,date,date,numeric,text,boolean,text,jsonb)',
      'accounts.replace_invoice_lines(uuid,numeric,jsonb)', 'accounts.settle_invoice(uuid)', 'accounts.refuse_delete()']) f where to_regprocedure(f) is not null
  union all
  select 3, 'an invoice number can''t be there twice', count(*) = 1, count(*)::text
    from pg_constraint c where c.conrelid = 'accounts.invoices'::regclass and c.contype = 'u' and pg_get_constraintdef(c.oid) = 'UNIQUE (number)'
  union all
  -- Else the next draft would be refused, in either admin.
  select 4, 'each year''s next number is after its last invoice', coalesce(bool_and(x.next > x.last), true), count(*) || ' years'
    from (select max(split_part(i.number, '-', 3)::integer) as last, coalesce(max(c.next_number), 0) as next
            from accounts.invoices i left join accounts.invoice_counters c on c.year = split_part(i.number, '-', 2)::integer
           group by split_part(i.number, '-', 2)) x
  union all
  select 5, 'no trigger of these tables does anything else', count(*) = 0, coalesce(string_agg(g.tgrelid::regclass || '.' || g.tgname, ', '), 'none')
    from pg_trigger g where g.tgrelid in ('accounts.invoices'::regclass, 'accounts.invoice_lines'::regclass, 'accounts.payments'::regclass) and not g.tgisinternal
     and g.tgname not in ('invoices_refuse_delete', 'invoices_set_updated_at', 'invoice_lines_only_on_drafts', 'payments_refuse_delete')
  union all
  select 6, 'an invoice''s time of change moves by itself', count(*) = 1, count(*)::text
    from pg_trigger g where g.tgrelid = 'accounts.invoices'::regclass and g.tgname = 'invoices_set_updated_at' and g.tgenabled = 'O'
  union all
  select 7, 'postgres reads past row-level security', bool_or(r.rolsuper or r.rolbypassrls), 'role postgres' from pg_roles r where r.rolname = 'postgres'
  union all
  select 8, 'who may: finance', string_agg(a.role || '=' || a.access, ', ' order by a.role::text) = 'advisor=r, finance=rw, superadmin=rw',
         string_agg(a.role || '=' || a.access, ', ' order by a.role::text)
    from app_auth.role_area_access a where a.area = 'finance' and a.access in ('r', 'rw')
  union all
  select 9, 'nothing is exposed today', count(*) = 0, count(*) || ' findings' from app_auth.adopted_exposure()
  union all
  select 10, 'for information: drafts, sent and not paid, paid, void', true,
         count(*) filter (where i.status = 'draft') || ', ' || count(*) filter (where i.status in ('sent', 'partly_paid', 'overdue')) || ', '
         || count(*) filter (where i.status = 'paid') || ', ' || count(*) filter (where i.status = 'void') from accounts.invoices i
  union all
  -- Not a reason to wait: nothing can be sent until they are there, in either admin.
  select 11, 'for information: printed details in the price list, of 3', true, count(*)::text
    from accounts.price_book b where b.key in ('invoice_from', 'invoice_bank_usd', 'invoice_bank_egp')
) x order by n;
rollback;
