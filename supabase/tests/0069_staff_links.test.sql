-- 0069_staff_links.test.sql
-- Migration 20261231290000_staff_links.sql (the links we hand out).
-- Proves:
--   1. each of the four functions answers or refuses (42501) the ten roles, one-step sign-in, a switched-off
--      profile, no profile, a brand user, anon and the service role as the header says;
--   2. a link for some roles goes to those and the owner, also when the person may change links; a hidden one only
--      to who may change them. To anybody else it isn't there: the ten roles against an owner-only link in every
--      function, by its real id, its real time and its address;
--   3. adding, changing and putting in order; one address once; nobody saves over somebody else (PT409);
--   4. an address is https with a website's name, and nothing else; the other arguments (22023), after access;
--   5. a check is kept only for a link the person sees, at the address that was asked, and a new address
--      forgets it;
--   6. the audit log says who changed what, and never an address or a word of it;
--   7. the tables are closed, and another apply changes nothing.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;
create table test_helpers.personas (who text primary key, uid uuid, role text, aal text, active boolean);
insert into test_helpers.personas
select r, ('00000000-0000-0000-0000-0000000069b' || (n - 1))::uuid, r, 'aal2', true
  from unnest(array['superadmin', 'ops', 'sales', 'finance', 'artist', 'tech', 'advisor', 'marketing', 'hr', 'read_only']) with ordinality x(r, n);
insert into test_helpers.personas values
  ('owner, one step', '00000000-0000-0000-0000-0000000069b0', null, 'aal1', true),
  ('owner, switched off', '00000000-0000-0000-0000-0000000069c0', 'superadmin', 'aal2', false),
  ('no profile', '00000000-0000-0000-0000-0000000069c1', null, 'aal2', true),
  ('brand user', '00000000-0000-0000-0000-0000000069c2', null, 'aal2', true);
insert into auth.users (id) select distinct uid from test_helpers.personas;
insert into public.brands (id, slug, name, status) values ('00000000-0000-0000-0000-0000000069f1', 'brand-69', 'Brand 69', 'draft');
insert into public.profiles (id, platform_role, active, display_name)
select uid, role::public.platform_role, active, 'Staff ' || who from test_helpers.personas where role is not null;
insert into public.profiles (id, brand_id, brand_role, active) values
  ('00000000-0000-0000-0000-0000000069c2', '00000000-0000-0000-0000-0000000069f1', 'brand_admin', true);
delete from public.staff_links;

create function test_helpers.call(p_who text, p_call text) returns jsonb language plpgsql as $$
declare v jsonb; p record; api boolean := p_who in ('anon', 'service_role');
begin
  delete from app_auth.staff_write_hits;   -- a fresh minute, so a refusal is never that limit's
  select * into p from test_helpers.personas where who = p_who;
  perform set_config('request.jwt.claims', case when api then json_build_object('role', p_who)
    else json_build_object('sub', p.uid, 'role', 'authenticated', 'aal', p.aal) end::text, true);
  execute format('set local role %I', case when api then p_who else 'authenticated' end);
  begin
    execute 'select public.' || p_call into v;
  exception when others then
    v := to_jsonb(sqlstate);
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v;
end $$;
create function test_helpers.is_not(got jsonb, code text) returns boolean language sql immutable as $$ select got is distinct from to_jsonb(code) $$;
-- A save with everything good, but for what is given.
create function test_helpers.save(p_name text, p_url text, p_id uuid default null, p_after text default null, p_seen timestamptz default null,
  p_group text default 'send', p_roles text[] default null, p_access text default 'open', p_languages text[] default '{en}', p_counted text default null) returns text
language sql stable as $$
  select format('admin_save_staff_link(%L, %L, %L, ''Purpose 69'', ''Any client'', %L, %L, %L, false, %L, %L, %L, %L, ''trace-69-save'')',
                p_id, p_group, p_name, p_languages, p_url, p_access, p_roles, p_counted, p_after, p_seen) $$;
