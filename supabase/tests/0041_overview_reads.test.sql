-- 0041_overview_reads.test.sql
-- Migration 20261228180000_overview_reads.sql (A6: public.admin_ops_alerts and public.admin_audit_log).
-- Runs with either default privileges, like 0034: it reads as a Data API role only through the two.
-- Proves:
--   1. each refuses with 42501: aal1, no aal, a switched-off profile, no profile, a brand user, a
--      non-user token, no sub, empty claims, anon and the service role; and each of the ten roles is
--      allowed or refused as the owner's table says (typed here, and compared with A2's table);
--   2. alerts: which kinds each role gets, and no amount, person or unknown kind for a role that may
--      not see it, in the title or the body; newest first; the limit; nothing else returned;
--   3. the change log: exactly read_audit_log()'s rows for every role, rows with no area for the owner
--      only, no cross-area leak, amounts blanked, who did it for every role, whose profile changed for HR and the owner;
--   4. its period (Cairo days), actor, kind and paging, past read_audit_log's 500-row cap, and the
--      refused arguments (22023), after the access check;
--   5. owners, SECURITY DEFINER, search_path, EXECUTE; no table grant; another apply changes nothing.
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
  ('00000000-0000-0000-0000-0000000041a0'), ('00000000-0000-0000-0000-0000000041a1'), ('00000000-0000-0000-0000-0000000041c0'), ('00000000-0000-0000-0000-0000000041b0'), ('00000000-0000-0000-0000-0000000041b1'), ('00000000-0000-0000-0000-0000000041b2'), ('00000000-0000-0000-0000-0000000041b3'), ('00000000-0000-0000-0000-0000000041b4'), ('00000000-0000-0000-0000-0000000041b5'), ('00000000-0000-0000-0000-0000000041b6'), ('00000000-0000-0000-0000-0000000041b7'), ('00000000-0000-0000-0000-0000000041b8'), ('00000000-0000-0000-0000-0000000041b9');
insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-0000000041f1', 'brand-41', 'Brand 41', 'draft');
insert into public.models (id, brand_id, slug, name_en, name_ar) values
  ('00000000-0000-0000-0000-0000000041f2', '00000000-0000-0000-0000-0000000041f1', 'model-41', 'Model 41', 'Model 41');
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000041a1', '00000000-0000-0000-0000-0000000041f1', 'brand_admin', null, true, 'Brand Person 41'),
  ('00000000-0000-0000-0000-0000000041c0', null, null, 'superadmin', false, 'Off Person 41'),
  ('00000000-0000-0000-0000-0000000041b0', null, null, 'superadmin', true, 'Staff superadmin 41'),
  ('00000000-0000-0000-0000-0000000041b1', null, null, 'ops', true, 'Staff ops 41'),
  ('00000000-0000-0000-0000-0000000041b2', null, null, 'sales', true, 'Staff sales 41'),
  ('00000000-0000-0000-0000-0000000041b3', null, null, 'finance', true, 'Staff finance 41'),
  ('00000000-0000-0000-0000-0000000041b4', null, null, 'artist', true, 'Staff artist 41'),
  ('00000000-0000-0000-0000-0000000041b5', null, null, 'tech', true, 'Staff tech 41'),
  ('00000000-0000-0000-0000-0000000041b6', null, null, 'advisor', true, 'Staff advisor 41'),
  ('00000000-0000-0000-0000-0000000041b7', null, null, 'marketing', true, 'Staff marketing 41'),
  ('00000000-0000-0000-0000-0000000041b8', null, null, 'hr', true, 'Staff hr 41'),
  ('00000000-0000-0000-0000-0000000041b9', null, null, 'read_only', true, 'Staff read_only 41');

create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into test_helpers.personas values
  ('no profile', '{"sub":"00000000-0000-0000-0000-0000000041a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin', '{"sub":"00000000-0000-0000-0000-0000000041c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin', '{"sub":"00000000-0000-0000-0000-0000000041b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal', '{"sub":"00000000-0000-0000-0000-0000000041b0","role":"authenticated"}', null),
  ('superadmin, anon role', '{"sub":"00000000-0000-0000-0000-0000000041b0","role":"anon","aal":"aal2"}', null),
  ('aal2, no sub', '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims', '{}', null),
  ('brand user', '{"sub":"00000000-0000-0000-0000-0000000041a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin', '{"sub":"00000000-0000-0000-0000-0000000041b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops', '{"sub":"00000000-0000-0000-0000-0000000041b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales', '{"sub":"00000000-0000-0000-0000-0000000041b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance', '{"sub":"00000000-0000-0000-0000-0000000041b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist', '{"sub":"00000000-0000-0000-0000-0000000041b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech', '{"sub":"00000000-0000-0000-0000-0000000041b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor', '{"sub":"00000000-0000-0000-0000-0000000041b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing', '{"sub":"00000000-0000-0000-0000-0000000041b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr', '{"sub":"00000000-0000-0000-0000-0000000041b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only', '{"sub":"00000000-0000-0000-0000-0000000041b9","role":"authenticated","aal":"aal2"}', 'read_only');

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

