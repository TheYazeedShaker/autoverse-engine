-- 0089_car_prices_writes.test.sql
-- Migration 20261231490000_car_prices_writes.sql: a car's prices and its Arabic name, changed in the admin.
-- Proves:
--   1. every function refuses with 42501: aal1, no aal, a switched-off profile, no profile, a brand user, a non-user
--      token, no sub, empty claims, anon and the service role; prices only the owner and operations, the Arabic name
--      whoever changes the catalogue, the read whoever reads it; access comes before the arguments;
--   2. a price is set, changed and removed; every one is kept with its source, actor and trace id; the log blanks the
--      amount for who doesn't see money;
--   3. somebody else saved first: PT409, and nothing changes;
--   4. a price that isn't official never reaches a visitor: not by the showroom, and not by the table; an official
--      one that becomes unofficial leaves the showroom at once;
--   5. the import can't change or put back what somebody typed, and still changes what nobody did;
--   6. every bad argument, a missing or deleted car, a market the car isn't in; the write limit;
--   7. the read: markets, prices and history of this car only;
--   8. no table grant; another apply changes nothing; the undo stops every change and keeps every price.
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
insert into auth.users (id) values ('89000000-0000-0000-0000-0000000000a0'), ('89000000-0000-0000-0000-0000000000a1'), ('89000000-0000-0000-0000-0000000000c0');
insert into auth.users (id) select ('89000000-0000-0000-0000-0000000000b' || n)::uuid from generate_series(0, 9) n;
insert into public.brands (id, slug, name, status, deleted_at) values
  ('89000000-0000-0000-0000-00000000000a', 'alpha-89', 'Alpha 89', 'live', null),
  ('89000000-0000-0000-0000-00000000000b', 'gone-89', 'Gone 89', 'draft', now());
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('89000000-0000-0000-0000-0000000000a1', '89000000-0000-0000-0000-00000000000a', 'brand_admin', null, true, 'Brand Person 89'),
  ('89000000-0000-0000-0000-0000000000c0', null, null, 'superadmin', false, 'Off Person 89'),
  ('89000000-0000-0000-0000-0000000000b0', null, null, 'superadmin', true, 'Staff superadmin 89'),
  ('89000000-0000-0000-0000-0000000000b1', null, null, 'ops', true, 'Staff ops 89'),
  ('89000000-0000-0000-0000-0000000000b2', null, null, 'sales', true, 'Staff sales 89'),
  ('89000000-0000-0000-0000-0000000000b3', null, null, 'finance', true, 'Staff finance 89'),
  ('89000000-0000-0000-0000-0000000000b4', null, null, 'artist', true, 'Staff artist 89'),
  ('89000000-0000-0000-0000-0000000000b5', null, null, 'tech', true, 'Staff tech 89'),
  ('89000000-0000-0000-0000-0000000000b6', null, null, 'advisor', true, 'Staff advisor 89'),
  ('89000000-0000-0000-0000-0000000000b7', null, null, 'marketing', true, 'Staff marketing 89'),
  ('89000000-0000-0000-0000-0000000000b8', null, null, 'hr', true, 'Staff hr 89'),
  ('89000000-0000-0000-0000-0000000000b9', null, null, 'read_only', true, 'Staff read_only 89');
