-- 0035_leads_expand.test.sql
-- Migration 20261216180000_leads_expand.sql (A8, DB-4 Leads: D12's enum values and columns, and the
-- staff-only legacy read over ops.leads, D22 = B). Runs with either default privileges: CI's local
-- stack's, and the live project's (supabase/ci/live-default-privileges.sql). Reads nothing as anon
-- or authenticated but through public.admin_legacy_leads, so it needs no table grant.
-- Proves:
--   1. an allowed role at aal2 gets every legacy row in the range (local days), newest first, each
--      labelled source = 'legacy-configurator' and consent_recorded = false, with D12's type and
--      status beside the stored ones; the brand filter and paging (limit, offset, total_count);
--   2. masking: phone and email come back only masked, exactly as the migration says, and no row
--      holds a raw phone, its digits, an email, its local part or the staff notes;
--   3. refusals with 42501: aal1, a missing aal, a switched-off profile, no profile, a brand user,
--      a non-user token, no sub, empty claims, anon and the service role; and for every one of the
--      ten roles it agrees with A2's role x area table for leads (owner, ops, sales, marketing);
--   4. the caps: bad dates, 401 days, limit, offset and brand are refused with 22023, each cap is
--      allowed at it, and a refused caller gets 42501 before any argument is looked at;
--   5. D12: the enum values (in order), the four nullable columns with no default, their CHECKs,
--      and new rows using the new values;
--   6. today's writers still work: the configurator server's insert into ops.leads (as the service
--      role, with today's columns) and capture_lead (as the service role, today's payload), which
--      writes exactly what it wrote before (new columns null, one activity, two routing jobs);
--   7. every new function: owner postgres, SECURITY DEFINER only for the read, search_path '',
--      EXECUTE for authenticated only on the read (the helpers: nobody), never anon, service_role
--      or PUBLIC;
--   8. another apply changes nothing, rows included.
-- A violation RAISES EXCEPTION. Rolls back, so no fixture data persists.

begin;

create schema test_helpers;
grant usage on schema test_helpers to anon, authenticated, service_role;