-- Alerts, in the words the Nmesis admin and the Studio write, the newest last.
-- An unknown kind can't be written past the table's own check, so the check goes, for this test only.
delete from ops.alerts;
alter table ops.alerts drop constraint alerts_kind_check;
insert into ops.alerts (at, kind, level, title, body, detail, read_at) values
  (now() - interval '20 min', 'pictures_down', 'bad', 'Brand 41 Model 41 stopped working', 'Its last 3 picture checks all failed, starting 2026-12-01 10:00 UTC.', '{"secret":"d41"}', now()),
  (now() - interval '19 min', 'pictures_up', 'info', 'Brand 41 Model 41 is working again', 'Its pictures are loading.', null, null),
  (now() - interval '18 min', 'unusual', 'warning', 'Unusual activity: Brand 41', 'had 3 opens by 3 pm; a normal Monday has 1,250 by then.', null, null),
  (now() - interval '17 min', 'budget_80', 'warning', 'AWS spend has passed 80% of the monthly budget', 'USD 812.40 of a USD 1000.00 budget', '{"actual":812.4}', null),
  (now() - interval '16 min', 'budget_100', 'bad', 'AWS spend has passed the monthly budget', 'USD 1012.40 of a USD 1000.00 budget', null, null),
  (now() - interval '15 min', 'contract_soon', 'warning', 'Client 41''s contract ends in 9 days', 'It ends on 2027-01-06.', null, null),
  (now() - interval '14 min', 'contract_ended', 'bad', 'Client 41''s contract has ended', 'It ended on 2026-12-27.', null, null),
  (now() - interval '13 min', 'trial_soon', 'warning', 'Client 41''s trial ends tomorrow', 'After that day they can''t generate.', null, null),
  (now() - interval '12 min', 'trial_ended', 'bad', 'Client 41''s trial ended today', 'Switch them to Active.', null, null),
  (now() - interval '11 min', 'invoice_overdue', 'warning', 'Client 41 is 3 days late on INV-41', '$2,736.00 of INV-41 was due on 2026-12-20.', null, null),
  (now() - interval '10 min', 'invoice_past_due', 'bad', 'Client 41''s contract is now past due', 'INV-41 has been unpaid for 14 days.', null, null),
  (now() - interval '9 min', 'studio_error', 'bad', 'N-Gen: Server error (500) at POST /api/x', 'A person got an error answer. Error: TypeError: Person Fortyone broke it Company: org-41 Group ab: search', null, null),
  (now() - interval '8 min', 'studio_credit', 'bad', 'N-Gen: A credit charge was not written', 'An action went through. Company: org-41 Group cd: search', null, null),
  (now() - interval '7 min', 'test', 'info', 'Test alert from Nmesis', 'Sent by Person Fortyone from Settings.', null, null),
  (now() - interval '6 min', 'new_kind', 'bad', 'Unknown kind 41', 'Unknown body 41', null, null),
  -- Words that don't fit their kind: an amount or a person where none should be.
  (now() - interval '5 min', 'pictures_down', 'bad', 'Brand 41 owes AED 900', 'plain', null, null),
  (now() - interval '4 min', 'unusual', 'bad', 'Unusual activity: The site', 'Ask someone@client-41.test about it', null, null),
  (now() - interval '3 min', 'unusual', 'bad', 'Unusual activity: Brand 41', 'Call +201000000041', null, null);

