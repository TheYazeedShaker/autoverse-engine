-- 20261231400000_invoices_edit.sql
-- Step 5 of what the new admin can change: invoices and payments (A15; ADR 0032, D7's table). Area finance: owner and
-- finance change, advisor only reads.
--
--   read   public.admin_invoice_form          what a new invoice starts from: clients, tax, days to pay, today
--   read   public.admin_invoice_to_edit       admin_invoice's answer, when it last changed and how its last sending went
--   write  public.admin_save_invoice          adds a draft, or changes one
--   write  public.admin_void_invoice          voids one, with the reason; never deletes
--   write  public.admin_record_payment        a payment that arrived
--   write  public.admin_void_payment          voids one, with the reason; never deletes
--   write  public.admin_send_invoice          claims the sending of one invoice, once
--   write  public.admin_settle_invoice_send   a person says whether an email that nobody could confirm arrived
--   write  public.admin_ask_money_run         records who asked for the nightly money work
--   server accounts.take_invoice_send         the configurator server takes a claimed sending, once
--   server accounts.finish_invoice_send       and says how it went
--
-- ONE NUMBER, ONE INVOICE. A new draft is made by accounts.open_invoice, the function the current admin and its nightly
-- run already use. It takes the next number from accounts.invoice_counters under that row's lock, and
-- invoices_number_key refuses a second one. Nothing here makes, changes or gives back a number.
--
-- AN EMAIL IS NEVER SENT TWICE BY ITSELF. The claim comes first: in one step the invoice stops being a draft, so neither
-- admin can send it again, and a row of accounts.invoice_sends says who it goes to. The configurator server, which has
-- the client's link and the email service, takes that row once and answers sent, failed or unknown. Failed makes it a
-- draft again. Unknown stays until a person says. Sending again is always a new claim, with the number typed again.
--
-- SOMEBODY ELSE CHANGED THIS FIRST. Every change takes the time of last change the read gave: PT409 if it moved. A
-- payment moves it too, so the same payment pressed twice is refused.
--
-- A LINE KEEPS WHAT IT BILLS. The nightly run writes which charge or top-up a line is for (ref), and never bills that
-- twice. A changed line keeps it by its id; nobody can type one. Take the line off, or void the invoice, and the next
-- run bills it again, as today.
--
-- THE HISTORY has numbers, dates, amounts and why something was voided, read only by who sees money. Never a note's
-- words, a line's words or an address.
--
-- THE CURRENT ADMIN keeps working as before: no existing table, column, trigger, function, policy or grant is changed.
-- Safe to run twice (supabase/tests/0080). To take it back: drop the functions and accounts.invoice_sends.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('inv.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('inv.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. Each sending of an invoice, only where the table doesn't exist.
-- =================================================================================================
do $sends$
begin
  if pg_catalog.to_regclass('accounts.invoice_sends') is not null then
    raise notice 'accounts.invoice_sends exists: left exactly as it is';
    return;
  end if;

  create table accounts.invoice_sends (
    id          uuid not null default pg_catalog.gen_random_uuid(),
    invoice_id  uuid not null,
    sent_to     text not null,
    state       text not null default 'asked',
    asked_by    uuid not null,
    asked_at    timestamptz not null default pg_catalog.now(),
    taken_at    timestamptz,
    finished_at timestamptz,
    code        text,
    constraint invoice_sends_pkey primary key (id),
    constraint invoice_sends_invoice_id_fkey foreign key (invoice_id) references accounts.invoices (id) on delete restrict,
    constraint invoice_sends_state_check check (state in ('asked', 'taken', 'sent', 'failed', 'unknown')),
    constraint invoice_sends_code_check check (code ~ '^[a-z0-9_]{1,40}$')
  );
  comment on table accounts.invoice_sends is
    'Each time somebody sent an invoice from the new admin. asked: claimed. taken: the configurator server has it. unknown: nobody can say, until a person does.';
  -- One sending at a time that isn't settled.
  create unique index invoice_sends_one_open on accounts.invoice_sends (invoice_id) where (state in ('asked', 'taken', 'unknown'));
  create index invoice_sends_invoice_idx on accounts.invoice_sends (invoice_id, asked_at desc);
  create trigger invoice_sends_refuse_delete before delete on accounts.invoice_sends
    for each row execute function accounts.refuse_delete();
  alter table accounts.invoice_sends enable row level security;
  revoke all on accounts.invoice_sends from public, anon, authenticated, service_role;
end
$sends$;

-- =================================================================================================
-- 2. What several of them use.
-- =================================================================================================
-- The price list's figures for an invoice, by the configurator server's own rules (backend/finance.js, settings()):
-- a tax rate above 1 is a percentage; missing says which of the three printed parts is empty.
create or replace function app_auth.invoice_book()
returns jsonb
language sql stable set search_path = '' as $fn$
  with b as (
    select w.key, p.value from pg_catalog.unnest(array['invoice_tax_rate', 'invoice_due_days', 'invoice_from', 'invoice_bank_usd', 'invoice_bank_egp']) w(key)
      left join accounts.price_book p on p.key = w.key
  ), n as (
    select b.key, case when (b.value #>> '{}') ~ '^[0-9]{1,6}([.][0-9]{1,10})?$' then (b.value #>> '{}')::numeric end as v from b
  ), t as (
    select coalesce((select case when n.v > 1 then n.v / 100 else n.v end from n where n.key = 'invoice_tax_rate'), 0) as tax
  )
  select pg_catalog.jsonb_build_object(
    'tax_rate', (select case when t.tax > 1 then 0 else pg_catalog.round(t.tax, 4) end from t),
    'due_days', coalesce((select least(pg_catalog.round(n.v), 3650)::integer from n where n.key = 'invoice_due_days'), 14),
    'missing', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.replace(b.key, 'invoice_', '') order by b.key), '[]'::jsonb) from b
                 where b.key in ('invoice_from', 'invoice_bank_usd', 'invoice_bank_egp')
                   and not (pg_catalog.jsonb_typeof(b.value) is not distinct from 'object'
                            and exists (select 1 from pg_catalog.jsonb_each_text(case when pg_catalog.jsonb_typeof(b.value) = 'object' then b.value else '{}'::jsonb end) e
                                         where pg_catalog.btrim(e.value) <> ''))))
