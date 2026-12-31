-- 0061_car_markets_writes.test.sql
-- Migration 20261231220000_car_markets_writes.sql: a car's and a brand's markets, changed in the admin.
-- Proves:
--   1. every function refuses with 42501: aal1, no aal, a switched-off profile, no profile, a brand user, a
--      non-user token, no sub, empty claims, anon and the service role; each of the ten roles may read and write
--      as the owner's table says (typed here, and compared with A2's table); access comes before the arguments;
--   2. a car's market is added with a configurator or none, changed and removed, and audited with its actor and
--      trace id; another car's configurator, a market the brand isn't in and one it is in already are refused;
--   3. somebody else saved first: PT409, and nothing changes;
--   4. the configurator's own market stays with it; a market with a price or a published brochure stays;
--   5. a brand's market is added not live, and removed only when nothing belongs to it; it is audited, its
--      contact details by name only;
--   6. every bad argument, a missing or deleted car or brand; the write limit;
--   7. what the reads say keeps a market is what the writes refuse;
--   8. no table grant; another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;
create function test_helpers.state(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return '';
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

-- ===== people =====
insert into auth.users (id) values ('61000000-0000-0000-0000-0000000000a0'), ('61000000-0000-0000-0000-0000000000a1'), ('61000000-0000-0000-0000-0000000000c0');
insert into auth.users (id) select ('61000000-0000-0000-0000-0000000000b' || n)::uuid from generate_series(0, 9) n;
insert into public.brands (id, slug, name, status, deleted_at) values
  ('61000000-0000-0000-0000-00000000000a', 'alpha-61', 'Alpha 61', 'draft', null),
  ('61000000-0000-0000-0000-00000000000b', 'gone-61', 'Gone 61', 'draft', now());
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('61000000-0000-0000-0000-0000000000a1', '61000000-0000-0000-0000-00000000000a', 'brand_admin', null, true, 'Brand Person 61'),
  ('61000000-0000-0000-0000-0000000000c0', null, null, 'superadmin', false, 'Off Person 61'),
  ('61000000-0000-0000-0000-0000000000b0', null, null, 'superadmin', true, 'Staff superadmin 61'),
  ('61000000-0000-0000-0000-0000000000b1', null, null, 'ops', true, 'Staff ops 61'),
  ('61000000-0000-0000-0000-0000000000b2', null, null, 'sales', true, 'Staff sales 61'),
  ('61000000-0000-0000-0000-0000000000b3', null, null, 'finance', true, 'Staff finance 61'),
  ('61000000-0000-0000-0000-0000000000b4', null, null, 'artist', true, 'Staff artist 61'),
  ('61000000-0000-0000-0000-0000000000b5', null, null, 'tech', true, 'Staff tech 61'),
  ('61000000-0000-0000-0000-0000000000b6', null, null, 'advisor', true, 'Staff advisor 61'),
  ('61000000-0000-0000-0000-0000000000b7', null, null, 'marketing', true, 'Staff marketing 61'),
  ('61000000-0000-0000-0000-0000000000b8', null, null, 'hr', true, 'Staff hr 61'),
  ('61000000-0000-0000-0000-0000000000b9', null, null, 'read_only', true, 'Staff read_only 61');
create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into test_helpers.personas values
  ('no profile', '{"sub":"61000000-0000-0000-0000-0000000000a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin', '{"sub":"61000000-0000-0000-0000-0000000000c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin', '{"sub":"61000000-0000-0000-0000-0000000000b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal', '{"sub":"61000000-0000-0000-0000-0000000000b0","role":"authenticated"}', null),
  ('superadmin, anon role', '{"sub":"61000000-0000-0000-0000-0000000000b0","role":"anon","aal":"aal2"}', null),
  ('aal2, no sub', '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims', '{}', null),
  ('brand user', '{"sub":"61000000-0000-0000-0000-0000000000a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin', '{"sub":"61000000-0000-0000-0000-0000000000b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops', '{"sub":"61000000-0000-0000-0000-0000000000b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales', '{"sub":"61000000-0000-0000-0000-0000000000b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance', '{"sub":"61000000-0000-0000-0000-0000000000b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist', '{"sub":"61000000-0000-0000-0000-0000000000b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech', '{"sub":"61000000-0000-0000-0000-0000000000b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor', '{"sub":"61000000-0000-0000-0000-0000000000b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing', '{"sub":"61000000-0000-0000-0000-0000000000b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr', '{"sub":"61000000-0000-0000-0000-0000000000b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only', '{"sub":"61000000-0000-0000-0000-0000000000b9","role":"authenticated","aal":"aal2"}', 'read_only');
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
-- One call as somebody: '' or its state and message. The write limit starts again each time.
create function test_helpers.call(who text, stmt text) returns text language plpgsql as $$
declare s text;
begin
  delete from app_auth.staff_write_hits;
  perform test_helpers.be(who);
  s := test_helpers.state('select public.' || stmt);
  perform test_helpers.back();
  return s;
end $$;
create function test_helpers.want(what text, got text, wanted text) returns void language plpgsql as $$
begin
  if got is null or (wanted = '' and got <> '') or (wanted <> '' and got not like wanted) then
    raise exception 'FAIL: %: got "%", want "%"', what, got, wanted; end if;
end $$;
grant select on test_helpers.personas to anon, authenticated, service_role;
grant execute on all functions in schema test_helpers to anon, authenticated, service_role;

-- ===== cars =====
-- car 1: one configurator, its own market QX. car 2: one for each of QX and QY. car 3: its configurator's market
-- isn't known. car 4: deleted. The brand is in QX, QY and QZ; nobody is in QW yet.
insert into public.brand_markets (brand_id, market_code, currency, locale, live, contact_email)
select '61000000-0000-0000-0000-00000000000a', m, m || 'D', 'en', false, 'secret-61@example.test' from unnest(array['QX', 'QY', 'QZ']) m;
insert into public.models (id, brand_id, slug, name_en, name_ar, deleted_at)
select ('61000000-0000-0000-0001-00000000000' || n)::uuid, '61000000-0000-0000-0000-00000000000a', 'car-' || n, 'Car ' || n, 'Car ' || n, case when n = 4 then now() end
  from generate_series(1, 4) n;
insert into public.configurator_cars (id, brand_id, model_id, brand_key, model_key, market_code, is_main, brand_name, model_name)
select ('61000000-0000-0000-0002-0000000000' || v.id)::uuid, '61000000-0000-0000-0000-00000000000a', ('61000000-0000-0000-0001-00000000000' || v.n)::uuid,
       v.brand, v.model, v.market, v.main, 'Alpha 61', v.model
  from (values ('11', 1, 'alpha-61', 'one', 'QX', true), ('21', 2, 'alpha-61', 'two', 'QX', true), ('22', 2, 'alpha-61-qy', 'two', 'QY', false),
               ('31', 3, 'alpha-61', 'three', null, true)) v(id, n, brand, model, market, main);
insert into public.trims (id, brand_id, model_id, slug, name_en, name_ar) values
  ('61000000-0000-0000-0003-000000000001', '61000000-0000-0000-0000-00000000000a', '61000000-0000-0000-0001-000000000001', 'base', 'Base', 'Base');
insert into public.vocabulary_registry (id, kind, display_en, display_ar) values ('ext-61', 'exterior_color', 'C', 'C');
insert into public.option_assignments (id, brand_id, model_id, kind, vocabulary_id, all_trims, order_index)
values ('61000000-0000-0000-0004-000000000001', '61000000-0000-0000-0000-00000000000a', '61000000-0000-0000-0001-000000000001', 'exterior_color', 'ext-61', true, 0);

create function test_helpers.markets() returns text language sql stable as $$
  select string_agg(concat_ws(' ', right(k.model_id::text, 1), k.market_code, coalesce(right(k.configurator_car_id::text, 2), '--')), ', ' order by k.model_id, k.market_code)
    from public.car_markets k where k.brand_id = '61000000-0000-0000-0000-00000000000a'
$$;
-- Short for the calls below: cars and configurators by their last digits; saw: what the person was looking at.
create function test_helpers.car(n int) returns text language sql as $$ select format('%L::uuid', '61000000-0000-0000-0001-00000000000' || n) $$;
create function test_helpers.conf(n int) returns text language sql as $$ select coalesce(format('%L::uuid', '61000000-0000-0000-0002-0000000000' || n), 'null') $$;
create function test_helpers.add_(who text, car int, market text, conf int, trace text default null) returns text language sql as $$
  select test_helpers.call(who, format('admin_add_car_market(%s, %L, %s, %L)', test_helpers.car(car), market, case when conf is null then 'null' else test_helpers.conf(conf) end, trace)) $$;
create function test_helpers.set_(who text, car int, market text, saw int, conf int) returns text language sql as $$
  select test_helpers.call(who, format('admin_set_car_market_configurator(%s, %L, %s, %s)', test_helpers.car(car), market,
    case when saw is null then 'null' else test_helpers.conf(saw) end, case when conf is null then 'null' else test_helpers.conf(conf) end)) $$;
create function test_helpers.remove_(who text, car int, market text, saw int) returns text language sql as $$
  select test_helpers.call(who, format('admin_remove_car_market(%s, %L, %s)', test_helpers.car(car), market, case when saw is null then 'null' else test_helpers.conf(saw) end)) $$;

-- ---- 1. who may call ----
do $$
declare c record; p record; st text; want boolean; n int := 0;
  readers constant text[] := array['superadmin', 'ops', 'sales', 'artist', 'tech', 'advisor', 'marketing', 'read_only'];
  writers constant text[] := array['superadmin', 'ops', 'artist', 'tech'];
begin
  for p in select who, role from test_helpers.personas where role is not null loop
    if (p.role = any (readers)) is distinct from exists (select 1 from app_auth.role_area_access x where x.role::text = p.role and x.area = 'catalogue' and x.access in ('r', 'rw'))
       or (p.role = any (writers)) is distinct from exists (select 1 from app_auth.role_area_access x where x.role::text = p.role and x.area = 'catalogue' and x.access = 'rw') then
      raise exception 'FAIL: the owner''s table for % is not the one this test types', p.role; end if;
  end loop;
  -- Each with no argument given: whoever may call gets 22023, everybody else 42501.
  for c in select * from (values ('admin_car_markets(null)', 'r'), ('admin_brand_markets(null)', 'r'),
      ('admin_add_car_market(null, null, null)', 'w'), ('admin_set_car_market_configurator(null, null, null, null)', 'w'),
      ('admin_remove_car_market(null, null, null)', 'w'), ('admin_add_brand_market(null, null, null, null)', 'w'),
      ('admin_remove_brand_market(null, null, null)', 'w')) v(stmt, access) loop
    for p in select who, role from test_helpers.personas union all values ('anon', null), ('service_role', null) loop
      want := coalesce(p.role = any (case c.access when 'r' then readers else writers end), false);
      st := left(test_helpers.call(p.who, c.stmt), 5);
      if st is distinct from (case when want then '22023' else '42501' end) then
        raise exception 'CRITICAL: % as % gave "%"', c.stmt, p.who, st; end if;
      n := n + 1;
    end loop;
  end loop;
  if n <> 140 then raise exception 'FAIL: % calls tried, not 140', n; end if;
  raise notice 'PASS: % calls allowed or refused as the owner''s table says, before any argument is looked at', n;
end $$;

-- ---- 2 and 3. a car's markets ----
do $$
declare a record; n bigint;
begin
  perform test_helpers.want('the start', test_helpers.markets(), '1 QX 11, 2 QX 21, 2 QY 22');
  perform test_helpers.want('one configurator, one more market', test_helpers.add_('ops', 1, 'QY', 11, 'trace-61-add'), '');
  perform test_helpers.want('with none', test_helpers.add_('tech', 1, 'QZ', null), '');
  perform test_helpers.want('added', test_helpers.markets(), '1 QX 11, 1 QY 11, 1 QZ --, 2 QX 21, 2 QY 22');
  select * into a from ops.audit_log where entity_type = 'public.car_markets' and trace_id = 'trace-61-add';
  if a.actor_id is distinct from '61000000-0000-0000-0000-0000000000b1' or a.action <> 'insert' or a.area <> 'catalogue'
     or a.after ->> 'market_code' <> 'QY' or a.after ->> 'added_by' <> '61000000-0000-0000-0000-0000000000b1' then raise exception 'FAIL: the audit row: %', a; end if;

  perform test_helpers.want('again', test_helpers.add_('ops', 1, 'QY', 11), 'PT409 %already in this market%');
  perform test_helpers.want('a market the brand isn''t in', test_helpers.add_('ops', 1, 'QW', null), 'PT409 %add it to the brand first%');
  perform test_helpers.want('another car''s configurator', test_helpers.set_('ops', 1, 'QZ', null, 21), 'PT404 %no such configurator%');

  -- Somebody else was first: what this person saw isn't there any more.
  perform test_helpers.want('changed since', test_helpers.set_('ops', 1, 'QZ', 11, null), 'PT409 somebody else changed this first%');
  perform test_helpers.want('changed since, removing', test_helpers.remove_('ops', 1, 'QY', null), 'PT409 somebody else changed this first%');
  perform test_helpers.want('nothing changed', test_helpers.markets(), '1 QX 11, 1 QY 11, 1 QZ --, 2 QX 21, 2 QY 22');

  perform test_helpers.want('change it', test_helpers.set_('artist', 1, 'QZ', null, 11), '');
  select count(*) into n from ops.audit_log where entity_type = 'public.car_markets';
  perform test_helpers.want('the same again', test_helpers.set_('artist', 1, 'QZ', 11, 11), '');
  if n <> (select count(*) from ops.audit_log where entity_type = 'public.car_markets') then raise exception 'FAIL: a change that changes nothing was recorded'; end if;
  if (select added_by from public.car_markets where market_code = 'QZ' and model_id = '61000000-0000-0000-0001-000000000001') is distinct from '61000000-0000-0000-0000-0000000000b4' then
    raise exception 'FAIL: the change isn''t this person''s'; end if;
  perform test_helpers.want('changed', test_helpers.markets(), '1 QX 11, 1 QY 11, 1 QZ 11, 2 QX 21, 2 QY 22');
  perform test_helpers.want('remove', test_helpers.remove_('superadmin', 1, 'QZ', 11), '');
  perform test_helpers.want('gone already', test_helpers.remove_('superadmin', 1, 'QZ', 11), 'PT404 %just removed it%');
  perform test_helpers.want('removed', test_helpers.markets(), '1 QX 11, 1 QY 11, 2 QX 21, 2 QY 22');
  raise notice 'PASS: added, changed, removed and recorded; somebody else''s change is never overwritten';
end $$;

-- ---- 4. what keeps a car's market ----
do $$
begin
  perform test_helpers.want('its own market', test_helpers.remove_('ops', 1, 'QX', 11), 'PT409 this is the configurator''s own market%');
  perform test_helpers.want('its own market, by another', test_helpers.set_('ops', 2, 'QY', 22, 21), 'PT409 the current admin has a configurator for this market%');
  perform test_helpers.want('its own market, by none', test_helpers.set_('ops', 2, 'QY', 22, null), 'PT409 the current admin%');
  delete from public.car_markets where model_id = '61000000-0000-0000-0001-000000000002' and market_code = 'QY';
  perform test_helpers.want('its own market, added for another', test_helpers.add_('ops', 2, 'QY', 21), 'PT409 the current admin%');
  -- A shared one gives way to the car's own, once today's admin has it.
  insert into public.car_markets (brand_id, model_id, market_code, configurator_car_id) values
    ('61000000-0000-0000-0000-00000000000a', '61000000-0000-0000-0001-000000000002', 'QY', '61000000-0000-0000-0002-000000000021');
  perform test_helpers.want('back to its own', test_helpers.set_('ops', 2, 'QY', 21, 22), '');

  insert into public.trim_prices (brand_id, trim_id, market_code, price_amount) values
    ('61000000-0000-0000-0000-00000000000a', '61000000-0000-0000-0003-000000000001', 'QY', 100);
  perform test_helpers.want('a price', test_helpers.remove_('ops', 1, 'QY', 11), 'PT409 the car has prices%');
  delete from public.trim_prices where trim_id = '61000000-0000-0000-0003-000000000001';
  insert into public.option_prices (brand_id, option_assignment_id, market_code, price_amount) values
    ('61000000-0000-0000-0000-00000000000a', '61000000-0000-0000-0004-000000000001', 'QY', 5);
  perform test_helpers.want('an option''s price', test_helpers.remove_('ops', 1, 'QY', 11), 'PT409 the car has prices%');
  delete from public.option_prices where brand_id = '61000000-0000-0000-0000-00000000000a';

  insert into brochures.published (brand_id, market, model_id, design, payload, at) values
    ('alpha-61', 'QY', 'one', 'plain-v1', '{"design":"plain-v1","brand":{"id":"alpha-61"}}', now() - interval '1 day');
  perform test_helpers.want('a published brochure', test_helpers.remove_('ops', 1, 'QY', 11), 'PT409 the car has a published brochure%');
  update brochures.published set at = now() + interval '3 days' where model_id = 'one' and brand_id = 'alpha-61';
  perform test_helpers.want('one that will be', test_helpers.remove_('ops', 1, 'QY', 11), 'PT409 the car has a published brochure%');
  update brochures.published set at = now() - interval '1 day', taken_down_at = now(), taken_down_by = 'x' where model_id = 'one' and brand_id = 'alpha-61';
  perform test_helpers.want('one taken down', test_helpers.remove_('ops', 1, 'QY', 11), '');
  raise notice 'PASS: the configurator''s own market, prices and a brochure each keep a market';
end $$;

-- ---- 5. a brand's markets ----
create function test_helpers.drop_qw() returns text language sql as $$
  select test_helpers.call('ops', format('admin_remove_brand_market(%L, %L, %L, %L)', '61000000-0000-0000-0000-00000000000a', 'QW',
    (select updated_at from public.brand_markets where brand_id = '61000000-0000-0000-0000-00000000000a' and market_code = 'QW'), 'trace-61-gone'))
$$;
create function test_helpers.kept() returns text language plpgsql as $$
declare j jsonb;
begin
  perform test_helpers.be('read_only');
  j := public.admin_brand_markets('61000000-0000-0000-0000-00000000000a');
  perform test_helpers.back();
  return (select x -> 'kept_by' from jsonb_array_elements(j -> 'markets') x where x ->> 'market_code' = 'QW')::text;
end $$;
create table test_helpers.keepers (word text, made text, says text);
insert into test_helpers.keepers values
  ('cars', $q$insert into public.car_markets (brand_id, model_id, market_code) values ('61000000-0000-0000-0000-00000000000a', '61000000-0000-0000-0001-000000000003', 'QW')$q$, 'PT409 the brand still has cars%'),
  ('cars', $q$insert into public.configurator_cars (brand_id, model_id, brand_key, model_key, market_code, is_main, brand_name, model_name) values ('61000000-0000-0000-0000-00000000000a', '61000000-0000-0000-0001-000000000003', 'alpha-61', 'extra', 'QW', false, 'A', 'E'); delete from public.car_markets where market_code = 'QW'$q$, 'PT409 the brand still has cars%'),
  ('live', $q$update public.brand_markets set live = true where market_code = 'QW' and brand_id = '61000000-0000-0000-0000-00000000000a'$q$, 'PT409 %(live)%'),
  ('prices', $q$insert into public.trim_prices (brand_id, trim_id, market_code, price_amount) values ('61000000-0000-0000-0000-00000000000a', '61000000-0000-0000-0003-000000000001', 'QW', 1)$q$, 'PT409 %(prices)%'),
  ('prices', $q$insert into public.option_prices (brand_id, option_assignment_id, market_code, price_amount) values ('61000000-0000-0000-0000-00000000000a', '61000000-0000-0000-0004-000000000001', 'QW', 1)$q$, 'PT409 %(prices)%'),
  ('brochures', $q$insert into brochures.published (brand_id, market, model_id, design, payload, at) values ('alpha-61', 'QW', 'two', 'plain-v1', '{"design":"plain-v1","brand":{"id":"alpha-61"}}', now())$q$, 'PT409 %(brochures)%'),
  ('settings', $q$insert into public.brand_market_private (brand_id, market_code) values ('61000000-0000-0000-0000-00000000000a', 'QW')$q$, 'PT409 %(settings)%');
do $$
declare a record; v record; src text; t text;
begin
  perform test_helpers.want('add', test_helpers.call('ops', $q$admin_add_brand_market('61000000-0000-0000-0000-00000000000a', 'QW', 'QWD', 'ar-QW', 'trace-61-new')$q$), '');
  perform test_helpers.want('again', test_helpers.call('ops', $q$admin_add_brand_market('61000000-0000-0000-0000-00000000000a', 'QW', 'QWD', 'en')$q$), 'PT409 %already in this market%');
  if not exists (select 1 from public.brand_markets where brand_id = '61000000-0000-0000-0000-00000000000a' and market_code = 'QW' and currency = 'QWD'
                    and locale = 'ar-QW' and rtl and not live and subdomain is null) then raise exception 'FAIL: not as it was asked for'; end if;
  select * into a from ops.audit_log where entity_type = 'public.brand_markets' and trace_id = 'trace-61-new';
  if a.actor_id is distinct from '61000000-0000-0000-0000-0000000000b1' or a.area <> 'catalogue' or a.after ->> 'currency' <> 'QWD' then raise exception 'FAIL: the audit row: %', a; end if;
  perform test_helpers.want('changed since', test_helpers.call('ops', $q$admin_remove_brand_market('61000000-0000-0000-0000-00000000000a', 'QW', '2020-01-01')$q$), 'PT409 somebody else changed this first%');

  -- Whatever belongs to the market keeps it, one at a time, and the read says the same.
  for v in select * from test_helpers.keepers loop
    begin
      execute v.made;
      perform test_helpers.want(v.made, test_helpers.drop_qw(), v.says);
      perform test_helpers.want('the read, after ' || v.made, test_helpers.kept(), '["' || v.word || '"]');
      raise exception 'undo' using errcode = 'P0U61';
    exception when sqlstate 'P0U61' then null;
    end;
  end loop;
  -- The rest (stock, leads, consent texts, themes) by the function's own words: every table that refers to it.
  select prosrc into src from pg_proc where oid = 'app_auth.brand_markets_kept(uuid)'::regprocedure;
  for t in select n.nspname || '.' || c.relname from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace
            where k.contype = 'f' and k.confrelid = 'public.brand_markets'::regclass loop
    if src not like '%' || t || ' x where x.brand_id = k.brand_id and x.market_code = k.market_code%' then
      raise exception 'FAIL: % would be deleted with a brand''s market', t; end if;
  end loop;

  perform test_helpers.want('nothing keeps it', test_helpers.kept(), '[]');
  perform test_helpers.want('remove', test_helpers.drop_qw(), '');
  if exists (select 1 from public.brand_markets where brand_id = '61000000-0000-0000-0000-00000000000a' and market_code = 'QW') then raise exception 'FAIL: it is still there'; end if;
  select * into a from ops.audit_log where entity_type = 'public.brand_markets' and trace_id = 'trace-61-gone';
  if a.action is distinct from 'delete' or a.before ->> 'market_code' <> 'QW' then raise exception 'FAIL: the removal''s audit row: %', a; end if;
  update public.brand_markets set contact_email = 'secret-61b@example.test' where brand_id = '61000000-0000-0000-0000-00000000000a' and market_code = 'QZ';
  if exists (select 1 from ops.audit_log where entity_type = 'public.brand_markets' and concat(before::text, after::text) like '%secret-61%') then
    raise exception 'CRITICAL: a contact address is in the audit log'; end if;
  perform test_helpers.want('gone already', test_helpers.call('ops', $q$admin_remove_brand_market('61000000-0000-0000-0000-00000000000a', 'QW', now())$q$), 'PT404 %just removed it%');
  raise notice 'PASS: a brand''s market is added not live, and removed only when nothing belongs to it';
end $$;

-- ---- 6. bad arguments, missing and deleted, the limit ----
do $$
declare v record; st text;
begin
  for v in select * from (values
    ($q$admin_add_car_market('61000000-0000-0000-0001-000000000001', 'qz', null)$q$, '22023 market%'),
    ($q$admin_add_car_market('61000000-0000-0000-0001-000000000001', null, null)$q$, '22023 market%'),
    ($q$admin_add_car_market(null, 'QZ', null)$q$, '22023 model_id%'),
    ($q$admin_add_car_market(gen_random_uuid(), 'QZ', null)$q$, 'PT404 no such car'),
    ($q$admin_add_car_market('61000000-0000-0000-0001-000000000004', 'QZ', null)$q$, 'PT409 %deleted%'),
    ($q$admin_set_car_market_configurator('61000000-0000-0000-0001-000000000001', 'QZ', null, null)$q$, 'PT404 %just removed it%'),
    ($q$admin_remove_car_market('61000000-0000-0000-0001-000000000004', 'QZ', null)$q$, 'PT409 %deleted%'),
    ($q$admin_add_brand_market('61000000-0000-0000-0000-00000000000a', 'Q', 'QWD', 'en')$q$, '22023 market%'),
    ($q$admin_add_brand_market('61000000-0000-0000-0000-00000000000a', 'QW', 'qwd', 'en')$q$, '22023 currency%'),
    ($q$admin_add_brand_market('61000000-0000-0000-0000-00000000000a', 'QW', 'QWD', 'english')$q$, '22023 language%'),
    ($q$admin_add_brand_market(gen_random_uuid(), 'QW', 'QWD', 'en')$q$, 'PT404 no such brand'),
    ($q$admin_add_brand_market('61000000-0000-0000-0000-00000000000b', 'QW', 'QWD', 'en')$q$, 'PT409 %deleted%'),
    ($q$admin_remove_brand_market('61000000-0000-0000-0000-00000000000a', 'QX', null)$q$, '22023 %required'),
    ($q$admin_car_markets('61000000-0000-0000-0001-000000000004')$q$, 'PT404 no such car'),
    ($q$admin_brand_markets('61000000-0000-0000-0000-00000000000b')$q$, 'PT404 no such brand')) x(stmt, says) loop
    perform test_helpers.want(v.stmt, test_helpers.call('ops', v.stmt), v.says);
  end loop;
  -- One more than the limit in the same minute is refused, by every write.
  delete from app_auth.staff_write_hits;
  insert into app_auth.staff_write_hits (user_id, window_start, hits) values ('61000000-0000-0000-0000-0000000000b1', date_trunc('minute', now()), app_auth.staff_write_limit());
  foreach st in array array['admin_add_car_market(null, null, null)', 'admin_set_car_market_configurator(null, null, null, null)', 'admin_remove_car_market(null, null, null)',
                            'admin_add_brand_market(null, null, null, null)', 'admin_remove_brand_market(null, null, null)'] loop
    perform test_helpers.be('ops');
    perform test_helpers.want('over the limit: ' || st, test_helpers.state('select public.' || st), 'PT429%');
    perform test_helpers.back();
  end loop;
  raise notice 'PASS: bad arguments, missing and deleted ones, and the write limit';
end $$;

-- ---- 7. the car's read ----
do $$
declare j jsonb;
begin
  insert into public.trim_prices (brand_id, trim_id, market_code, price_amount) values ('61000000-0000-0000-0000-00000000000a', '61000000-0000-0000-0003-000000000001', 'QX', 100);
  insert into public.car_markets (brand_id, model_id, market_code) values ('61000000-0000-0000-0000-00000000000a', '61000000-0000-0000-0001-000000000001', 'QZ');
  perform test_helpers.be('read_only');
  j := public.admin_car_markets('61000000-0000-0000-0001-000000000001');
  perform test_helpers.back();
  if j is distinct from '{"model_id": "61000000-0000-0000-0001-000000000001", "brand_id": "61000000-0000-0000-0000-00000000000a", "brand_markets": ["QX", "QY", "QZ"],
      "configurators": [{"id": "61000000-0000-0000-0002-000000000011", "brand_key": "alpha-61", "model_key": "one", "is_main": true, "own_market": "QX"}],
      "markets": [{"market_code": "QX", "configurator_id": "61000000-0000-0000-0002-000000000011", "kept_by": ["own_market", "prices"]},
                  {"market_code": "QZ", "configurator_id": null, "kept_by": []}]}'::jsonb then
    raise exception 'FAIL: the car''s read: %', j; end if;
  raise notice 'PASS: the read says what the writes would';