-- ---- 1. who may call ----
do $$
declare c record; p record; st text; want boolean; n int := 0;
begin
  for c in select * from (values
    ('system',  'select * from public.admin_ops_alerts()',  array['superadmin', 'ops', 'tech']),
    ('changes', 'select * from public.admin_audit_log()',   array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech',
                                                                  'advisor', 'marketing', 'hr', 'read_only'])) v(area, call, allowed) loop
    for p in select who, role from test_helpers.personas union all values ('anon', null), ('service_role', null) loop
      want := coalesce(p.role = any (c.allowed), false);
      if p.role is not null and want is distinct from (select x.access in ('r', 'rw') from app_auth.role_area_access x
                                                        where x.role::text = p.role and x.area = c.area) then
        raise exception 'FAIL: the owner''s table for % and % is not the one this test types', p.role, c.area;
      end if;
      perform test_helpers.be(p.who);
      st := test_helpers.state(c.call);
      perform test_helpers.back();
      if want and st <> '' then raise exception 'FAIL: % refused % (state %)', c.call, p.who, st; end if;
      if not want and st <> '42501' then
        raise exception 'CRITICAL: % let % read (state %)', c.call, p.who, coalesce(nullif(st, ''), 'ok');
      end if;
      n := n + 1;
    end loop;
  end loop;
  raise notice 'PASS: % callers allowed or refused as the owner''s table says', n;
end $$;

-- ---- 2. alerts ----
do $$
declare got text; r record; n int;
begin
  -- The owner: every row, whole, newest first.
  perform test_helpers.be('superadmin');
  select string_agg(kind, ',' order by o) into got
    from (select kind, row_number() over () o from public.admin_ops_alerts(50)) x;
  if got <> 'unusual,unusual,pictures_down,new_kind,test,studio_credit,studio_error,invoice_past_due,invoice_overdue,'
         || 'trial_ended,trial_soon,contract_ended,contract_soon,budget_100,budget_80,unusual,pictures_up,pictures_down' then
    raise exception 'FAIL: the owner got %', got;
  end if;
  if exists (select 1 from public.admin_ops_alerts(50) where body is null) then raise exception 'FAIL: a body withheld from the owner'; end if;
  if (select count(*) from public.admin_ops_alerts()) <> 10 or (select count(*) from public.admin_ops_alerts(3)) <> 3 then
    raise exception 'FAIL: the limit'; end if;
  if (select count(*) from public.admin_ops_alerts(50) where read) <> 1 then raise exception 'FAIL: read or not'; end if;

  -- Ops reads clients, tech doesn't; neither reads finance, money or staff.
  perform test_helpers.be('ops');
  select string_agg(kind, ',' order by o) into got from (select kind, row_number() over () o from public.admin_ops_alerts(50)) x;
  if got <> 'unusual,unusual,test,studio_credit,studio_error,trial_ended,trial_soon,contract_ended,contract_soon,'
         || 'budget_100,budget_80,unusual,pictures_up,pictures_down' then raise exception 'CRITICAL: ops got %', got; end if;
  perform test_helpers.be('tech');
  select string_agg(kind, ',' order by o) into got from (select kind, row_number() over () o from public.admin_ops_alerts(50)) x;
  if got <> 'unusual,unusual,test,studio_credit,studio_error,budget_100,budget_80,unusual,pictures_up,pictures_down' then
    raise exception 'CRITICAL: tech got %', got; end if;

  for r in select unnest(array['ops', 'tech']) who loop
    perform test_helpers.be(r.who);
    -- The words only: a row's time can hold any of these digits.
    select string_agg(concat_ws(' | ', a.kind, a.title, a.body), E'\n') into got from public.admin_ops_alerts(50) a;
    if got ~ 'USD|AED|[$]|812|1012|Fortyone|org-41|INV-41|@|[+]20|Unknown|d41|owes' then
      raise exception 'CRITICAL: an amount, a person, a client id or an unknown kind reached %: %', r.who, got;
    end if;
    -- What is left is still useful: the plain bodies whole, the Studio's fixed sentence.
    select count(*) into n from public.admin_ops_alerts(50)
     where (kind = 'studio_error' and body = 'A person got an error answer.')
        or (kind = 'studio_credit' and body = 'An action went through.')
        or (kind = 'unusual' and body like 'had 3 opens by 3 pm; a normal Monday has 1,250%')
        or (kind in ('budget_80', 'budget_100', 'test') and body is null);
    if n <> 6 then raise exception 'FAIL: % keeps % of 6 expected texts', r.who, n; end if;
  end loop;
  perform test_helpers.back();
  raise notice 'PASS: each role gets its kinds, with no amount, person, client id or unknown kind it may not see';
end $$;