create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into test_helpers.personas values
  ('no profile', '{"sub":"89000000-0000-0000-0000-0000000000a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin', '{"sub":"89000000-0000-0000-0000-0000000000c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin', '{"sub":"89000000-0000-0000-0000-0000000000b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal', '{"sub":"89000000-0000-0000-0000-0000000000b0","role":"authenticated"}', null),
  ('superadmin, anon role', '{"sub":"89000000-0000-0000-0000-0000000000b0","role":"anon","aal":"aal2"}', null),
  ('aal2, no sub', '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims', '{}', null),
  ('brand user', '{"sub":"89000000-0000-0000-0000-0000000000a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin', '{"sub":"89000000-0000-0000-0000-0000000000b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops', '{"sub":"89000000-0000-0000-0000-0000000000b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales', '{"sub":"89000000-0000-0000-0000-0000000000b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance', '{"sub":"89000000-0000-0000-0000-0000000000b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist', '{"sub":"89000000-0000-0000-0000-0000000000b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech', '{"sub":"89000000-0000-0000-0000-0000000000b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor', '{"sub":"89000000-0000-0000-0000-0000000000b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing', '{"sub":"89000000-0000-0000-0000-0000000000b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr', '{"sub":"89000000-0000-0000-0000-0000000000b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only', '{"sub":"89000000-0000-0000-0000-0000000000b9","role":"authenticated","aal":"aal2"}', 'read_only');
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
-- car 1: published, sold in QX (live) and QY. car 2: a draft, sold in QX. car 3: deleted. The brand is in QZ too.
insert into public.brand_markets (brand_id, market_code, currency, locale, live, subdomain) values
  ('89000000-0000-0000-0000-00000000000a', 'QX', 'QXD', 'en', true, 'alpha-89'), ('89000000-0000-0000-0000-00000000000a', 'QY', 'QYD', 'en', false, null),
  ('89000000-0000-0000-0000-00000000000a', 'QZ', 'QZD', 'en', false, null);
insert into public.models (id, brand_id, slug, name_en, name_ar, publish_state, deleted_at)
select ('89000000-0000-0000-0001-00000000000' || n)::uuid, '89000000-0000-0000-0000-00000000000a', 'car-' || n, 'Car ' || n, 'Car ' || n,
       (case when n = 1 then 'published' else 'draft' end)::public.publish_state, case when n = 3 then now() end
  from generate_series(1, 3) n;
insert into public.trims (id, brand_id, model_id, slug, name_en, name_ar, publish_state, order_index)
select ('89000000-0000-0000-0002-0000000000' || m || t)::uuid, '89000000-0000-0000-0000-00000000000a', ('89000000-0000-0000-0001-00000000000' || m)::uuid,
       'trim-' || t, 'Trim ' || t, 'Trim ' || t, (case when m = 1 then 'published' else 'draft' end)::public.publish_state, t
  from generate_series(1, 3) m, generate_series(1, 2) t;
insert into public.car_markets (brand_id, model_id, market_code) values
  ('89000000-0000-0000-0000-00000000000a', '89000000-0000-0000-0001-000000000001', 'QX'), ('89000000-0000-0000-0000-00000000000a', '89000000-0000-0000-0001-000000000001', 'QY'),
  ('89000000-0000-0000-0000-00000000000a', '89000000-0000-0000-0001-000000000002', 'QX');
-- Imported: nobody set them. One in a market the car isn't sold in.
insert into public.trim_prices (id, brand_id, trim_id, market_code, price_amount) values
  ('89000000-0000-0000-0003-000000000001', '89000000-0000-0000-0000-00000000000a', '89000000-0000-0000-0002-000000000021', 'QX', 210),
  ('89000000-0000-0000-0003-000000000002', '89000000-0000-0000-0000-00000000000a', '89000000-0000-0000-0002-000000000022', 'QX', 220),
  ('89000000-0000-0000-0003-000000000003', '89000000-0000-0000-0000-00000000000a', '89000000-0000-0000-0002-000000000022', 'QZ', 230);

create function test_helpers.trim(n int) returns text language sql as $$ select format('%L::uuid', '89000000-0000-0000-0002-0000000000' || n) $$;
-- When this price last changed: what somebody who just looked would send. null: there is none.
create function test_helpers.seen(n int, market text) returns text language sql as $$
  select coalesce((select format('%L::timestamptz', p.updated_at) from public.trim_prices p
                    where p.trim_id = ('89000000-0000-0000-0002-0000000000' || n)::uuid and p.market_code = market), 'null') $$;
-- rest: amount, on_request, is_official, source_url, seen_on.
create function test_helpers.set_(who text, n int, market text, rest text, saw text default 'now', trace text default null) returns text language sql as $$
  select test_helpers.call(who, format('admin_set_trim_price(%s, %L, %s, %s, %L)', test_helpers.trim(n), market,
    case saw when 'now' then test_helpers.seen(n, market) else saw end, rest, trace)) $$;
create function test_helpers.remove_(who text, n int, market text, saw text default 'now') returns text language sql as $$
  select test_helpers.call(who, format('admin_remove_trim_price(%s, %L, %s)', test_helpers.trim(n), market,
    case saw when 'now' then test_helpers.seen(n, market) else saw end)) $$;