-- The SQLSTATE of a statement, '' if it succeeded.
create function test_helpers.state(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return '';
exception when others then
  return sqlstate;
end $$;

-- ===== fixtures, seeded by the database owner (the server) =====
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000035a0'),  -- signed in, no profile
  ('00000000-0000-0000-0000-0000000035a1'),  -- brand user
  ('00000000-0000-0000-0000-0000000035b0'), ('00000000-0000-0000-0000-0000000035b1'),
  ('00000000-0000-0000-0000-0000000035b2'), ('00000000-0000-0000-0000-0000000035b3'),
  ('00000000-0000-0000-0000-0000000035b4'), ('00000000-0000-0000-0000-0000000035b5'),
  ('00000000-0000-0000-0000-0000000035b6'), ('00000000-0000-0000-0000-0000000035b7'),
  ('00000000-0000-0000-0000-0000000035b8'), ('00000000-0000-0000-0000-0000000035b9'),
  ('00000000-0000-0000-0000-0000000035c0');  -- superadmin, switched off

insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-0000000035f1', 'brand-35-user', 'Brand 35 user', 'draft');
insert into public.brand_markets (brand_id, market_code, currency, locale, live) values
  ('00000000-0000-0000-0000-0000000035f1', 'EG', 'EGP', 'ar-EG', true);
insert into public.consent_texts (brand_id, market_code, version, text_en, text_ar) values
  ('00000000-0000-0000-0000-0000000035f1', 'EG', 'eg-v1', 'Test consent for {Brand}.', 'موافقة اختبار لـ {Brand}.');

insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000035a1', '00000000-0000-0000-0000-0000000035f1', 'brand_admin', null, true, null),
  ('00000000-0000-0000-0000-0000000035b0', null, null, 'superadmin', true,  null),
  ('00000000-0000-0000-0000-0000000035b1', null, null, 'ops',        true,  null),
  ('00000000-0000-0000-0000-0000000035b2', null, null, 'sales',      true,  null),
  ('00000000-0000-0000-0000-0000000035b3', null, null, 'finance',    true,  null),
  ('00000000-0000-0000-0000-0000000035b4', null, null, 'artist',     true,  null),
  ('00000000-0000-0000-0000-0000000035b5', null, null, 'tech',       true,  null),
  ('00000000-0000-0000-0000-0000000035b6', null, null, 'advisor',    true,  null),
  ('00000000-0000-0000-0000-0000000035b7', null, null, 'marketing',  true,  null),
  ('00000000-0000-0000-0000-0000000035b8', null, null, 'hr',         true,  null),
  ('00000000-0000-0000-0000-0000000035b9', null, null, 'read_only',  true,  null),
  ('00000000-0000-0000-0000-0000000035c0', null, null, 'superadmin', false, null);

-- Legacy configurator leads (fake people). Local time is Africa/Cairo (UTC+2 in November).
-- In 2026-11-01..2026-11-30: rows A1, A2, A3 (brand a) and B1 (brand b). A0 is the evening before.
insert into ops.leads (at, brand_id, model_id, kind, name, phone, email, city, preferred_date, "trim", colour, source_host, status, notes) values
  ('2026-11-02 10:00:00+02', 'brand-35-a', 'model-35-a1', 'test_drive',  'Test Person A1', '+20 100 000 3501', 'first.person@example.com', 'City A', '2026-11-09', 'base', 'white', 'site-a.test', 'new', 'call back on +201000003501'),
  ('2026-11-03 12:00:00+02', 'brand-35-a', 'model-35-a1', 'build_price', 'Test Person A2', '01000003502',      null,                       null,     null,         null,   null,    null,          'booked', null),
  ('2026-11-01 00:30:00+02', 'brand-35-a', 'model-35-a2', 'test_drive',  'Test Person A3', '+201000003503',    'x@ex',                     null,     null,         null,   null,    null,          'contacted', '  '),
  ('2026-10-31 23:30:00+02', 'brand-35-a', 'model-35-a2', 'test_drive',  'Test Person A0', '+201000003500',    'zero@example.org',         null,     null,         null,   null,    null,          'closed', null),
  ('2026-11-04 09:00:00+02', 'brand-35-b', 'model-35-b1', 'test_drive',  'Test Person B1', '12345',            'b.one@example.net',        null,     null,         null,   null,    null,          'closed', null);

-- Personas: claims, and the role each should hold (null: not staff).
create table test_helpers.personas (who text primary key, claims text not null, role text);
insert into test_helpers.personas (who, claims, role) values
  ('no profile',              '{"sub":"00000000-0000-0000-0000-0000000035a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin', '{"sub":"00000000-0000-0000-0000-0000000035c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin',         '{"sub":"00000000-0000-0000-0000-0000000035b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal',      '{"sub":"00000000-0000-0000-0000-0000000035b0","role":"authenticated"}', null),
  ('superadmin, anon role',   '{"sub":"00000000-0000-0000-0000-0000000035b0","role":"anon","aal":"aal2"}', null),
  ('aal2, no sub',            '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims',            '{}', null),
  ('brand user',              '{"sub":"00000000-0000-0000-0000-0000000035a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin',              '{"sub":"00000000-0000-0000-0000-0000000035b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops',                     '{"sub":"00000000-0000-0000-0000-0000000035b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales',                   '{"sub":"00000000-0000-0000-0000-0000000035b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance',                 '{"sub":"00000000-0000-0000-0000-0000000035b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist',                  '{"sub":"00000000-0000-0000-0000-0000000035b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech',                    '{"sub":"00000000-0000-0000-0000-0000000035b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor',                 '{"sub":"00000000-0000-0000-0000-0000000035b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing',               '{"sub":"00000000-0000-0000-0000-0000000035b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr',                      '{"sub":"00000000-0000-0000-0000-0000000035b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only',               '{"sub":"00000000-0000-0000-0000-0000000035b9","role":"authenticated","aal":"aal2"}', 'read_only');

-- What a caller receives, collected as the database owner for checking.
create table test_helpers.got (seq int, r jsonb);

-- Become a persona (claims and the authenticated role), or anon, or the service role.
create function test_helpers.be(p_who text) returns void language plpgsql as $$
begin
  if p_who = 'anon' then
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute 'set local role anon';
  elsif p_who = 'service_role' then
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    execute 'set local role service_role';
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
-- Call the read as a persona; return its rows as JSON, in the order it returned them.
create function test_helpers.read_as(p_who text, q text) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform test_helpers.be(p_who);
  execute format('select coalesce(jsonb_agg(to_jsonb(r)), ''[]'') from (%s) r', q) into v;
  perform test_helpers.back();
  return v;
end $$;
grant select on test_helpers.personas to anon, authenticated, service_role;
grant execute on all functions in schema test_helpers to anon, authenticated, service_role;

-- ---- 1. an allowed role gets every legacy row in the range, labelled, newest first ----
do $$
declare v jsonb; who text; names text;
begin
  foreach who in array array['superadmin', 'ops', 'sales', 'marketing'] loop
    v := test_helpers.read_as(who, $q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30')$q$);
    select string_agg(e ->> 'full_name', ',' order by o) into names from jsonb_array_elements(v) with ordinality x(e, o);
    if names is distinct from 'Test Person B1,Test Person A2,Test Person A1,Test Person A3' then
      raise exception 'FAIL: % got % (want B1, A2, A1, A3: local days, newest first)', who, names;
    end if;
    if exists (select 1 from jsonb_array_elements(v) e
                where e ->> 'source' <> 'legacy-configurator' or (e ->> 'consent_recorded')::boolean
                   or (e ->> 'total_count')::int <> 4) then
      raise exception 'FAIL: % got a row not labelled legacy-configurator, no consent record, total 4: %', who, v;
    end if;
  end loop;
  -- D12's type and status beside the stored ones, and the other fields as stored.
  v := test_helpers.read_as('sales', $q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30')$q$);
  if (select string_agg(concat_ws('/', e ->> 'legacy_kind', e ->> 'type', e ->> 'legacy_status', e ->> 'status'), ',' order by o)
        from jsonb_array_elements(v) with ordinality x(e, o))
     is distinct from 'test_drive/test_drive/closed/closed,build_price/quote/booked/scheduled,test_drive/test_drive/new/new,test_drive/test_drive/contacted/contacted' then
    raise exception 'FAIL: the D12 mapping is wrong: %', v;
  end if;
  if not exists (select 1 from jsonb_array_elements(v) e
                  where e ->> 'full_name' = 'Test Person A1' and e ->> 'brand_id' = 'brand-35-a'
                    and e ->> 'model_id' = 'model-35-a1' and e ->> 'trim_name' = 'base' and e ->> 'colour' = 'white'
                    and e ->> 'city' = 'City A' and e ->> 'preferred_date' = '2026-11-09'
                    and e ->> 'source_host' = 'site-a.test' and (e ->> 'has_notes')::boolean
                    and (e ->> 'created_at')::timestamptz = '2026-11-02 10:00:00+02'
                    and e ->> 'legacy_id' = (select id::text from ops.leads where name = 'Test Person A1')) then
    raise exception 'FAIL: A1 is not returned as stored: %', v;
  end if;
  if exists (select 1 from jsonb_array_elements(v) e
              where e ->> 'full_name' in ('Test Person A2', 'Test Person A3') and (e ->> 'has_notes')::boolean) then
    raise exception 'FAIL: has_notes is true for a row with no notes (null or blank)';
  end if;
  -- One brand.
  v := test_helpers.read_as('ops', $q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30', 'brand-35-b')$q$);
  if jsonb_array_length(v) <> 1 or v -> 0 ->> 'full_name' <> 'Test Person B1' or (v -> 0 ->> 'total_count')::int <> 1 then
    raise exception 'FAIL: the brand filter returned %', v;
  end if;
  v := test_helpers.read_as('ops', $q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30', 'brand-35-none')$q$);
  if jsonb_array_length(v) <> 0 then raise exception 'FAIL: an unknown brand returned rows'; end if;
  -- The evening before the range is in the day before.
  v := test_helpers.read_as('ops', $q$select * from public.admin_legacy_leads('2026-10-31', '2026-10-31')$q$);
  if jsonb_array_length(v) <> 1 or v -> 0 ->> 'full_name' <> 'Test Person A0' then
    raise exception 'FAIL: 2026-10-31 local returned %', v;
  end if;
  -- Paging.
  v := test_helpers.read_as('ops', $q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30', null, 2, 0)$q$);
  if (select string_agg(e ->> 'full_name', ',' order by o) from jsonb_array_elements(v) with ordinality x(e, o))
     is distinct from 'Test Person B1,Test Person A2' or (v -> 0 ->> 'total_count')::int <> 4 then
    raise exception 'FAIL: page 1 is %', v;
  end if;
  v := test_helpers.read_as('ops', $q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30', null, 2, 2)$q$);
  if (select string_agg(e ->> 'full_name', ',' order by o) from jsonb_array_elements(v) with ordinality x(e, o))
     is distinct from 'Test Person A1,Test Person A3' then
    raise exception 'FAIL: page 2 is %', v;
  end if;
  v := test_helpers.read_as('ops', $q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30', null, 2, 4)$q$);
  if jsonb_array_length(v) <> 0 then raise exception 'FAIL: past the last page returned rows'; end if;
  raise notice 'PASS: owner, ops, sales and marketing get every legacy row in range, newest first, labelled legacy-configurator with no consent record, D12 type and status mapped; brand filter and paging';
end $$;

-- ---- 2. masking ----
do $$
declare v jsonb; leak text; who text;
begin
  foreach who in array array['superadmin', 'ops', 'sales', 'marketing'] loop
    v := test_helpers.read_as(who, $q$select * from public.admin_legacy_leads('2026-10-01', '2026-11-30')$q$);
    if jsonb_array_length(v) <> 5 then raise exception 'FAIL: % got % rows, want 5', who, jsonb_array_length(v); end if;
    if (select string_agg(concat_ws('|', e ->> 'full_name', e ->> 'phone_masked', coalesce(e ->> 'email_masked', '-')), ',' order by e ->> 'full_name')
          from jsonb_array_elements(v) e)
       is distinct from 'Test Person A0|+*******00|z***@***.org,Test Person A1|+*******01|f***@***.com,Test Person A2|*******02|-,Test Person A3|+*******03|x***@***,Test Person B1|*********|b***@***.net' then
      raise exception 'FAIL: % got masks %', who, v;
    end if;
    -- Nothing raw anywhere in the output: phone, its digits, email, its local part, the notes.
    select string_agg(l.name || ': ' || x.s, '; ') into leak
      from ops.leads l
     cross join lateral (values (l.phone), (regexp_replace(l.phone, '[^0-9]', '', 'g')), (l.email),
                                (split_part(l.email, '@', 1)), (l.notes), ('call back')) x(s)
     where x.s is not null and length(btrim(x.s)) > 1 and v::text like '%' || x.s || '%';
    if leak is not null then raise exception 'CRITICAL: % received raw PII: %', who, leak; end if;
  end loop;
  -- The helpers themselves, at their edges.
  if app_auth.mask_phone(null) is not null or app_auth.mask_email(null) is not null
     or app_auth.mask_phone('') <> '*********' or app_auth.mask_phone('+20 12') <> '*********'
     or app_auth.mask_phone('123456') <> '*******56' or app_auth.mask_email('no-at-sign') <> '***'
     or app_auth.mask_email('a@b@c.com') <> '***' or app_auth.mask_email(' a.b@c.co.uk ') <> 'a***@***.uk' then
    raise exception 'FAIL: the masking helpers are wrong at an edge';
  end if;
  raise notice 'PASS: phone and email only masked, for every allowed role; no raw phone, digits, email, local part or notes in any row';
end $$;

-- ---- 3. refusals: 42501 for every caller who may not read leads ----
do $$
declare p record; st text; want boolean; n int := 0;
begin
  for p in select who from test_helpers.personas where role is null
           union all select 'anon' union all select 'service_role' loop
    perform test_helpers.be(p.who);
    st := test_helpers.state($q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30')$q$);
    perform test_helpers.back();
    if st <> '42501' then
      raise exception 'CRITICAL: admin_legacy_leads let % read (state %)', p.who, coalesce(nullif(st, ''), 'ok');
    end if;
  end loop;
  for p in select * from test_helpers.personas where role is not null loop
    select x.access in ('r', 'rw') into want from app_auth.role_area_access x
     where x.role::text = p.role and x.area = 'leads';
    perform test_helpers.be(p.who);
    st := test_helpers.state($q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30')$q$);
    perform test_helpers.back();
    if want and st <> '' then
      raise exception 'FAIL: admin_legacy_leads refused % (state %)', p.who, st;
    elsif not want and st <> '42501' then
      raise exception 'CRITICAL: admin_legacy_leads let % read leads (state %)', p.who, coalesce(nullif(st, ''), 'ok');
    end if;
    n := n + 1;
  end loop;
  -- Typed from the owner's table, so the loop above can't agree with a wrong table.
  for p in select unnest(array['finance', 'artist', 'tech', 'advisor', 'hr', 'read_only']) as who loop
    perform test_helpers.be(p.who);
    st := test_helpers.state($q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30')$q$);
    perform test_helpers.back();
    if st <> '42501' then raise exception 'CRITICAL: % read legacy leads', p.who; end if;
  end loop;
  for p in select unnest(array['superadmin', 'ops', 'sales', 'marketing']) as who loop
    perform test_helpers.be(p.who);
    st := test_helpers.state($q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30')$q$);
    perform test_helpers.back();
    if st <> '' then raise exception 'FAIL: % was refused legacy leads (state %)', p.who, st; end if;
  end loop;
  -- No table access was opened on the way: the raw rows stay unreadable to the Data API roles.
  foreach st in array array['anon', 'authenticated', 'service_role'] loop
    if st <> 'service_role' and has_table_privilege(st, 'ops.leads', 'SELECT') then
      raise exception 'CRITICAL: % can read ops.leads directly', st;
    end if;
  end loop;
  raise notice 'PASS: aal1, no aal, switched off, no profile, brand user, anon role, no sub, empty claims, anon and service_role refused (42501); % roles agree with the table (owner, ops, sales, marketing read)', n;
end $$;

-- ---- 4. argument caps: 22023, and 42501 first for a refused caller ----
do $$
declare s text; st text; n int := 0;
begin
  perform test_helpers.be('superadmin');
  foreach s in array array[
    $q$select * from public.admin_legacy_leads(null, '2026-11-30')$q$,
    $q$select * from public.admin_legacy_leads('2026-11-01', null)$q$,
    $q$select * from public.admin_legacy_leads('-infinity', '2026-11-30')$q$,
    $q$select * from public.admin_legacy_leads('2026-11-01', 'infinity')$q$,
    $q$select * from public.admin_legacy_leads('1999-12-31', '2000-01-01')$q$,
    $q$select * from public.admin_legacy_leads('2100-12-31', '2101-01-01')$q$,
    $q$select * from public.admin_legacy_leads('2026-11-30', '2026-11-01')$q$,
    $q$select * from public.admin_legacy_leads('2025-01-01', '2026-02-05')$q$,
    $q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30', '')$q$,
    $q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30', repeat('x', 201))$q$,
    $q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30', null, 0)$q$,
    $q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30', null, 201)$q$,
    $q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30', null, -1)$q$,
    $q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30', null, null)$q$,
    $q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30', null, 50, -1)$q$,
    $q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30', null, 50, 10001)$q$,
    $q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30', null, 50, null)$q$] loop
    st := test_helpers.state(s);
    if st <> '22023' then raise exception 'FAIL: % is not refused as a bad argument (state %)', s, coalesce(nullif(st, ''), 'ok'); end if;
    n := n + 1;
  end loop;
  foreach s in array array[
    $q$select * from public.admin_legacy_leads('2025-01-01', '2026-02-04')$q$,
    $q$select * from public.admin_legacy_leads('2026-11-03', '2026-11-03')$q$,
    $q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30', repeat('x', 200), 200, 10000)$q$,
    $q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30', 'b', 1, 0)$q$,
    $q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30', 'brand-35-a'' or ''1''=''1')$q$] loop
    st := test_helpers.state(s);
    if st <> '' then raise exception 'FAIL: % is refused at its cap (state %)', s, st; end if;
  end loop;
  perform test_helpers.back();
  if jsonb_array_length(test_helpers.read_as('ops',
       $q$select * from public.admin_legacy_leads('2026-11-01', '2026-11-30', 'brand-35-a'' or ''1''=''1')$q$)) <> 0 then
    raise exception 'CRITICAL: a quoted brand filter widened the read';
  end if;
  -- A refused caller learns nothing from the arguments: 42501 even when they are bad.
  perform test_helpers.be('finance');
  st := test_helpers.state($q$select * from public.admin_legacy_leads('2026-11-30', '2026-11-01', '', 0, -1)$q$);
  if st <> '42501' then raise exception 'CRITICAL: a refused caller got % before 42501', st; end if;
  perform test_helpers.be('anon');
  st := test_helpers.state($q$select * from public.admin_legacy_leads(null, null)$q$);
  if st <> '42501' then raise exception 'CRITICAL: anon got % (want 42501)', coalesce(nullif(st, ''), 'ok'); end if;
  perform test_helpers.back();
  raise notice 'PASS: % bad arguments refused with 22023, each cap allowed exactly (400 days, limit 200, offset 10000, brand 200 characters), and a refused caller gets 42501 first', n;
end $$;

-- ---- 5. D12: enum values, columns, checks ----
do $$
declare st text;
begin
  if (select string_agg(enumlabel::text, ',' order by enumsortorder) from pg_enum where enumtypid = 'public.lead_type'::regtype)
     is distinct from 'test_drive,quote,contact,whatsapp,reserve,interest' then
    raise exception 'FAIL: lead_type is not D12''s';
  end if;
  if (select string_agg(enumlabel::text, ',' order by enumsortorder) from pg_enum where enumtypid = 'public.lead_status'::regtype)
     is distinct from 'new,contacted,scheduled,qualified,won,lost,closed' then
    raise exception 'FAIL: lead_status is not D12''s';
  end if;
  if (select string_agg(attname || ':' || format_type(atttypid, atttypmod) || ':' || attnotnull || ':' || atthasdef, ',' order by attname)
        from pg_attribute where attrelid = 'public.leads'::regclass and attname in ('email', 'reference', 'configuration', 'source'))
     is distinct from 'configuration:jsonb:false:false,email:text:false:false,reference:text:false:false,source:text:false:false' then
    raise exception 'FAIL: the new columns are not nullable, default-free text/jsonb';
  end if;
  -- Good values, the new enum values included.
  insert into public.leads (brand_id, market_code, full_name, phone, type, status, consent_text_version, consent_at,
                            submission_id, email, reference, configuration, source) values
    ('00000000-0000-0000-0000-0000000035f1', 'EG', 'Test Person R', '+201000003510', 'reserve', 'scheduled', 'eg-v1', now(),
     gen_random_uuid(), 'r.person@example.com', 'RES-35_01', '{"exterior_color": "vocab-1"}', 'showcase-checkout'),
    ('00000000-0000-0000-0000-0000000035f1', 'EG', 'Test Person I', '+201000003511', 'interest', 'closed', 'eg-v1', now(),
     gen_random_uuid(), null, null, null, null);
  -- Each CHECK refuses a bad value (23514).
  foreach st in array array[
    $q$update public.leads set email = 'not-an-email' where full_name = 'Test Person R'$q$,
    $q$update public.leads set email = 'a b@c.com' where full_name = 'Test Person R'$q$,
    $q$update public.leads set reference = ' RES' where full_name = 'Test Person R'$q$,
    $q$update public.leads set reference = repeat('x', 65) where full_name = 'Test Person R'$q$,
    $q$update public.leads set configuration = '["vocab-1"]' where full_name = 'Test Person R'$q$,
    $q$update public.leads set configuration = jsonb_build_object('k', repeat('x', 20000)) where full_name = 'Test Person R'$q$,
    $q$update public.leads set source = 'Consumer Form' where full_name = 'Test Person R'$q$] loop
    if test_helpers.state(st) <> '23514' then raise exception 'FAIL: not refused by its CHECK: %', st; end if;
  end loop;
  raise notice 'PASS: D12 enum values in order, four nullable default-free columns, their CHECKs, and new rows with reserve, interest, scheduled and closed';
end $$;

-- ---- 6. today's writers still work ----
do $$
declare v_id bigint; v_lead uuid; r record; n int;
begin
  -- The configurator server: the service role inserts into ops.leads with today's columns.
  perform test_helpers.be('service_role');
  insert into ops.leads (brand_id, model_id, kind, name, phone, email, city, preferred_date, "trim", colour, source_host)
  values ('brand-35-a', 'model-35-a1', 'build_price', 'Test Person W', '+201000003520', 'w@example.com', 'City W',
          '2026-12-20', 'base', 'black', 'site-w.test')
  returning id into v_id;
  -- ops.leads' own checks are untouched: a D12-only kind is still refused there.
  if test_helpers.state($q$insert into ops.leads (brand_id, model_id, kind, name, phone) values ('brand-35-a', 'model-35-a1', 'reserve', 'X', '1')$q$) <> '23514' then
    raise exception 'FAIL: ops.leads'' kind check changed';
  end if;
  perform test_helpers.back();
  select * into r from ops.leads where id = v_id;
  if r.status <> 'new' or r.kind <> 'build_price' or r.at is null then
    raise exception 'FAIL: the configurator server''s insert did not store as before';
  end if;

  -- capture-lead: the service role calls capture_lead with today's payload.
  perform test_helpers.be('service_role');
  v_lead := public.capture_lead(jsonb_build_object(
    'brand_id', '00000000-0000-0000-0000-0000000035f1', 'market_code', 'EG',
    'full_name', 'Test Person C', 'phone', '+201000003530', 'type', 'test_drive',
    'consent_text_version', 'eg-v1', 'consent_at', now()::text,
    'submission_id', '00000000-0000-0000-0000-0000000035d1'));
  perform test_helpers.back();
  select * into r from public.leads where id = v_lead;
  if r.type <> 'test_drive' or r.status <> 'new' or r.email is not null or r.reference is not null
     or r.configuration is not null or r.source is not null then
    raise exception 'FAIL: capture_lead wrote something new: %', row_to_json(r);
  end if;
  select count(*) into n from public.lead_activities where lead_id = v_lead;
  if n <> 1 then raise exception 'FAIL: capture_lead wrote % activities, want 1', n; end if;
  select count(*) into n from public.jobs where payload ->> 'lead_id' = v_lead::text;
  if n <> 2 then raise exception 'FAIL: capture_lead queued % jobs, want 2', n; end if;
  raise notice 'PASS: the configurator server''s ops.leads insert and capture_lead work as before (new columns null, one activity, two routing jobs)';
end $$;

-- ---- 7. the new functions: owner, SECURITY DEFINER, volatility, search_path, EXECUTE ----
do $$
declare f record; bad text := ''; line text := '';
begin
  for f in
    select p.oid::regprocedure::text as sig, pg_get_userbyid(p.proowner) as owner, p.prosecdef, p.provolatile,
           coalesce(array_to_string(p.proconfig, ','), '') as config,
           coalesce((select string_agg(r, ',' order by r) from unnest(array['anon', 'authenticated', 'service_role']) r
                      where has_function_privilege(r, p.oid, 'EXECUTE')), '') as callers,
           exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                    where a.grantee = 0 and a.privilege_type = 'EXECUTE') as public_exec,
           v.want_definer, v.want_volatile, v.want_callers
      from (values
        ('app_auth.mask_phone(text)',                                  false, 'i', ''),
        ('app_auth.mask_email(text)',                                  false, 'i', ''),
        ('public.admin_legacy_leads(date,date,text,integer,integer)',  true,  's', 'authenticated')
      ) v(sig, want_definer, want_volatile, want_callers)
      join pg_proc p on p.oid = v.sig::regprocedure
  loop
    if f.owner <> 'postgres' then bad := bad || f.sig || ' owner ' || f.owner || '; '; end if;
    if f.prosecdef is distinct from f.want_definer then bad := bad || f.sig || ' security definer ' || f.prosecdef || '; '; end if;
    if f.provolatile::text <> f.want_volatile then bad := bad || f.sig || ' volatility ' || f.provolatile || '; '; end if;
    if f.config <> 'search_path=""' then bad := bad || f.sig || ' config ' || f.config || '; '; end if;
    if f.callers <> f.want_callers then bad := bad || f.sig || ' EXECUTE for ' || coalesce(nullif(f.callers, ''), 'nobody') || '; '; end if;
    if f.public_exec then bad := bad || f.sig || ' EXECUTE for PUBLIC; '; end if;
    line := line || format(E'\n  %-60s owner %s, security definer %s, EXECUTE: %s', f.sig, f.owner, f.prosecdef,
                           coalesce(nullif(f.callers, ''), 'owner only'));
  end loop;
  if bad <> '' then raise exception 'CRITICAL: %', bad; end if;
  if exists (select 1 from app_auth.adopted_exposure()) then
    raise exception 'CRITICAL: the adopted schemas are exposed';
  end if;
  raise notice 'PASS: every new function as the migration says:%', line;
end $$;

-- ---- 8. another apply changes nothing (rows included) ----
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
    union all
    select 'enum ' || enumtypid::regtype || ' ' || enumlabel || ' ' || enumsortorder
      from pg_enum where enumtypid in ('public.lead_type'::regtype, 'public.lead_status'::regtype)
    union all
    select 'column ' || attrelid::regclass || '.' || attname || ' ' || format_type(atttypid, atttypmod) || ' ' || attnotnull
           || ' ' || atthasdef || ' ' || attnum || ' ' || coalesce(col_description(attrelid, attnum), '')
      from pg_attribute where attrelid in ('public.leads'::regclass, 'ops.leads'::regclass) and attnum > 0 and not attisdropped
    union all
    select 'constraint ' || conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid) || ' ' || convalidated
      from pg_constraint where conrelid in ('public.leads'::regclass, 'ops.leads'::regclass)
    union all
    select 'lead ' || l::text from public.leads l
    union all
    select 'legacy ' || l::text from ops.leads l
  ) s
$$;
insert into test_helpers.fp select 'catalogue', test_helpers.fingerprint();

\ir ../migrations/20261216180000_leads_expand.sql

do $$
begin
  if (select v from test_helpers.fp where k = 'catalogue') is distinct from test_helpers.fingerprint() then
    raise exception 'FAIL: another apply changed functions, grants, policies, enum values, columns, constraints or rows';
  end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply changes nothing (functions, grants, policies, enum values, columns, constraints, and every row of public.leads and ops.leads)';
end $$;

rollback;