do $$
declare s text;
begin
  foreach s in array array['USD 5', 'egp 1,200', '900 AED', '$2,736.00', '€ 3', 'a@b.co', 'call +20 100 000 0041'] loop
    if app_auth.text_is_sensitive(s) is not true then raise exception 'CRITICAL: % is not seen as sensitive', s; end if;
  end loop;
  foreach s in array array['1,250 opens by 3 pm', '80% of the budget', 'since 2026-12-01 10:00 UTC', 'Model 8 (500) at POST /api/x', '', null] loop
    if app_auth.text_is_sensitive(s) is not false then raise exception 'FAIL: % is seen as sensitive', coalesce(s, 'null'); end if;
  end loop;
  raise notice 'PASS: amounts, emails and phone numbers are recognised, and plain figures are not';
end $$;

-- ===== the change log's fixtures =====
-- An audited table with an amount, in the finance and the clients areas' stead.
create table test_helpers.ledger (id int primary key, amount numeric, note text);
create table test_helpers.deals  (id int primary key, contract_value numeric, note text);
insert into app_auth.audited_tables (entity_type, area, key_columns, value_columns, money_columns) values
  ('test_helpers.ledger', 'finance', array['id'], array['id', 'amount'], array['amount']),
  ('test_helpers.deals',  'clients', array['id'], array['id', 'contract_value'], array['contract_value']);