create function test_helpers.seen(p_name text) returns timestamptz language sql volatile as $$ select updated_at from public.staff_links where name = p_name $$;
create function test_helpers.id(p_name text) returns uuid language sql volatile as $$ select id from public.staff_links where name = p_name $$;
create function test_helpers.names(p_who text) returns text language sql volatile as $$
  select coalesce(string_agg(x ->> 'name', ',' order by n), '') from jsonb_array_elements(test_helpers.call(p_who, 'admin_staff_links()') -> 'links') with ordinality y(x, n) $$;

-- ---- 1. who may call ----
do $$
declare c record; p record; v jsonb; want boolean; n int := 0;
begin
  for c in select * from (values
    ('r', 'admin_staff_links()'), ('r', 'admin_staff_links_checked(''[{"id":"00000000-0000-0000-0000-000000006901","url":"https://a.example","ok":true}]'')'),
    ('w', test_helpers.save('Role 69', 'https://role.example')), ('w', 'admin_hide_staff_link(gen_random_uuid(), true, now())')) x(act, call) loop
    for p in select who, case when active and aal = 'aal2' then role end as role from test_helpers.personas
             union all values ('anon', null), ('service_role', null) loop
      want := p.role is not null and (c.act = 'r' or p.role in ('superadmin', 'ops', 'marketing'));
      v := test_helpers.call(p.who, c.call);
      if want and v = '"42501"' then raise exception 'FAIL: % refused %', c.call, p.who; end if;
      if not want and test_helpers.is_not(v, '42501') then raise exception 'CRITICAL: % let % in (%)', c.call, p.who, v; end if;
      n := n + 1;
    end loop;
  end loop;
  if (select count(*) from public.staff_links) <> 1 then raise exception 'FAIL: one address was added more than once'; end if;
  raise notice 'PASS: % callers allowed or refused as the header says', n;
end $$;
delete from public.staff_links;