create function test_helpers.name_(who text, n int, name text, saw text) returns text language sql as $$
  select test_helpers.call(who, format('admin_set_car_arabic_name(%L, %L, %L)', '89000000-0000-0000-0001-00000000000' || n, name, saw)) $$;
create function test_helpers.prices() returns text language sql stable as $$
  select string_agg(concat_ws(' ', right(p.trim_id::text, 2), p.market_code, coalesce(p.price_amount::text, 'on request'), case when p.is_official then 'official' else 'not official' end), ', ' order by p.trim_id, p.market_code)
    from public.trim_prices p where p.brand_id = '89000000-0000-0000-0000-00000000000a' $$;
create function test_helpers.read_(who text, n int) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform test_helpers.be(who);
  v := public.admin_car_prices(('89000000-0000-0000-0001-00000000000' || n)::uuid);
  perform test_helpers.back();
  return v;
end $$;
-- What a visitor gets: from the showroom, and a signed-in one from the table.
create function test_helpers.visitor() returns text language plpgsql as $$
declare v jsonb; t text;
begin
  perform test_helpers.be('anon');
  v := public.showroom_catalog('alpha-89');
  perform test_helpers.back();
  -- Signed in, and nobody here: the only visitor a policy lets near the table.
  perform test_helpers.be('no profile');
  begin
    select string_agg(p.price_amount::text, ',' order by p.trim_id) into t from public.trim_prices p;
  exception when insufficient_privilege then t := 'closed';
  end;
  perform test_helpers.back();
  if v is null then raise exception 'FAIL: the showroom didn''t answer'; end if;
  -- With the live project's defaults the table is closed to a visitor; with the local ones a policy decides.
  return coalesce((select string_agg(coalesce(x ->> 'price_amount', 'on request'), ',' order by x ->> 'trim_id') from jsonb_array_elements(v -> 'prices') x), '-')
    || ' | ' || coalesce(t, '-');
end $$;

-- ---- 1. who may call ----
do $$
declare c record; p record; st text; want boolean; n int := 0;
  lists constant jsonb := '{"r": ["superadmin", "ops", "sales", "artist", "tech", "advisor", "marketing", "read_only"],
                            "w": ["superadmin", "ops", "artist", "tech"], "price": ["superadmin", "ops"]}';
begin
  for c in select * from (values ('admin_car_prices(null)', 'r'), ('admin_set_car_arabic_name(null, null, null)', 'w'),
      ('admin_set_trim_price(null, null, null, null, null, null, null, null)', 'price'), ('admin_remove_trim_price(null, null, null)', 'price')) v(stmt, access) loop
    for p in select who, role from test_helpers.personas union all values ('anon', null), ('service_role', null) loop
      want := coalesce(lists -> c.access ? p.role, false);
      st := left(test_helpers.call(p.who, c.stmt), 5);
      if st is distinct from (case when want then '22023' else '42501' end) then
        raise exception 'CRITICAL: % as % gave "%"', c.stmt, p.who, st; end if;
      n := n + 1;
    end loop;
  end loop;
  if n <> 80 then raise exception 'FAIL: % calls tried, not 80', n; end if;
  if (select string_agg(q.who || ' ' || (test_helpers.read_(q.who, 1) ->> 'may_set_prices') || ' ' || (test_helpers.read_(q.who, 1) ->> 'may_set_name'), ', ' order by q.who)
        from test_helpers.personas q where q.who in ('superadmin', 'ops', 'artist', 'sales')) <> 'artist false true, ops true true, sales false false, superadmin true true' then
    raise exception 'FAIL: what the read says a person may do'; end if;
  raise notice 'PASS: % calls allowed or refused before any argument is looked at; only the owner and operations set a price', n;
end $$;