create trigger a after insert or update or delete on test_helpers.ledger for each row execute function app_auth.audit_row();
create trigger a after insert or update or delete on test_helpers.deals  for each row execute function app_auth.audit_row();
-- By a person: the ops user, through the database owner with their claims.
select set_config('request.jwt.claims', (select claims from test_helpers.personas where who = 'ops'), true);
insert into test_helpers.ledger values (1, 4141, 'n');
insert into test_helpers.deals  values (1, 5151, 'n');
update public.brands set status = 'draft', tier = tier, name = 'Brand 41 new' where id = '00000000-0000-0000-0000-0000000041f1';
update public.models set order_index = 41 where id = '00000000-0000-0000-0000-0000000041f2';
select set_config('request.jwt.claims', '', true);
update public.profiles set display_name = 'Staff hr 41 new' where id = '00000000-0000-0000-0000-0000000041b8';
update public.profiles set display_name = 'Brand Person 41 new' where id = '00000000-0000-0000-0000-0000000041a1';
-- The Nmesis admin's own rows: no area; the service role writes them, as today. Dated in 2025, 1,100 of
-- them (past read_audit_log's 500), one by a rare actor among the oldest, and two around a Cairo midnight.
insert into ops.audit_log (at, actor, action, target, details)
select '2025-06-10 12:00+03'::timestamptz + g * interval '1 minute', case when g = 5 then 'Rare Person' else 'Old Person' end,
       'Old action ' || g, 'old-target', case when g % 2 = 0 then '{"kind":"brochure"}' else '{"kind":"finance","amount":"$41"}' end::jsonb
  from generate_series(1, 1100) g;
insert into ops.audit_log (at, actor, action, details) values
  ('2025-06-14 23:59:59+03', 'Midnight', 'before', null), (null, 'Midnight', 'no time', null), ('2025-06-15 00:00:00+03', 'Midnight', 'after', null);

-- ---- 3. exactly read_audit_log's rows and rules ----
do $$
declare p record; got text; want text; n int; r record;
begin
  for p in select * from test_helpers.personas where role is not null loop
    perform test_helpers.be(p.who);
    select string_agg(id::text || before::text || after::text || action, '|' order by id desc), count(*)
      into got, n from public.admin_audit_log(p_limit => 200);
    -- read_audit_log is executable by the signed-in role, but its schema isn't open to it: read it as the owner.
    execute 'reset role';
    select string_agg(id::text || before::text || after::text || action, '|' order by id desc)
      into want from app_auth.read_audit_log(null, 200);
    if got is distinct from want then raise exception 'CRITICAL: % got other rows than read_audit_log gives', p.who; end if;
    if p.role in ('superadmin', 'hr') and n = 0 then raise exception 'FAIL: % got nothing: the test is blind', p.who; end if;
    perform test_helpers.be(p.who);
    -- No row of an area the role can't read, by the owner's table, and no row without one but for the owner.
    for r in select distinct area from public.admin_audit_log(p_limit => 200) loop
      perform test_helpers.back();
      if r.area is null and p.role <> 'superadmin' then raise exception 'CRITICAL: % read a row with no area', p.who; end if;
      if r.area is not null and not exists (select 1 from app_auth.role_area_access x
           where x.role::text = p.role and x.area = r.area and x.access <> 'none') then
        raise exception 'CRITICAL: % read a row of the % area', p.who, r.area;
      end if;
      perform test_helpers.be(p.who);
    end loop;
    select string_agg(l::text, E'\n') into got from public.admin_audit_log(p_limit => 200) l;
    if p.role not in ('superadmin', 'finance', 'advisor') and got ~ '4141|5151|[$]41' then
      raise exception 'CRITICAL: an amount reached %', p.who; end if;
    if p.role not in ('superadmin', 'hr') and got ~ 'Staff (hr|superadmin|sales) 41' then
      raise exception 'CRITICAL: whose profile changed reached %', p.who; end if;
    -- Who did it is said to every staff member since 20261231420000 (0082).
    if exists (select 1 from public.admin_audit_log(p_limit => 200)
                where actor_id = '00000000-0000-0000-0000-0000000041b1' and actor_name is distinct from 'Staff ops 41') then
      raise exception 'FAIL: who did it isn''t said to %', p.who; end if;
    if p.role = 'hr' and got ~ 'Brand Person 41' then raise exception 'CRITICAL: a client''s person reached hr'; end if;
    perform test_helpers.back();
  end loop;

  -- Typed: who sees the amounts, and the names.
  perform test_helpers.be('finance');
  if not exists (select 1 from public.admin_audit_log(p_limit => 200) where kind = 'finance' and after ->> 'amount' = '4141') then
    raise exception 'FAIL: finance lost its amount'; end if;
  perform test_helpers.be('ops');
  if exists (select 1 from public.admin_audit_log(p_limit => 200) where entity_type = 'test_helpers.ledger') then
    raise exception 'CRITICAL: ops read a finance row'; end if;
  if not exists (select 1 from public.admin_audit_log(p_limit => 200)
                  where entity_type = 'test_helpers.deals' and after -> 'contract_value' = 'null'::jsonb
                    and actor_name = 'Staff ops 41') then
    raise exception 'FAIL: ops should see its own client row, its own name, and a blanked amount'; end if;
  if not exists (select 1 from public.admin_audit_log(p_limit => 200) where kind = 'catalogue' and entity_label = 'Brand 41 new · Model 41')
     or not exists (select 1 from public.admin_audit_log(p_limit => 200) where entity_type = 'public.brands' and entity_label = 'Brand 41 new') then
    raise exception 'FAIL: the changed brand and model aren''t named'; end if;
  perform test_helpers.be('hr');
  if not exists (select 1 from public.admin_audit_log(p_limit => 200) where kind = 'staff' and entity_label = 'Staff hr 41 new') then
    raise exception 'FAIL: hr should see whose profile changed'; end if;
  perform test_helpers.back();
  raise notice 'PASS: every role gets exactly read_audit_log''s rows; no cross-area row, amount or name leaks';
end $$;

-- ---- 4. period, actor, kind, paging, arguments ----
do $$
declare v_before bigint; v_ids bigint[] := '{}'; v_page bigint[]; s text; st text; n int;
begin
  perform test_helpers.be('superadmin');
  -- Paging over the whole period: every row once, newest first.
  loop
    select array_agg(id order by id desc) into v_page
      from public.admin_audit_log('2025-06-10', '2025-06-11', null, null, v_before, 200);
    exit when v_page is null;
    v_ids := v_ids || v_page;
    v_before := v_page[array_length(v_page, 1)];
  end loop;
  select count(distinct x) into n from unnest(v_ids) x;
  if n <> 1100 or array_length(v_ids, 1) <> 1100 then raise exception 'FAIL: paging gave % rows, % distinct (want 1100)', array_length(v_ids, 1), n; end if;
  -- A rare actor, more than 500 rows down; a kind; both; neither found.
  if (select string_agg(action, ',') from public.admin_audit_log('2025-06-10', '2025-06-11', 'Rare Person')) is distinct from 'Old action 5' then
    raise exception 'FAIL: the rare actor was missed'; end if;
  if (select count(*) from public.admin_audit_log('2025-06-10', '2025-06-11', null, 'brochure', null, 200)) <> 200
     or exists (select 1 from public.admin_audit_log('2025-06-10', '2025-06-11', null, 'brochure', null, 200) where kind <> 'brochure') then
    raise exception 'FAIL: the kind filter'; end if;
  if exists (select 1 from public.admin_audit_log('2025-06-10', '2025-06-11', 'Nobody', 'brochure')) then raise exception 'FAIL: an unknown actor'; end if;
  if exists (select 1 from public.admin_audit_log('2024-01-01', '2024-01-02')) then raise exception 'FAIL: an empty period'; end if;
  -- Cairo days.
  if (select string_agg(action, ',') from public.admin_audit_log('2025-06-14', '2025-06-14')) is distinct from 'before'
     or (select string_agg(action, ',') from public.admin_audit_log('2025-06-15', '2025-06-15')) is distinct from 'after' then
    raise exception 'FAIL: a day is not the Cairo day'; end if;
  -- A row with no time (the column allows it) is in no period, even between rows that are.
  if (select string_agg(action, ',') from public.admin_audit_log('2025-06-14', '2025-06-15')) is distinct from 'after,before' then
    raise exception 'FAIL: a row with no time showed up in a period'; end if;

  foreach s in array array[
    'admin_audit_log(p_limit => 0)', 'admin_audit_log(p_limit => 201)', 'admin_audit_log(p_limit => null)',
    'admin_audit_log(p_before_id => 0)', 'admin_audit_log(''2025-06-10'', null)', 'admin_audit_log(null, ''2025-06-10'')',
    'admin_audit_log(''2025-06-11'', ''2025-06-10'')', 'admin_audit_log(''2024-01-01'', ''2025-02-04'')',
    'admin_audit_log(p_actor => ''x'')', 'admin_audit_log(p_kind => ''leads'')', 'admin_audit_log(''2025-06-10'', ''2025-06-10'', '''')',
    'admin_audit_log(''2025-06-10'', ''2025-06-10'', null, repeat(''x'', 61))',
    'admin_ops_alerts(0)', 'admin_ops_alerts(51)', 'admin_ops_alerts(null)'] loop
    st := test_helpers.state('select * from public.' || s);
    if st <> '22023' then raise exception 'FAIL: % is not refused as a bad argument (state %)', s, coalesce(nullif(st, ''), 'ok'); end if;
  end loop;
  perform test_helpers.be('aal1 superadmin');
  if test_helpers.state('select * from public.admin_audit_log(p_limit => 0)') <> '42501'
     or test_helpers.state('select * from public.admin_ops_alerts(0)') <> '42501' then
    raise exception 'CRITICAL: a refused caller''s arguments were looked at first'; end if;
  perform test_helpers.back();
  raise notice 'PASS: the period, the actor, the kind and paging are exact past 500 rows; bad arguments refused, access first';
end $$;

-- ---- 5. owners, SECURITY DEFINER, search_path, EXECUTE; the tables stay closed ----
do $$
declare bad text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into bad
    from (values ('app_auth.text_is_sensitive(text)', false, false), ('app_auth.readable_person_name(uuid)', false, false),
                 ('public.admin_ops_alerts(integer)', true, true),
                 ('public.admin_audit_log(date,date,text,text,bigint,integer)', true, true)) v(sig, definer, auth)
    join pg_proc p on p.oid = v.sig::regprocedure
   where pg_get_userbyid(p.proowner) <> 'postgres' or p.prosecdef <> v.definer or p.provolatile = 'v'
      or coalesce(array_to_string(p.proconfig, ','), '') <> 'search_path=""'
      or has_function_privilege('authenticated', p.oid, 'EXECUTE') <> v.auth
      or has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('service_role', p.oid, 'EXECUTE');
  if bad is not null then raise exception 'CRITICAL: not as the migration says: %', bad; end if;
  if has_table_privilege('authenticated', 'ops.alerts', 'SELECT') or has_table_privilege('authenticated', 'ops.audit_log', 'SELECT')
     or has_schema_privilege('authenticated', 'ops', 'USAGE') or exists (select 1 from app_auth.adopted_exposure()) then
    raise exception 'CRITICAL: a table of ops is open to the signed-in role';
  end if;
  raise notice 'PASS: owners, EXECUTE and search_path as the migration says; the tables stay closed';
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

\ir ../migrations/20261228180000_overview_reads.sql
-- It has readable_person_name's rule since.
\ir ../migrations/20261231420000_staff_names_seen.sql

do $$
begin
  if (select v from test_helpers.fp where k = 'catalogue') is distinct from test_helpers.fingerprint() then
    raise exception 'FAIL: another apply changed functions, grants or policies';
  end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