-- ---- 2, 3. adding, order, changing, who sees what ----
do $$
declare v jsonb; w text; t timestamptz;
begin
  v := test_helpers.call('marketing', test_helpers.save(' One ', 'https://one.example/a?b=1'));
  if v ->> 'id' is null then raise exception 'FAIL: the first: %', v; end if;
  perform test_helpers.call('ops', test_helpers.save('Two', 'https://two.example'));
  perform test_helpers.call('ops', test_helpers.save('Three', 'https://three.example', p_after => test_helpers.id('One')::text));
  perform test_helpers.call('ops', test_helpers.save('Zero', 'https://zero.example', p_after => 'first'));
  if test_helpers.names('sales') <> 'Zero,One,Three,Two' then raise exception 'FAIL: the order: %', test_helpers.names('sales'); end if;
  -- Moved, then changed without moving, then to another group.
  perform test_helpers.call('ops', test_helpers.save('Two', 'https://two.example', test_helpers.id('Two'), 'first', test_helpers.seen('Two')));
  v := test_helpers.call('ops', test_helpers.save('Two', 'https://two.example/new', test_helpers.id('Two'), null, test_helpers.seen('Two'), p_counted => 'pitch intro'));
  if test_helpers.names('sales') <> 'Two,Zero,One,Three' then raise exception 'FAIL: the order after a move: %', test_helpers.names('sales'); end if;
  perform test_helpers.call('ops', test_helpers.save('Zero', 'https://zero.example', test_helpers.id('Zero'), null, test_helpers.seen('Zero'), 'demos'));
  if test_helpers.names('sales') <> 'Zero,Two,One,Three' then raise exception 'FAIL: the groups: %', test_helpers.names('sales'); end if;

  -- Somebody else's change is not lost, and one address is there once.
  t := test_helpers.seen('One');
  perform test_helpers.call('ops', test_helpers.save('One more', 'https://one.example/a?b=1', test_helpers.id('One'), null, t));
  if test_helpers.is_not(test_helpers.call('marketing', test_helpers.save('Mine', 'https://one.example/a?b=1', test_helpers.id('One more'), null, t)), 'PT409')
     or test_helpers.is_not(test_helpers.call('marketing', format('admin_hide_staff_link(%L, true, %L)', test_helpers.id('One more'), t)), 'PT409') then raise exception 'CRITICAL: saved over somebody else'; end if;
  if test_helpers.is_not(test_helpers.call('ops', test_helpers.save('Twice', 'https://three.example')), 'PT409') then raise exception 'FAIL: one address twice'; end if;
  if test_helpers.is_not(test_helpers.call('ops', test_helpers.save('Lost', 'https://lost.example', gen_random_uuid(), null, now())), 'PT404')
     or test_helpers.is_not(test_helpers.call('ops', test_helpers.save('After', 'https://after.example', p_after => test_helpers.id('Zero')::text)), 'PT404') then raise exception 'FAIL: a missing link isn''t PT404'; end if;

  -- For some roles only, and hidden.
  perform test_helpers.call('superadmin', test_helpers.save('Secret 69', 'https://secret.example', p_roles => '{tech,sales}'));
  perform test_helpers.call('ops', format('admin_hide_staff_link(%L, true, %L)', test_helpers.id('Three'), test_helpers.seen('Three')));
  foreach w in array array['superadmin', 'ops', 'marketing', 'sales', 'tech', 'finance', 'artist', 'advisor', 'hr', 'read_only'] loop
    v := test_helpers.call(w, 'admin_staff_links()');
    if (v ->> 'can_change')::boolean <> (w in ('superadmin', 'ops', 'marketing')) then raise exception 'CRITICAL: can_change for %', w; end if;
    if (v::text ~ 'secret') <> (w in ('superadmin', 'sales', 'tech')) then raise exception 'CRITICAL: a link for some roles, and %', w; end if;
    if (v::text ~ 'three[.]') <> (w in ('superadmin', 'ops', 'marketing')) then raise exception 'CRITICAL: a hidden link, and %', w; end if;
    if w in ('sales', 'tech') and v::text ~ '"roles": \[' then raise exception 'CRITICAL: % is told a link''s roles', w; end if;
  end loop;
  raise notice 'PASS: added, ordered and changed by who may; each person sees only their own; nobody saves over somebody else';
end $$;