-- ---- 2 and 3. a price ----
do $$
declare h record; a record; n bigint; v jsonb;
begin
  perform test_helpers.want('the start', test_helpers.prices(), '21 QX 210.00 official, 22 QX 220.00 official, 22 QZ 230.00 official');
  perform test_helpers.want('an official one', test_helpers.set_('ops', 11, 'QX', '1000.50, false, true, null, ''2026-12-30''', 'null', 'trace-89-set'), '');
  select * into h from public.price_history where trace_id = 'trace-89-set';
  if h.change <> 'insert' or h.price_amount <> 1000.50 or h.is_official is not true or h.seen_on <> '2026-12-30' or h.changed_by is distinct from '89000000-0000-0000-0000-0000000000b1' then
    raise exception 'FAIL: the history: %', h; end if;
  select * into a from ops.audit_log where trace_id = 'trace-89-set';
  if a.entity_type <> 'public.trim_prices' or a.area <> 'catalogue' or a.actor_id is distinct from '89000000-0000-0000-0000-0000000000b1' or a.after ->> 'set_by' is distinct from a.actor_id::text then
    raise exception 'FAIL: the audit row: %', a; end if;

  -- Somebody else was first.
  perform test_helpers.want('there is one now', test_helpers.set_('ops', 11, 'QX', '5, false, true, null, ''2026-12-30''', 'null'), 'PT409 somebody else changed this first%');
  perform test_helpers.want('changed since', test_helpers.set_('ops', 11, 'QX', '5, false, true, null, ''2026-12-30''', '''2026-12-30T01:02:03Z'''), 'PT409 somebody else changed this first%');
  perform test_helpers.want('none any more', test_helpers.set_('ops', 12, 'QX', '5, false, true, null, ''2026-12-30''', '''2026-12-30T01:02:03Z'''), 'PT409 somebody else changed this first%');
  perform test_helpers.want('changed since, removing', test_helpers.remove_('ops', 11, 'QX', '''2026-12-30T01:02:03Z'''), 'PT409 somebody else changed this first%');
  perform test_helpers.want('nothing changed', test_helpers.prices(), '11 QX 1000.50 official, 21 QX%');

  -- The same amount, from somewhere else: the history says so too.
  perform test_helpers.want('where it is from', test_helpers.set_('superadmin', 11, 'QX', '1000.50, false, false, ''https://dealer.example.test/a?b=1'', ''2026-12-31'''), '');
  select count(*) into n from public.price_history where trim_id = '89000000-0000-0000-0002-000000000011';
  if n <> 2 then raise exception 'FAIL: % rows of history, not 2', n; end if;
  perform test_helpers.want('the same again', test_helpers.set_('superadmin', 11, 'QX', '1000.50, false, false, ''https://dealer.example.test/a?b=1'', ''2026-12-31'''), '');
  if n <> (select count(*) from public.price_history where trim_id = '89000000-0000-0000-0002-000000000011') then raise exception 'FAIL: a change that changes nothing was recorded'; end if;
  perform test_helpers.want('on request', test_helpers.set_('ops', 11, 'QX', 'null, true, true, null, null'), '');
  perform test_helpers.want('on request now', test_helpers.prices(), '11 QX on request official, 21 QX%');
  perform test_helpers.want('removed', test_helpers.remove_('ops', 11, 'QX'), '');
  perform test_helpers.want('gone already', test_helpers.remove_('ops', 11, 'QX', '''2026-12-30T01:02:03Z'''), 'PT404 %just removed it%');
  if (select string_agg(x.change || ' ' || coalesce(x.price_amount::text, '-') || ' ' || coalesce(x.source_url, '-'), ', ' order by x.ctid) from public.price_history x where x.trim_id = '89000000-0000-0000-0002-000000000011')
     <> 'insert 1000.50 -, update 1000.50 https://dealer.example.test/a?b=1, update - -, delete - -' then raise exception 'FAIL: not every price was kept'; end if;

  -- Who doesn't see money sees the change, and not the amount. marketing reads the change log and the catalogue.
  perform test_helpers.be('marketing');
  select l.after into v from app_auth.read_audit_log(null, 500) l where l.trace_id = 'trace-89-set';
  perform test_helpers.back();
  if v is null or v -> 'price_amount' <> 'null'::jsonb then raise exception 'FAIL: the log for a role that doesn''t see money: %', v; end if;
  raise notice 'PASS: set, changed and removed; each one kept with its source and its person; somebody else''s change is never overwritten';
end $$;

