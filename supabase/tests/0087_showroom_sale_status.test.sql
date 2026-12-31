-- 0087_showroom_sale_status.test.sql
-- MANDATORY isolation test for migration 20261231470000_showroom_sale_status.sql: the showroom page is told which
-- cars are coming soon (ADR 0018). Proves:
--   1. a visitor gets each car's own sale_status, only of the brand and market of the address, and nothing else more;
--   2. never frozen: a published showroom says today's, without publishing again, also where the saved copy claims
--      another; the saved version and the preview's fingerprint don't change with it, and the preview says it too;
--   3. no browser or server role can run the function; another apply changes nothing;
--   4. the undo gives the function back exactly, and twice is as once.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated;
create function test_helpers.id(kind int, n int) returns uuid language sql immutable as $$ select ('87000000-0000-0000-000' || kind || '-00000000000' || n)::uuid $$;

insert into auth.users (id) values (test_helpers.id(5, 1));
insert into public.profiles (id, platform_role, active, display_name) values (test_helpers.id(5, 1), 'ops', true, 'Staff 87');
insert into public.brands (id, slug, name, status) values
  (test_helpers.id(0, 1), 'alpha-87', 'Alpha 87', 'live'), (test_helpers.id(0, 2), 'beta-87', 'Beta 87', 'live');
insert into public.brand_markets (brand_id, market_code, currency, locale, live, subdomain) values
  (test_helpers.id(0, 1), 'QX', 'QXD', 'en', true, 'alpha-87-qx'), (test_helpers.id(0, 1), 'QY', 'QYD', 'en', true, 'alpha-87-qy'),
  (test_helpers.id(0, 2), 'QX', 'QXD', 'en', true, 'beta-87-qx');
-- 1 on sale and 2 coming soon, in QX. 3 coming soon, in QY only. 4 is beta's, coming soon.
insert into public.models (id, brand_id, slug, name_en, name_ar, order_index, publish_state, sale_status)
  select test_helpers.id(1, n), test_helpers.id(0, case n when 4 then 2 else 1 end), 'car-' || n, 'Car ' || n, 'Car ' || n, n, 'published',
         case n when 1 then 'on_sale' else 'coming_soon' end from generate_series(1, 4) n;
insert into public.car_markets (brand_id, model_id, market_code)
  select m.brand_id, m.id, case m.slug when 'car-3' then 'QY' else 'QX' end from public.models m where m.slug like 'car-_' and m.id::text like '87000000%';
insert into public.trims (id, brand_id, model_id, slug, name_en, name_ar, publish_state)
  select test_helpers.id(2, n), m.brand_id, m.id, 'base', 'Base ' || n, 'Base', 'published'
    from generate_series(1, 4) n join public.models m on m.id = test_helpers.id(1, n);

-- What a visitor gets: each car and its status, in order.
create function test_helpers.says(sub text) returns text language plpgsql as $$
declare v jsonb;
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
  v := public.showroom_catalog(sub);
  reset role;
  return (select string_agg((m ->> 'slug') || '=' || coalesce(m ->> 'sale_status', 'nothing'), ',' order by o)
            from jsonb_array_elements(v -> 'models') with ordinality x(m, o));
end $$;
create function test_helpers.want(what text, got text, wanted text) returns void language plpgsql as $$
begin
  if got is distinct from wanted then raise exception 'CRITICAL: %: got [%], want [%]', what, got, wanted; end if;
end $$;
create function test_helpers.set_status(n int, s text) returns void language plpgsql as $$
begin
  delete from app_auth.staff_write_hits;
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated","aal":"aal2"}', test_helpers.id(5, 1)), true);
  set local role authenticated;
  perform public.admin_set_model_sale_status(test_helpers.id(1, n), s);
  reset role;
end $$;
create function test_helpers.look() returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated","aal":"aal2"}', test_helpers.id(5, 1)), true);
  set local role authenticated;
  v := public.admin_showroom_preview(test_helpers.id(0, 1), 'QX', array[test_helpers.id(1, 2), test_helpers.id(1, 1)]);
  reset role;
  return v;
end $$;