-- ---- 2b. an owner-only link, and the ten roles ----
do $$
declare v jsonb; gone jsonb; w text; i uuid; t timestamptz; was text; pair text[]; writer boolean; c jsonb;
begin
  v := test_helpers.call('superadmin', test_helpers.save('Owner 69', 'https://owner.example', p_roles => '{superadmin}'));
  if v ->> 'id' is null then raise exception 'FAIL: the owner can''t keep a link: %', v; end if;
  i := test_helpers.id('Owner 69'); t := test_helpers.seen('Owner 69');
  select l::text into was from public.staff_links l where l.id = i;
  foreach w in array array['ops', 'marketing', 'sales', 'finance', 'artist', 'tech', 'advisor', 'hr', 'read_only'] loop
    writer := w in ('ops', 'marketing');
    if test_helpers.call(w, 'admin_staff_links()')::text ~ 'owner[.]|Owner 69' or test_helpers.call(w, 'admin_staff_links()')::text ~ i::text then raise exception 'CRITICAL: % reads the owner''s link', w; end if;
    -- The same answer as for an id that isn't there, whether the time is right or not: changed, widened, hidden, put after.
    foreach pair slice 1 in array array[
      [test_helpers.save('Mine', 'https://owner.example', i, null, t), test_helpers.save('Mine', 'https://owner.example', gen_random_uuid(), null, t)],
      [test_helpers.save('Mine', 'https://mine.example', i, null, now()), test_helpers.save('Mine', 'https://mine.example', gen_random_uuid(), null, now())],
      [test_helpers.save('Mine', 'https://mine.example', i, null, t, p_roles => array[w]), test_helpers.save('Mine', 'https://mine.example', gen_random_uuid(), null, t, p_roles => array[w])],
      [test_helpers.save('Mine', 'https://mine.example', p_after => i::text), test_helpers.save('Mine', 'https://mine.example', p_after => gen_random_uuid()::text)],
      [format('admin_hide_staff_link(%L, true, %L)', i, t), format('admin_hide_staff_link(%L, true, %L)', gen_random_uuid(), t)],
      [format('admin_hide_staff_link(%L, true, now())', i), format('admin_hide_staff_link(%L, true, now())', gen_random_uuid())]] loop
      v := test_helpers.call(w, pair[1]); gone := test_helpers.call(w, pair[2]);
      if v is distinct from gone or test_helpers.is_not(v, case when writer then 'PT404' else '42501' end) then raise exception 'CRITICAL: % is told of the owner''s link: % and % for %', w, v, gone, pair[1]; end if;
    end loop;
    v := test_helpers.call(w, format('admin_staff_links_checked(%L)', jsonb_build_array(jsonb_build_object('id', i, 'url', 'https://owner.example', 'ok', false))));
    if v <> '{"kept":0}' then raise exception 'CRITICAL: % kept a check of the owner''s link', w; end if;
    -- Its address is answered like any new one, and the person's own link is theirs.
    v := test_helpers.call(w, test_helpers.save('Same ' || w, 'https://owner.example'));
    if writer and v ->> 'id' is null then raise exception 'CRITICAL: % is told that the address is in the list: %', w, v; end if;
    if writer then
      if test_helpers.is_not(test_helpers.call(w, test_helpers.save('Again', 'https://owner.example')), 'PT409') then raise exception 'FAIL: % added one address twice', w; end if;
      -- Two links that everybody sees may have come to share an address: its other words can still be changed.
      v := test_helpers.call('superadmin', test_helpers.save('Same ' || w, 'https://owner.example', test_helpers.id('Same ' || w), 'first', test_helpers.seen('Same ' || w)));
      if v ->> 'id' is null then raise exception 'FAIL: a link that shares an address can''t be changed: %', v; end if;
      delete from public.staff_links where name = 'Same ' || w;
      -- One they then couldn't see is refused, new or theirs; one with their own role is not.
      if test_helpers.is_not(test_helpers.call(w, test_helpers.save('Lost', 'https://lost.example', p_roles => '{superadmin}')), '22023')
         or test_helpers.is_not(test_helpers.call(w, test_helpers.save('One more', 'https://one.example/a?b=1', test_helpers.id('One more'), null, test_helpers.seen('One more'), p_roles => '{sales}')), '22023') then raise exception 'CRITICAL: % saved a link that they can''t see', w; end if;
      v := test_helpers.call(w, test_helpers.save('Ours ' || w, 'https://ours.example', p_roles => array[w, 'sales']));
      if v ->> 'id' is null or test_helpers.names(case w when 'ops' then 'marketing' else 'ops' end) ~ 'Ours' or test_helpers.names(w) !~ 'Ours' or test_helpers.names('superadmin') !~ 'Ours' then raise exception 'FAIL: % and a link for their role: %', w, v; end if;
      delete from public.staff_links where name = 'Ours ' || w;
    end if;
    if (select l::text from public.staff_links l where l.id = i) is distinct from was or exists (select 1 from public.staff_link_checks where link_id = i) then raise exception 'CRITICAL: % changed the owner''s link', w; end if;
  end loop;
  -- The owner does all of it.
  if test_helpers.names('superadmin') !~ 'Owner 69' then raise exception 'FAIL: the owner doesn''t see it'; end if;
  if test_helpers.is_not(test_helpers.call('superadmin', test_helpers.save('Twice', 'https://owner.example')), 'PT409') then raise exception 'FAIL: the owner added one address twice'; end if;
  c := test_helpers.call('superadmin', format('admin_staff_links_checked(%L)', jsonb_build_array(jsonb_build_object('id', i, 'url', 'https://owner.example', 'ok', true))));
  perform test_helpers.call('superadmin', format('admin_hide_staff_link(%L, true, %L)', i, t));
  -- Hidden and for the owner: still nobody else's.
  if c <> '{"kept":1}' or not (select hidden from public.staff_links where id = i) or test_helpers.names('ops') ~ 'Owner 69' then raise exception 'FAIL: the owner''s check or hiding'; end if;
  delete from public.staff_links where id = i;
  raise notice 'PASS: an owner-only link isn''t there for the other nine roles, in every function';
