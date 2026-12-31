-- 0071_showroom_publish.test.sql
-- MANDATORY isolation test for migration 20261231310000_showroom_publish.sql: a showroom's own on and off for
-- each market, and its frozen published copy (ADR 0018). Proves:
--   1. nothing is visible before this test adds anything, and publishing alone shows nothing: a new showroom is off;
--   2. who may look, preview, publish and switch: each of the ten roles, and 42501 for everybody else;
--   3. publishing refuses without who agreed, on which day and where that is kept, and so does the table;
--   4. a published car is never marked as published: its publish_state stays, and nobody else can read it;
--   5. what was looked at is what is published: a change since the preview is refused;
--   6. frozen: later edits don't show, until the next publish. An earlier version comes back. Off is off;
--   7. never frozen: a car that is deleted or not sold in the market any more, a trim that is gone and a picture
--      that was taken down go at once; official prices are today's; an unofficial price shows nowhere;
--   8. a car sold in one market never shows in another, and another brand's car can't be chosen;
--   9. a brand or market that isn't live shows nothing; without a showroom row the read is as before;
--  10. somebody else first: PT409. Versions can't be changed or deleted. The history has who and when, and not
--      the client's name; a deleted brand still purges, and the agreement stays;
--  11. the tables are closed; another apply changes nothing.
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

do $$
declare n int;
begin
  select count(*) into n from public.brand_markets k where public.showroom_catalog(k.subdomain) is not null;
  if n <> 0 or exists (select 1 from public.showrooms) or exists (select 1 from public.showroom_versions) then
    raise exception 'CRITICAL: % showrooms are visible with nothing but the migrations', n; end if;
end $$;

-- ===== people =====
create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into auth.users (id) select ('71000000-0000-0000-0000-0000000000b' || n)::uuid from generate_series(0, 9) n;
insert into auth.users (id) values ('71000000-0000-0000-0000-0000000000a1'), ('71000000-0000-0000-0000-0000000000c0');
insert into public.brands (id, slug, name, status) values
  ('71000000-0000-0000-0000-00000000000a', 'alpha-71', 'Alpha 71', 'live'), ('71000000-0000-0000-0000-00000000000b', 'beta-71', 'Beta 71', 'live');
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('71000000-0000-0000-0000-0000000000a1', '71000000-0000-0000-0000-00000000000a', 'brand_admin', null, true, 'Brand Person 71'),
  ('71000000-0000-0000-0000-0000000000c0', null, null, 'superadmin', false, 'Off Person 71');