-- ---- 4. never to a visitor ----
do $$
declare before_ text := test_helpers.visitor();
begin
  if before_ not in ('- | -', '- | closed') then raise exception 'FAIL: a visitor starts with %', before_; end if;
  perform test_helpers.want('unofficial', test_helpers.set_('ops', 11, 'QX', '777, false, false, ''https://dealer.example.test/a'', ''2026-12-31'''), '');
  if test_helpers.visitor() <> before_ then raise exception 'CRITICAL: a visitor got an unofficial price: %', test_helpers.visitor(); end if;
  perform test_helpers.want('official', test_helpers.set_('ops', 12, 'QX', '900, false, true, null, ''2026-12-31'''), '');
  if test_helpers.visitor() not in ('900.00 | 900.00', '900.00 | closed') then raise exception 'FAIL: a visitor got %', test_helpers.visitor(); end if;
  perform test_helpers.want('not official after all', test_helpers.set_('ops', 12, 'QX', '900, false, false, ''https://dealer.example.test/a'', ''2026-12-31'''), '');
  if test_helpers.visitor() <> before_ then raise exception 'CRITICAL: a visitor still gets a price that isn''t official: %', test_helpers.visitor(); end if;
  -- The brand's own people are visitors too.
  perform test_helpers.be('brand user');
  begin
    if exists (select 1 from public.trim_prices p where not p.is_official) then raise exception 'CRITICAL: a brand user read an unofficial price'; end if;
  exception when insufficient_privilege then null;
  end;
  perform test_helpers.back();
  if exists (select 1 from unnest(array['anon', 'authenticated']) r where has_table_privilege(r, 'public.price_history', 'SELECT')) then
    raise exception 'CRITICAL: a browser role can read the price history'; end if;
  raise notice 'PASS: an unofficial price never reaches a visitor, and one that becomes unofficial leaves the showroom at once';
end $$;

-- ---- 5. the import ----
do $$
declare plan constant text := 'select app_auth.apply_catalogue_plan(%L)'; snap jsonb;
  price constant text := '{"updates": {"trim_prices": [{"id": "89000000-0000-0000-0003-00000000000%s", "price_amount": %s, "on_request": false}]}}';
  add_back constant text := '{"inserts": {"trim_prices": [{"id": "89000000-0000-0000-0003-0000000000ee", "brand_id": "89000000-0000-0000-0000-00000000000a", "trim_id": "89000000-0000-0000-0002-000000000022", "market_code": "QX", "price_amount": 1, "on_request": false}]}}';
  name constant text := '{"updates": {"models": [{"id": "89000000-0000-0000-0001-000000000002", "name_en": "%s", "name_ar": "%s", "order_index": 0, "sale_status": "on_sale"}]}}';
begin
  perform test_helpers.want('nobody set it', test_helpers.state(format(plan, format(price, 1, 211))), '');
  perform test_helpers.want('the same amount, set by somebody', test_helpers.set_('ops', 21, 'QX', '211, false, true, null, ''2026-12-31'''), '');
  perform test_helpers.want('the plan changes it', test_helpers.state(format(plan, format(price, 1, 212))), '22023 the plan changes a price somebody set');
  perform test_helpers.want('removed', test_helpers.remove_('ops', 22, 'QX'), '');
  perform test_helpers.want('the plan puts it back', test_helpers.state(format(plan, add_back)), '22023 the plan puts back a price somebody removed');
  snap := app_auth.catalogue_snapshot();
  if snap -> 'removedTrimPrices' @> '[{"trim_id": "89000000-0000-0000-0002-000000000022", "market_code": "QX"}]' is not true
     or not exists (select 1 from jsonb_array_elements(snap -> 'trimPrices') x where x ->> 'id' = '89000000-0000-0000-0003-000000000001' and x ->> 'set_by' = '89000000-0000-0000-0000-0000000000b1') then
    raise exception 'FAIL: the snapshot doesn''t say what somebody typed'; end if;
  perform test_helpers.want('set again', test_helpers.set_('ops', 22, 'QX', '225, false, true, null, ''2026-12-31'''), '');
  if app_auth.catalogue_snapshot() -> 'removedTrimPrices' @> '[{"trim_id": "89000000-0000-0000-0002-000000000022", "market_code": "QX"}]' then
    raise exception 'FAIL: a price that is there again still counts as removed'; end if;

  perform test_helpers.want('a stand-in follows the English name', test_helpers.state(format(plan, format(name, 'Car Two', 'Car Two'))), '');
  perform test_helpers.want('an artist writes it', test_helpers.name_('artist', 2, ' سيارة 2 ', 'Car Two'), '');
  if (select name_ar from public.models where id = '89000000-0000-0000-0001-000000000002') <> 'سيارة 2' then raise exception 'FAIL: the Arabic name'; end if;
  perform test_helpers.want('the plan changes the name', test_helpers.state(format(plan, format(name, 'Car Two', 'Car Two'))), '22023 the plan changes an Arabic name%');
  perform test_helpers.want('the English one may still follow', test_helpers.state(format(plan, format(name, 'Car 2', 'سيارة 2'))), '');
  perform test_helpers.want('somebody else first', test_helpers.name_('ops', 2, 'أخرى', 'Car Two'), 'PT409 somebody else changed this first%');
  perform test_helpers.want('none', test_helpers.name_('ops', 2, null, 'سيارة 2'), '');
  perform test_helpers.want('the plan puts the name back', test_helpers.state(format(plan, format(name, 'Car 2', 'سيارة 2'))), '22023 the plan changes an Arabic name%');
  if (select name_ar from public.models where id = '89000000-0000-0000-0001-000000000002') <> 'Car 2' then raise exception 'FAIL: the English name doesn''t stand in'; end if;
  raise notice 'PASS: the import leaves what somebody typed or removed, and changes the rest';