end $$;

-- ---- 4. arguments ----
do $$
declare s text; u text;
begin
  foreach u in array array['http://a.example', 'javascript:alert(1)', 'https://', 'https://localhost/x', 'https://127.0.0.1/', 'https://[::1]/', 'https://10.0.0.1', 'https://user:pass@a.example', 'https://a.example:8443/',
                           'https://a.example/a b', ' https://a.example', 'https://a.example' || repeat('x', 500), 'https://-a.example', 'ftp://a.example', 'https://a.example\@b.example', ''] loop
    if test_helpers.is_not(test_helpers.call('ops', test_helpers.save('Bad', u)), '22023') then raise exception 'CRITICAL: the address % was taken', u; end if;
  end loop;
  foreach s in array array[test_helpers.save(' ', 'https://a.example'), test_helpers.save(repeat('x', 81), 'https://a.example'), test_helpers.save('A', 'https://a.example', p_group => 'other'), test_helpers.save('A', 'https://a.example', p_access => 'x'),
    test_helpers.save('A', 'https://a.example', p_roles => '{}'), test_helpers.save('A', 'https://a.example', p_roles => '{ops,boss}'), test_helpers.save('A', 'https://a.example', p_roles => '{sales}'), test_helpers.save('A', 'https://a.example', p_languages => '{english}'), test_helpers.save('A', 'https://a.example', p_languages => '{en,null}'),
    test_helpers.save('A', 'https://a.example', p_counted => 'x; drop'), test_helpers.save('A', 'https://a.example', p_after => 'last'), test_helpers.save('A', 'https://a.example', gen_random_uuid()), test_helpers.save('A', 'https://a.example', p_seen => now()),
    'admin_hide_staff_link(null, true, now())', 'admin_hide_staff_link(gen_random_uuid(), null, now())'] loop
    if test_helpers.is_not(test_helpers.call('ops', s), '22023') then raise exception 'FAIL: % isn''t refused as a bad argument (%)', s, test_helpers.call('ops', s); end if;
    if test_helpers.is_not(test_helpers.call('sales', s), '42501') then raise exception 'CRITICAL: a refused caller''s arguments were looked at first: %', s; end if;
  end loop;
  foreach s in array array['null', '''{}''', '''[]''', '''[1]''', '''[{"id":"x","url":"https://a.example","ok":true}]''', '''[{"id":"00000000-0000-0000-0000-000000006901","ok":true}]''', '''[{"id":"00000000-0000-0000-0000-000000006901","url":"https://a.example","ok":"yes"}]'''] loop
    if test_helpers.is_not(test_helpers.call('sales', 'admin_staff_links_checked(' || s || ')'), '22023') then raise exception 'FAIL: the results % were taken', s; end if;
  end loop;
  raise notice 'PASS: only a website''s https address, and bad arguments refused, access first';
end $$;