insert into public.profiles (id, platform_role, active, display_name)
  select ('71000000-0000-0000-0000-0000000000b' || n - 1)::uuid, r::public.platform_role, true, 'Staff ' || r
    from unnest(array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only']) with ordinality x(r, n);
insert into test_helpers.personas
  select platform_role::text, format('{"sub":"%s","role":"authenticated","aal":"aal2"}', id), platform_role::text
    from public.profiles where display_name like 'Staff %' and id::text like '71000000%';
insert into test_helpers.personas values
  ('switched-off superadmin', '{"sub":"71000000-0000-0000-0000-0000000000c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin', '{"sub":"71000000-0000-0000-0000-0000000000b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal', '{"sub":"71000000-0000-0000-0000-0000000000b0","role":"authenticated"}', null),
  ('empty claims', '{}', null),
  ('brand user', '{"sub":"71000000-0000-0000-0000-0000000000a1","role":"authenticated","aal":"aal2"}', null);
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

-- ===== cars, all drafts, as the import leaves them. 1: QX. 2: QY. 3: both. 4: beta's =====
insert into public.brand_markets (brand_id, market_code, currency, locale, live, subdomain) values
  ('71000000-0000-0000-0000-00000000000a', 'QX', 'QXD', 'en', true, 'alpha-71-qx'), ('71000000-0000-0000-0000-00000000000a', 'QY', 'QYD', 'en', true, 'alpha-71-qy'),
  ('71000000-0000-0000-0000-00000000000b', 'QX', 'QXD', 'en', true, 'beta-71-qx');
create function test_helpers.id(kind int, n int) returns uuid language sql immutable as $$ select ('71000000-0000-0000-000' || kind || '-00000000000' || n)::uuid $$;
create function test_helpers.brand(n int) returns uuid language sql immutable as $$ select ('71000000-0000-0000-0000-00000000000' || case n when 4 then 'b' else 'a' end)::uuid $$;
insert into public.models (id, brand_id, slug, name_en, name_ar, order_index) select test_helpers.id(1, n), test_helpers.brand(n), 'car-' || n, 'Car ' || n, 'Car ' || n, n from generate_series(1, 4) n;
insert into public.car_markets (brand_id, model_id, market_code)
  select test_helpers.brand(n), test_helpers.id(1, n), m from (values (1, 'QX'), (2, 'QY'), (3, 'QX'), (3, 'QY'), (4, 'QX')) v(n, m);
insert into public.trims (id, brand_id, model_id, slug, name_en, name_ar) select test_helpers.id(2, n), test_helpers.brand(n), test_helpers.id(1, n), 'base', 'Base ' || n, 'Base' from generate_series(1, 4) n;
insert into public.trims (id, brand_id, model_id, slug, name_en, name_ar) values (test_helpers.id(2, 9), test_helpers.brand(1), test_helpers.id(1, 1), 'top', 'Top 1', 'Top');
insert into public.trim_prices (brand_id, trim_id, market_code, price_amount) values
  (test_helpers.brand(1), test_helpers.id(2, 1), 'QX', 101), (test_helpers.brand(3), test_helpers.id(2, 3), 'QY', 777303);
insert into public.trim_prices (brand_id, trim_id, market_code, price_amount, is_official, source_url, seen_on) values
  (test_helpers.brand(3), test_helpers.id(2, 3), 'QX', 666303, false, 'https://news.example.test/', '2026-12-01');
insert into public.assets (brand_id, kind, storage_path, public_path, model_id, trim_id, view_key)
  select test_helpers.brand(n), 'render', 'private/' || n, 'pub/71/' || n || '.png', test_helpers.id(1, n), test_helpers.id(2, n), 'side' from generate_series(1, 4) n;
insert into public.spec_tabs (id, brand_id, model_id, key, title_en, title_ar) select test_helpers.id(3, n), test_helpers.brand(n), test_helpers.id(1, n), 'tab', 'Tab ' || n, 'Tab' from generate_series(1, 4) n;
insert into public.consent_texts (brand_id, market_code, version, text_en, text_ar) values (test_helpers.brand(1), 'QX', 'qx-v1', 'I agree', 'أوافق');
insert into public.brand_publishable_keys (brand_id, key, label) values (test_helpers.brand(1), 'pk_71717171717171717171717171717171', 'web');

-- Short for the calls below.
create function test_helpers.cars(variadic n int[]) returns text language sql as $$
  select format('%L::uuid[]', array_agg(test_helpers.id(1, x) order by o)) from unnest(n) with ordinality u(x, o) $$;
create function test_helpers.look(cars text, market text default 'QX', b int default 1) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform test_helpers.be('marketing');
  execute format('select public.admin_showroom_preview(%L, %L, %s)', test_helpers.brand(b), market, cars) into v;
  perform test_helpers.back();
  return v;
end $$;
create function test_helpers.publish(who text, cars text, market text default 'QX', b int default 1, print text default null,
  by_ text default 'Client Person 71', on_ text default '2026-12-29', kept text default 'Contracts folder, file 71') returns text language plpgsql as $$
begin
  return test_helpers.call(who, format('admin_publish_showroom(%L, %L, %s, %L, %L, %L, %L, %L)', test_helpers.brand(b), market, cars,
    coalesce(print, test_helpers.look(cars, market, b) ->> 'fingerprint'), by_, on_, kept, 'trace-71-publish'));
end $$;
create function test_helpers.set_(who text, saw int, saw_on boolean, v int, on_ boolean, market text default 'QX') returns text language sql as $$
  select test_helpers.call(who, format('admin_set_showroom(%L, %L, %L, %L, %L, %L)', test_helpers.brand(1), market, saw, saw_on, v, on_)) $$;
create function test_helpers.doc(sub text) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform test_helpers.be('anon');
  v := public.showroom_catalog(sub);
  perform test_helpers.back();
  return v;
end $$;
-- The cars and trims a visitor sees, in order; 'nothing' when there is no page.
create function test_helpers.page(sub text) returns text language sql as $$
  select case when d is null then 'nothing' else coalesce((select string_agg(m ->> 'name_en', ',' order by o) from jsonb_array_elements(d -> 'models') with ordinality x(m, o)), 'no cars')
           || ' / ' || coalesce((select string_agg(t ->> 'name_en', ',' order by t ->> 'name_en') from jsonb_array_elements(d -> 'trims') t), '-') end
    from (select test_helpers.doc(sub) as d) q $$;
create function test_helpers.shows(what text, wanted text, sub text default 'alpha-71-qx') returns void language plpgsql as $$
declare got text := test_helpers.page(sub);
begin
  if got is distinct from wanted then raise exception 'CRITICAL: %: % shows [%], want [%]', what, sub, got, wanted; end if;
end $$;
grant execute on all functions in schema test_helpers to anon, authenticated, service_role;

-- ---- 2. who may call ----
do $$
declare c record; p record; st text; n int := 0;
begin
  -- Each with no argument given: whoever may call gets 22023, everybody else 42501.
  for c in select * from (values
      ('admin_showroom(null)', array['superadmin', 'ops', 'sales', 'artist', 'tech', 'advisor', 'marketing', 'read_only']),
      ('admin_showroom_preview(null, null, null)', array['superadmin', 'ops', 'marketing']),
      ('admin_publish_showroom(null, null, null, null, null, null, null)', array['superadmin', 'ops']),
      ('admin_set_showroom(null, null, null, null, null, null)', array['superadmin', 'ops'])) v(stmt, may) loop
    for p in select who, role from test_helpers.personas union all values ('anon', null), ('service_role', null) loop
      st := left(test_helpers.call(p.who, c.stmt), 5);
      if st is distinct from (case when p.role = any (c.may) then '22023' else '42501' end) then
        raise exception 'CRITICAL: % calling %: %', p.who, c.stmt, st; end if;
      n := n + 1;
    end loop;
  end loop;
  raise notice 'PASS: only the owner and operations publish and switch (% calls)', n;
end $$;

-- ---- 1, 3, 4, 5. publishing ----
do $$
declare all_ text := test_helpers.cars(3, 1); print text; st text; v jsonb;
begin
  perform test_helpers.shows('before anything', 'no cars / -');
  v := test_helpers.look(all_);
  print := v ->> 'fingerprint';
  if (select string_agg(m ->> 'name_en', ',' order by o) from jsonb_array_elements(v -> 'showroom' -> 'models') with ordinality x(m, o)) is distinct from 'Car 3,Car 1'
     or v -> 'showroom' -> 'capture_key' is distinct from 'null' or v -> 'showroom' -> 'lead_consent' is distinct from 'null' then
    raise exception 'FAIL: the preview: %', v; end if;
  if v::text like '%666303%' then raise exception 'CRITICAL: an unofficial price is in the preview'; end if;

  foreach st in array array['null', '''''', '''   ''', '''x'''] loop
    perform test_helpers.want('no name', test_helpers.call('ops', format('admin_publish_showroom(%L, ''QX'', %s, %L, %s, ''2026-12-29'', ''Folder 71'')', test_helpers.brand(1), all_, print, st)), '22023%who agreed%');
    perform test_helpers.want('no place', test_helpers.call('ops', format('admin_publish_showroom(%L, ''QX'', %s, %L, ''Somebody'', ''2026-12-29'', %s)', test_helpers.brand(1), all_, print, st)), '22023%is kept%');
  end loop;
  perform test_helpers.want('no day', test_helpers.publish('ops', all_, on_ => null), '22023%which day%');
  perform test_helpers.want('a day to come', test_helpers.publish('ops', all_, on_ => (current_date + 3)::text), '22023%which day%');
  st := test_helpers.state(format('insert into public.showroom_versions (brand_id, market_code, version, content, agreed_by, agreed_on, agreement_kept_at, published_by) values (%L, ''QX'', 9, ''{}'', ''  '', ''2026-12-29'', ''Folder'', %L)', test_helpers.brand(1), test_helpers.brand(1)));
  perform test_helpers.want('the table without a name', st, '23514%agreed%');
  st := test_helpers.state(format('insert into public.showroom_versions (brand_id, market_code, version, content, agreed_by, agreed_on, agreement_kept_at, published_by) values (%L, ''QX'', 9, ''{}'', ''Somebody'', null, ''Folder'', %L)', test_helpers.brand(1), test_helpers.brand(1)));
  perform test_helpers.want('the table without a day', st, '23502%');
  st := test_helpers.state(format('insert into public.showroom_versions (brand_id, market_code, version, content, agreed_by, agreed_on, agreement_kept_at, published_by) values (%L, ''QX'', 9, ''{"prices": []}'', ''Somebody'', ''2026-12-29'', ''Folder'', %L)', test_helpers.brand(1), test_helpers.brand(1)));
  perform test_helpers.want('a price in a copy', st, '23514%content%');

  -- 5: a trim that appears after the preview, on a car nobody would look at again.
  perform test_helpers.want('no fingerprint', test_helpers.publish('ops', all_, print => 'no'), '22023%preview%');
  insert into public.trims (id, brand_id, model_id, slug, name_en, name_ar) values (test_helpers.id(2, 8), test_helpers.brand(1), test_helpers.id(1, 1), 'secret', 'Secret 1', 'Secret');
  perform test_helpers.want('changed since the preview', test_helpers.publish('ops', all_, print => print), 'PT409%changed since%');
  delete from public.trims where id = test_helpers.id(2, 8);
  if exists (select 1 from public.showrooms) or exists (select 1 from public.showroom_versions) then raise exception 'CRITICAL: a refused publish left something'; end if;

  perform test_helpers.want('publish', test_helpers.publish('ops', all_, print => print), '');
  if (select is_on or version <> 1 from public.showrooms) then raise exception 'CRITICAL: a new showroom isn''t off'; end if;
  perform test_helpers.shows('published, not switched on', 'nothing');
  perform test_helpers.want('on', test_helpers.set_('superadmin', 1, false, 1, true), '');
  perform test_helpers.shows('on', 'Car 3,Car 1 / Base 1,Base 3,Top 1');
  perform test_helpers.shows('the brand''s other market', 'no cars / -', 'alpha-71-qy');
  perform test_helpers.shows('another brand', 'no cars / -', 'beta-71-qx');
  v := test_helpers.doc('alpha-71-qx');
  if v -> 'lead_consent' ->> 'version' is distinct from 'qx-v1' or v ->> 'capture_key' not like 'pk_%' or v -> 'market' ->> 'subdomain' <> 'alpha-71-qx'
     or jsonb_array_length(v -> 'assets') <> 2 or jsonb_array_length(v -> 'spec' -> 'tabs') <> 2 then raise exception 'FAIL: the page: %', v; end if;
  if (select array_agg(k order by k) from jsonb_object_keys(v) k)
     <> array['assets', 'brand', 'capture_key', 'lead_consent', 'market', 'models', 'prices', 'spec', 'theme', 'trims', 'vocabulary'] then
    raise exception 'CRITICAL: the page''s keys changed: the consumer refuses an unknown one'; end if;
  if v::text ~ 'Client Person|Contracts folder|agreed|published_by' then raise exception 'CRITICAL: the agreement is on the page'; end if;
  -- 4.
  if exists (select 1 from public.models where publish_state <> 'draft') or exists (select 1 from public.trims where publish_state <> 'draft') then
    raise exception 'CRITICAL: publishing a showroom published a car'; end if;
  raise notice 'PASS: published with the client''s agreement, shown only once it is on, and the cars stay drafts';
end $$;

-- ---- 6. frozen ----
do $$
begin
  update public.models set name_en = 'Edited 1' where id = test_helpers.id(1, 1);
  insert into public.trims (id, brand_id, model_id, slug, name_en, name_ar) values (test_helpers.id(2, 8), test_helpers.brand(1), test_helpers.id(1, 1), 'secret', 'Secret 1', 'Secret');
  perform test_helpers.shows('edited after', 'Car 3,Car 1 / Base 1,Base 3,Top 1');
  perform test_helpers.want('publish again', test_helpers.publish('superadmin', test_helpers.cars(1)), '');
  perform test_helpers.shows('the next version, on at once', 'Edited 1 / Base 1,Secret 1,Top 1');
  perform test_helpers.want('bring back', test_helpers.set_('ops', 2, true, 1, true), '');
  perform test_helpers.shows('the first again', 'Car 3,Car 1 / Base 1,Base 3,Top 1');
  perform test_helpers.want('off', test_helpers.set_('ops', 1, true, 1, false), '');
  perform test_helpers.shows('off', 'nothing');
  perform test_helpers.want('publish while off', test_helpers.publish('ops', test_helpers.cars(1)), '');
  perform test_helpers.shows('published while off', 'nothing');
  perform test_helpers.want('on, the first', test_helpers.set_('ops', 3, false, 1, true), '');
  -- 10: somebody else first, and what isn't there.
  perform test_helpers.want('an old page', test_helpers.set_('ops', 3, false, 3, true), 'PT409%');
  perform test_helpers.want('an old page', test_helpers.set_('ops', 1, false, 1, false), 'PT409%');
  perform test_helpers.want('no such version', test_helpers.set_('ops', 1, true, 7, true), 'PT404%');
  perform test_helpers.want('never published', test_helpers.set_('ops', 1, false, 1, true, 'QY'), 'PT404%');
  if test_helpers.state('update public.showroom_versions set agreed_by = ''Other''') = '' or test_helpers.state('delete from public.showroom_versions') = ''
     or test_helpers.state('truncate public.showroom_versions cascade') = '' then raise exception 'CRITICAL: a version can be changed'; end if;
  raise notice 'PASS: visitors see the published copy until the next, an earlier one comes back, and off is off';
end $$;

-- ---- 7. what is never frozen ----
do $$
declare v jsonb;
begin
  if (test_helpers.doc('alpha-71-qx') -> 'prices') <> jsonb_build_array(jsonb_build_object('trim_id', test_helpers.id(2, 1), 'price_amount', 101.00, 'on_request', false)) then
    raise exception 'CRITICAL: the prices: %', test_helpers.doc('alpha-71-qx') -> 'prices'; end if;
  update public.trim_prices set price_amount = 102 where price_amount = 101;
  v := test_helpers.doc('alpha-71-qx');
  if (v -> 'prices' -> 0 ->> 'price_amount')::numeric <> 102 then raise exception 'FAIL: today''s price isn''t shown'; end if;
  if v::text ~ '666303|777303|news.example' then raise exception 'CRITICAL: an unofficial price, or another market''s, is on the page'; end if;
  delete from public.assets where public_path = 'pub/71/1.png';
  if test_helpers.doc('alpha-71-qx')::text like '%pub/71/1.png%' then raise exception 'CRITICAL: a picture that was taken down still shows'; end if;
  delete from public.trims where id = test_helpers.id(2, 9);
  perform test_helpers.shows('a trim that is gone', 'Car 3,Car 1 / Base 1,Base 3');
  delete from public.car_markets where model_id = test_helpers.id(1, 3) and market_code = 'QX';
  perform test_helpers.shows('not sold here any more', 'Car 1 / Base 1');
  if test_helpers.doc('alpha-71-qx')::text ~ (test_helpers.id(1, 3)::text || '|Tab 3|pub/71/3') then raise exception 'CRITICAL: a car that isn''t sold here is somewhere in the page'; end if;
  update public.models set deleted_at = now() where id = test_helpers.id(1, 1);
  perform test_helpers.shows('deleted', 'no cars / -');
  update public.models set deleted_at = null where id = test_helpers.id(1, 1);
  raise notice 'PASS: a car, trim or picture that may no longer be shown goes at once, and only official prices show';
end $$;

-- ---- 8. another market's car, another brand's ----
do $$
begin
  perform test_helpers.want('a car of the other market', test_helpers.publish('ops', test_helpers.cars(2), print => repeat('0', 32)), 'PT409%sold in this market%');
  perform test_helpers.want('another brand''s car', test_helpers.publish('ops', test_helpers.cars(4), print => repeat('0', 32)), 'PT409%');
  perform test_helpers.want('its preview', test_helpers.call('ops', format('admin_showroom_preview(%L, ''QX'', %s)', test_helpers.brand(1), test_helpers.cars(4))), 'PT409%');
  perform test_helpers.want('no cars', test_helpers.call('ops', format('admin_showroom_preview(%L, ''QX'', ''{}'')', test_helpers.brand(1))), '22023%');
  perform test_helpers.want('twice', test_helpers.call('ops', format('admin_showroom_preview(%L, ''QX'', %s)', test_helpers.brand(1), test_helpers.cars(1, 1))), '22023%');
  perform test_helpers.want('a market it isn''t in', test_helpers.call('ops', format('admin_showroom_preview(%L, ''QZ'', %s)', test_helpers.brand(1), test_helpers.cars(1))), 'PT404%');
  perform test_helpers.want('the other market', test_helpers.publish('ops', test_helpers.cars(2, 3), 'QY'), '');
  perform test_helpers.want('on', test_helpers.set_('ops', 1, false, 1, true, 'QY'), '');
  perform test_helpers.shows('each its own', 'Car 2,Car 3 / Base 2,Base 3', 'alpha-71-qy');
  perform test_helpers.shows('each its own', 'Car 1 / Base 1');
  raise notice 'PASS: each market has its own cars, and its own on and off';
end $$;

-- ---- 9. live, and never published ----
do $$
begin
  update public.brand_markets set live = false where subdomain = 'alpha-71-qx';
  perform test_helpers.shows('the market isn''t live', 'nothing');
  update public.brand_markets set live = true where subdomain = 'alpha-71-qx';
  update public.brands set status = 'draft' where id = test_helpers.brand(1);
  perform test_helpers.shows('the brand isn''t live', 'nothing');
  update public.brands set status = 'live' where id = test_helpers.brand(1);
  -- Beta was never published: its published cars, as before, and no draft trim.
  update public.models set publish_state = 'published' where id = test_helpers.id(1, 4);
  perform test_helpers.shows('as before', 'Car 4 / -', 'beta-71-qx');
  update public.trims set publish_state = 'published' where id = test_helpers.id(2, 4);
  perform test_helpers.shows('as before', 'Car 4 / Base 4', 'beta-71-qx');
  update public.models set publish_state = 'published' where id = test_helpers.id(1, 1);
  update public.trims set publish_state = 'published' where id = test_helpers.id(2, 1);
  perform test_helpers.want('off', test_helpers.set_('ops', 1, true, 1, false), '');
  perform test_helpers.shows('off, whatever the car says', 'nothing');
  raise notice 'PASS: live and on are both needed; a showroom that was never published is read as before';
end $$;

-- ---- 10. the staff's read, the history, a market in use, and the purge ----
do $$
declare v jsonb; n int;
begin
  perform test_helpers.be('ops');
  v := public.admin_showroom(test_helpers.brand(1)) -> 'markets' -> 0;
  perform test_helpers.back();
  if v ->> 'market_code' <> 'QX' or (v ->> 'version')::int <> 1 or (v ->> 'is_on')::boolean or jsonb_array_length(v -> 'versions') <> 3
     or v -> 'versions' -> 2 ->> 'agreed_by' <> 'Client Person 71' or v -> 'versions' -> 2 ->> 'published_by' <> 'Staff ops' then raise exception 'FAIL: the staff''s read: %', v; end if;
  perform test_helpers.be('marketing');
  v := public.admin_showroom(test_helpers.brand(1));
  perform test_helpers.back();
  if v::text ~ 'Client Person|Contracts folder' then raise exception 'CRITICAL: the client''s person is shown to marketing'; end if;
  select count(*) into n from ops.audit_log where entity_type = 'public.showroom_versions' and actor_id is not null and trace_id = 'trace-71-publish';
  if n <> 4 then raise exception 'FAIL: % versions in the history, not 4', n; end if;
  if exists (select 1 from ops.audit_log where entity_type like 'public.showroom%' and (coalesce(before::text, '') || coalesce(after::text, '')) ~ 'Client Person|Contracts folder|Car 1') then
    raise exception 'CRITICAL: the client''s person or the content is in the history'; end if;
  if not exists (select 1 from app_auth.brand_markets_kept(test_helpers.brand(1)) k where k.market_code = 'QY' and 'settings' = any (k.kept_by)) then
    raise exception 'FAIL: a market with a showroom may be removed'; end if;
  -- A brand with nothing but a showroom, deleted long ago: the purge isn't stopped, and the agreement stays.
  insert into public.brands (id, slug, name, status) values ('71000000-0000-0000-0000-00000000000d', 'gone-71', 'Gone 71', 'draft');
  insert into public.showroom_versions (brand_id, market_code, version, content, agreed_by, agreed_on, agreement_kept_at, published_by)
    values ('71000000-0000-0000-0000-00000000000d', 'QX', 1, '{}', 'Client Person 71', '2026-12-29', 'Folder', test_helpers.brand(1));
  insert into public.showrooms (brand_id, market_code, version) values ('71000000-0000-0000-0000-00000000000d', 'QX', 1);
  update public.brands set deleted_at = now() - interval '40 days' where slug = 'gone-71';
  perform app_auth.purge_soft_deleted();
  if exists (select 1 from public.brands where slug = 'gone-71') or not exists (select 1 from public.showroom_versions where brand_id = '71000000-0000-0000-0000-00000000000d') then
    raise exception 'FAIL: the purge'; end if;
  raise notice 'PASS: the history has who and when without the client''s name, and the purge still works';
end $$;

-- ---- 11. closed, the write limit, and another apply ----
do $$
declare st text; most constant int := app_auth.staff_write_limit() + 1;
begin
  delete from app_auth.staff_write_hits;
  perform test_helpers.be('ops');
  for i in 1 .. most loop
    st := test_helpers.state(format('select public.admin_set_showroom(%L, ''QX'', 1, false, 1, false)', test_helpers.brand(1)));
  end loop;
  perform test_helpers.back();
  if st not like 'PT429%' then raise exception 'FAIL: the write limit: %', st; end if;
end $$;
create function test_helpers.fingerprint() returns text language sql stable as $$
  select md5(string_agg(x, E'\n' order by x)) from (
    select p.oid::regprocedure::text || md5(p.prosrc) || p.prosecdef || p.provolatile::text || coalesce(p.proacl::text, '')
           || coalesce(array_to_string(p.proconfig, ','), '') || pg_get_userbyid(p.proowner) as x
      from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace)
    union all
    select c.oid::regclass || coalesce(c.relacl::text, '') || c.relrowsecurity from pg_class c
     where c.relnamespace in ('public'::regnamespace, 'app_auth'::regnamespace) and c.relkind in ('r', 'v')
    union all
    select tgrelid::regclass || tgname from pg_trigger where not tgisinternal
    union all
    select conrelid::regclass || conname from pg_constraint
    union all
    select 'showrooms ' || md5(string_agg(s::text, ',' order by s.id)) from public.showrooms s) q $$;
create table test_helpers.fp as select test_helpers.fingerprint() as f;

\ir ../migrations/20261231310000_showroom_publish.sql
\ir ../migrations/20261231470000_showroom_sale_status.sql

do $$
declare r text;
begin
  if (select f from test_helpers.fp) is distinct from test_helpers.fingerprint() then raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if has_table_privilege(r, 'public.showrooms', 'SELECT, INSERT, UPDATE, DELETE') or has_table_privilege(r, 'public.showroom_versions', 'SELECT, INSERT, UPDATE, DELETE') then
      raise exception 'CRITICAL: % holds a privilege on the showroom tables', r; end if;
  end loop;
  raise notice 'PASS: the tables are closed, and another apply changes nothing';
end $$;

rollback;