end $$;

-- ---- 6. what is refused ----
do $$
declare r record; before_ text := test_helpers.prices();
begin
  for r in select * from (values
    ('no amount', 'null, false, true, null, ''2026-12-31''', '22023 price must%'), ('zero', '0, false, true, null, ''2026-12-31''', '22023 price must%'),
    ('below', '-1, false, true, null, ''2026-12-31''', '22023 price must%'), ('decimals', '1.005, false, true, null, ''2026-12-31''', '22023 price must%'),
    ('too much', '10000000000, false, true, null, ''2026-12-31''', '22023 price must%'), ('not a number', '''NaN'', false, true, null, ''2026-12-31''', '22023 price must%'),
    ('endless', '''Infinity'', false, true, null, ''2026-12-31''', '22023 price must%'),
    ('no day', '1, false, true, null, null', '22023 the day%'), ('a day to come', '1, false, true, null, now()::date + 3', '22023 the day%'), ('long ago', '1, false, true, null, ''1999-12-31''', '22023 the day%'),
    ('no link', '1, false, false, null, ''2026-12-31''', '22023 a price that isn''t official%'), ('http', '1, false, true, ''http://a.example.test'', ''2026-12-31''', '22023 the link%'),
    ('another host in front', '1, false, true, ''https://a.example.test@b.example.test/'', ''2026-12-31''', '22023 the link%'), ('a space', '1, false, true, ''https://a.example.test/a b'', ''2026-12-31''', '22023 the link%'),
    ('a script', '1, false, true, ''javascript:alert(1)'', ''2026-12-31''', '22023 the link%'), ('a long one', '1, false, true, ''https://a.example.test/'' || repeat(''a'', 2048), ''2026-12-31''', '22023 the link%'),
    ('on request with a price', '1, true, true, null, null', '22023 on request%'), ('on request, not official', 'null, true, false, null, null', '22023 on request%'),
    ('on request with a link', 'null, true, true, ''https://a.example.test'', null', '22023 on request%'), ('on request with a day', 'null, true, true, null, ''2026-12-31''', '22023 on request%'),
    ('neither', '1, null, true, null, ''2026-12-31''', '22023 on_request%'), ('official or not', '1, false, null, null, ''2026-12-31''', '22023 on_request%')) v(what, rest, want) loop
    perform test_helpers.want(r.what, test_helpers.set_('ops', 12, 'QX', r.rest), r.want);
  end loop;
  perform test_helpers.want('the market''s code', test_helpers.set_('ops', 12, 'qx', '1, false, true, null, ''2026-12-31''', 'null'), '22023 market must%');
  perform test_helpers.want('not sold there', test_helpers.set_('ops', 12, 'QZ', '1, false, true, null, ''2026-12-31''', 'null'), 'PT409 the car isn''t sold in this market%');
  perform test_helpers.want('nobody is', test_helpers.set_('ops', 12, 'QW', '1, false, true, null, ''2026-12-31''', 'null'), 'PT409 the car isn''t sold in this market%');
  perform test_helpers.want('no such trim', test_helpers.set_('ops', 99, 'QX', '1, false, true, null, ''2026-12-31''', 'null'), 'PT404 no such trim');
  perform test_helpers.want('a deleted car', test_helpers.set_('ops', 31, 'QX', '1, false, true, null, ''2026-12-31''', 'null'), 'PT409 this car is deleted%');
  perform test_helpers.want('a deleted car''s name', test_helpers.name_('ops', 3, 'اسم', 'Car 3'), 'PT409 this car is deleted%');
  perform test_helpers.want('no such car', test_helpers.name_('ops', 9, 'اسم', 'Car 9'), 'PT404 no such car');
  for r in select * from (values ('no Arabic', 'Car 1'), ('empty', ''), ('two lines', 'اسم' || chr(10) || 'اسم'), ('too long', repeat('س', 121)), ('hidden marks', 'اسم' || U&'\202E'), ('only a mark', '،')) v(what, name) loop
    perform test_helpers.want(r.what, test_helpers.name_('ops', 1, r.name, 'Car 1'), '22023 the Arabic name must%');
  end loop;
  if test_helpers.prices() is distinct from before_ then raise exception 'CRITICAL: a refused call changed a price'; end if;
  -- Where the car isn't sold any more, its price can still be changed and removed.
  perform test_helpers.want('an old one', test_helpers.remove_('ops', 22, 'QZ'), '');
  -- The write limit counts these too.
  insert into app_auth.staff_write_hits (user_id, window_start, hits)
  select '89000000-0000-0000-0000-0000000000b1', date_trunc('minute', now()), app_auth.staff_write_limit()
  on conflict (user_id, window_start) do update set hits = excluded.hits;
  perform test_helpers.be('ops');
  perform test_helpers.want('over the limit', test_helpers.state('select public.admin_remove_trim_price(null, null, null)'), 'PT429%');
  perform test_helpers.back();
  delete from app_auth.staff_write_hits;
  raise notice 'PASS: bad values, missing and deleted cars and other markets are refused, and nothing changes';