-- ---- 5. checks ----
do $$
declare v jsonb; r jsonb := '[]';
begin
  select jsonb_agg(jsonb_build_object('id', id, 'url', url, 'ok', name <> 'Two')) into r from public.staff_links;
  -- Finance sees neither the secret nor the hidden one.
  v := test_helpers.call('finance', format('admin_staff_links_checked(%L)', r));
  if v <> '{"kept":3}' or exists (select 1 from public.staff_link_checks c join public.staff_links l on l.id = c.link_id where l.name in ('Secret 69', 'Three')) then raise exception 'CRITICAL: a check of a link finance doesn''t see: %', v; end if;
  v := test_helpers.call('sales', format('admin_staff_links_checked(%L)', jsonb_build_array(jsonb_build_object('id', test_helpers.id('Zero'), 'url', 'https://other.example', 'ok', false))));
  if v <> '{"kept":0}' then raise exception 'CRITICAL: a check of another address was kept'; end if;
  v := test_helpers.call('sales', 'admin_staff_links()') -> 'links';
  if (select string_agg((x ->> 'name') || '=' || coalesce(x ->> 'check_ok', '?'), ',' order by n) from jsonb_array_elements(v) with ordinality y(x, n)) <> 'Zero=true,Two=false,One more=true,Secret 69=?' then raise exception 'FAIL: the checks: %', v; end if;
  perform test_helpers.call('ops', test_helpers.save('Two', 'https://two.example/newer', test_helpers.id('Two'), null, test_helpers.seen('Two')));
  if exists (select 1 from public.staff_link_checks where link_id = test_helpers.id('Two')) or not exists (select 1 from public.staff_link_checks where link_id = test_helpers.id('Zero')) then raise exception 'FAIL: a new address keeps the old check'; end if;
  raise notice 'PASS: a check is kept only for what the person sees, at the address asked';
end $$;

-- ---- 6. the audit log ----
do $$
declare a record;
begin
  if exists (select 1 from ops.audit_log where entity_type = 'public.staff_links' and (to_jsonb(ops.audit_log.*) - 'at')::text ~ 'example|Purpose|Secret|Owner 69|Any client') then raise exception 'CRITICAL: an address or a word is in the audit log'; end if;
  select * into a from ops.audit_log where entity_type = 'public.staff_links' and entity_id = test_helpers.id('One more')::text and action = 'update' order by id limit 1;
  if a.actor_id is distinct from '00000000-0000-0000-0000-0000000069b1' or a.area <> 'brochures' or a.trace_id <> 'trace-69-save' or not a.after -> '_changed' ? 'name' then raise exception 'FAIL: the change''s row: %', a; end if;
  if exists (select 1 from ops.audit_log where entity_type = 'public.staff_link_checks') then raise exception 'FAIL: a check is audited'; end if;
  raise notice 'PASS: who changed what is recorded, without an address or a word of it';
end $$;

-- ---- 7. the tables, and another apply ----
do $$
begin
  if exists (select 1 from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['public.staff_links', 'public.staff_link_checks']) t where has_table_privilege(r, t, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')) then raise exception 'CRITICAL: an API role can reach a table'; end if;
  if exists (select 1 from app_auth.browser_table_dml()) then raise exception 'CRITICAL: a table is open to a browser role'; end if;
  raise notice 'PASS: the tables are closed';
end $$;
create view test_helpers.now_is as
  select p.oid::regprocedure::text as k, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') || p.proowner as v
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_auth'::regnamespace) and p.prokind = 'f'
  union all
  select c.oid::regclass::text, coalesce(c.relacl::text, '') || c.relrowsecurity || (select count(*) from pg_constraint k where k.conrelid = c.oid) || (select count(*) from pg_trigger g where g.tgrelid = c.oid)
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'i')
  union all select 'links', md5(string_agg(l::text, ',' order by l.id)) from public.staff_links l
  union all select 'audited', count(*)::text from app_auth.audited_tables;
create table test_helpers.was as select * from test_helpers.now_is;

\ir ../migrations/20261231290000_staff_links.sql

do $$
begin
  if exists (select * from test_helpers.was except select * from test_helpers.now_is where k <> 'test_helpers.was') or exists (select * from test_helpers.now_is except select * from test_helpers.was) then
    raise exception 'FAIL: another apply changed something'; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing';
end $$;

rollback;