$fn$;

-- The invoice, locked until the change is saved, and only as the screen showed it.
create or replace function app_auth.invoice_locked(p_id uuid, p_expected_updated_at timestamptz)
returns accounts.invoices
language plpgsql volatile set search_path = '' as $fn$
declare
  v accounts.invoices%rowtype;
begin
  if p_id is null or p_expected_updated_at is null then
    raise exception 'id and expected_updated_at are required' using errcode = '22023';
  end if;
  select i.* into v from accounts.invoices i where i.id = p_id for update;
  if not found then
    raise exception 'no such invoice' using errcode = 'PT404';
  end if;
  if v.updated_at <> p_expected_updated_at then
    raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
  end if;
  return v;
end $fn$;

create or replace function app_auth.invoice_paid(p_id uuid)
returns numeric
language sql stable set search_path = '' as $fn$
  select coalesce(sum(p.amount), 0.00) from accounts.payments p where p.invoice_id = p_id and p.voided_at is null
$fn$;

-- What the history keeps of an invoice.
create or replace function app_auth.invoice_facts(p_id uuid)
returns jsonb
language sql stable set search_path = '' as $fn$
  select pg_catalog.jsonb_build_object('org_id', i.org_id, 'status', i.status, 'currency', i.currency, 'issue_date', i.issue_date,
           'due_date', i.due_date, 'period_from', i.period_from, 'period_to', i.period_to, 'tax_rate', i.tax_rate, 'total', i.total,
           'lines', (select count(*) from accounts.invoice_lines l where l.invoice_id = i.id))
    from accounts.invoices i where i.id = p_id
$fn$;

create or replace function app_auth.invoice_history(p_action text, p_actor uuid, p_invoice_id uuid, p_before jsonb, p_after jsonb)
returns void
language sql volatile set search_path = '' as $fn$
  insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, before, after, trace_id, area)
  select p_actor::text, p_action, i.number, p_actor, 'accounts.invoices', i.id::text, p_before, p_after,
         nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'finance'
    from accounts.invoices i where i.id = p_invoice_id
$fn$;

-- A reason, a note or a reference: trimmed, null for none.
create or replace function app_auth.invoice_text(p_value text, p_name text, p_max integer, p_needed boolean)
returns text
language plpgsql immutable set search_path = '' as $fn$
declare
  v text := nullif(pg_catalog.btrim(p_value, E' \t\r\n'), '');
begin
  if v is null and p_needed then
    raise exception '% is required', p_name using errcode = '22023';
  end if;
  if pg_catalog.length(v) > p_max then
    raise exception '% must be at most % characters', p_name, p_max using errcode = '22023';
  end if;
  return v;
end $fn$;

-- The email didn't go: a draft again, unless somebody has paid it or it isn't waiting any more.
create or replace function app_auth.invoice_not_sent(p_id uuid)
returns boolean
language plpgsql volatile set search_path = '' as $fn$
begin
  update accounts.invoices i set status = 'draft', sent_at = null
   where i.id = p_id and i.status in ('sent', 'overdue') and app_auth.invoice_paid(p_id) = 0;
  return found;
end $fn$;

-- =================================================================================================
-- 3. The reads.
-- =================================================================================================
create or replace function public.admin_invoice_form()
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('finance', 'w');
  return app_auth.invoice_book() || pg_catalog.jsonb_build_object(
    'today', (pg_catalog.now() at time zone 'Africa/Cairo')::date,
    'clients', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', o.id, 'name', o.name, 'currency', o.currency,
                         'has_email', nullif(pg_catalog.btrim(o.billing_email), '') is not null) order by o.name, o.id), '[]'::jsonb)
                  from accounts.organisations o));
end $fn$;

comment on function public.admin_invoice_form() is
  'A15: what a new invoice starts from, for staff who may change the finance area at aal2: the clients, the tax rate, the days to pay, today in Cairo, and which printed details are missing.';

