-- 0055_brochures_read.test.sql
-- Migration 20261231160000_brochures_read.sql (the Brochures page's read, which the Cars pages use too).
-- Runs with either default privileges, like 0049.
-- Proves:
--   1. it refuses with 42501: aal1, no aal, a switched-off profile, no profile, a brand user, a non-user
--      token, no sub, empty claims, anon and the service role; each of the ten roles is allowed or refused
--      as the owner's table says; and every role that reads the catalogue may call it;
--   2. the state of each car in each market: published, in progress, taken down, a date to come, nothing;
--      a car held as two brands, one whose brochure is under the
--      brand's other id or in a market the configurator doesn't have it in, two cars on one brochure, an id from the registry and one from a showcase
--      file; a brochure that matches no car; deleted cars left out;
--   3. what is missing, and the counts;
--   4. none of a brochure's words, figures, sources or people come back;
--   5. nothing is written; owner, SECURITY DEFINER, STABLE, search_path, EXECUTE; the tables stay closed;
--      another apply changes nothing.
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
  ('00000000-0000-0000-0000-0000000054a0'), ('00000000-0000-0000-0000-0000000054a1'), ('00000000-0000-0000-0000-0000000054c0'), ('00000000-0000-0000-0000-0000000054b0'), ('00000000-0000-0000-0000-0000000054b1'), ('00000000-0000-0000-0000-0000000054b2'), ('00000000-0000-0000-0000-0000000054b3'), ('00000000-0000-0000-0000-0000000054b4'), ('00000000-0000-0000-0000-0000000054b5'), ('00000000-0000-0000-0000-0000000054b6'), ('00000000-0000-0000-0000-0000000054b7'), ('00000000-0000-0000-0000-0000000054b8'), ('00000000-0000-0000-0000-0000000054b9');
insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-0000000054f1', 'brand-54', 'Brand 54', 'draft');
insert into public.models (id, brand_id, slug, name_en, name_ar) values
  ('00000000-0000-0000-0000-0000000054f2', '00000000-0000-0000-0000-0000000054f1', 'model-54', 'Model 54', 'Model 54');
insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000054a1', '00000000-0000-0000-0000-0000000054f1', 'brand_admin', null, true, 'Brand Person 54'),
  ('00000000-0000-0000-0000-0000000054c0', null, null, 'superadmin', false, 'Off Person 54'),
  ('00000000-0000-0000-0000-0000000054b0', null, null, 'superadmin', true, 'Staff superadmin 54'),
  ('00000000-0000-0000-0000-0000000054b1', null, null, 'ops', true, 'Staff ops 54'),
  ('00000000-0000-0000-0000-0000000054b2', null, null, 'sales', true, 'Staff sales 54'),
  ('00000000-0000-0000-0000-0000000054b3', null, null, 'finance', true, 'Staff finance 54'),
  ('00000000-0000-0000-0000-0000000054b4', null, null, 'artist', true, 'Staff artist 54'),
  ('00000000-0000-0000-0000-0000000054b5', null, null, 'tech', true, 'Staff tech 54'),
  ('00000000-0000-0000-0000-0000000054b6', null, null, 'advisor', true, 'Staff advisor 54'),
  ('00000000-0000-0000-0000-0000000054b7', null, null, 'marketing', true, 'Staff marketing 54'),
  ('00000000-0000-0000-0000-0000000054b8', null, null, 'hr', true, 'Staff hr 54'),
  ('00000000-0000-0000-0000-0000000054b9', null, null, 'read_only', true, 'Staff read_only 54');

create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into test_helpers.personas values
  ('no profile', '{"sub":"00000000-0000-0000-0000-0000000054a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin', '{"sub":"00000000-0000-0000-0000-0000000054c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin', '{"sub":"00000000-0000-0000-0000-0000000054b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal', '{"sub":"00000000-0000-0000-0000-0000000054b0","role":"authenticated"}', null),
  ('superadmin, anon role', '{"sub":"00000000-0000-0000-0000-0000000054b0","role":"anon","aal":"aal2"}', null),
  ('aal2, no sub', '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims', '{}', null),
  ('brand user', '{"sub":"00000000-0000-0000-0000-0000000054a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin', '{"sub":"00000000-0000-0000-0000-0000000054b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops', '{"sub":"00000000-0000-0000-0000-0000000054b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales', '{"sub":"00000000-0000-0000-0000-0000000054b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance', '{"sub":"00000000-0000-0000-0000-0000000054b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist', '{"sub":"00000000-0000-0000-0000-0000000054b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech', '{"sub":"00000000-0000-0000-0000-0000000054b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor', '{"sub":"00000000-0000-0000-0000-0000000054b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing', '{"sub":"00000000-0000-0000-0000-0000000054b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr', '{"sub":"00000000-0000-0000-0000-0000000054b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only', '{"sub":"00000000-0000-0000-0000-0000000054b9","role":"authenticated","aal":"aal2"}', 'read_only');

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

-- ===== brochure fixtures =====
-- Every word, figure, source and person below has SECRET in it, so part 4 can look for them.
insert into public.brands (id, slug, name, status, deleted_at) values
  ('54000000-0000-0000-0000-00000000000a', 'alpha-54', 'Alpha 54', 'live', null),
  ('54000000-0000-0000-0000-00000000000b', 'gone-54', 'Gone 54', 'draft', now());
insert into public.brand_markets (brand_id, market_code, currency, locale, live, subdomain) values
  ('54000000-0000-0000-0000-00000000000a', 'QX', 'QXD', 'en-QX', false, null), ('54000000-0000-0000-0000-00000000000a', 'QY', 'QYD', 'en-QY', false, null);
insert into public.models (id, brand_id, slug, name_en, name_ar, deleted_at)
select ('54000000-0000-0000-0001-0000000000' || n)::uuid, '54000000-0000-0000-0000-00000000000a', 'car-' || n, 'Car ' || n, 'Car ' || n, case when n = '12' then now() end
  from unnest(array['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15']) n;

-- alpha-54 sells in QX; the same cars are held again as alpha-54-qy for QY.
insert into public.configurator_cars (brand_id, model_id, brand_key, model_key, market_code, is_main, brand_name, model_name)
select '54000000-0000-0000-0000-00000000000a', ('54000000-0000-0000-0001-0000000000' || v.n)::uuid, v.brand, v.model, v.market, v.main, 'Alpha 54', v.model
  from (values
    ('01', 'alpha-54', 'live-54', 'QX', true),          ('01', 'alpha-54-qy', 'live-54-qy', 'QY', false),
    ('02', 'alpha-54', 'half-54', 'QX', true),
    ('03', 'alpha-54', 'down-54', 'QX', true),
    ('04', 'alpha-54', 'later-54', 'QX', true),
    ('05', 'alpha-54', 'none-54', 'QX', true),          ('05', 'alpha-54-qy', 'none-54-qy', 'QY', false),
    ('06', 'alpha-54', 'pair-54-a', 'QX', true),
    ('07', 'alpha-54', 'pair-54-b', 'QX', true),
    ('08', 'alpha-54', 'file-54', 'QX', true),
    ('09', 'alpha-54', 'ready-54', 'QX', true),
    ('11', 'alpha-54', 'nomarket-54', null, true),
    -- brochures saved under alpha-54 for QY, where alpha-54-qy has nothing:
    ('13', 'alpha-54', 'abroad-54', 'QX', true),        -- the configurator has no QY side
    ('14', 'alpha-54', 'both-54', 'QX', true),          ('14', 'alpha-54-qy', 'both-54', 'QY', false),
    ('15', 'alpha-54-qy', 'only-54', 'QY', true),       -- in the configurator for QY alone
    ('12', 'alpha-54', 'deleted-54', 'QX', true)) v(n, brand, model, market, main);
-- car 10 is in no configurator.

insert into brochures.model_ids (admin_model_id, brand_id, brochure_model_id, brochure_brand_id, catalog_model_id, trim_of) values
  ('pair-54-a', 'alpha-54', 'pair-54', 'alpha-54-page', 'pair-54', '{"model":"pair-54","trim":"a"}'),
  ('pair-54-b', 'alpha-54', 'pair-54', 'alpha-54-page', 'pair-54', '{"model":"pair-54","trim":"b"}');
insert into brochures.brand_kits (brand_id, market, design, kit) values
  ('alpha-54', 'QX', 'plain-v1', '{"name":"SECRET kit"}'), ('alpha-54-qy', 'QY', 'default-v1', '{"name":"SECRET kit"}'), ('alpha-54', 'QY', 'other-v1', '{"name":"SECRET kit"}');

insert into brochures.published (brand_id, market, model_id, design, payload, at, by, taken_down_at, taken_down_by) values
  ('alpha-54', 'QX', 'live-54', 'plain-v1', '{"design":"plain-v1","brand":{"id":"alpha-54-page"},"model":{"name":"SECRET"}}', '2026-12-10', 'SECRET person', null, null),
  -- QY's brochure of the same car, under the main brand
  ('alpha-54', 'QY', 'live-54', 'other-v1', '{"design":"other-v1","brand":{"id":"alpha-54-qy"}}', '2026-12-12', 'SECRET person', null, null),
  ('alpha-54', 'QX', 'down-54', 'plain-v1', '{"design":"plain-v1","brand":{"id":"alpha-54-page"}}', '2026-12-10', 'SECRET person', '2026-12-11', 'SECRET person'),
  ('alpha-54', 'QX', 'later-54', 'plain-v1', '{"design":"plain-v1","brand":{"id":"alpha-54-page"}}', now() + interval '3 days', 'SECRET person', null, null),
  ('alpha-54', 'QX', 'pair-54', 'plain-v1', '{"design":"plain-v1","brand":{"id":"alpha-54-page"}}', '2026-12-13', 'SECRET person', null, null),
  ('alpha-54', 'QX', 'file-54-long', 'plain-v1', '{"design":"plain-v1","brand":{"id":"alpha-54-page"}}', '2026-12-14', 'SECRET person', null, null),
  ('nocar-54', 'QX', 'stray-54', 'plain-v1', '{"design":"plain-v1","brand":{"id":"nocar-54-page"}}', '2026-12-15', 'SECRET person', null, null),
  ('alpha-54', 'QX', 'deleted-54', 'plain-v1', '{"design":"plain-v1","brand":{"id":"alpha-54-page"}}', '2026-12-16', 'SECRET person', null, null);

insert into brochures.model_copy (brand_id, model_id, market, copy, display, updated_at) values
  ('alpha-54', 'live-54', 'QX', '{"name":"SECRET","title":["SECRET"],"meta":{"title":"SECRET"},"sections":[{"id":"hero","lede":"SECRET"}]}', '{}', '2026-12-20'),
  ('alpha-54', 'half-54', 'QX', '{"name":"SECRET","title":["SECRET"],"meta":{"title":"SECRET"},"sections":[{"id":"hero","lede":"SECRET"},{"id":"gallery","on":true,"headline":""},{"id":"specs","headline":"SECRET"},{"id":"close","headline":{}},{"id":"turn","on":false}]}', '{}', '2026-12-20'),
  -- saved before a market was chosen: the car isn't sold in AE, so it counts for its own market
  ('alpha-54', 'ready-54', 'AE', '{"name":"SECRET","title":["SECRET"],"meta":{"title":"SECRET"},"sections":[{"id":"hero","lede":"SECRET"},{"id":"close","headline":{"book":"SECRET"}}]}', '{}', '2026-12-20'),
  ('alpha-54', 'file-54', 'QX', '{"name":"SECRET"}', '{"showcase":{"id":"file-54-long"}}', '2026-12-01'),
  ('alpha-54', 'none-54', 'QX', '{}', '{}', '2026-12-20'),
  ('alpha-54', 'abroad-54', 'QY', '{"name":"SECRET"}', '{}', '2026-12-20'),
  ('alpha-54', 'both-54', 'QY', '{"name":"SECRET"}', '{}', '2026-12-20'),
  ('alpha-54', 'only-54', 'QY', '{"name":"SECRET"}', '{}', '2026-12-20'),
  ('alpha-54', 'nomarket-54', 'QX', '{"name":"SECRET"}', '{}', '2026-12-20'),
  ('nocar-54', 'draft-54', 'QX', '{"name":"SECRET"}', '{}', '2026-12-20'),
  ('nocar-54', 'empty-54', 'QX', '{}', '{}', '2026-12-20');
insert into brochures.model_specs (brand_id, model_id, figures, pending, updated_at) values
  ('alpha-54', 'half-54', replace('{"top":{"range":{F},"power":{F}},"base":{"range":{F}}}', '{F}', '{"value":"SECRET","confirmedBy":"SECRET person","confirmedAt":"2026-12-20"}')::jsonb, '{"top":{"boot":{"value":"SECRET"}}}', '2026-12-20'),
  ('alpha-54', 'ready-54', '{"top":{"range":{"value":"SECRET","confirmedBy":"SECRET person","confirmedAt":"2026-12-20"}}}', '{}', '2026-12-20');
insert into brochures.model_assets (brand_id, model_id, photos, updated_at) values
  ('alpha-54', 'half-54', '{"galleryA":{"name":"SECRET"},"galleryB":{"name":""}}', '2026-12-20'),
  ('alpha-54', 'ready-54', '{"galleryLead":{"name":"SECRET"}}', '2026-12-20');

create function test_helpers.rows(who text, p uuid default null) returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform test_helpers.be(who);
  select coalesce(jsonb_agg(x), '[]') into j from public.admin_brochures(p) x;
  perform test_helpers.back();
  return j;
end $$;
create function test_helpers.rows_now() returns text language plpgsql as $$
declare t text; h text; everything text := '';
begin
  foreach t in array array['public.brands', 'public.models', 'public.configurator_cars', 'brochures.published', 'brochures.model_ids', 'brochures.model_copy',
    'brochures.model_specs', 'brochures.model_assets', 'brochures.brand_kits', 'brochures.publish_history', 'ops.audit_log'] loop
    execute format('select md5(string_agg(x::text, chr(10) order by x::text)) from %s x', t) into h;
    everything := everything || t || '=' || coalesce(h, 'empty') || chr(10);
  end loop;
  return everything;
end $$;
create table test_helpers.before_ as select test_helpers.rows_now() as v;

-- ---- 1. who may call ----
do $$
declare p record; st text; want boolean; n int := 0;
  allowed text[] := array['superadmin', 'ops', 'sales', 'artist', 'tech', 'advisor', 'marketing', 'read_only'];
begin
  for p in select who, role from test_helpers.personas union all values ('anon', null), ('service_role', null) loop
    want := coalesce(p.role = any (allowed), false);
    if p.role is not null and want is distinct from exists (select 1 from app_auth.role_area_access x
                            where x.role::text = p.role and x.area = 'brochures' and x.access in ('r', 'rw')) then
      raise exception 'FAIL: the owner''s table for % is not the one this test types', p.role;
    end if;
    perform test_helpers.be(p.who);
    st := test_helpers.state('select * from public.admin_brochures()');
    perform test_helpers.back();
    if want and st <> '' then raise exception 'FAIL: refused % (state %)', p.who, st; end if;
    if not want and st <> '42501' then raise exception 'CRITICAL: let % read (state %)', p.who, coalesce(nullif(st, ''), 'ok'); end if;
    n := n + 1;
  end loop;
  if n <> 20 then raise exception 'FAIL: % callers tried, not 20', n; end if;
  if exists (select 1 from app_auth.role_area_access c where c.area = 'catalogue' and c.access in ('r', 'rw')
              and not exists (select 1 from app_auth.role_area_access b where b.role = c.role and b.area = 'brochures' and b.access in ('r', 'rw'))) then
    raise exception 'FAIL: a role reads the catalogue and not the brochures, so the Cars pages can''t use this read for it'; end if;
  raise notice 'PASS: % callers allowed or refused as the owner''s table says', n;
end $$;

-- ---- 2. where each brochure stands ----
do $$
declare got text; want text; j jsonb := test_helpers.rows('superadmin');
begin
  select string_agg(concat_ws(' ', coalesce(right(x ->> 'model_id', 2), '--'), coalesce(x ->> 'market_code', '--'), x ->> 'brand_key', x ->> 'model_key', x ->> 'state',
           coalesce((x ->> 'published_at')::timestamptz::date::text, '-'), x ->> 'changed_since', coalesce(x ->> 'page_brand', '-') || '/' || coalesce(x ->> 'page_model', '-'),
           coalesce(x ->> 'design', '-')), E'\n' order by n)
    into got from jsonb_array_elements(j) with ordinality a(x, n)
   where x ->> 'model_id' like '54000000-0000-0000-0001-%' or x ->> 'brand_key' in ('nocar-54', 'alpha-54');
  want := concat_ws(E'\n',
    '01 QX alpha-54 live-54 published 2026-12-10 true alpha-54-page/live-54 plain-v1',
    '01 QY alpha-54 live-54 published 2026-12-12 false alpha-54-qy/live-54 other-v1',
    '02 QX alpha-54 half-54 in_progress - false -/half-54 plain-v1',
    '03 QX alpha-54 down-54 taken_down 2026-12-10 false alpha-54-page/down-54 plain-v1',
    '04 QX alpha-54 later-54 in_progress - false alpha-54-page/later-54 plain-v1',
    '05 QX alpha-54 none-54 none - false -/none-54 plain-v1',
    '05 QY alpha-54-qy none-54-qy none - false -/none-54-qy -',
    '06 QX alpha-54 pair-54 published 2026-12-13 false alpha-54-page/pair-54 plain-v1',
    '07 QX alpha-54 pair-54 published 2026-12-13 false alpha-54-page/pair-54 plain-v1',
    '08 QX alpha-54 file-54 published 2026-12-14 false alpha-54-page/file-54-long plain-v1',
    '09 QX alpha-54 ready-54 in_progress - false -/ready-54 plain-v1',
    '10 -- none - false -/- -',
    '11 QX alpha-54 nomarket-54 in_progress - false -/nomarket-54 plain-v1',
    '13 QX alpha-54 abroad-54 none - false -/abroad-54 plain-v1',
    '13 QY alpha-54 abroad-54 in_progress - false -/abroad-54 other-v1',
    '14 QX alpha-54 both-54 none - false -/both-54 plain-v1',
    '14 QY alpha-54 both-54 in_progress - false -/both-54 other-v1',
    '15 QY alpha-54 only-54 in_progress - false -/only-54 other-v1',
    '-- QX alpha-54 deleted-54 published 2026-12-16 false alpha-54-page/deleted-54 plain-v1',
    '-- QX nocar-54 draft-54 in_progress - false -/draft-54 -',
    '-- QX nocar-54 stray-54 published 2026-12-15 false nocar-54-page/stray-54 plain-v1');
  if got is distinct from want then raise exception E'FAIL: where the brochures stand:\n%\n--- not\n%', got, want; end if;

  j := test_helpers.rows('read_only', '54000000-0000-0000-0001-000000000001');
  if jsonb_array_length(j) <> 2 or j is distinct from (select jsonb_agg(x order by n) from jsonb_array_elements(test_helpers.rows('read_only')) with ordinality a(x, n)
       where x ->> 'model_id' = '54000000-0000-0000-0001-000000000001') then raise exception 'FAIL: one car isn''t its rows of the whole: %', j; end if;
  if test_helpers.rows('ops', gen_random_uuid()) <> '[]' or test_helpers.rows('ops', '54000000-0000-0000-0001-000000000012') <> '[]' then
    raise exception 'FAIL: an absent or deleted car gives rows'; end if;
  if (select count(*) from jsonb_array_elements(test_helpers.rows('ops')) x where x ->> 'model_id' is not null)
     <> (select count(*) from (select distinct x ->> 'model_id', x ->> 'market_code' from jsonb_array_elements(test_helpers.rows('ops')) x where x ->> 'model_id' is not null) y) then
    raise exception 'FAIL: a car has two rows for one market'; end if;
  raise notice 'PASS: each car in each market, and the brochures that match no car';
end $$;

-- ---- 3. what is missing ----
do $$
declare r record; got jsonb;
begin
  for r in select * from (values
      ('02', '["text", "photos", "figures"]', 2, 1, 3, 1),
      ('05', '["text", "photos", "figures", "design"]', 0, 0, 0, 0),
      ('08', '["text", "figures"]', 0, 0, 0, 0),
      ('09', '[]', 0, 1, 1, 0)) v(n, missing, bare, photos, confirmed, waiting) loop
    select x into got from jsonb_array_elements(test_helpers.rows('ops', ('54000000-0000-0000-0001-0000000000' || r.n)::uuid)) x order by x ->> 'market_code' desc limit 1;
    if got -> 'missing' <> r.missing::jsonb or (got ->> 'sections_without_headline')::int <> r.bare or (got ->> 'photo_count')::int <> r.photos
       or (got ->> 'figures_confirmed')::int <> r.confirmed or (got ->> 'figures_waiting')::int <> r.waiting then
      raise exception 'FAIL: what car % is missing: %', r.n, got; end if;
  end loop;
  raise notice 'PASS: what is missing, and the counts';
end $$;

-- ---- 4. nothing of the content ----
do $$
begin
  if test_helpers.rows('superadmin')::text like '%SECRET%' then raise exception 'CRITICAL: a brochure''s content, or a person, comes back'; end if;
  raise notice 'PASS: no words, figures, sources or people';
end $$;

-- ---- 5. nothing written; the function as the migration says; the tables stay closed ----
do $$
declare p record;
begin
  if (select v from test_helpers.before_) is distinct from test_helpers.rows_now() then raise exception 'CRITICAL: a read changed a row'; end if;
  select * into p from pg_proc where oid = 'public.admin_brochures(uuid)'::regprocedure;
  if not p.prosecdef or p.provolatile <> 's' or pg_get_userbyid(p.proowner) <> 'postgres' or array_to_string(p.proconfig, ',') <> 'search_path=""'
     or has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('service_role', p.oid, 'EXECUTE')
     or not has_function_privilege('authenticated', p.oid, 'EXECUTE') then raise exception 'CRITICAL: the function is not as the migration says'; end if;
  if exists (select 1 from app_auth.adopted_exposure()) or exists (select 1 from app_auth.browser_table_dml()) then
    raise exception 'CRITICAL: a table is open to a browser role'; end if;
  raise notice 'PASS: no row changed; owner, EXECUTE and search_path as the migration says';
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
insert into test_helpers.fp select 'brochures', test_helpers.fingerprint();

\ir ../migrations/20261231160000_brochures_read.sql
-- A later version replaces what this file makes, so it follows, as it does on the live project.
\ir ../migrations/20261231200000_car_markets.sql

do $$
begin
  if (select v from test_helpers.fp where k = 'brochures') is distinct from test_helpers.fingerprint() then
    raise exception 'FAIL: another apply changed functions, grants or policies';
  end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
