-- 0068_costs.test.sql
-- Migration 20261231280000_costs.sql (typed costs, fixed ones among them, and exchange rates).
-- Proves:
--   1. each answers or refuses (42501) the ten roles, aal1, a switched-off profile, no profile, a brand user, anon
--      and the service role: owner and finance;
--   2. a typed cost is added, changed and removed only from what was seen (PT409); a figure the daily run reads is
--      never typed over or removed; its product stays;
--   3. a month's rate is set only from what was seen;
--   4. each change leaves one audit row with the figures, read only by who sees money, and never a note's words;
--      the same again none;
--   5. bad arguments (22023) and missing rows (PT404), after the access check; another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;

create table test_helpers.personas (who text primary key, uid uuid, role text, aal text, active boolean);
insert into test_helpers.personas
select r, ('00000000-0000-0000-0000-0000000068b' || (n - 1))::uuid, r, 'aal2', true
  from unnest(array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only']) with ordinality x(r, n);
insert into test_helpers.personas values
  ('owner, one step', '00000000-0000-0000-0000-0000000068b0', null, 'aal1', true),
  ('owner, switched off', '00000000-0000-0000-0000-0000000068c0', 'superadmin', 'aal2', false),
  ('no profile', '00000000-0000-0000-0000-0000000068c1', null, 'aal2', true),
  ('brand user', '00000000-0000-0000-0000-0000000068c2', null, 'aal2', true);
insert into auth.users (id) select distinct uid from test_helpers.personas;
insert into public.brands (id, slug, name, status) values ('00000000-0000-0000-0000-0000000068f1', 'brand-68', 'Brand 68', 'draft');
insert into public.profiles (id, platform_role, active, display_name)
select uid, role::public.platform_role, active, 'Staff ' || who from test_helpers.personas where role is not null;
insert into public.profiles (id, brand_id, brand_role, active) values
  ('00000000-0000-0000-0000-0000000068c2', '00000000-0000-0000-0000-0000000068f1', 'brand_admin', true);

insert into accounts.organisations (id, name, kind, status) values ('68000000-0000-0000-0000-00000000000a', 'CLIENT68 A', 'client', 'active');
insert into accounts.products (key, name) values ('p68', 'Product 68');
-- Months no other row is in, so another test's or the seed's never count.
insert into accounts.cost_entries (id, month, category, amount, currency, org_id, product_key, note, source, recurring, updated_at) overriding system value values
  (6801, '2020-03-01', 'railway', 40.50, 'USD', null, 'p68', 'NOTE68 old', 'manual', true, '2020-03-05 10:00:00.123456+00'),
  (6802, '2020-03-01', 'aws', 900, 'USD', null, null, null, 'auto', false, '2020-03-05 10:00:00+00'),
  (6803, '2020-02-01', 'railway', 39, 'USD', null, null, null, 'manual', true, '2020-02-05 10:00:00+00');
delete from accounts.fx_rates where month < '2020-12-01';
insert into accounts.fx_rates (month, usd_to_egp, note) values ('2020-03-01', 15.75, 'NOTE68 rate');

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

create function test_helpers.save(p_who text, p_id bigint, p_amount numeric, p_seen timestamptz, p_over jsonb default '{}', p_trace text default null) returns jsonb language sql as $$
  select test_helpers.call(p_who, format('public.admin_save_cost(%L, %L, %L, %L, %L, %L, %L, %L, %L, %L)', p_id,
    a ->> 'month', a ->> 'category', p_amount, a ->> 'currency', a ->> 'org_id', a ->> 'note', a ->> 'recurring', p_seen, p_trace))
    from (select '{"month":"2020-03-01","category":"railway","currency":"USD","org_id":null,"note":"NOTE68 old","recurring":true}'::jsonb || p_over as a) x $$;
create function test_helpers.seen(p_id bigint) returns timestamptz language sql as $$ select updated_at from accounts.cost_entries where id = p_id $$;
create function test_helpers.logged(p_trace text) returns ops.audit_log language sql as $$ select * from ops.audit_log where trace_id = p_trace $$;

-- ---- 1. who may call ----
do $$
declare p record; v jsonb; want boolean; n int := 0;
begin
  for p in select who, case when active and aal = 'aal2' then role end as role from test_helpers.personas
           union all values ('anon', null), ('service_role', null) loop
    want := coalesce(p.role = any (array['superadmin', 'finance']), false);
    -- Each changes nothing: the same cost, a missing one, the same rate.
    for v in select test_helpers.save(p.who, 6801, 40.50, test_helpers.seen(6801))
             union all select test_helpers.call(p.who, 'public.admin_remove_cost(999999, now())')
             union all select test_helpers.call(p.who, 'public.admin_set_fx_rate(''2020-03-01'', 15.75, ''NOTE68 rate'', 15.75)') loop
      if want and jsonb_typeof(v) <> 'object' and v <> '"PT404"' then raise exception 'FAIL: % refused (%)', p.who, v; end if;
      if not want and test_helpers.is_not(v, '42501') then raise exception 'CRITICAL: % let in (%)', p.who, v; end if;
      n := n + 1;
    end loop;
  end loop;
  if exists (select 1 from ops.audit_log where action ~ '^(cost|fx_rate)[.]') then raise exception 'FAIL: a call that changed nothing was recorded'; end if;
  raise notice 'PASS: % callers allowed or refused: owner and finance', n;
end $$;

-- ---- 2. a cost ----
do $$
declare v jsonb; a ops.audit_log; r accounts.cost_entries; t timestamptz := test_helpers.seen(6801); n bigint; made bigint;
begin
  select count(*) into n from accounts.cost_entries;
  v := test_helpers.save('finance', 6801, 55.25, t, '{"note":" NOTE68 new ","currency":"EGP","org_id":"68000000-0000-0000-0000-00000000000a","recurring":false}', 'trace-68-changed');
  select * into r from accounts.cost_entries where id = 6801;
  if v ->> 'changed' is distinct from 'true' or r.amount <> 55.25 or r.currency <> 'EGP' or r.org_id is null or r.note <> 'NOTE68 new' or r.recurring or r.updated_at = t
     or r.updated_by is distinct from 'Staff finance' or r.source <> 'manual' or r.product_key is distinct from 'p68' then raise exception 'FAIL: changed: % %', v, r; end if;
  a := test_helpers.logged('trace-68-changed');
  if a.actor_id is distinct from '00000000-0000-0000-0000-0000000068b3' or a.action <> 'cost.changed' or a.target <> 'railway 2020-03' or a.area <> 'finance' or a.entity_type <> 'accounts.cost_entries' or a.entity_id <> '6801'
     or a.before <> '{"month":"2020-03","category":"railway","amount":40.50,"currency":"USD","org_id":null,"recurring":true}'
     or a.after <> '{"month":"2020-03","category":"railway","amount":55.25,"currency":"EGP","org_id":"68000000-0000-0000-0000-00000000000a","recurring":false,"_changed":["note"]}' then raise exception 'CRITICAL: its audit row: %', a; end if;
  -- The owner still has the old figure on the screen.
  if test_helpers.is_not(test_helpers.save('superadmin', 6801, 60, t), 'PT409') or test_helpers.is_not(test_helpers.call('superadmin', format('public.admin_remove_cost(6801, %L)', t)), 'PT409') then
    raise exception 'CRITICAL: saved over somebody else''s change'; end if;
  -- What the daily run reads.
  if test_helpers.is_not(test_helpers.save('superadmin', 6802, 1, test_helpers.seen(6802)), 'PT409')
     or test_helpers.is_not(test_helpers.call('superadmin', format('public.admin_remove_cost(6802, %L)', test_helpers.seen(6802))), 'PT409') then raise exception 'CRITICAL: a figure that is read was typed over or removed'; end if;
  if (select amount from accounts.cost_entries where id = 6801) <> 55.25 or (select amount from accounts.cost_entries where id = 6802) <> 900 then raise exception 'CRITICAL: a refused change was written'; end if;

  v := test_helpers.save('superadmin', null, 0, null, '{"month":"2020-04-01","category":"other","note":"NOTE68 first"}', 'trace-68-added');
  made := (v ->> 'id')::bigint;
  select * into r from accounts.cost_entries where id = made;
  if r.month is distinct from '2020-04-01' or r.amount <> 0 or r.source <> 'manual' or r.note <> 'NOTE68 first' or not r.recurring then raise exception 'FAIL: added: %', r; end if;
  a := test_helpers.logged('trace-68-added');
  if a.action is distinct from 'cost.added' or a.before is not null or a.after -> 'amount' <> '0' or a.after ? '_changed' then raise exception 'CRITICAL: its audit row: %', a; end if;

  v := test_helpers.call('finance', format('public.admin_remove_cost(6803, %L, ''trace-68-removed'')', test_helpers.seen(6803)));
  a := test_helpers.logged('trace-68-removed');
  if v is distinct from '{"id":6803,"removed":true}' or a.action is distinct from 'cost.removed' or a.target <> 'railway 2020-02' or a.before -> 'amount' <> '39' or a.after is not null then raise exception 'CRITICAL: removed: % %', v, a; end if;
  if (select count(*) from accounts.cost_entries) <> n or exists (select 1 from accounts.cost_entries where id = 6803) then raise exception 'CRITICAL: another cost went'; end if;
  raise notice 'PASS: a typed cost is added, changed and removed from what was seen; a figure that is read never is';
end $$;

-- ---- 3. a rate ----
do $$
declare v jsonb; a ops.audit_log; r accounts.fx_rates;
begin
  v := test_helpers.call('finance', 'public.admin_set_fx_rate(''2020-03-01'', 16.123456, ''NOTE68 rate'', 15.75, ''trace-68-rate'')');
  select * into r from accounts.fx_rates where month = '2020-03-01';
  a := test_helpers.logged('trace-68-rate');
  if v ->> 'changed' is distinct from 'true' or r.usd_to_egp <> 16.123456 or r.updated_by is distinct from 'Staff finance' then raise exception 'FAIL: the rate: % %', v, r; end if;
  if a.action is distinct from 'fx_rate.set' or a.target <> '2020-03' or a.area <> 'finance' or a.before <> '{"usd_to_egp":15.75}' or a.after <> '{"usd_to_egp":16.123456}' then raise exception 'CRITICAL: its audit row: %', a; end if;
  if test_helpers.is_not(test_helpers.call('superadmin', 'public.admin_set_fx_rate(''2020-03-01'', 17, null, 15.75)'), 'PT409')
     or test_helpers.is_not(test_helpers.call('superadmin', 'public.admin_set_fx_rate(''2020-03-01'', 17, null, null)'), 'PT409')
     or test_helpers.is_not(test_helpers.call('superadmin', 'public.admin_set_fx_rate(''2020-05-01'', 17, null, 15.75)'), 'PT409') then raise exception 'CRITICAL: a rate saved over somebody else''s change'; end if;
  v := test_helpers.call('superadmin', 'public.admin_set_fx_rate(''2020-05-01'', 17, '' '', null, ''trace-68-rate2'')');
  a := test_helpers.logged('trace-68-rate2');
  if (select note from accounts.fx_rates where month = '2020-05-01') is not null or a.before is not null or a.after is distinct from '{"usd_to_egp":17}' then raise exception 'FAIL: a month''s first rate: %', a; end if;
  if (select count(*) from accounts.fx_rates where month < '2020-12-01') <> 2 then raise exception 'CRITICAL: another month'; end if;
  raise notice 'PASS: a month''s rate is set from what was seen';
end $$;

-- ---- 4. who sees the figures afterwards, and nothing personal ----
do $$
declare v jsonb; w text;
begin
  if exists (select 1 from ops.audit_log l where to_jsonb(l)::text ~ 'NOTE68|CLIENT68') then raise exception 'CRITICAL: a note or a client''s name is in the audit log'; end if;
  foreach w in array array['ops', 'sales', 'tech', 'marketing', 'read_only'] loop
    v := test_helpers.call(w, '(select coalesce(jsonb_agg(x), ''[]'') from app_auth.read_audit_log() x where x.action ~ ''^(cost|fx_rate)[.]'')');
    if v is distinct from '[]' then raise exception 'CRITICAL: % reads the costs'' history: %', w, v; end if;
  end loop;
  v := test_helpers.call('finance', '(select coalesce(jsonb_agg(x), ''[]'') from app_auth.read_audit_log() x where x.action ~ ''^(cost|fx_rate)[.]'')');
  if jsonb_typeof(v) <> 'array' or v::text !~ '55.25' then raise exception 'FAIL: finance reads %', v; end if;
  raise notice 'PASS: only who sees money reads the figures in the history';
end $$;

-- ---- 5. arguments, after access ----
do $$
declare s text; o jsonb;
begin
  foreach o in array array['{"month":null}', '{"month":"2020-03-02"}', '{"month":"2019-12-01"}', '{"month":"2999-01-01"}', '{"category":null}', '{"category":"aws"}', '{"category":"anthropic"}', '{"category":"ai_providers"}', '{"category":"odd"}',
    '{"currency":null}', '{"currency":"EUR"}', '{"recurring":null}', jsonb_build_object('note', repeat('x', 2001))::text]::jsonb[] loop
    if test_helpers.is_not(test_helpers.save('superadmin', null, 1, null, o), '22023') then raise exception 'FAIL: % isn''t refused as a bad argument', o; end if;
    if test_helpers.is_not(test_helpers.save('ops', null, 1, null, o), '42501') then raise exception 'CRITICAL: a refused caller''s arguments were looked at first: %', o; end if;
  end loop;
  if test_helpers.is_not(test_helpers.save('superadmin', null, null, null), '22023') or test_helpers.is_not(test_helpers.save('superadmin', null, -1, null), '22023')
     or test_helpers.is_not(test_helpers.save('superadmin', null, 1.005, null), '22023') or test_helpers.is_not(test_helpers.save('superadmin', null, 1e12, null), '22023')
     or test_helpers.is_not(test_helpers.save('superadmin', null, 'NaN', null), '22023')
     or test_helpers.is_not(test_helpers.save('superadmin', 6801, 1, null), '22023') or test_helpers.is_not(test_helpers.save('superadmin', null, 1, now()), '22023') then raise exception 'FAIL: an amount or a time isn''t refused'; end if;
  foreach s in array array['admin_remove_cost(null, now())', 'admin_remove_cost(6801, null)', 'admin_set_fx_rate(null, 1, null, null)', 'admin_set_fx_rate(''2020-06-02'', 1, null, null)', 'admin_set_fx_rate(''2020-06-01'', null, null, null)',
    'admin_set_fx_rate(''2020-06-01'', 0, null, null)', 'admin_set_fx_rate(''2020-06-01'', 10001, null, null)', 'admin_set_fx_rate(''2020-06-01'', ''NaN'', null, null)', 'admin_set_fx_rate(''2020-06-01'', 1.0000001, null, null)', 'admin_set_fx_rate(''2020-06-01'', 1, repeat(''x'', 2001), null)'] loop
    if test_helpers.is_not(test_helpers.call('superadmin', 'public.' || s), '22023') then raise exception 'FAIL: % isn''t refused as a bad argument', s; end if;
    if test_helpers.is_not(test_helpers.call('ops', 'public.' || s), '42501') then raise exception 'CRITICAL: a refused caller''s arguments were looked at first: %', s; end if;
  end loop;
  if test_helpers.is_not(test_helpers.save('superadmin', 999999, 1, now()), 'PT404') or test_helpers.is_not(test_helpers.save('superadmin', null, 1, null, '{"org_id":"68000000-0000-0000-0000-00000000000b"}'), 'PT404') then raise exception 'FAIL: a missing cost or client'; end if;
  raise notice 'PASS: bad arguments and missing rows refused, access first';
end $$;

-- ---- 6. another apply ----
create view test_helpers.now_is as
  select p.oid::regprocedure::text as k, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') || p.proowner as v
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace) and p.prokind = 'f'
  union all
  select 'rows', (select count(*) from ops.audit_log) || ' ' || (select count(*) from accounts.cost_entries);
create table test_helpers.was as select * from test_helpers.now_is;

\ir ../migrations/20261231280000_costs.sql

do $$
begin
  if exists (select * from test_helpers.was except select * from test_helpers.now_is) or exists (select * from test_helpers.now_is except select * from test_helpers.was) then
    raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