-- admin_invoice's answer, with when it last changed and how its last sending went.
create or replace function public.admin_invoice_to_edit(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('finance', 'r');
  return public.admin_invoice(p_id) || (
    select pg_catalog.jsonb_build_object('updated_at', i.updated_at,
             'send', (select pg_catalog.jsonb_build_object('id', s.id, 'state', s.state, 'sent_to', s.sent_to, 'asked_at', s.asked_at,
                               'asked_by', app_auth.readable_person_name(s.asked_by), 'finished_at', s.finished_at)
                        from accounts.invoice_sends s where s.invoice_id = i.id order by s.asked_at desc, s.id limit 1))
      from accounts.invoices i where i.id = p_id);
end $fn$;

comment on function public.admin_invoice_to_edit(uuid) is
  'A15: admin_invoice''s answer, with when it last changed and how its last sending went, for staff who read the finance area at aal2.';

-- =================================================================================================
-- 4. A draft. p_id null adds one, and then p_expected_updated_at is null too. p_lines: 1 to 60 of
--    {id, description, description_ar, kind, quantity, unit_price}; id is the line's on the draft, null for a new one.
-- =================================================================================================
create or replace function public.admin_save_invoice(
  p_id uuid, p_org_id uuid, p_currency text, p_issue_date date, p_due_date date, p_period_from date, p_period_to date,
  p_tax_rate numeric, p_notes text, p_lines jsonb, p_expected_updated_at timestamptz, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  c_keys   constant text[] := array['description', 'description_ar', 'id', 'kind', 'quantity', 'unit_price'];
  v_notes  text;
  v_was    accounts.invoices%rowtype;
  v_before jsonb;
  v_line   jsonb;
  v_at     bigint;
  v_id     bigint;
  v_ref    text;
  v_words  text;
  v_seen   bigint[] := '{}';
  v_lines  jsonb := '[]'::jsonb;
  v_sum    numeric := 0;
  v_new    uuid := p_id;
begin
  perform 1 from app_auth.require_staff('finance', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if (p_id is null) <> (p_expected_updated_at is null) then
    raise exception 'expected_updated_at must be the time the read gave, and null only for a new invoice' using errcode = '22023';
  end if;
  if p_org_id is null then
    raise exception 'organisation_id is required' using errcode = '22023';
  end if;
  if p_currency is null or p_currency not in ('USD', 'EGP') then
    raise exception 'currency must be USD or EGP' using errcode = '22023';
  end if;
  if p_issue_date is null or p_issue_date not between date '2020-01-01' and (pg_catalog.now() at time zone 'Africa/Cairo')::date + 366 then
    raise exception 'issue_date must be a day from 2020 to a year from now' using errcode = '22023';
  end if;
  if p_due_date is null or p_due_date < p_issue_date or p_due_date > p_issue_date + 3650 then
    raise exception 'due_date must be the issue date or later' using errcode = '22023';
  end if;
  if (p_period_from is null) <> (p_period_to is null) or p_period_to < p_period_from
     or p_period_from < date '2020-01-01' or p_period_to > p_issue_date + 3650 then
    raise exception 'period_from and period_to must both be there, in order, or neither' using errcode = '22023';
  end if;
  if p_tax_rate is null or not (p_tax_rate between 0 and 1) or p_tax_rate <> pg_catalog.round(p_tax_rate, 4) then
    raise exception 'tax_rate must be from 0 to 1, with at most 4 decimals' using errcode = '22023';
  end if;
  v_notes := app_auth.invoice_text(p_notes, 'notes', 2000, false);
  if p_lines is null or pg_catalog.jsonb_typeof(p_lines) <> 'array' or pg_catalog.jsonb_array_length(p_lines) not between 1 and 60 then
    raise exception 'lines must hold 1 to 60 lines' using errcode = '22023';
  end if;

  if p_id is null then
    if not exists (select 1 from accounts.organisations o where o.id = p_org_id) then
      raise exception 'no such client' using errcode = 'PT404';
    end if;
  else
    v_was := app_auth.invoice_locked(p_id, p_expected_updated_at);
    if v_was.status <> 'draft' then
      raise exception 'only a draft can be changed: void this one and make a new one' using errcode = 'PT409';
    end if;
    if v_was.org_id <> p_org_id then
      raise exception 'an invoice stays with its client: void this one and make a new one' using errcode = 'PT409';
    end if;
    v_before := app_auth.invoice_facts(p_id);
  end if;

  for v_line, v_at in select x.l, x.n from pg_catalog.jsonb_array_elements(p_lines) with ordinality x(l, n) loop
    if pg_catalog.jsonb_typeof(v_line) <> 'object'
       or (select pg_catalog.array_agg(k order by k collate "C") from pg_catalog.jsonb_object_keys(v_line) k) is distinct from c_keys
       or pg_catalog.jsonb_typeof(v_line -> 'quantity') <> 'number' or pg_catalog.jsonb_typeof(v_line -> 'unit_price') <> 'number'
       or pg_catalog.jsonb_typeof(v_line -> 'id') not in ('number', 'null') or pg_catalog.jsonb_typeof(v_line -> 'description') <> 'string'
       or pg_catalog.jsonb_typeof(v_line -> 'description_ar') not in ('string', 'null') then
      raise exception 'line % must have exactly id, description, description_ar, kind, quantity and unit_price', v_at using errcode = '22023';
    end if;
    if (v_line ->> 'kind') is null or (v_line ->> 'kind') not in ('plan', 'configurator', 'addon', 'production', 'credits', 'other') then
      raise exception 'line %: kind isn''t a kind of line', v_at using errcode = '22023';
    end if;
    if (v_line ->> 'quantity')::numeric = 0 or pg_catalog.abs((v_line ->> 'quantity')::numeric) > 100000
       or (v_line ->> 'quantity')::numeric <> pg_catalog.round((v_line ->> 'quantity')::numeric, 3) then
      raise exception 'line %: quantity must not be 0, at most 100000, with at most 3 decimals', v_at using errcode = '22023';
    end if;
    if pg_catalog.abs((v_line ->> 'unit_price')::numeric) > 100000000
       or (v_line ->> 'unit_price')::numeric <> pg_catalog.round((v_line ->> 'unit_price')::numeric, 2) then
      raise exception 'line %: unit_price must be at most 100000000, with at most 2 decimals', v_at using errcode = '22023';
    end if;
    v_ref := null;
    if v_line ->> 'id' is not null then
      if (v_line ->> 'id') !~ '^[1-9][0-9]{0,17}$' then
        raise exception 'line %: id must be a line''s number or null', v_at using errcode = '22023';
      end if;
      v_id := (v_line ->> 'id')::bigint;
      select l.ref into v_ref from accounts.invoice_lines l where l.id = v_id and l.invoice_id = p_id;
      if not found or v_id = any (v_seen) then
        raise exception 'line %: it isn''t on this draft, or is there twice', v_at using errcode = '22023';
      end if;
      v_seen := v_seen || v_id;
    end if;
    v_words := app_auth.invoice_text(v_line ->> 'description', 'line ' || v_at || ': description', 300, true);
    v_lines := v_lines || pg_catalog.jsonb_build_object('description', v_words,
      'description_ar', app_auth.invoice_text(v_line ->> 'description_ar', 'line ' || v_at || ': description_ar', 300, false),
      'kind', v_line ->> 'kind', 'quantity', v_line -> 'quantity', 'unit_price', v_line -> 'unit_price', 'ref', v_ref);
    v_sum := v_sum + pg_catalog.round((v_line ->> 'quantity')::numeric * (v_line ->> 'unit_price')::numeric, 2);
  end loop;
  if v_sum < 0 or v_sum * (1 + p_tax_rate) > 999999999999 then
    raise exception 'the lines must add up to 0 or more, and to less than a million million' using errcode = '22023';
  end if;

  if p_id is null then
    v_new := (accounts.open_invoice(p_org_id, p_currency, p_issue_date, p_due_date, p_period_from, p_period_to, p_tax_rate, v_notes,
                false, coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff'), v_lines) ->> 'id')::uuid;
    perform app_auth.invoice_history('invoice.drafted', auth.uid(), v_new, null, app_auth.invoice_facts(v_new));
  else
    if (v_was.currency, v_was.issue_date, v_was.due_date, v_was.period_from, v_was.period_to, v_was.tax_rate, v_was.notes)
         is not distinct from (p_currency, p_issue_date, p_due_date, p_period_from, p_period_to, p_tax_rate, v_notes)
       and v_lines = (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('description', l.description, 'description_ar', l.description_ar,
                               'kind', l.kind, 'quantity', l.quantity, 'unit_price', l.unit_price, 'ref', l.ref) order by l.sort, l.id)
                        from accounts.invoice_lines l where l.invoice_id = p_id) then
      return pg_catalog.jsonb_build_object('id', p_id, 'number', v_was.number, 'updated_at', v_was.updated_at, 'changed', false);
    end if;
    update accounts.invoices i
       set currency = p_currency, issue_date = p_issue_date, due_date = p_due_date, period_from = p_period_from, period_to = p_period_to, notes = v_notes
     where i.id = p_id;
    perform accounts.replace_invoice_lines(p_id, p_tax_rate, v_lines);
    perform app_auth.invoice_history('invoice.draft_changed', auth.uid(), p_id, v_before, app_auth.invoice_facts(p_id)
      || case when v_was.notes is distinct from v_notes then '{"_changed":["notes"]}'::jsonb else '{}'::jsonb end);
  end if;
  return (select pg_catalog.jsonb_build_object('id', i.id, 'number', i.number, 'updated_at', i.updated_at, 'changed', true)
            from accounts.invoices i where i.id = v_new);
end $fn$;

comment on function public.admin_save_invoice(uuid, uuid, text, date, date, date, date, numeric, text, jsonb, timestamptz, text) is
  'A15: adds an invoice draft with the next number, or changes a draft, for staff who may change the finance area at aal2. PT409 when it isn''t a draft or somebody else changed it first.';

-- =================================================================================================
-- 5. Voiding one. p_typed_number: its number, for one that isn't a draft; null for a draft.
-- =================================================================================================
create or replace function public.admin_void_invoice(
  p_id uuid, p_typed_number text, p_reason text, p_expected_updated_at timestamptz, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_why    text;
  v_was    accounts.invoices%rowtype;
  v_before jsonb;
begin
  perform 1 from app_auth.require_staff('finance', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  v_why := app_auth.invoice_text(p_reason, 'reason', 2000, true);
  v_was := app_auth.invoice_locked(p_id, p_expected_updated_at);
  if v_was.status = 'void' then
    raise exception 'this invoice is void already' using errcode = 'PT409';
  end if;
  if v_was.status <> 'draft' and pg_catalog.btrim(p_typed_number) is distinct from v_was.number then
    raise exception 'the number typed isn''t this invoice''s' using errcode = '22023';
  end if;
  if exists (select 1 from accounts.invoice_sends s where s.invoice_id = p_id and s.state in ('asked', 'taken', 'unknown')) then
    raise exception 'say first whether its email arrived' using errcode = 'PT409';
  end if;
  if app_auth.invoice_paid(p_id) > 0 then
    raise exception 'a payment is recorded on it: void the payment first' using errcode = 'PT409';
  end if;
  v_before := app_auth.invoice_facts(p_id);
  update accounts.invoices i
     set status = 'void', void_reason = v_why, voided_at = pg_catalog.now(),
         voided_by = coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff')
   where i.id = p_id;
  perform app_auth.invoice_history('invoice.voided', auth.uid(), p_id, v_before, app_auth.invoice_facts(p_id) || pg_catalog.jsonb_build_object('why', v_why));
  return (select pg_catalog.jsonb_build_object('id', i.id, 'number', i.number, 'updated_at', i.updated_at, 'status', i.status)
            from accounts.invoices i where i.id = p_id);
end $fn$;

comment on function public.admin_void_invoice(uuid, text, text, timestamptz, text) is
  'A15: voids an invoice with the reason and keeps it, for staff who may change the finance area at aal2. One that was sent needs its number typed.';

-- =================================================================================================
-- 6. Payments. In the invoice's own currency, and never more than is still owed.
-- =================================================================================================
create or replace function public.admin_record_payment(
  p_invoice_id uuid, p_amount numeric, p_paid_on date, p_method text, p_reference text, p_note text,
  p_expected_updated_at timestamptz, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_reference text;
  v_note      text;
  v_was       accounts.invoices%rowtype;
  v_owed      numeric;
  v_id        bigint;
  v_status    text;
begin
  perform 1 from app_auth.require_staff('finance', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_amount is null or not (p_amount > 0 and p_amount <= 999999999999.99) or p_amount <> pg_catalog.round(p_amount, 2) then
    raise exception 'amount must be more than 0, with at most 2 decimals' using errcode = '22023';
  end if;
  if p_paid_on is null or p_paid_on not between date '2020-01-01' and (pg_catalog.now() at time zone 'Africa/Cairo')::date then
    raise exception 'paid_on must be a day from 2020 to today' using errcode = '22023';
  end if;
  if p_method is null or p_method not in ('bank transfer', 'cash', 'cheque', 'card', 'other') then
    raise exception 'method must be bank transfer, cash, cheque, card or other' using errcode = '22023';
  end if;
  v_reference := app_auth.invoice_text(p_reference, 'reference', 200, false);
  v_note := app_auth.invoice_text(p_note, 'note', 2000, false);
  v_was := app_auth.invoice_locked(p_invoice_id, p_expected_updated_at);
  if v_was.status in ('draft', 'void') then
    raise exception 'a payment is recorded only on an invoice that was sent' using errcode = 'PT409';
  end if;
  v_owed := v_was.total - app_auth.invoice_paid(p_invoice_id);
  if p_amount > v_owed then
    raise exception 'that is more than is still owed on this invoice' using errcode = 'PT409';
  end if;
  insert into accounts.payments as p (invoice_id, paid_on, amount, currency, method, reference, note, recorded_by)
  values (p_invoice_id, p_paid_on, p_amount, v_was.currency, p_method, v_reference, v_note, coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff'))
  returning p.id into v_id;
  v_status := accounts.settle_invoice(p_invoice_id) ->> 'status';
  perform app_auth.invoice_history('payment.recorded', auth.uid(), p_invoice_id, pg_catalog.jsonb_build_object('status', v_was.status),
    pg_catalog.jsonb_build_object('status', v_status, 'payment', v_id, 'amount', p_amount, 'currency', v_was.currency, 'paid_on', p_paid_on, 'method', p_method));
  return (select pg_catalog.jsonb_build_object('id', v_id, 'invoice_id', i.id, 'number', i.number, 'updated_at', i.updated_at, 'status', i.status)
            from accounts.invoices i where i.id = p_invoice_id);
end $fn$;

comment on function public.admin_record_payment(uuid, numeric, date, text, text, text, timestamptz, text) is
  'A15: records a payment on an invoice that was sent, never more than is still owed, for staff who may change the finance area at aal2. PT409 when somebody else changed it first.';

create or replace function public.admin_void_payment(
  p_id bigint, p_reason text, p_expected_updated_at timestamptz, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_why text;
  v_pay accounts.payments%rowtype;
  v_was accounts.invoices%rowtype;
begin
  perform 1 from app_auth.require_staff('finance', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_id is null or p_expected_updated_at is null then
    raise exception 'id and expected_updated_at are required' using errcode = '22023';
  end if;
  v_why := app_auth.invoice_text(p_reason, 'reason', 2000, true);
  select p.* into v_pay from accounts.payments p where p.id = p_id;
  if not found then
    raise exception 'no such payment' using errcode = 'PT404';
  end if;
  -- Its invoice first, as every other change here, then the payment as it is now.
  v_was := app_auth.invoice_locked(v_pay.invoice_id, p_expected_updated_at);
  select p.* into v_pay from accounts.payments p where p.id = p_id for update;
  if v_pay.voided_at is not null then
    raise exception 'this payment is void already' using errcode = 'PT409';
  end if;
  update accounts.payments p
     set voided_at = pg_catalog.now(), void_reason = v_why, voided_by = coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff')
   where p.id = p_id;
  perform accounts.settle_invoice(v_was.id);
  perform app_auth.invoice_history('payment.voided', auth.uid(), v_was.id,
    pg_catalog.jsonb_build_object('status', v_was.status, 'payment', p_id, 'amount', v_pay.amount, 'currency', v_pay.currency, 'paid_on', v_pay.paid_on),
    (select pg_catalog.jsonb_build_object('status', i.status, 'why', v_why) from accounts.invoices i where i.id = v_was.id));
  return (select pg_catalog.jsonb_build_object('id', p_id, 'invoice_id', i.id, 'number', i.number, 'updated_at', i.updated_at, 'status', i.status)
            from accounts.invoices i where i.id = v_was.id);
end $fn$;

comment on function public.admin_void_payment(bigint, text, timestamptz, text) is
  'A15: voids a payment with the reason and keeps it, for staff who may change the finance area at aal2. PT409 when its invoice changed first.';

-- =================================================================================================
-- 7. Sending. p_send_to: the address the question showed, so a client whose address changed meanwhile isn't a surprise.
-- =================================================================================================
create or replace function public.admin_send_invoice(
  p_id uuid, p_typed_number text, p_send_to text, p_expected_updated_at timestamptz, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_was  accounts.invoices%rowtype;
  v_to   text;
  v_send uuid;
begin
  perform 1 from app_auth.require_staff('finance', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  v_was := app_auth.invoice_locked(p_id, p_expected_updated_at);
  if v_was.status <> 'draft' then
    raise exception 'only a draft can be sent' using errcode = 'PT409';
  end if;
  if pg_catalog.btrim(p_typed_number) is distinct from v_was.number then
    raise exception 'the number typed isn''t this invoice''s' using errcode = '22023';
  end if;
  select nullif(pg_catalog.btrim(o.billing_email), '') into v_to from accounts.organisations o where o.id = v_was.org_id;
  if v_to is null or v_to !~ '^[^@\s,;<>]+@[^@\s,;<>]+[.][^@\s,;<>]+$' then
    raise exception 'this client has no billing email to send it to' using errcode = 'PT409';
  end if;
  if pg_catalog.btrim(p_send_to) is distinct from v_to then
    raise exception 'the client''s billing email isn''t the one shown: look at it again' using errcode = 'PT409';
  end if;
  if app_auth.invoice_book() -> 'missing' <> '[]'::jsonb then
    raise exception 'our own details or a bank account are missing in the price list' using errcode = 'PT409';
  end if;
  insert into accounts.invoice_sends as s (invoice_id, sent_to, asked_by) values (p_id, v_to, auth.uid()) returning s.id into v_send;
  update accounts.invoices i set status = 'sent', sent_at = pg_catalog.now() where i.id = p_id;
  perform accounts.settle_invoice(p_id);   -- overdue at once, for one sent after its day
  perform app_auth.invoice_history('invoice.send_asked', auth.uid(), p_id, pg_catalog.jsonb_build_object('status', 'draft'), app_auth.invoice_facts(p_id));
  return (select pg_catalog.jsonb_build_object('id', i.id, 'number', i.number, 'updated_at', i.updated_at, 'status', i.status, 'send_id', v_send)
            from accounts.invoices i where i.id = p_id);
end $fn$;

comment on function public.admin_send_invoice(uuid, text, text, timestamptz, text) is
  'A15: claims the sending of a draft, once, for staff who may change the finance area at aal2: its number typed, to the address shown. It sends nothing itself: the configurator server takes the claim.';

-- Whether it arrived, said by a person. One the server hasn't taken never went, so that can be said at once; one it has
-- taken may still be on its way for two minutes.
create or replace function public.admin_settle_invoice_send(p_send_id uuid, p_arrived boolean, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_invoice uuid;
  v_send    accounts.invoice_sends%rowtype;
begin
  perform 1 from app_auth.require_staff('finance', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_send_id is null or p_arrived is null then
    raise exception 'send_id and arrived are required' using errcode = '22023';
  end if;
  select s.invoice_id into v_invoice from accounts.invoice_sends s where s.id = p_send_id;
  if not found then
    raise exception 'no such sending' using errcode = 'PT404';
  end if;
  perform 1 from accounts.invoices i where i.id = v_invoice for update;
  select s.* into v_send from accounts.invoice_sends s where s.id = p_send_id for update;
  if v_send.state in ('sent', 'failed') then
    raise exception 'this sending is settled already' using errcode = 'PT409';
  end if;
  if v_send.state = 'asked' and p_arrived then
    raise exception 'this email never left, so it can''t have arrived' using errcode = 'PT409';
  end if;
  if v_send.state = 'taken' and v_send.taken_at > pg_catalog.now() - interval '2 minutes' then
    raise exception 'it may still be on its way: look again in two minutes' using errcode = 'PT409';
  end if;
  if not p_arrived then
    if app_auth.invoice_paid(v_invoice) > 0 then
      raise exception 'a payment is recorded on it, so it can''t be a draft again' using errcode = 'PT409';
    end if;
    perform app_auth.invoice_not_sent(v_invoice);   -- a void one stays void
  end if;
  update accounts.invoice_sends s
     set state = case when p_arrived then 'sent' else 'failed' end, finished_at = pg_catalog.now(), code = 'said_by_a_person'
   where s.id = p_send_id;
  perform app_auth.invoice_history(case when p_arrived then 'invoice.sent' else 'invoice.not_sent' end, auth.uid(), v_invoice,
    null, app_auth.invoice_facts(v_invoice) || '{"said_by":"a person"}'::jsonb);
  return (select pg_catalog.jsonb_build_object('id', i.id, 'number', i.number, 'updated_at', i.updated_at, 'status', i.status)
            from accounts.invoices i where i.id = v_invoice);
end $fn$;

comment on function public.admin_settle_invoice_send(uuid, boolean, text) is
  'A15: a person says whether an invoice''s email arrived when nobody could confirm it, for staff who may change the finance area at aal2. If not, the invoice is a draft again. It sends nothing.';

-- The configurator server's two. Null: there is nothing for it to send, so it sends nothing. An asking older than five
-- minutes is never taken, so an email can't leave long after somebody pressed Send.
create or replace function accounts.take_invoice_send(p_send_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_invoice accounts.invoices%rowtype;
  v_to      text;
begin
  select i.* into v_invoice from accounts.invoices i
   where i.id = (select s.invoice_id from accounts.invoice_sends s where s.id = p_send_id) for update;
  if not found or v_invoice.status in ('draft', 'void') then
    return null;
  end if;
  update accounts.invoice_sends s set state = 'taken', taken_at = pg_catalog.now()
   where s.id = p_send_id and s.state = 'asked' and s.asked_at > pg_catalog.now() - interval '5 minutes'
  returning s.sent_to into v_to;
  if not found then
    return null;
  end if;
  return pg_catalog.jsonb_build_object('invoice_id', v_invoice.id, 'number', v_invoice.number, 'sent_to', v_to);
end $fn$;

comment on function accounts.take_invoice_send(uuid) is
  'A15: the configurator server takes a claimed sending, once and within five minutes. Null: send nothing.';

create or replace function accounts.finish_invoice_send(p_send_id uuid, p_outcome text, p_code text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_send accounts.invoice_sends%rowtype;
begin
  if p_outcome is null or p_outcome not in ('sent', 'failed', 'unknown') then
    raise exception 'outcome must be sent, failed or unknown' using errcode = '22023';
  end if;
  perform 1 from accounts.invoices i where i.id = (select s.invoice_id from accounts.invoice_sends s where s.id = p_send_id) for update;
  select s.* into v_send from accounts.invoice_sends s where s.id = p_send_id for update;
  if not found then
    raise exception 'no such sending' using errcode = 'PT404';
  end if;
  -- Said once: a person may have settled it meanwhile.
  if v_send.state = 'taken' then
    update accounts.invoice_sends s
       set state = p_outcome, finished_at = pg_catalog.now(), code = case when p_code ~ '^[a-z0-9_]{1,40}$' then p_code end
     where s.id = p_send_id;
    if p_outcome = 'failed' then
      perform app_auth.invoice_not_sent(v_send.invoice_id);
    end if;
    perform app_auth.invoice_history(case p_outcome when 'sent' then 'invoice.sent' when 'failed' then 'invoice.not_sent' else 'invoice.send_unknown' end,
      v_send.asked_by, v_send.invoice_id, null, app_auth.invoice_facts(v_send.invoice_id));
  end if;
  return (select pg_catalog.jsonb_build_object('state', s.state, 'status', i.status)
            from accounts.invoice_sends s join accounts.invoices i on i.id = s.invoice_id where s.id = p_send_id);
end $fn$;

comment on function accounts.finish_invoice_send(uuid, text, text) is
  'A15: the configurator server says how a sending it took went: sent, failed (the invoice is a draft again) or unknown (a person says).';

-- =================================================================================================
-- 8. The nightly money work, now. The configurator server does it, and is safe to ask at any moment: this only checks
--    who asks and records it.
-- =================================================================================================
create or replace function public.admin_ask_money_run(p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('finance', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  insert into ops.audit_log (actor, action, target, actor_id, entity_type, trace_id, area)
  values (auth.uid()::text, 'money_run.asked', 'nightly money work', auth.uid(), 'accounts.invoices',
          nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'finance');
  return pg_catalog.jsonb_build_object('asked_at', pg_catalog.now());
end $fn$;

comment on function public.admin_ask_money_run(text) is
  'A15: records that somebody asked for the nightly money work now, for staff who may change the finance area at aal2. The configurator server does the work.';

-- =================================================================================================
-- 9. Owners and EXECUTE, by name.
-- =================================================================================================
alter function public.admin_invoice_form() owner to postgres;
alter function public.admin_invoice_to_edit(uuid) owner to postgres;
alter function public.admin_save_invoice(uuid, uuid, text, date, date, date, date, numeric, text, jsonb, timestamptz, text) owner to postgres;
alter function public.admin_void_invoice(uuid, text, text, timestamptz, text) owner to postgres;
alter function public.admin_record_payment(uuid, numeric, date, text, text, text, timestamptz, text) owner to postgres;
alter function public.admin_void_payment(bigint, text, timestamptz, text) owner to postgres;
alter function public.admin_send_invoice(uuid, text, text, timestamptz, text) owner to postgres;
alter function public.admin_settle_invoice_send(uuid, boolean, text) owner to postgres;
alter function public.admin_ask_money_run(text) owner to postgres;
alter function app_auth.invoice_book() owner to postgres;
alter function app_auth.invoice_locked(uuid, timestamptz) owner to postgres;
alter function app_auth.invoice_paid(uuid) owner to postgres;
alter function app_auth.invoice_facts(uuid) owner to postgres;
alter function app_auth.invoice_history(text, uuid, uuid, jsonb, jsonb) owner to postgres;
alter function app_auth.invoice_text(text, text, integer, boolean) owner to postgres;
alter function app_auth.invoice_not_sent(uuid) owner to postgres;
alter function accounts.take_invoice_send(uuid) owner to postgres;
alter function accounts.finish_invoice_send(uuid, text, text) owner to postgres;

revoke execute on function public.admin_invoice_form() from public, anon, authenticated, service_role;
revoke execute on function public.admin_invoice_to_edit(uuid) from public, anon, authenticated, service_role;
revoke execute on function public.admin_save_invoice(uuid, uuid, text, date, date, date, date, numeric, text, jsonb, timestamptz, text) from public, anon, authenticated, service_role;
revoke execute on function public.admin_void_invoice(uuid, text, text, timestamptz, text) from public, anon, authenticated, service_role;
revoke execute on function public.admin_record_payment(uuid, numeric, date, text, text, text, timestamptz, text) from public, anon, authenticated, service_role;
revoke execute on function public.admin_void_payment(bigint, text, timestamptz, text) from public, anon, authenticated, service_role;
revoke execute on function public.admin_send_invoice(uuid, text, text, timestamptz, text) from public, anon, authenticated, service_role;
revoke execute on function public.admin_settle_invoice_send(uuid, boolean, text) from public, anon, authenticated, service_role;
revoke execute on function public.admin_ask_money_run(text) from public, anon, authenticated, service_role;
revoke execute on function app_auth.invoice_book() from public, anon, authenticated, service_role;
revoke execute on function app_auth.invoice_locked(uuid, timestamptz) from public, anon, authenticated, service_role;
revoke execute on function app_auth.invoice_paid(uuid) from public, anon, authenticated, service_role;
revoke execute on function app_auth.invoice_facts(uuid) from public, anon, authenticated, service_role;
revoke execute on function app_auth.invoice_history(text, uuid, uuid, jsonb, jsonb) from public, anon, authenticated, service_role;
revoke execute on function app_auth.invoice_text(text, text, integer, boolean) from public, anon, authenticated, service_role;
revoke execute on function app_auth.invoice_not_sent(uuid) from public, anon, authenticated, service_role;
revoke execute on function accounts.take_invoice_send(uuid) from public, anon, authenticated, service_role;
revoke execute on function accounts.finish_invoice_send(uuid, text, text) from public, anon, authenticated, service_role;

grant execute on function public.admin_invoice_form() to authenticated;
grant execute on function public.admin_invoice_to_edit(uuid) to authenticated;
grant execute on function public.admin_save_invoice(uuid, uuid, text, date, date, date, date, numeric, text, jsonb, timestamptz, text) to authenticated;
grant execute on function public.admin_void_invoice(uuid, text, text, timestamptz, text) to authenticated;
grant execute on function public.admin_record_payment(uuid, numeric, date, text, text, text, timestamptz, text) to authenticated;
grant execute on function public.admin_void_payment(bigint, text, timestamptz, text) to authenticated;
grant execute on function public.admin_send_invoice(uuid, text, text, timestamptz, text) to authenticated;
grant execute on function public.admin_settle_invoice_send(uuid, boolean, text) to authenticated;
grant execute on function public.admin_ask_money_run(text) to authenticated;
grant execute on function accounts.take_invoice_send(uuid) to service_role;
grant execute on function accounts.finish_invoice_send(uuid, text, text) to service_role;

-- =================================================================================================
-- 10. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad    text := '';
  v_bypass boolean;
  t        record;
  f        record;
begin
  -- 10a. postgres reaches the tables past row-level security, so no row is silently missing.
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  for t in
    select c.oid, w.rel, c.relowner, c.relrowsecurity, c.relforcerowsecurity, p.priv
      from (values ('accounts.invoices', 'SELECT,INSERT,UPDATE'), ('accounts.invoice_lines', 'SELECT,INSERT,DELETE'),
                   ('accounts.invoice_counters', 'SELECT,INSERT,UPDATE'), ('accounts.payments', 'SELECT,INSERT,UPDATE'),
                   ('accounts.invoice_sends', 'SELECT,INSERT,UPDATE'), ('accounts.organisations', 'SELECT'),
                   ('accounts.price_book', 'SELECT'), ('ops.audit_log', 'INSERT')) w(rel, privs)
      join pg_catalog.pg_class c on c.oid = w.rel::pg_catalog.regclass
      cross join lateral pg_catalog.unnest(pg_catalog.string_to_array(w.privs, ',')) p(priv)
  loop
    if not pg_catalog.has_table_privilege('postgres', t.oid, t.priv) then
      v_bad := v_bad || 'postgres lacks ' || t.priv || ' on ' || t.rel || '; ';
    end if;
    if t.relrowsecurity and not v_bypass and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.rel || ' would hide rows from postgres; ';
    end if;
  end loop;
  -- 10b. The number is taken in one place, and can't be there twice.
  if not exists (select 1 from pg_catalog.pg_constraint c where c.conrelid = 'accounts.invoices'::pg_catalog.regclass
                   and c.contype = 'u' and pg_catalog.pg_get_constraintdef(c.oid) = 'UNIQUE (number)') then
    v_bad := v_bad || 'an invoice number could be used twice; ';
  end if;
  for f in select s as sig from pg_catalog.unnest(array['accounts.open_invoice(uuid,text,date,date,date,date,numeric,text,boolean,text,jsonb)',
             'accounts.replace_invoice_lines(uuid,numeric,jsonb)', 'accounts.settle_invoice(uuid)']) s loop
    if not pg_catalog.has_function_privilege('postgres', f.sig, 'EXECUTE') then
      v_bad := v_bad || 'postgres can''t run ' || f.sig || '; ';
    end if;
  end loop;
  -- 10c. A change sets nothing else off, and its time of change moves.
  select v_bad || coalesce(string_agg(g.tgrelid::pg_catalog.regclass || ' has the trigger ' || g.tgname || '; ', ''), '') into v_bad
    from pg_catalog.pg_trigger g
   where g.tgrelid in ('accounts.invoices'::pg_catalog.regclass, 'accounts.invoice_lines'::pg_catalog.regclass,
                       'accounts.payments'::pg_catalog.regclass, 'accounts.invoice_sends'::pg_catalog.regclass)
     and not g.tgisinternal and g.tgname not in ('invoices_refuse_delete', 'invoices_set_updated_at', 'invoice_lines_only_on_drafts',
                                                 'payments_refuse_delete', 'invoice_sends_refuse_delete');
  if not exists (select 1 from pg_catalog.pg_trigger g where g.tgrelid = 'accounts.invoices'::pg_catalog.regclass
                   and g.tgname = 'invoices_set_updated_at' and g.tgenabled = 'O') then
    v_bad := v_bad || 'an invoice''s time of change doesn''t move; ';
  end if;
  -- 10d. The new table is closed.
  if not (select c.relrowsecurity and pg_catalog.pg_get_userbyid(c.relowner) = 'postgres' from pg_catalog.pg_class c where c.oid = 'accounts.invoice_sends'::pg_catalog.regclass)
     or exists (select 1 from pg_catalog.pg_policy p where p.polrelid = 'accounts.invoice_sends'::pg_catalog.regclass)
     or pg_catalog.has_table_privilege('service_role', 'accounts.invoice_sends', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE') then
    v_bad := v_bad || 'accounts.invoice_sends isn''t closed; ';
  end if;
  -- 10e. Who may run them, whose they are, and their search_path.
  for f in
    select p.oid, p.oid::pg_catalog.regprocedure::text as sig, p.prosecdef, n.nspname as nsp, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where (n.nspname = 'public' and p.proname in ('admin_invoice_form', 'admin_invoice_to_edit', 'admin_save_invoice', 'admin_void_invoice', 'admin_record_payment',
              'admin_void_payment', 'admin_send_invoice', 'admin_settle_invoice_send', 'admin_ask_money_run'))
        or (n.nspname = 'app_auth' and p.proname in ('invoice_book', 'invoice_locked', 'invoice_paid', 'invoice_facts', 'invoice_history', 'invoice_text', 'invoice_not_sent'))
        or (n.nspname = 'accounts' and p.proname in ('take_invoice_send', 'finish_invoice_send'))
  loop
    if f.owner <> 'postgres' or f.config <> 'search_path=""' or f.prosecdef <> (f.nsp <> 'app_auth')
       or pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') <> (f.nsp = 'public')
       or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE') <> (f.nsp = 'accounts') then
      v_bad := v_bad || f.sig || ' has another owner, search_path or EXECUTE; ';
    end if;
  end loop;
  -- 10f. DB-1's assert still holds.
  select v_bad || coalesce(string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; '), '')
    into v_bad from app_auth.adopted_exposure();
  if v_bad <> '' then
    raise exception 'invoices: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 11. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('inv.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('inv.lock_timeout'), false);