end $$;

-- ---- 7. the read ----
do $$
declare v jsonb := test_helpers.read_('sales', 1);
begin
  if (select string_agg(concat_ws(' ', x ->> 'market_code', x ->> 'currency', x ->> 'sold'), ', ') from jsonb_array_elements(v -> 'markets') x) <> 'QX QXD true, QY QYD true' then raise exception 'FAIL: markets: %', v -> 'markets'; end if;
  if (select string_agg(x ->> 'name_en' || ' ' || jsonb_array_length(x -> 'prices'), ', ') from jsonb_array_elements(v -> 'trims') x) <> 'Trim 1 1, Trim 2 1' then raise exception 'FAIL: trims: %', v -> 'trims'; end if;
  if (v #> '{trims,0,prices,0}') - 'updated_at' <> '{"market_code": "QX", "amount": 777, "on_request": false, "is_official": false, "source_url": "https://dealer.example.test/a", "seen_on": "2026-12-31"}'
     or (v #>> '{trims,0,prices,0,updated_at}')::timestamptz <> now() then raise exception 'FAIL: a price: %', v #> '{trims,0,prices,0}'; end if;
  if exists (select 1 from jsonb_array_elements(v -> 'history') x where x ->> 'trim_id' not in ('89000000-0000-0000-0002-000000000011', '89000000-0000-0000-0002-000000000012'))
     or not exists (select 1 from jsonb_array_elements(v -> 'history') x where x ->> 'change' = 'delete' and x ->> 'by' = 'Staff ops 89') then raise exception 'FAIL: history: %', v -> 'history'; end if;
  perform test_helpers.want('a deleted car', test_helpers.call('ops', 'admin_car_prices(''89000000-0000-0000-0001-000000000003'')'), 'PT404 no such car');
  -- A market the car had a price in and isn't sold in any more: its history stays in sight.
  perform test_helpers.want('car 2', (select string_agg(x ->> 'market_code' || ' ' || (x ->> 'sold'), ', ') from jsonb_array_elements(test_helpers.read_('ops', 2) -> 'markets') x), 'QX true, QZ false');
  raise notice 'PASS: the read gives this car''s markets, prices and history, and nobody else''s';
end $$;

-- ---- 8. closed, and another apply ----
create function test_helpers.fingerprint() returns text language sql stable as $$
  select md5(string_agg(x, E'\n' order by x)) from (
    select p.oid::regprocedure || ' ' || md5(p.prosrc) || coalesce(p.proacl::text, '') || coalesce(p.proconfig::text, '') || p.prosecdef as x
      from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace)
    union all select c.oid::regclass || coalesce(c.relacl::text, '') || c.relrowsecurity from pg_class c
     where c.relnamespace in ('public'::regnamespace, 'app_auth'::regnamespace) and c.relkind in ('r', 'v')
    union all select a.attrelid::regclass || ' ' || a.attname || ' ' || a.attnotnull from pg_attribute a
     where a.attrelid in ('public.trim_prices'::regclass, 'public.price_history'::regclass) and a.attnum > 0
    union all select 'trigger ' || t.tgrelid::regclass || ' ' || t.tgname from pg_trigger t where not t.tgisinternal
    union all select 'policy ' || p.polrelid::regclass || ' ' || p.polname from pg_policy p
    union all select 'audited ' || a::text from app_auth.audited_tables a
    union all select 'price ' || t::text from public.trim_prices t
    union all select 'history ' || h::text from public.price_history h) s $$;
-- The prices that are there when it is first applied: their history row gets what only the price says.
alter table public.price_history disable trigger price_history_append_only;
update public.price_history set is_official = null, source_url = null, seen_on = null where trim_id = '89000000-0000-0000-0002-000000000011';
alter table public.price_history enable trigger price_history_append_only;
\ir ../migrations/20261231490000_car_prices_writes.sql

do $$
begin
  if (select string_agg(concat_ws(' ', h.change, h.price_amount, h.is_official, h.source_url, h.seen_on), ', ' order by h.changed_at)
        from public.price_history h where h.trim_id = '89000000-0000-0000-0002-000000000011')
     <> 'insert 1000.50, update 1000.50, update, delete, insert 777.00 f https://dealer.example.test/a 2026-12-31' then
    raise exception 'FAIL: the history of today''s prices: %', (select string_agg(concat_ws(' ', h.change, h.price_amount, h.is_official, h.source_url, h.seen_on), ', ' order by h.changed_at)
        from public.price_history h where h.trim_id = '89000000-0000-0000-0002-000000000011'); end if;
  if test_helpers.state('delete from public.price_history') not like '42501%' then raise exception 'CRITICAL: the history isn''t append-only any more'; end if;
  raise notice 'PASS: today''s prices keep where they are from in their history, and it is append-only again';
end $$;

create table test_helpers.fp as select test_helpers.fingerprint() as f;
\ir ../migrations/20261231490000_car_prices_writes.sql

do $$
begin
  if exists (select 1 from test_helpers.fp where f is distinct from test_helpers.fingerprint()) then raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  if exists (select 1 from app_auth.browser_table_dml()) then raise exception 'CRITICAL: a browser role can write a table'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

-- ---- and taking it back ----
\ir ../../docs/runbooks/a12-car-prices-writes-undo.sql

do $$
declare p text := test_helpers.prices();
begin
  perform test_helpers.want('reading', test_helpers.call('superadmin', 'admin_car_prices(''89000000-0000-0000-0001-000000000001'')'), '42501 permission denied%');
  perform test_helpers.want('setting', test_helpers.set_('superadmin', 12, 'QX', '1, false, true, null, ''2026-12-31'''), '42501 permission denied%');
  perform test_helpers.want('removing', test_helpers.remove_('superadmin', 12, 'QX'), '42501 permission denied%');
  perform test_helpers.want('naming', test_helpers.name_('superadmin', 1, 'اسم', 'Car 1'), '42501 permission denied%');
  if test_helpers.prices() is distinct from p then raise exception 'FAIL: the undo changed a price'; end if;
  raise notice 'PASS: the undo stops every change and keeps every price';
end $$;

rollback;