-- ---- 1. each car's own, of this brand and market only ----
do $$
begin
  perform test_helpers.want('the published cars', test_helpers.says('alpha-87-qx'), 'car-1=on_sale,car-2=coming_soon');
  perform test_helpers.want('the other market', test_helpers.says('alpha-87-qy'), 'car-3=coming_soon');
  perform test_helpers.want('the other brand', test_helpers.says('beta-87-qx'), 'car-4=coming_soon');
  perform test_helpers.set_status(1, 'coming_soon');
  perform test_helpers.want('changed by staff', test_helpers.says('alpha-87-qx'), 'car-1=coming_soon,car-2=coming_soon');
  perform test_helpers.set_status(1, 'on_sale');
  raise notice 'PASS: a visitor gets each car''s own status, of this brand and market only';
end $$;

-- ---- 2. never frozen ----
do $$
declare
  v_look jsonb := test_helpers.look();
  v_kept text;
begin
  perform test_helpers.want('the preview says it', (select string_agg(m ->> 'sale_status', ',' order by o) from jsonb_array_elements(v_look -> 'showroom' -> 'models') with ordinality x(m, o)), 'coming_soon,on_sale');
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated","aal":"aal2"}', test_helpers.id(5, 1)), true);
  set local role authenticated;
  perform public.admin_publish_showroom(test_helpers.id(0, 1), 'QX', array[test_helpers.id(1, 2), test_helpers.id(1, 1)],
    v_look ->> 'fingerprint', 'Client Person 87', '2026-12-29', 'Contracts folder, file 87', 'trace-87');
  perform public.admin_set_showroom(test_helpers.id(0, 1), 'QX', 1, false, 1, true);
  reset role;
  select content::text into v_kept from public.showroom_versions where brand_id = test_helpers.id(0, 1);
  if v_kept like '%sale_status%' then raise exception 'FAIL: the saved copy froze the status'; end if;
  perform test_helpers.want('published', test_helpers.says('alpha-87-qx'), 'car-2=coming_soon,car-1=on_sale');
  perform test_helpers.set_status(2, 'on_sale');
  perform test_helpers.want('on sale today, without publishing again', test_helpers.says('alpha-87-qx'), 'car-2=on_sale,car-1=on_sale');
  if test_helpers.look() ->> 'fingerprint' is distinct from v_look ->> 'fingerprint' then
    raise exception 'FAIL: a status changed the preview''s fingerprint'; end if;
  if (select content::text from public.showroom_versions where brand_id = test_helpers.id(0, 1)) <> v_kept then raise exception 'CRITICAL: a saved version changed'; end if;
  -- A copy that claims one: the car's own wins.
  if app_auth.showroom_answer(test_helpers.id(0, 1), 'QX', jsonb_set(v_kept::jsonb, '{models,0,sale_status}', '"coming_soon"')) -> 'models' -> 0 ->> 'sale_status' <> 'on_sale' then
    raise exception 'CRITICAL: a saved copy''s status wins over the car''s'; end if;
  raise notice 'PASS: a published showroom says today''s, and nothing saved changes';
end $$;

-- ---- 3. rights, and another apply ----
create view test_helpers.now_is as
  select p.oid::regprocedure::text as k, md5(p.prosrc) || p.prosecdef || p.provolatile::text || coalesce(p.proacl::text, '')
         || coalesce(array_to_string(p.proconfig, ','), '') || pg_get_userbyid(p.proowner) as v
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace);
create table test_helpers.was as select * from test_helpers.now_is;

\ir ../migrations/20261231470000_showroom_sale_status.sql

do $$
declare r text;
begin
  if exists (select * from test_helpers.was except select * from test_helpers.now_is) then raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if has_function_privilege(r, 'app_auth.showroom_answer(uuid, text, jsonb)', 'EXECUTE') then
      raise exception 'CRITICAL: % can run showroom_answer', r; end if;
  end loop;
  raise notice 'PASS: nobody but the read runs it, and another apply changes nothing';
end $$;

-- ---- 4. the undo, twice: the function as 20261231310000 wrote it, and nothing else ----
\ir ../../docs/runbooks/showroom-sale-status-undo.sql
\ir ../../docs/runbooks/showroom-sale-status-undo.sql

do $$
begin
  if (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'app_auth.showroom_answer(uuid, text, jsonb)'::regprocedure) <> '59628f7b06b61912eb3374150fdb60c9' then
    raise exception 'FAIL: the undo didn''t give the function back'; end if;
  if (select count(*) from (select * from test_helpers.was except select * from test_helpers.now_is) x) <> 1 then
    raise exception 'FAIL: the undo changed more than the one function'; end if;
  perform test_helpers.want('after the undo', test_helpers.says('alpha-87-qx'), 'car-2=nothing,car-1=nothing');
  raise notice 'PASS: the undo gives the function back exactly';
end $$;

rollback;