end $$;

-- ---- 8. closed, and another apply changes nothing ----
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if has_table_privilege(r, 'public.car_markets', 'SELECT, INSERT, UPDATE, DELETE') then raise exception 'CRITICAL: % holds a privilege on car_markets', r; end if;
  end loop;
  if exists (select 1 from app_auth.browser_table_dml()) then raise exception 'CRITICAL: a browser role can write a table'; end if;
  raise notice 'PASS: the functions are the only way in';
end $$;

create table test_helpers.fp (k text primary key, v text);
create function test_helpers.fingerprint() returns text language sql stable as $$
  select md5(string_agg(x, E'\n' order by x)) from (
    select p.oid::regprocedure::text || ' ' || md5(p.prosrc) || ' ' || p.prosecdef || ' ' || p.provolatile::text
           || ' ' || coalesce(array_to_string(p.proconfig, ','), '') || ' ' || coalesce(p.proacl::text, '')
           || ' ' || pg_get_userbyid(p.proowner) || ' ' || pg_get_function_result(p.oid) as x
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts', 'brochures')
    union all
    select 'acl ' || c.oid::regclass || ' ' || coalesce(c.relacl::text, '') || ' ' || c.relrowsecurity
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts', 'brochures') and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
    union all
    select 'policy ' || polrelid::regclass || ' ' || polname
      from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'app_auth', 'analytics', 'ops', 'accounts', 'brochures')
  ) s
$$;
insert into test_helpers.fp values ('functions', test_helpers.fingerprint()), ('markets', test_helpers.markets());

\ir ../migrations/20261231220000_car_markets_writes.sql
-- A later version replaces what this file makes, so it follows.
\ir ../migrations/20261231310000_showroom_publish.sql
\ir ../migrations/20261231470000_showroom_sale_status.sql

do $$
begin
  if (select v from test_helpers.fp where k = 'functions') is distinct from test_helpers.fingerprint() then
    raise exception 'FAIL: another apply changed functions, grants or policies'; end if;
  if (select v from test_helpers.fp where k = 'markets') is distinct from test_helpers.markets()
     or (select count(*) from pg_trigger where tgname = 'brand_markets_audit') <> 1 then
    raise exception 'FAIL: another apply changed the markets or the trigger'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
