-- 0080_invoices_edit.test.sql
-- Migration 20261231400000_invoices_edit.sql (invoice drafts, sending, voiding, payments, and asking for the money work).
-- Proves:
--   1. each answers or refuses (42501) the ten roles, aal1, a switched-off profile, no profile, a brand user, anon and
--      the service role: owner and finance; the configurator server's two are its alone;
--   2. a draft takes the next number from the counter the current admin uses, never one twice; a change keeps the
--      number and what each line bills; only a draft changes;
--   3. a send is claimed once, with the number typed and the address shown, taken once and soon, and settled once;
--      failed is a draft again, unknown waits for a person;
--   4. a payment is never more than is owed; voids keep the row and say why, and come in the right order;
--   5. the history has the figures, read only by who sees money, and never a note's, a line's or an address's words;
--   6. bad arguments (22023) after the access check, missing rows (PT404), what moved (PT409); another apply changes
--      nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;

create table test_helpers.personas (who text primary key, uid uuid, role text, aal text, active boolean);
insert into test_helpers.personas
select r, ('00000000-0000-0000-0000-0000000080b' || (n - 1))::uuid, r, 'aal2', true
  from unnest(array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only']) with ordinality x(r, n);
insert into test_helpers.personas values
  ('owner, one step', '00000000-0000-0000-0000-0000000080b0', null, 'aal1', true),
  ('owner, switched off', '00000000-0000-0000-0000-0000000080c0', 'superadmin', 'aal2', false),
  ('no profile', '00000000-0000-0000-0000-0000000080c1', null, 'aal2', true),
  ('brand user', '00000000-0000-0000-0000-0000000080c2', null, 'aal2', true);
insert into auth.users (id) select distinct uid from test_helpers.personas;
insert into public.brands (id, slug, name, status) values ('00000000-0000-0000-0000-0000000080f1', 'brand-80', 'Brand 80', 'draft');
insert into public.profiles (id, platform_role, active, display_name)
select uid, role::public.platform_role, active, 'Staff ' || who from test_helpers.personas where role is not null;
insert into public.profiles (id, brand_id, brand_role, active) values
  ('00000000-0000-0000-0000-0000000080c2', '00000000-0000-0000-0000-0000000080f1', 'brand_admin', true);

insert into accounts.organisations (id, name, kind, status, currency, billing_email) values
  ('80000000-0000-0000-0000-00000000000a', 'CLIENT80 A', 'client', 'active', 'USD', 'bills80@example.test'),
  ('80000000-0000-0000-0000-00000000000b', 'CLIENT80 B', 'client', 'active', 'EGP', null);
delete from accounts.price_book where key like 'invoice_%';
insert into accounts.price_book (key, value, label) values
  ('invoice_tax_rate', '14', 'x'), ('invoice_due_days', '10', 'x'), ('invoice_from', '{"name":"US80"}', 'x'),
  ('invoice_bank_usd', '{"iban":"IBAN80"}', 'x'), ('invoice_bank_egp', '{"iban":" "}', 'x');
-- A year no other row is in.
delete from accounts.invoice_counters where year = 2021;

create function test_helpers.call(p_who text, p_call text) returns jsonb language plpgsql as $$
declare v jsonb; p record; api boolean := p_who in ('anon', 'service_role');
begin
  delete from app_auth.staff_write_hits;   -- a fresh minute, so a refusal is never that limit's
  select * into p from test_helpers.personas where who = p_who;
  perform set_config('request.jwt.claims', case when api then json_build_object('role', p_who)
    else json_build_object('sub', p.uid, 'role', 'authenticated', 'aal', p.aal) end::text, true);
  execute format('set local role %I', case when api then p_who else 'authenticated' end);
  begin
    execute 'select ' || p_call into v;
  exception when others then
    v := to_jsonb(sqlstate);
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v;
end $$;
create function test_helpers.is_not(got jsonb, code text) returns boolean language sql immutable as $$ select got is distinct from to_jsonb(code) $$;
create function test_helpers.seen(p_id uuid) returns timestamptz language sql as $$ select updated_at from accounts.invoices where id = p_id $$;
create function test_helpers.inv(p_number text) returns uuid language sql as $$ select id from accounts.invoices where number = p_number $$;
create function test_helpers.state(p_number text) returns text language sql as $$ select status from accounts.invoices where number = p_number $$;
create function test_helpers.logged(p_trace text) returns ops.audit_log language sql as $$ select * from ops.audit_log where trace_id = p_trace $$;
create function test_helpers.line(p_over jsonb default '{}') returns jsonb language sql as $$
  select '{"id":null,"description":"LINE80","description_ar":null,"kind":"other","quantity":2,"unit_price":50.25}'::jsonb || p_over $$;
create function test_helpers.save(p_who text, p_id uuid, p_seen timestamptz, p_lines jsonb, p_over jsonb default '{}', p_trace text default null) returns jsonb language sql as $$
  select test_helpers.call(p_who, format('public.admin_save_invoice(%L, %L, %L, %L, %L, %L, %L, %L, %L, %L, %L, %L)', p_id,
    a ->> 'org', a ->> 'currency', a ->> 'issue', a ->> 'due', a ->> 'from', a ->> 'to', a ->> 'tax', a ->> 'notes', p_lines, p_seen, p_trace))
    from (select '{"org":"80000000-0000-0000-0000-00000000000a","currency":"USD","issue":"2021-03-01","due":"2021-03-11","from":"2021-03-01","to":"2021-03-31","tax":0.14,"notes":"NOTE80"}'::jsonb || p_over as a) x $$;
create function test_helpers.send(p_who text, p_number text, p_to text default 'bills80@example.test', p_typed text default null, p_trace text default null) returns jsonb language sql as $$
  select test_helpers.call(p_who, format('public.admin_send_invoice(%L, %L, %L, %L, %L)', test_helpers.inv(p_number), coalesce(p_typed, p_number), p_to, test_helpers.seen(test_helpers.inv(p_number)), p_trace)) $$;
create function test_helpers.void(p_who text, p_number text, p_typed text, p_why text default 'WHY80', p_trace text default null) returns jsonb language sql as $$
  select test_helpers.call(p_who, format('public.admin_void_invoice(%L, %L, %L, %L, %L)', test_helpers.inv(p_number), p_typed, p_why, test_helpers.seen(test_helpers.inv(p_number)), p_trace)) $$;
create function test_helpers.pay(p_who text, p_number text, p_amount numeric, p_trace text default null) returns jsonb language sql as $$
  select test_helpers.call(p_who, format('public.admin_record_payment(%L, %L, ''2021-03-05'', ''cash'', ''REF80'', ''NOTE80 paid'', %L, %L)', test_helpers.inv(p_number), p_amount, test_helpers.seen(test_helpers.inv(p_number)), p_trace)) $$;
create function test_helpers.settle(p_who text, p_send text, p_arrived boolean, p_trace text default null) returns jsonb language sql as $$
  select test_helpers.call(p_who, format('public.admin_settle_invoice_send(%L, %L, %L)', p_send, p_arrived, p_trace)) $$;

-- ---- 1. who may call ----
do $$
declare p record; v jsonb; c text; want boolean; n int := 0; nobody constant text := '80000000-0000-0000-0000-0000000000ff';
begin
  for p in select who, case when active and aal = 'aal2' then role end as role from test_helpers.personas
           union all values ('anon', null), ('service_role', null) loop
    want := coalesce(p.role = any (array['superadmin', 'finance']), false);
    -- Each finds nothing to change.
    foreach c in array array[
      format('public.admin_save_invoice(%L, %L, ''USD'', ''2021-03-01'', ''2021-03-11'', null, null, 0, null, %L, now())', nobody, nobody, jsonb_build_array(test_helpers.line())),
      format('public.admin_void_invoice(%L, null, ''x'', now())', nobody), format('public.admin_record_payment(%L, 1, ''2021-03-05'', ''cash'', null, null, now())', nobody),
      'public.admin_void_payment(999999999, ''x'', now())', format('public.admin_send_invoice(%L, ''x'', ''x'', now())', nobody),
      format('public.admin_settle_invoice_send(%L, false)', nobody)] loop
      v := test_helpers.call(p.who, c);
      if test_helpers.is_not(v, case when want then 'PT404' else '42501' end) then raise exception 'CRITICAL: % and %: %', p.who, c, v; end if;
      n := n + 1;
    end loop;
    v := test_helpers.call(p.who, 'public.admin_invoice_form()');
    if (jsonb_typeof(v) = 'object') <> want or (not want and test_helpers.is_not(v, '42501')) then raise exception 'CRITICAL: % and the form: %', p.who, v; end if;
    v := test_helpers.call(p.who, 'public.admin_ask_money_run(''trace-80-run'')');
    if (jsonb_typeof(v) = 'object') <> want or (not want and test_helpers.is_not(v, '42501')) then raise exception 'CRITICAL: % and the money run: %', p.who, v; end if;
    v := test_helpers.call(p.who, format('public.admin_invoice_to_edit(%L)', nobody));
    if test_helpers.is_not(v, case when want or p.role is not distinct from 'advisor' then 'PT404' else '42501' end) then raise exception 'CRITICAL: % and one invoice: %', p.who, v; end if;
    -- The server's two.
    foreach c in array array[format('accounts.take_invoice_send(%L)', nobody), format('accounts.finish_invoice_send(%L, ''sent'')', nobody)] loop
      v := test_helpers.call(p.who, c);
      if p.who = 'service_role' then
        if v = '"42501"' then raise exception 'FAIL: the server is refused %', c; end if;
      elsif test_helpers.is_not(v, '42501') then raise exception 'CRITICAL: % runs %: %', p.who, c, v; end if;
    end loop;
  end loop;
  if (select count(*) from ops.audit_log where trace_id = 'trace-80-run' and action = 'money_run.asked' and area = 'finance') <> 2 then raise exception 'FAIL: who asked for the money run isn''t recorded'; end if;
  if exists (select 1 from ops.audit_log where action ~ '^(invoice|payment)[.]' and actor_id in (select uid from test_helpers.personas)) then raise exception 'FAIL: a call that changed nothing was recorded'; end if;
  raise notice 'PASS: % calls allowed or refused: owner and finance', n;
end $$;

-- ---- 2. drafts and their numbers ----
do $$
declare v jsonb; w jsonb; a ops.audit_log; r accounts.invoices; t timestamptz; first uuid; l bigint; m bigint;
begin
  v := test_helpers.call('finance', 'public.admin_invoice_form()');
  if v -> 'tax_rate' <> '0.14' or v -> 'due_days' <> '10' or v -> 'missing' <> '["bank_egp"]' or v ->> 'today' is null
     or not v -> 'clients' @> '[{"name":"CLIENT80 A","currency":"USD","has_email":true},{"name":"CLIENT80 B","currency":"EGP","has_email":false}]' or v::text ~ 'bills80|IBAN80' then raise exception 'FAIL: the form starts from %', v; end if;

  -- The current admin's nightly run, then this admin, then the current admin again: one after another, none twice.
  perform accounts.open_invoice('80000000-0000-0000-0000-00000000000a', 'USD', '2021-02-01', '2021-02-15', '2021-02-01', '2021-02-28', 0, null, true, 'nightly',
    '[{"description":"LINE80 charge","kind":"production","quantity":1,"unit_price":10,"ref":"item:80"},{"description":"LINE80 pack","kind":"credits","quantity":1,"unit_price":5,"ref":"pack:80"}]');
  v := test_helpers.save('finance', null, null, jsonb_build_array(test_helpers.line(), test_helpers.line('{"quantity":1.5,"unit_price":-10.01,"kind":"addon","description":" LINE80 less ","description_ar":" "}')), '{}', 'trace-80-drafted');
  perform accounts.open_invoice('80000000-0000-0000-0000-00000000000b', 'EGP', '2021-02-01', null, null, null, 0, null, false, 'current admin', '[{"description":"LINE80","unit_price":1}]');
  if v ->> 'number' is distinct from 'NM-2021-0002' or test_helpers.inv('NM-2021-0001') is null or test_helpers.inv('NM-2021-0003') is null then raise exception 'CRITICAL: the numbers aren''t one row of numbers: %', v; end if;
  first := (v ->> 'id')::uuid;
  select * into r from accounts.invoices where id = first;
  -- 2 x 50.25 = 100.50; 1.5 x -10.01 = -15.015, so -15.02; 85.48 and 14% = 11.97.
  if r.status <> 'draft' or r.subtotal <> 85.48 or r.tax <> 11.97 or r.total <> 97.45 or r.auto_drafted or r.created_by is distinct from 'Staff finance' or r.notes <> 'NOTE80' or r.sent_at is not null
     or (select string_agg(description || '|' || coalesce(description_ar, '-') || '|' || kind || '|' || coalesce(ref, '-'), ' ' order by sort) from accounts.invoice_lines where invoice_id = first)
        <> 'LINE80|-|other|- LINE80 less|-|addon|-' then raise exception 'FAIL: the draft: %', r; end if;
  a := test_helpers.logged('trace-80-drafted');
  if a.action is distinct from 'invoice.drafted' or a.target <> 'NM-2021-0002' or a.area <> 'finance' or a.entity_id <> first::text or a.actor_id is distinct from '00000000-0000-0000-0000-0000000080b3'
     or a.before is not null or a.after ->> 'total' <> '97.45' or a.after ->> 'lines' <> '2' then raise exception 'CRITICAL: its audit row: %', a; end if;

  -- The same again changes nothing.
  select jsonb_agg(jsonb_build_object('id', id, 'description', description, 'description_ar', description_ar, 'kind', kind, 'quantity', quantity, 'unit_price', unit_price) order by sort) into w from accounts.invoice_lines where invoice_id = first;
  v := test_helpers.save('finance', first, test_helpers.seen(first), w, '{}', 'trace-80-same');
  if v ->> 'changed' is distinct from 'false' or (test_helpers.logged('trace-80-same')).id is not null then raise exception 'FAIL: the same again: %', v; end if;

  -- A changed line of the nightly draft keeps what it bills; one taken off no longer does; a typed one bills nothing.
  first := test_helpers.inv('NM-2021-0001');
  select id into l from accounts.invoice_lines where invoice_id = first and ref = 'item:80';
  v := test_helpers.save('superadmin', first, test_helpers.seen(first), jsonb_build_array(test_helpers.line(jsonb_build_object('id', l, 'unit_price', 12)), test_helpers.line()), '{"notes":null,"tax":0,"issue":"2021-02-01"}', 'trace-80-changed');
  if v ->> 'number' is distinct from 'NM-2021-0001' or v ->> 'changed' <> 'true'
     or (select string_agg(coalesce(ref, '-') || unit_price, ' ' order by sort) from accounts.invoice_lines where invoice_id = first) <> 'item:8012.00 -50.25'
     or (select (total, due_date, auto_drafted)::text from accounts.invoices where id = first) <> '(124.50,2021-03-11,t)' then raise exception 'CRITICAL: a changed draft: % %', v, (select array_agg(x) from accounts.invoice_lines x where invoice_id = first); end if;
  a := test_helpers.logged('trace-80-changed');
  if a.action is distinct from 'invoice.draft_changed' or a.before ->> 'total' <> '15.00' or a.after ->> 'total' <> '124.50' or a.after ? '_changed' then raise exception 'CRITICAL: its audit row: %', a; end if;
  -- A changed note: only that it changed.
  perform test_helpers.save('finance', test_helpers.inv('NM-2021-0002'), test_helpers.seen(test_helpers.inv('NM-2021-0002')), w, '{"notes":"NOTE80 new"}', 'trace-80-note');
  a := test_helpers.logged('trace-80-note');
  if a.after -> '_changed' is distinct from '["notes"]' or a::text ~ 'NOTE80' then raise exception 'CRITICAL: a note''s words are in its audit row: %', a; end if;
  -- Another invoice's line, and one twice.
  select id into l from accounts.invoice_lines where invoice_id = test_helpers.inv('NM-2021-0002') order by sort limit 1;
  select id into m from accounts.invoice_lines where invoice_id = first order by sort limit 1;
  if test_helpers.is_not(test_helpers.save('superadmin', first, test_helpers.seen(first), jsonb_build_array(test_helpers.line(jsonb_build_object('id', l)))), '22023')
     or test_helpers.is_not(test_helpers.save('superadmin', first, test_helpers.seen(first), jsonb_build_array(test_helpers.line(jsonb_build_object('id', m)), test_helpers.line(jsonb_build_object('id', m)))), '22023')
     or test_helpers.is_not(test_helpers.save('superadmin', null, null, jsonb_build_array(test_helpers.line(jsonb_build_object('id', m)))), '22023')
     or test_helpers.is_not(test_helpers.save('superadmin', first, test_helpers.seen(first), jsonb_build_array(test_helpers.line() || '{"ref":"pack:80"}')), '22023') then raise exception 'CRITICAL: a line bills what it shouldn''t'; end if;
  -- Somebody else first; another client.
  t := test_helpers.seen(first) - interval '1 microsecond';
  if test_helpers.is_not(test_helpers.save('superadmin', first, t, jsonb_build_array(test_helpers.line())), 'PT409')
     or test_helpers.is_not(test_helpers.save('superadmin', first, test_helpers.seen(first), jsonb_build_array(test_helpers.line()), '{"org":"80000000-0000-0000-0000-00000000000b"}'), 'PT409')
     or test_helpers.is_not(test_helpers.save('superadmin', null, null, jsonb_build_array(test_helpers.line()), '{"org":"80000000-0000-0000-0000-0000000000ff"}'), 'PT404') then raise exception 'CRITICAL: saved over somebody else''s change, or to another client'; end if;
  if (select next_number from accounts.invoice_counters where year = 2021) <> 4 then raise exception 'CRITICAL: a refused invoice used a number'; end if;
  raise notice 'PASS: one row of numbers with the current admin; a draft keeps its number and what its lines bill';
end $$;

-- ---- 3. sending ----
do $$
declare v jsonb; s text; s2 text; a ops.audit_log; n constant text := 'NM-2021-0002'; id_ uuid := test_helpers.inv('NM-2021-0002');
begin
  -- Nothing goes while a printed detail is missing, the number is wrong, or the address isn't the one shown.
  if test_helpers.is_not(test_helpers.send('finance', n), 'PT409') then raise exception 'CRITICAL: sent with no bank account on it'; end if;
  update accounts.price_book set value = '{"iban":"IBAN80"}' where key = 'invoice_bank_egp';
  if test_helpers.is_not(test_helpers.send('finance', n, 'bills80@example.test', 'NM-2021-0003'), '22023') or test_helpers.is_not(test_helpers.send('finance', n, 'other80@example.test'), 'PT409')
     or test_helpers.is_not(test_helpers.send('finance', 'NM-2021-0003', null), 'PT409')
     or test_helpers.is_not(test_helpers.call('finance', format('public.admin_send_invoice(%L, %L, ''bills80@example.test'', %L)', id_, n, test_helpers.seen(id_) - interval '1 second')), 'PT409') then raise exception 'CRITICAL: sent without the number, or to another address'; end if;
  if exists (select 1 from accounts.invoice_sends where invoice_id = id_) or test_helpers.state(n) <> 'draft' then raise exception 'CRITICAL: a refused sending left something'; end if;

  v := test_helpers.send('finance', n, 'bills80@example.test', n, 'trace-80-send');
  s := v ->> 'send_id';
  if s is null or v ->> 'status' <> 'overdue' or (select sent_at from accounts.invoices where id = id_) is null then raise exception 'FAIL: the claim: %', v; end if;
  a := test_helpers.logged('trace-80-send');
  if a.action is distinct from 'invoice.send_asked' or a.after ->> 'status' <> 'overdue' then raise exception 'CRITICAL: its audit row: %', a; end if;
  -- Neither admin can send, change or void it now.
  if test_helpers.is_not(test_helpers.send('superadmin', n), 'PT409') or test_helpers.is_not(test_helpers.void('superadmin', n, n), 'PT409')
     or test_helpers.is_not(test_helpers.save('superadmin', id_, test_helpers.seen(id_), jsonb_build_array(test_helpers.line())), 'PT409') then raise exception 'CRITICAL: an invoice on its way was sent, changed or voided'; end if;
  v := test_helpers.call('advisor', format('public.admin_invoice_to_edit(%L)', id_));
  if v ->> 'number' <> n or v #>> '{send,state}' is distinct from 'asked' or v #>> '{send,id}' <> s or v ->> 'updated_at' is null then raise exception 'FAIL: the read: %', v; end if;

  -- Taken once.
  v := test_helpers.call('service_role', format('accounts.take_invoice_send(%L)', s));
  if v is distinct from jsonb_build_object('invoice_id', id_, 'number', n, 'sent_to', 'bills80@example.test') then raise exception 'FAIL: taken: %', v; end if;
  if test_helpers.call('service_role', format('accounts.take_invoice_send(%L)', s)) is not null then raise exception 'CRITICAL: taken twice'; end if;
  -- It may be on its way.
  if test_helpers.is_not(test_helpers.settle('finance', s, false), 'PT409') or test_helpers.is_not(test_helpers.settle('finance', s, true), 'PT409') then raise exception 'CRITICAL: settled while it may be on its way'; end if;
  -- Failed: a draft again, and it can be sent again.
  v := test_helpers.call('service_role', format('accounts.finish_invoice_send(%L, ''failed'', ''email_400'')', s));
  if v is distinct from '{"state":"failed","status":"draft"}' or (select sent_at from accounts.invoices where id = id_) is not null then raise exception 'FAIL: failed: %', v; end if;
  -- Said once.
  v := test_helpers.call('service_role', format('accounts.finish_invoice_send(%L, ''sent'')', s));
  if v is distinct from '{"state":"failed","status":"draft"}' then raise exception 'CRITICAL: the server changed its mind: %', v; end if;

  -- Unknown: it waits for a person, and nothing is sent meanwhile.
  s2 := test_helpers.send('superadmin', n) ->> 'send_id';
  perform test_helpers.call('service_role', format('accounts.take_invoice_send(%L)', s2));
  v := test_helpers.call('service_role', format('accounts.finish_invoice_send(%L, ''unknown'', ''NOT a code'')', s2));
  if v is distinct from '{"state":"unknown","status":"overdue"}' or (select code from accounts.invoice_sends where id = s2::uuid) is not null then raise exception 'FAIL: unknown: %', v; end if;
  if test_helpers.is_not(test_helpers.send('superadmin', n), 'PT409') or test_helpers.is_not(test_helpers.void('superadmin', n, n), 'PT409') then raise exception 'CRITICAL: sent or voided while nobody knows'; end if;
  v := test_helpers.settle('finance', s2, false, 'trace-80-settled');
  if v ->> 'status' is distinct from 'draft' or test_helpers.is_not(test_helpers.settle('finance', s2, false), 'PT409') or (test_helpers.logged('trace-80-settled')).action is distinct from 'invoice.not_sent' then raise exception 'FAIL: settled: %', v; end if;

  -- Never taken: it can't have arrived, and once a person says so the server can't take it.
  s := test_helpers.send('finance', n) ->> 'send_id';
  if test_helpers.is_not(test_helpers.settle('finance', s, true), 'PT409') then raise exception 'CRITICAL: arrived without leaving'; end if;
  perform test_helpers.settle('finance', s, false);
  if test_helpers.call('service_role', format('accounts.take_invoice_send(%L)', s)) is not null then raise exception 'CRITICAL: taken after it was called back'; end if;
  -- The one called back stays so when the invoice is sent again.
  s2 := s;
  s := test_helpers.send('finance', n) ->> 'send_id';
  if test_helpers.call('service_role', format('accounts.take_invoice_send(%L)', s2)) is not null then raise exception 'CRITICAL: a settled sending was taken'; end if;
  -- Too late.
  update accounts.invoice_sends set asked_at = now() - interval '6 minutes' where id = s::uuid;
  if test_helpers.call('service_role', format('accounts.take_invoice_send(%L)', s)) is not null then raise exception 'CRITICAL: an old asking was taken'; end if;
  perform test_helpers.settle('finance', s, false);
  -- Taken and never answered: after two minutes a person can say it arrived.
  s := test_helpers.send('finance', n) ->> 'send_id';
  perform test_helpers.call('service_role', format('accounts.take_invoice_send(%L)', s));
  update accounts.invoice_sends set taken_at = now() - interval '3 minutes' where id = s::uuid;
  v := test_helpers.settle('finance', s, true);
  if v ->> 'status' is distinct from 'overdue' or (select state from accounts.invoice_sends where id = s::uuid) <> 'sent' then raise exception 'FAIL: arrived: %', v; end if;
  -- Voided in the current admin while it waits: nothing is sent, it can be settled, and it stays void.
  s := test_helpers.send('finance', 'NM-2021-0001') ->> 'send_id';
  update accounts.invoices set status = 'void', void_reason = 'WHY80', voided_at = now() where number = 'NM-2021-0001';
  if test_helpers.call('service_role', format('accounts.take_invoice_send(%L)', s)) is not null then raise exception 'CRITICAL: a void invoice was taken to send'; end if;
  if test_helpers.settle('finance', s, false) ->> 'status' is distinct from 'void' then raise exception 'FAIL: a void invoice came back'; end if;
  begin
    delete from accounts.invoice_sends where invoice_id = id_;
    raise exception 'CRITICAL: a sending can be deleted';
  exception when restrict_violation then null;
  end;
  raise notice 'PASS: a sending is claimed, taken and settled once';
end $$;

-- ---- 4. payments and voids. NM-2021-0002 is 97.45, sent and late. ----
do $$
declare v jsonb; w jsonb; a ops.audit_log; n constant text := 'NM-2021-0002'; id_ uuid := test_helpers.inv('NM-2021-0002'); p bigint; q bigint;
begin
  if test_helpers.is_not(test_helpers.pay('finance', 'NM-2021-0003', 1), 'PT409') or test_helpers.is_not(test_helpers.pay('finance', 'NM-2021-0001', 1), 'PT409') then raise exception 'CRITICAL: a draft or a void invoice was paid'; end if;
  if test_helpers.is_not(test_helpers.pay('finance', n, 97.46), 'PT409') then raise exception 'CRITICAL: more than is owed'; end if;
  v := test_helpers.pay('finance', n, 40, 'trace-80-paid');
  p := (v ->> 'id')::bigint;
  if v ->> 'status' is distinct from 'partly_paid' or (select (amount, currency, method, reference, note, recorded_by, paid_on)::text from accounts.payments where id = p) <> '(40.00,USD,cash,REF80,"NOTE80 paid","Staff finance",2021-03-05)' then raise exception 'FAIL: part paid: %', v; end if;
  a := test_helpers.logged('trace-80-paid');
  if a.action is distinct from 'payment.recorded' or a.target <> n or a.after ->> 'amount' <> '40' or a.after ->> 'status' <> 'partly_paid' or a.before <> '{"status":"overdue"}' then raise exception 'CRITICAL: its audit row: %', a; end if;
  if test_helpers.is_not(test_helpers.pay('finance', n, 57.46), 'PT409') then raise exception 'CRITICAL: more than is still owed'; end if;
  v := test_helpers.pay('superadmin', n, 57.45);
  q := (v ->> 'id')::bigint;
  if v ->> 'status' is distinct from 'paid' or test_helpers.is_not(test_helpers.pay('superadmin', n, 0.01), 'PT409') then raise exception 'FAIL: paid: %', v; end if;
  -- An invoice with a payment on it stays.
  if test_helpers.is_not(test_helpers.void('superadmin', n, n), 'PT409') then raise exception 'CRITICAL: a paid invoice was voided'; end if;
  if test_helpers.is_not(test_helpers.call('finance', format('public.admin_void_payment(%s, ''WHY80'', %L)', q, test_helpers.seen(id_) - interval '1 second')), 'PT409') then raise exception 'CRITICAL: voided over somebody else''s change'; end if;
  v := test_helpers.call('finance', format('public.admin_void_payment(%s, '' WHY80 pay '', %L, ''trace-80-unpaid'')', q, test_helpers.seen(id_)));
  a := test_helpers.logged('trace-80-unpaid');
  if v ->> 'status' is distinct from 'partly_paid' or (select void_reason || voided_by from accounts.payments where id = q) is distinct from 'WHY80 payStaff finance'
     or a.action is distinct from 'payment.voided' or a.before ->> 'amount' <> '57.45' or a.after <> '{"status":"partly_paid","why":"WHY80 pay"}' then raise exception 'CRITICAL: a voided payment: % %', v, a; end if;
  if test_helpers.is_not(test_helpers.call('finance', format('public.admin_void_payment(%s, ''x'', %L)', q, test_helpers.seen(id_))), 'PT409') then raise exception 'FAIL: voided twice'; end if;
  v := test_helpers.call('finance', format('public.admin_void_payment(%s, ''x'', %L)', p, test_helpers.seen(id_)));
  if v ->> 'status' is distinct from 'overdue' then raise exception 'FAIL: nothing paid: %', v; end if;
  -- One that was sent needs its number; a draft doesn't.
  if test_helpers.is_not(test_helpers.void('finance', n, null), '22023') or test_helpers.is_not(test_helpers.void('finance', n, 'NM-2021-0003'), '22023') then raise exception 'CRITICAL: voided without its number'; end if;
  v := test_helpers.void('finance', n, n, ' WHY80 inv ', 'trace-80-void');
  a := test_helpers.logged('trace-80-void');
  if v ->> 'status' is distinct from 'void' or (select void_reason || voided_by from accounts.invoices where id = id_) is distinct from 'WHY80 invStaff finance'
     or a.action is distinct from 'invoice.voided' or a.after ->> 'why' <> 'WHY80 inv' or a.after ->> 'total' <> '97.45' then raise exception 'CRITICAL: a voided invoice: % %', v, a; end if;
  if test_helpers.is_not(test_helpers.void('finance', n, n), 'PT409') or test_helpers.void('finance', 'NM-2021-0003', null) ->> 'status' is distinct from 'void' then raise exception 'FAIL: voided twice, or a draft not at all'; end if;
  -- Its number is never given again.
  w := test_helpers.save('finance', null, null, jsonb_build_array(test_helpers.line()));
  if w ->> 'number' is distinct from 'NM-2021-0004' or (select count(*) from accounts.invoices where number like 'NM-2021-%') <> 4 then raise exception 'CRITICAL: a void invoice''s number was used again: %', w; end if;
  -- Paid while nobody knows whether the email arrived: it can't be a draft again.
  w := test_helpers.send('finance', 'NM-2021-0004');
  perform test_helpers.call('service_role', format('accounts.take_invoice_send(%L)', w ->> 'send_id'));
  perform test_helpers.pay('finance', 'NM-2021-0004', 1);
  v := test_helpers.call('service_role', format('accounts.finish_invoice_send(%L, ''failed'')', w ->> 'send_id'));
  if v is distinct from '{"state":"failed","status":"partly_paid"}' then raise exception 'CRITICAL: a paid invoice became a draft: %', v; end if;
  raise notice 'PASS: payments never pass what is owed; voids keep the row and its number';
end $$;

-- ---- 5. who sees the history, and nothing personal in it ----
do $$
declare v jsonb; w text; q constant text := '(select coalesce(jsonb_agg(x), ''[]'') from app_auth.read_audit_log() x where x.action ~ ''^(invoice|payment|money_run)[.]'')';
begin
  if exists (select 1 from ops.audit_log l where to_jsonb(l)::text ~ 'NOTE80|CLIENT80|LINE80|REF80|IBAN80|bills80') then raise exception 'CRITICAL: a note, a line, a client''s name or an address is in the audit log'; end if;
  foreach w in array array['ops', 'sales', 'tech', 'marketing', 'read_only'] loop
    v := test_helpers.call(w, q);
    if v::text ~ 'WHY80|97.45' then raise exception 'CRITICAL: % reads the invoices'' history: %', w, v; end if;
  end loop;
  v := test_helpers.call('finance', q);
  if jsonb_typeof(v) <> 'array' or v::text !~ '97.45' or v::text !~ 'WHY80' then raise exception 'FAIL: finance reads %', v; end if;
  raise notice 'PASS: only who sees money reads the figures and the reasons';
end $$;

-- ---- 6. arguments, after access ----
do $$
declare s text; o jsonb; l jsonb; big text := repeat('x', 2001); one jsonb := jsonb_build_array(test_helpers.line());
begin
  foreach o in array array['{"org":null}', '{"currency":null}', '{"currency":"EUR"}', '{"issue":null}', '{"issue":"2019-12-31"}', '{"issue":"2999-01-01","due":"2999-01-02"}', '{"due":null}', '{"due":"2021-02-28"}', '{"due":"2041-01-01"}',
    '{"from":null}', '{"to":null}', '{"to":"2021-02-01"}', '{"from":"2019-01-01"}', '{"tax":null}', '{"tax":-0.1}', '{"tax":14}', '{"tax":"NaN"}', '{"tax":0.12345}', jsonb_build_object('notes', big)::text]::jsonb[] loop
    if test_helpers.is_not(test_helpers.save('superadmin', null, null, one, o), '22023') then raise exception 'FAIL: % isn''t refused as a bad argument', o; end if;
    if test_helpers.is_not(test_helpers.save('ops', null, null, one, o), '42501') then raise exception 'CRITICAL: a refused caller''s arguments were looked at first: %', o; end if;
  end loop;
  foreach o in array array['{"description":" "}', '{"description":null}', '{"description":5}', jsonb_build_object('description', repeat('x', 301))::text, '{"description_ar":5}', '{"kind":"odd"}', '{"kind":null}', '{"quantity":0}', '{"quantity":"1"}', '{"quantity":null}',
    '{"quantity":100001}', '{"quantity":1.0001}', '{"unit_price":1.005}', '{"unit_price":"1"}', '{"unit_price":100000001}', '{"unit_price":-1}', '{"id":-1}', '{"id":1.5}', '{"id":"1"}', '{"extra":1}', '{"quantity":100000,"unit_price":100000000}']::jsonb[] loop
    if test_helpers.is_not(test_helpers.save('superadmin', null, null, jsonb_build_array(test_helpers.line(o))), '22023') then raise exception 'FAIL: a line with % isn''t refused', o; end if;
  end loop;
  foreach l in array array['[]', '{}', '5', '[5]', '[null]', '[{}]']::jsonb[] loop
    if test_helpers.is_not(test_helpers.save('superadmin', null, null, l), '22023') then raise exception 'FAIL: the lines % aren''t refused', l; end if;
  end loop;
  if test_helpers.is_not(test_helpers.save('superadmin', null, null, (select jsonb_agg(test_helpers.line()) from generate_series(1, 61))), '22023')
     or test_helpers.is_not(test_helpers.save('superadmin', null, null, null), '22023') or test_helpers.is_not(test_helpers.save('superadmin', null, now(), one), '22023')
     or test_helpers.is_not(test_helpers.save('superadmin', gen_random_uuid(), null, one), '22023') then raise exception 'FAIL: too many lines, none, or a time without an invoice'; end if;
  foreach s in array array[
    'admin_void_invoice(null, null, ''x'', now())', 'admin_void_invoice(gen_random_uuid(), null, '' '', now())', 'admin_void_invoice(gen_random_uuid(), null, ''x'', null)', 'admin_void_invoice(gen_random_uuid(), null, repeat(''x'', 2001), now())',
    'admin_record_payment(null, 1, ''2021-03-05'', ''cash'', null, null, now())', 'admin_record_payment(gen_random_uuid(), 0, ''2021-03-05'', ''cash'', null, null, now())', 'admin_record_payment(gen_random_uuid(), ''NaN'', ''2021-03-05'', ''cash'', null, null, now())',
    'admin_record_payment(gen_random_uuid(), 1.005, ''2021-03-05'', ''cash'', null, null, now())', 'admin_record_payment(gen_random_uuid(), 1, ''2999-03-05'', ''cash'', null, null, now())', 'admin_record_payment(gen_random_uuid(), 1, null, ''cash'', null, null, now())',
    'admin_record_payment(gen_random_uuid(), 1, ''2021-03-05'', ''odd'', null, null, now())', 'admin_record_payment(gen_random_uuid(), 1, ''2021-03-05'', ''cash'', repeat(''x'', 201), null, now())', 'admin_record_payment(gen_random_uuid(), 1, ''2021-03-05'', ''cash'', null, repeat(''x'', 2001), now())',
    'admin_void_payment(null, ''x'', now())', 'admin_void_payment(1, null, now())', 'admin_void_payment(1, ''x'', null)', 'admin_send_invoice(null, ''x'', ''x'', now())', 'admin_send_invoice(gen_random_uuid(), ''x'', ''x'', null)',
    'admin_settle_invoice_send(null, true)', 'admin_settle_invoice_send(gen_random_uuid(), null)'] loop
    if test_helpers.is_not(test_helpers.call('superadmin', 'public.' || s), '22023') then raise exception 'FAIL: % isn''t refused as a bad argument', s; end if;
    if test_helpers.is_not(test_helpers.call('ops', 'public.' || s), '42501') then raise exception 'CRITICAL: a refused caller''s arguments were looked at first: %', s; end if;
  end loop;
  if test_helpers.is_not(test_helpers.call('service_role', 'accounts.finish_invoice_send(gen_random_uuid(), ''odd'')'), '22023') or test_helpers.is_not(test_helpers.call('service_role', 'accounts.finish_invoice_send(gen_random_uuid(), ''sent'')'), 'PT404') then raise exception 'FAIL: the server''s arguments'; end if;
  raise notice 'PASS: bad arguments and missing rows refused, access first';
end $$;

-- ---- 7. another apply ----
create view test_helpers.now_is as
  select p.oid::regprocedure::text as k, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') || p.proowner as v
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace, 'accounts'::regnamespace) and p.prokind = 'f'
  union all
  select 'rows', (select count(*) from ops.audit_log) || ' ' || (select count(*) from accounts.invoices) || ' ' || (select count(*) from accounts.invoice_sends)
  union all
  select 'table', coalesce(c.relacl::text, '') || c.relrowsecurity from pg_class c where c.oid = 'accounts.invoice_sends'::regclass;
create table test_helpers.was as select * from test_helpers.now_is;

\ir ../migrations/20261231400000_invoices_edit.sql

do $$
begin
  if exists (select * from test_helpers.was except select * from test_helpers.now_is) or exists (select * from test_helpers.now_is except select * from test_helpers.was) then
    raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
