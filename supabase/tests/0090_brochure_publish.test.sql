-- 0090_brochure_publish.test.sql
-- Migration 20261231500000_brochure_publish.sql (a brochure published, put back and taken down from the new admin).
-- Proves:
--   1. each answers or refuses (42501) the ten roles, aal1, a switched-off profile, no profile, a brand user, anon and the
--      service role; the configurator server's two are its alone; nobody reaches the requests' table;
--   2. nothing is published by asking: only by the server handing over the page, once, in time, with its history line;
--   3. the client's agreement is needed for a brand's first publish in a market, and only the owner and operations read it;
--   4. an older version goes back as it was; a version of another brochure can't;
--   5. back to the earlier page, and offline, also for a brochure never published here; both cancel a publish under way;
--      a page that is live again is never left marked offline, also when the current admin publishes it;
--   6. somebody else's change first is PT409; the history has who and when and never who agreed; bad arguments come after
--      the access check; another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;

create table test_helpers.personas (who text primary key, uid uuid, role text, aal text, active boolean);
insert into test_helpers.personas
select r, ('00000000-0000-0000-0000-00000000900' || (n - 1))::uuid, r, 'aal2', true
  from unnest(array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only']) with ordinality x(r, n);
insert into test_helpers.personas values
  ('owner, one step', '00000000-0000-0000-0000-000000009000', null, 'aal1', true),
  ('owner, switched off', '00000000-0000-0000-0000-000000009010', 'superadmin', 'aal2', false),
  ('no profile', '00000000-0000-0000-0000-000000009011', null, 'aal2', true),
  ('brand user', '00000000-0000-0000-0000-000000009012', null, 'aal2', true);
insert into auth.users (id) select distinct uid from test_helpers.personas;
insert into public.brands (id, slug, name, status) values ('00000000-0000-0000-0000-0000000090f1', 'brand-90', 'Brand 90', 'draft');
insert into public.profiles (id, platform_role, active, display_name)
select uid, role::public.platform_role, active, 'Staff ' || who from test_helpers.personas where role is not null;
insert into public.profiles (id, brand_id, brand_role, active) values
  ('00000000-0000-0000-0000-000000009012', '00000000-0000-0000-0000-0000000090f1', 'brand_admin', true);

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
-- The brochure most of this is about: b90 car-90 in AE.
create function test_helpers.one(p_who text default 'ops', p_model text default 'car-90') returns jsonb language sql volatile as $$
  select test_helpers.call(p_who, format('public.admin_brochure(''b90'', ''AE'', %L)', p_model)) $$;
create function test_helpers.seen(p_model text default 'car-90') returns timestamptz language sql volatile as $$ select updated_at from brochures.published where brand_id = 'b90' and market = 'AE' and model_id = p_model $$;
create function test_helpers.publish(p_who text default 'ops', p_agreed text default '''Client Person 90'', ''2026-12-30'', ''the folder 90''', p_model text default 'car-90', p_print text default repeat('a', 32)) returns jsonb language sql volatile as $$
  select test_helpers.call(p_who, format('public.admin_request_brochure_publish(''b90'', ''AE'', %L, ''publish'', %L, null, %s, %L)', p_model, p_print, p_agreed, test_helpers.seen(p_model))) $$;
create function test_helpers.put_back(p_version bigint, p_model text default 'car-90') returns jsonb language sql volatile as $$
  select test_helpers.call('superadmin', format('public.admin_request_brochure_publish(''b90'', ''AE'', %L, ''put_back'', null, %s, null, null, null, %L)', p_model, p_version, test_helpers.seen(p_model))) $$;
create function test_helpers.down(p_offline boolean, p_model text default 'car-90', p_brand text default null, p_who text default 'ops') returns jsonb language sql volatile as $$
  select test_helpers.call(p_who, format('public.admin_take_down_brochure(''b90'', ''AE'', %L, %L, %L, %L)', p_model, p_offline, p_brand, test_helpers.seen(p_model))) $$;
create function test_helpers.take(p_ask jsonb) returns jsonb language sql volatile as $$ select test_helpers.call('service_role', format('brochures.take_publish(%L)', p_ask ->> 'request_id')) $$;
create function test_helpers.page(p_words text, p_model text default 'car-90', p_market text default 'AE') returns jsonb language sql immutable as $$
  select jsonb_build_object('design', 'plain-90', 'brand', jsonb_build_object('id', 'b90-uae', 'market', p_market), 'model', jsonb_build_object('model', jsonb_build_object('id', p_model, 'name', p_words))) $$;
create function test_helpers.finish(p_ask jsonb, p_page jsonb, p_code text default null) returns jsonb language sql volatile as $$
  select test_helpers.call('service_role', format('brochures.finish_publish(%L, ''plain-90'', %L, %L)', p_ask ->> 'request_id', p_page, p_code)) $$;
create function test_helpers.words(p_model text default 'car-90') returns text language sql volatile as $$ select payload #>> '{model,model,name}' from brochures.published where brand_id = 'b90' and market = 'AE' and model_id = p_model $$;

-- ---- 1. who may call ----
do $$
declare p record; v jsonb; c text; reads boolean; writes boolean; n int := 0;
begin
  for p in select who, case when active and aal = 'aal2' then role end as role from test_helpers.personas
           union all values ('anon', null), ('service_role', null) loop
    writes := coalesce(p.role = any (array['superadmin', 'ops']), false);
    reads := writes or coalesce(p.role = any (array['sales', 'artist', 'tech', 'advisor', 'marketing', 'read_only']), false);
    v := test_helpers.one(p.who);
    if (v #>> '{page,state}') is distinct from (case when reads then 'none' end) or (not reads and test_helpers.is_not(v, '42501')) then raise exception 'CRITICAL: % reads one: %', p.who, v; end if;
    if reads and (v ->> 'can_publish')::boolean <> writes then raise exception 'FAIL: % is told the wrong thing about publishing', p.who; end if;
    v := test_helpers.call(p.who, '(select to_jsonb(count(*)) from public.admin_brochures_offline())');
    if v is distinct from (case when reads then '0' else '"42501"' end)::jsonb then raise exception 'CRITICAL: % and the offline ones: %', p.who, v; end if;
    -- A version that isn't there, and nothing to take back: refused for the reason, or for who it is.
    v := test_helpers.call(p.who, 'public.admin_request_brochure_publish(''b90'', ''AE'', ''car-90'', ''put_back'', null, 1, null, null, null, null)');
    if test_helpers.is_not(v, case when writes then 'PT404' else '42501' end) then raise exception 'CRITICAL: % and asking: %', p.who, v; end if;
    v := test_helpers.call(p.who, 'public.admin_take_down_brochure(''b90'', ''AE'', ''car-90'', false, null, null)');
    if test_helpers.is_not(v, case when writes then 'PT409' else '42501' end) then raise exception 'CRITICAL: % and taking down: %', p.who, v; end if;
    n := n + 4;
    foreach c in array array['brochures.take_publish(gen_random_uuid())', 'brochures.finish_publish(gen_random_uuid(), ''x'', null)'] loop
      v := test_helpers.call(p.who, c);
      if (v is not distinct from '"42501"') = (p.who = 'service_role') then raise exception 'CRITICAL: % runs %: %', p.who, c, v; end if;
    end loop;
    if test_helpers.is_not(test_helpers.call(p.who, 'to_jsonb(count(*)) from brochures.publish_requests'), '42501') then raise exception 'CRITICAL: % reads the requests', p.who; end if;
  end loop;
  if exists (select 1 from ops.audit_log where action like 'brochure.%') or exists (select 1 from brochures.publish_requests) then raise exception 'FAIL: a refused call left something'; end if;
  raise notice 'PASS: % calls allowed or refused: only the owner and operations publish, not marketing', n;
end $$;

-- ---- 2 and 3. published by the server, as it was seen, after the client agreed ----
do $$
declare a jsonb; b jsonb; v jsonb;
begin
  if test_helpers.is_not(test_helpers.publish(p_agreed => 'null, null, null'), '22023') then raise exception 'CRITICAL: published without the client''s agreement'; end if;
  a := test_helpers.publish();
  if a ->> 'request_id' is null then raise exception 'FAIL: asking: %', a; end if;
  if exists (select 1 from brochures.published where brand_id = 'b90') then raise exception 'CRITICAL: asking published it'; end if;
  if test_helpers.is_not(test_helpers.publish(), 'PT409') then raise exception 'FAIL: two at once'; end if;
  v := test_helpers.one('sales');
  if v #>> '{under_way,action}' <> 'publish' or v #>> '{under_way,by}' <> 'Staff ops' or v ->> 'needs_agreement' <> 'true' then raise exception 'FAIL: under way: %', v; end if;
  -- Not before it is taken.
  if test_helpers.finish(a, test_helpers.page('first')) ->> 'state' <> 'asked' or test_helpers.words() is not null then raise exception 'CRITICAL: published without taking it'; end if;
  v := test_helpers.take(a);
  if v - 'snapshot' <> jsonb_build_object('action', 'publish', 'brand_id', 'b90', 'market', 'AE', 'model_id', 'car-90', 'fingerprint', repeat('a', 32), 'by', 'Staff ops') then raise exception 'FAIL: taken: %', v; end if;
  if test_helpers.take(a) <> 'null' then raise exception 'CRITICAL: taken twice'; end if;
  foreach b in array array[test_helpers.page('first', 'car-91'), test_helpers.page('first', p_market => 'EG')] loop
    if test_helpers.is_not(test_helpers.finish(a, b), '22023') then raise exception 'CRITICAL: another brochure''s page was published'; end if;
  end loop;
  v := test_helpers.finish(a, test_helpers.page('first'));
  if v ->> 'state' <> 'done' or test_helpers.words() <> 'first' then raise exception 'FAIL: published: %', v; end if;
  if (select count(*) from brochures.publish_history where brand_id = 'b90' and snapshot ->> 'market' = 'AE' and snapshot ->> 'design' = 'plain-90' and snapshot -> 'payload' = test_helpers.page('first') and by = 'Staff ops') <> 1 then
    raise exception 'FAIL: the history line'; end if;
  -- Handing it over again says what happened, and does nothing.
  if test_helpers.finish(a, test_helpers.page('again')) ->> 'state' <> 'done' or test_helpers.words() <> 'first' then raise exception 'CRITICAL: published twice'; end if;

  -- The second needs no new agreement; refused by the server: nothing changes.
  b := test_helpers.publish(p_agreed => 'null, null, null');
  perform test_helpers.take(b);
  v := test_helpers.finish(b, null, 'changed');
  if v ->> 'state' <> 'failed' or v ->> 'code' <> 'changed' or test_helpers.words() <> 'first' or (select count(*) from brochures.publish_history where brand_id = 'b90') <> 1 then raise exception 'FAIL: refused: %', v; end if;
  -- Too old to be taken, or to be finished.
  b := test_helpers.publish(p_agreed => 'null, null, null');
  update brochures.publish_requests set asked_at = now() - interval '6 minutes' where id = (b ->> 'request_id')::uuid;
  if test_helpers.take(b) <> 'null' or test_helpers.one() -> 'under_way' <> 'null' then raise exception 'CRITICAL: an old request lives'; end if;
  b := test_helpers.publish(p_agreed => 'null, null, null');
  perform test_helpers.take(b);
  update brochures.publish_requests set asked_at = now() - interval '6 minutes' where id = (b ->> 'request_id')::uuid;
  v := test_helpers.finish(b, test_helpers.page('late'));
  if v ->> 'code' <> 'too_late' or test_helpers.words() <> 'first' then raise exception 'CRITICAL: published late: %', v; end if;
  -- Another market of the brand agrees for itself.
  if test_helpers.call('ops', 'public.admin_brochure(''b90'', ''EG'', ''car-90'')') ->> 'needs_agreement' <> 'true' then raise exception 'CRITICAL: one market''s agreement is another''s'; end if;
  v := test_helpers.one('ops') -> 'agreement';
  if v <> '{"agreed_by":"Client Person 90","agreed_on":"2026-12-30","kept_at":"the folder 90"}' then raise exception 'FAIL: the agreement: %', v; end if;
  if test_helpers.one('marketing') -> 'agreement' <> 'null' then raise exception 'CRITICAL: marketing reads who agreed'; end if;
  raise notice 'PASS: published once, whole, as it was seen, and only after the client agreed';
end $$;

-- ---- 4. an older version ----
do $$
declare a jsonb; v jsonb; first_one bigint; other bigint;
begin
  select id into first_one from brochures.publish_history where brand_id = 'b90';
  a := test_helpers.publish(p_agreed => 'null, null, null');
  perform test_helpers.take(a); perform test_helpers.finish(a, test_helpers.page('second'));
  insert into brochures.publish_history (brand_id, model_id, by, snapshot) values ('b90', 'car-90', 'x', '{"market":"EG"}') returning id into other;
  if test_helpers.is_not(test_helpers.put_back(other), 'PT404') then raise exception 'CRITICAL: another market''s version was put back'; end if;
  a := test_helpers.put_back(first_one);
  v := test_helpers.take(a);
  if v ->> 'action' <> 'put_back' or v #> '{snapshot,payload}' <> test_helpers.page('first') then raise exception 'FAIL: the kept page: %', v; end if;
  perform test_helpers.finish(a, v #> '{snapshot,payload}');
  if test_helpers.words() <> 'first' then raise exception 'FAIL: not put back'; end if;
  v := test_helpers.one('sales') -> 'history';
  if (select string_agg(h ->> 'action' || ':' || (h ->> 'current') || ':' || (h ->> 'by'), ' ' order by n) from jsonb_array_elements(v) with ordinality x(h, n))
     <> 'put_back:true:Staff superadmin publish:false:Staff ops publish:false:Staff ops' or v #>> '{0,from_at}' is distinct from v #>> '{2,at}' then raise exception 'FAIL: the history: %', v; end if;
  raise notice 'PASS: an older version is published again, as it was';
end $$;

-- ---- 5. taken down ----
do $$
declare a jsonb; v jsonb; seen timestamptz := test_helpers.seen() - interval '1 second';   -- one transaction has one now()
begin
  a := test_helpers.publish(p_agreed => 'null, null, null');
  perform test_helpers.take(a);
  v := test_helpers.down(true);
  if v ->> 'state' <> 'offline' or test_helpers.one() #>> '{page,state}' <> 'offline' then raise exception 'FAIL: offline: %', v; end if;
  v := test_helpers.finish(a, test_helpers.page('third'));
  if v ->> 'code' <> 'superseded' or not exists (select 1 from brochures.published where brand_id = 'b90' and offline and taken_down_at is not null and taken_down_by = 'Staff ops') then raise exception 'CRITICAL: a publish under way brought it back: %', v; end if;
  if (select string_agg(page_brand || '/' || page_model, ' ') from (select (test_helpers.call('sales', '(select jsonb_agg(x) from public.admin_brochures_offline() x)') -> 0) ->> 'page_brand' as page_brand, 'car-90' as page_model) x) <> 'b90-uae/car-90' then raise exception 'FAIL: the list of offline ones'; end if;
  -- The page somebody looked at before that.
  if test_helpers.is_not(test_helpers.call('ops', format('public.admin_take_down_brochure(''b90'', ''AE'', ''car-90'', false, null, %L)', seen)), 'PT409')
     or test_helpers.is_not(test_helpers.call('ops', format('public.admin_request_brochure_publish(''b90'', ''AE'', ''car-90'', ''publish'', repeat(''a'', 32), null, null, null, null, %L)', seen)), 'PT409') then raise exception 'FAIL: an old look wasn''t refused'; end if;
  v := test_helpers.down(false);
  if v ->> 'state' <> 'earlier_page' or exists (select 1 from brochures.published where brand_id = 'b90' and offline) then raise exception 'FAIL: the earlier page: %', v; end if;
  if test_helpers.down(false) ->> 'state' <> 'earlier_page' or (select count(*) from brochures.publish_requests where brand_id = 'b90' and action = 'earlier_page') <> 1 then raise exception 'FAIL: twice'; end if;
  if (select count(*) from jsonb_array_elements(test_helpers.one() -> 'history') h where (h ->> 'current')::boolean) <> 0 then raise exception 'FAIL: a page that is down has a current version'; end if;
  -- The current admin publishes an offline one, without knowing the column.
  perform test_helpers.down(true);
  perform test_helpers.call('service_role', 'null from (select 1) x');
  set local role service_role;
  insert into brochures.published (brand_id, market, model_id, design, payload, at, by, taken_down_at, taken_down_by) values ('b90', 'AE', 'car-90', 'plain-90', test_helpers.page('there'), now(), 'x', null, null)
    on conflict (brand_id, market, model_id) do update set payload = excluded.payload, at = excluded.at, taken_down_at = null, taken_down_by = null;
  reset role;
  if exists (select 1 from brochures.published where brand_id = 'b90' and offline) then raise exception 'CRITICAL: live, and still marked offline'; end if;
  update brochures.published set taken_down_at = clock_timestamp() where brand_id = 'b90';
  if test_helpers.one() #>> '{page,state}' <> 'earlier_page' then raise exception 'FAIL: the current admin''s take down is offline'; end if;

  -- Never published here: only the brochure site's own file.
  if test_helpers.is_not(test_helpers.down(true, 'car-92'), '22023') then raise exception 'FAIL: no brand for the address'; end if;
  v := test_helpers.down(true, 'car-92', 'b90-uae');
  if v ->> 'state' <> 'offline' or test_helpers.one('ops', 'car-92') -> 'page' -> 'published_at' <> 'null' or not exists (select 1 from brochures.published where model_id = 'car-92' and payload #>> '{brand,id}' = 'b90-uae') then raise exception 'FAIL: a file taken offline: %', v; end if;
  -- Taken down once more while somebody publishes: nothing changes, and that publish is stopped.
  a := test_helpers.publish(p_agreed => 'null, null, null', p_model => 'car-92');
  perform test_helpers.take(a);
  if test_helpers.down(true, 'car-92', 'b90-uae') ->> 'state' <> 'offline' or test_helpers.finish(a, test_helpers.page('late', 'car-92')) ->> 'code' <> 'superseded' then raise exception 'CRITICAL: already offline, and a publish went on'; end if;
  -- The row held nothing but "offline", so the brochure is again one that was never published, with its draft.
  v := test_helpers.down(false, 'car-92');
  if v ->> 'state' <> 'earlier_page' or v -> 'updated_at' <> 'null' or exists (select 1 from brochures.published where model_id = 'car-92')
     or test_helpers.one('ops', 'car-92') #>> '{page,state}' <> 'none' or jsonb_array_length(test_helpers.one('ops', 'car-92') -> 'history') <> 2 then raise exception 'FAIL: the file again: %', v; end if;
  a := test_helpers.publish(p_agreed => 'null, null, null', p_model => 'car-92');
  perform test_helpers.take(a); perform test_helpers.finish(a, test_helpers.page('fresh', 'car-92'));
  if test_helpers.one('ops', 'car-92') #>> '{page,state}' <> 'published' then raise exception 'FAIL: published after being offline'; end if;
  raise notice 'PASS: two ways down, at once, and nothing under way brings a page back';
end $$;

-- ---- 6. the change log, and bad arguments ----
do $$
declare c text; w text;
begin
  if (select string_agg(distinct action, ' ' order by action) from ops.audit_log where action like 'brochure.%') <> 'brochure.earlier_page brochure.offline brochure.published brochure.put_back'
     or exists (select 1 from ops.audit_log where action like 'brochure.%' and (actor_id is null or area <> 'brochures')) then raise exception 'FAIL: the history'; end if;
  if exists (select 1 from ops.audit_log l where l.action like 'brochure.%' and l::text ~ 'Client Person|folder 90|first|second') then raise exception 'CRITICAL: the history has who agreed, or the page''s words'; end if;
  foreach c in array array[
    'admin_request_brochure_publish(null, ''AE'', ''m'', ''publish'', repeat(''a'', 32), null, null, null, null, null)', 'admin_request_brochure_publish(''b90'', ''ae'', ''m'', ''publish'', repeat(''a'', 32), null, null, null, null, null)',
    'admin_request_brochure_publish(''b90'', ''AE'', ''M'', ''publish'', repeat(''a'', 32), null, null, null, null, null)', 'admin_request_brochure_publish(''b90'', ''AE'', ''m'', ''offline'', null, null, null, null, null, null)',
    'admin_request_brochure_publish(''b90'', ''AE'', ''m'', null, repeat(''a'', 32), null, null, null, null, null)', 'admin_request_brochure_publish(''b90'', ''AE'', ''m'', ''publish'', null, null, null, null, null, null)',
    'admin_request_brochure_publish(''b90'', ''AE'', ''m'', ''publish'', ''A'', null, null, null, null, null)', 'admin_request_brochure_publish(''b90'', ''AE'', ''m'', ''publish'', repeat(''a'', 32), 1, null, null, null, null)',
    'admin_request_brochure_publish(''b90'', ''AE'', ''m'', ''put_back'', null, null, null, null, null, null)', 'admin_request_brochure_publish(''b90'', ''AE'', ''m'', ''publish'', repeat(''a'', 32), null, ''Somebody'', null, ''a folder'', null)',
    'admin_request_brochure_publish(''b90'', ''AE'', ''m'', ''publish'', repeat(''a'', 32), null, ''Somebody'', ''2999-01-01'', ''a folder'', null)', 'admin_request_brochure_publish(''b90'', ''AE'', ''m'', ''publish'', repeat(''a'', 32), null, ''  '', ''2026-12-30'', ''a folder'', null)',
    'admin_take_down_brochure(''b90'', ''AE'', ''m'', null, null, null)', 'admin_take_down_brochure(''b90'', null, ''m'', true, ''x'', null)', 'admin_take_down_brochure(''b90'', ''AE'', ''m'', true, ''X/'', null)', 'admin_brochure(''b90'', null, ''m'')'] loop
    w := 'public.' || c;
    if test_helpers.is_not(test_helpers.call('superadmin', w), '22023') then raise exception 'FAIL: % isn''t refused as a bad argument: %', w, test_helpers.call('superadmin', w); end if;
    if test_helpers.is_not(test_helpers.call('hr', w), '42501') then raise exception 'CRITICAL: a refused caller''s arguments were looked at first: %', w; end if;
  end loop;
  raise notice 'PASS: the history says who and what, and bad arguments are refused after the access check';
end $$;

-- ---- another apply ----
create view test_helpers.now_is as
  select p.oid::regprocedure::text as k, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') || p.proowner as v
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace, 'brochures'::regnamespace) and p.prokind = 'f'
  union all
  select 'rows', (select count(*) from ops.audit_log) || ' ' || (select md5(string_agg(r::text, ' ' order by r.id)) from brochures.publish_requests r) || ' ' || (select md5(string_agg(s::text, ' ' order by s.brand_id, s.model_id)) from brochures.published s)
  union all
  select c.relname, coalesce(c.relacl::text, '') || c.relrowsecurity from pg_class c where c.oid in ('brochures.publish_requests'::regclass, 'brochures.published'::regclass);
create table test_helpers.was as select * from test_helpers.now_is;

\ir ../migrations/20261231500000_brochure_publish.sql

do $$
begin
  if exists (select * from test_helpers.was except select * from test_helpers.now_is) or exists (select * from test_helpers.now_is except select * from test_helpers.was) then
    raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
