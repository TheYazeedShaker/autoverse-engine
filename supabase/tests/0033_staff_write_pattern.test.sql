-- 0033_staff_write_pattern.test.sql
-- Migration 20261215120000_staff_write_pattern.sql (A4a; D8 pattern C, D9, ADR 0032 items 11, 12
-- and 16, ADR 0031). Runs with either default privileges: CI's local stack's, and the live
-- project's (PR #108's supabase/ci/live-default-privileges.sql, and the service role's too).
-- Proves:
--   1. require_staff refuses an aal1 token, a missing aal, empty or no claims, a non-user token, a
--      switched-off profile, no profile and a brand user (42501), and an unknown area or action
--      (22023); for each of the ten roles it allows one area and refuses another (typed here from
--      the owner's table), and over every area x action it agrees with A2's table;
--   2. the rate limit: staff_write_limit() writes a minute per user, the next one raises PT429, the
--      count is per user, and a closed window is cleared by the next call;
--   3. audit_context keeps a valid trace id (argument or X-Trace-Id), drops a bad one, and refuses
--      a call with no actor;
--   4. each RPC (admin_soft_delete for brand and model, admin_restore, admin_set_brand_link_market):
--      an allowed role succeeds and gets the changed row; a refused role, aal1 and anon fail; the
--      audit row has the right actor, entity, before, after and trace id; the rate limit trips at
--      limit + 1; bad arguments are refused (unknown entity, null or unknown id, bad markets);
--      a live brand, a published model and a model of a deleted brand are refused;
--   5. soft delete hides a row from every read policy (with SELECT granted, as a later PR will),
--      the recycle bin shows it to staff who can read the area and to nobody else, restore brings
--      it back;
--   6. no table DML for browsers: app_auth.browser_table_dml() is empty, an independent check
--      agrees, and it is not blind; direct INSERT, UPDATE, DELETE and TRUNCATE as authenticated
--      and anon fail on the tables the RPCs write;
--   7. the service role writes these tables directly only where a grant names it (the table is
--      printed for the PR), holds nothing on the new table, and can't run any new function;
--   8. every new function: owner postgres, SECURITY DEFINER where it should be, search_path '',
--      EXECUTE exactly as the migration says;
--   9. a deleted brand can't go live nor a deleted model be published; the slug lookup finds
--      slug-keyed rows and fails closed (as roles without SELECT, or behind row-level security);
--      the purge deletes an old soft-deleted row with nothing to keep, archives one that anything
--      still points at (one fixture per reason) without deleting what points at it, leaves recent
--      ones alone, never touches an archived row again, and refuses a period under a day;
--  9b. no role but postgres can TRUNCATE leads, lead_activities or invoices (the service role's
--      attempt fails), and with the live TRUNCATE grants in place the migration takes them back;
--  10. another apply (the third) changes nothing.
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

-- The error message of a statement, '' if it succeeded.
create function test_helpers.try(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return '';
exception when others then
  return sqlerrm;
end $$;

-- ===== fixtures, seeded by the database owner (the server) =====
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000033a0'),  -- signed in, no profile
  ('00000000-0000-0000-0000-0000000033a1'),  -- brand user
  ('00000000-0000-0000-0000-0000000033a2'),  -- brand user of fb (the purge)
  ('00000000-0000-0000-0000-0000000033b0'), ('00000000-0000-0000-0000-0000000033b1'),
  ('00000000-0000-0000-0000-0000000033b2'), ('00000000-0000-0000-0000-0000000033b3'),
  ('00000000-0000-0000-0000-0000000033b4'), ('00000000-0000-0000-0000-0000000033b5'),
  ('00000000-0000-0000-0000-0000000033b6'), ('00000000-0000-0000-0000-0000000033b7'),
  ('00000000-0000-0000-0000-0000000033b8'), ('00000000-0000-0000-0000-0000000033b9'),
  ('00000000-0000-0000-0000-0000000033c0');  -- superadmin, switched off

-- Brands: f1 draft (soft delete, restore), f2 live (refused), f3-fc for the purge.
insert into public.brands (id, slug, name, status) values
  ('00000000-0000-0000-0000-0000000033f9', 'brand-33-link',   'Brand 33 link',   'draft'),
  ('00000000-0000-0000-0000-0000000033fa', 'brand-33-sub',    'Brand 33 sub',    'draft'),
  ('00000000-0000-0000-0000-0000000033fb', 'brand-33-user',   'Brand 33 user',   'draft'),
  ('00000000-0000-0000-0000-0000000033fc', 'brand-33-asset',  'Brand 33 asset',  'draft'),
  ('00000000-0000-0000-0000-0000000033fd', 'brand-33-consent','Brand 33 consent','draft'),
  ('00000000-0000-0000-0000-0000000033fe', 'brand-33-event',  'Brand 33 event',  'draft'),
  ('00000000-0000-0000-0000-0000000033f1', 'brand-33-one',    'Brand 33 one',    'draft'),
  ('00000000-0000-0000-0000-0000000033f2', 'brand-33-live',   'Brand 33 live',   'live'),
  ('00000000-0000-0000-0000-0000000033f3', 'brand-33-clean',  'Brand 33 clean',  'draft'),
  ('00000000-0000-0000-0000-0000000033f4', 'brand-33-leads',  'Brand 33 leads',  'draft'),
  ('00000000-0000-0000-0000-0000000033f5', 'brand-33-inv',    'Brand 33 inv',    'draft'),
  ('00000000-0000-0000-0000-0000000033f6', 'brand-33-recent', 'Brand 33 recent', 'draft'),
  ('00000000-0000-0000-0000-0000000033f7', 'brand-33-oldlead','Brand 33 oldlead','paused'),
  ('00000000-0000-0000-0000-0000000033f8', 'brand-33-oldinv', 'Brand 33 oldinv', 'paused');

insert into public.profiles (id, brand_id, brand_role, platform_role, active, display_name) values
  ('00000000-0000-0000-0000-0000000033a1', '00000000-0000-0000-0000-0000000033f1', 'brand_admin', null, true, null),
  ('00000000-0000-0000-0000-0000000033a2', '00000000-0000-0000-0000-0000000033fb', 'brand_admin', null, true, null),
  ('00000000-0000-0000-0000-0000000033b0', null, null, 'superadmin', true,  null),
  ('00000000-0000-0000-0000-0000000033b1', null, null, 'ops',        true,  null),
  ('00000000-0000-0000-0000-0000000033b2', null, null, 'sales',      true,  null),
  ('00000000-0000-0000-0000-0000000033b3', null, null, 'finance',    true,  null),
  ('00000000-0000-0000-0000-0000000033b4', null, null, 'artist',     true,  null),
  ('00000000-0000-0000-0000-0000000033b5', null, null, 'tech',       true,  null),
  ('00000000-0000-0000-0000-0000000033b6', null, null, 'advisor',    true,  null),
  ('00000000-0000-0000-0000-0000000033b7', null, null, 'marketing',  true,  null),
  ('00000000-0000-0000-0000-0000000033b8', null, null, 'hr',         true,  null),
  ('00000000-0000-0000-0000-0000000033b9', null, null, 'read_only',  true,  null),
  ('00000000-0000-0000-0000-0000000033c0', null, null, 'superadmin', false, null);

-- Models under f1: e1 draft, e2 published (refused), e3-e5 for the purge.
insert into public.models (id, brand_id, slug, name_en, name_ar, publish_state) values
  ('00000000-0000-0000-0000-0000000033e1', '00000000-0000-0000-0000-0000000033f1', 'm33-one',    'M one',    'م', 'draft'),
  ('00000000-0000-0000-0000-0000000033e2', '00000000-0000-0000-0000-0000000033f1', 'm33-pub',    'M pub',    'م', 'published'),
  ('00000000-0000-0000-0000-0000000033e3', '00000000-0000-0000-0000-0000000033f1', 'm33-clean',  'M clean',  'م', 'draft'),
  ('00000000-0000-0000-0000-0000000033e4', '00000000-0000-0000-0000-0000000033f1', 'm33-leads',  'M leads',  'م', 'ready'),
  ('00000000-0000-0000-0000-0000000033e5', '00000000-0000-0000-0000-0000000033f1', 'm33-recent', 'M recent', 'م', 'draft'),
  ('00000000-0000-0000-0000-0000000033e6', '00000000-0000-0000-0000-0000000033f1', 'm33-oldlead','M oldlead','م', 'draft'),
  ('00000000-0000-0000-0000-0000000033e7', '00000000-0000-0000-0000-0000000033f1', 'm33-health', 'M health', 'م', 'draft'),
  ('00000000-0000-0000-0000-0000000033e8', '00000000-0000-0000-0000-0000000033f1', 'm33-asset',  'M asset',  'م', 'draft'),
  ('00000000-0000-0000-0000-0000000033e9', '00000000-0000-0000-0000-0000000033f1', 'm33-event',  'M event',  'م', 'draft'),
  ('00000000-0000-0000-0000-0000000033ea', '00000000-0000-0000-0000-0000000033f1', 'm33-trimlead','M trimlead','م', 'draft');

-- A lead on f4 (and on model e4), which needs its market and consent text.
insert into public.brand_markets (brand_id, market_code, currency, locale) values
  ('00000000-0000-0000-0000-0000000033f1', 'EG', 'EGP', 'en'),
  ('00000000-0000-0000-0000-0000000033f4', 'EG', 'EGP', 'en');
insert into public.consent_texts (brand_id, market_code, version, text_en, text_ar) values
  ('00000000-0000-0000-0000-0000000033f1', 'EG', 't33-v1', 'Test consent', 'Test consent'),
  ('00000000-0000-0000-0000-0000000033f4', 'EG', 't33-v1', 'Test consent', 'Test consent');
insert into public.leads (brand_id, market_code, full_name, phone, model_id, consent_text_version, consent_at, submission_id) values
  ('00000000-0000-0000-0000-0000000033f4', 'EG', 'Test', '+200000000000', null, 't33-v1', now(), gen_random_uuid()),
  ('00000000-0000-0000-0000-0000000033f1', 'EG', 'Test', '+200000000000', '00000000-0000-0000-0000-0000000033e4', 't33-v1', now(), gen_random_uuid());
-- An Engine invoice on f5.
insert into public.invoices (brand_id, number, amount_minor, currency) values
  ('00000000-0000-0000-0000-0000000033f5', 'T33-1', 100, 'EGP');
-- Legacy: an ops.leads row for f7 by its configurator id (slug), and one for model e6 by brand and
-- model slug; an accounts invoice of a client company linked to f8.
insert into ops.leads (brand_id, model_id, name, phone) values
  ('brand-33-oldlead', 'x', 'Test', '+200000000000'),
  ('brand-33-one', 'm33-oldlead', 'Test', '+200000000000');
insert into accounts.organisations (id, name) values
  ('00000000-0000-0000-0000-0000000033d1', 'Client 33 one'),
  ('00000000-0000-0000-0000-0000000033d2', 'Client 33 two');
insert into accounts.organisation_brands (org_id, brand_id) values
  ('00000000-0000-0000-0000-0000000033d1', 'brand-33-one'),
  ('00000000-0000-0000-0000-0000000033d2', 'brand-33-oldinv'),
  ('00000000-0000-0000-0000-0000000033d1', 'brand-33-link');
insert into accounts.invoices (org_id, number) values ('00000000-0000-0000-0000-0000000033d2', 'NM-2026-3301');
-- Only one thing each, for the purge: f9 a client-company link (by slug), fa a subscription, fb a
-- brand user (above), fc an asset; model e7 a legacy health state (by brand and model slug), e8 an
-- asset.
insert into public.subscriptions (brand_id, tier_key) values ('00000000-0000-0000-0000-0000000033fa', 'free');
insert into public.assets (brand_id, kind, storage_path, model_id) values
  ('00000000-0000-0000-0000-0000000033fc', 'image', 'assets/t33/brand.png', null),
  ('00000000-0000-0000-0000-0000000033f1', 'image', 'assets/t33/m33-asset.png', '00000000-0000-0000-0000-0000000033e8');
insert into ops.model_state (brand_id, model_id) values ('brand-33-one', 'm33-health');
-- fd only a consent text (append-only), fe only an event (write-once): a delete of either would
-- abort the whole purge. Model e9 only an event, ea only a lead on one of its trims.
insert into public.brand_markets (brand_id, market_code, currency, locale) values ('00000000-0000-0000-0000-0000000033fd', 'EG', 'EGP', 'en');
insert into public.consent_texts (brand_id, market_code, version, text_en, text_ar) values
  ('00000000-0000-0000-0000-0000000033fd', 'EG', 't33-v1', 'Test consent', 'Test consent');
insert into public.events (id, brand_id, model_id, kind) values
  (gen_random_uuid(), '00000000-0000-0000-0000-0000000033fe', null, 'page.view'),
  (gen_random_uuid(), '00000000-0000-0000-0000-0000000033f1', '00000000-0000-0000-0000-0000000033e9', 'page.view');
insert into public.trims (id, brand_id, model_id, slug, name_en, name_ar) values
  ('00000000-0000-0000-0000-0000000033ab', '00000000-0000-0000-0000-0000000033f1', '00000000-0000-0000-0000-0000000033ea', 't33', 'T', 'ت');
insert into public.leads (brand_id, market_code, full_name, phone, model_id, trim_id, consent_text_version, consent_at, submission_id) values
  ('00000000-0000-0000-0000-0000000033f1', 'EG', 'Test', '+200000000000', null, '00000000-0000-0000-0000-0000000033ab', 't33-v1', now(), gen_random_uuid());

-- Personas: claims, and the role each should hold (null: not staff).
create table test_helpers.personas (who text primary key, uid uuid, claims text not null, role text);
insert into test_helpers.personas (who, uid, claims, role) values
  ('no profile',            '00000000-0000-0000-0000-0000000033a0', '{"sub":"00000000-0000-0000-0000-0000000033a0","role":"authenticated","aal":"aal2"}', null),
  ('switched-off superadmin','00000000-0000-0000-0000-0000000033c0','{"sub":"00000000-0000-0000-0000-0000000033c0","role":"authenticated","aal":"aal2"}', null),
  ('aal1 superadmin',       '00000000-0000-0000-0000-0000000033b0', '{"sub":"00000000-0000-0000-0000-0000000033b0","role":"authenticated","aal":"aal1"}', null),
  ('superadmin, no aal',    '00000000-0000-0000-0000-0000000033b0', '{"sub":"00000000-0000-0000-0000-0000000033b0","role":"authenticated"}', null),
  ('superadmin, null aal',  '00000000-0000-0000-0000-0000000033b0', '{"sub":"00000000-0000-0000-0000-0000000033b0","role":"authenticated","aal":null}', null),
  ('superadmin, anon role', '00000000-0000-0000-0000-0000000033b0', '{"sub":"00000000-0000-0000-0000-0000000033b0","role":"anon","aal":"aal2"}', null),
  ('superadmin, service role','00000000-0000-0000-0000-0000000033b0','{"sub":"00000000-0000-0000-0000-0000000033b0","role":"service_role","aal":"aal2"}', null),
  ('aal2, no sub',          null,                                   '{"role":"authenticated","aal":"aal2"}', null),
  ('empty claims',          null,                                   '{}', null),
  ('brand user',            '00000000-0000-0000-0000-0000000033a1', '{"sub":"00000000-0000-0000-0000-0000000033a1","role":"authenticated","aal":"aal2"}', null),
  ('superadmin',            '00000000-0000-0000-0000-0000000033b0', '{"sub":"00000000-0000-0000-0000-0000000033b0","role":"authenticated","aal":"aal2"}', 'superadmin'),
  ('ops',                   '00000000-0000-0000-0000-0000000033b1', '{"sub":"00000000-0000-0000-0000-0000000033b1","role":"authenticated","aal":"aal2"}', 'ops'),
  ('sales',                 '00000000-0000-0000-0000-0000000033b2', '{"sub":"00000000-0000-0000-0000-0000000033b2","role":"authenticated","aal":"aal2"}', 'sales'),
  ('finance',               '00000000-0000-0000-0000-0000000033b3', '{"sub":"00000000-0000-0000-0000-0000000033b3","role":"authenticated","aal":"aal2"}', 'finance'),
  ('artist',                '00000000-0000-0000-0000-0000000033b4', '{"sub":"00000000-0000-0000-0000-0000000033b4","role":"authenticated","aal":"aal2"}', 'artist'),
  ('tech',                  '00000000-0000-0000-0000-0000000033b5', '{"sub":"00000000-0000-0000-0000-0000000033b5","role":"authenticated","aal":"aal2"}', 'tech'),
  ('advisor',               '00000000-0000-0000-0000-0000000033b6', '{"sub":"00000000-0000-0000-0000-0000000033b6","role":"authenticated","aal":"aal2"}', 'advisor'),
  ('marketing',             '00000000-0000-0000-0000-0000000033b7', '{"sub":"00000000-0000-0000-0000-0000000033b7","role":"authenticated","aal":"aal2"}', 'marketing'),
  ('hr',                    '00000000-0000-0000-0000-0000000033b8', '{"sub":"00000000-0000-0000-0000-0000000033b8","role":"authenticated","aal":"aal2"}', 'hr'),
  ('read_only',             '00000000-0000-0000-0000-0000000033b9', '{"sub":"00000000-0000-0000-0000-0000000033b9","role":"authenticated","aal":"aal2"}', 'read_only');

-- Become a persona: its claims, and the authenticated role (anon for 'anon'), for the rest of the
-- transaction or until test_helpers.back().
create function test_helpers.be(p_who text) returns void language plpgsql as $$
begin
  if p_who = 'anon' then
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute 'set local role anon';
    return;
  end if;
  perform set_config('request.jwt.claims', (select claims from test_helpers.personas where who = p_who), true);
  execute 'set local role authenticated';
end $$;
create function test_helpers.back() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.headers', '', true);
end $$;
create function test_helpers.uid(p_who text) returns uuid language sql stable as $$
  select uid from test_helpers.personas where who = p_who
$$;
grant select on test_helpers.personas to authenticated, anon;
grant execute on all functions in schema test_helpers to authenticated, anon, service_role;

-- The newest audit row for an entity (read as the owner).
create function test_helpers.last_audit(p_entity text, p_id text) returns ops.audit_log language sql stable as $$
  select * from ops.audit_log where entity_type = p_entity and entity_id = p_id order by id desc limit 1
$$;

-- ---- 1. require_staff ----
do $$
declare p record; st text; msg text; r record;
begin
  -- Every non-staff persona is refused with 42501, for a read and for a write.
  for p in select * from test_helpers.personas where role is null loop
    perform set_config('request.jwt.claims', p.claims, true);
    st := test_helpers.state($q$select * from app_auth.require_staff('overview', 'r')$q$);
    if st <> '42501' then raise exception 'CRITICAL: require_staff let % read (state %)', p.who, coalesce(nullif(st, ''), 'ok'); end if;
    st := test_helpers.state($q$select * from app_auth.require_staff('catalogue', 'w')$q$);
    if st <> '42501' then raise exception 'CRITICAL: require_staff let % write (state %)', p.who, coalesce(nullif(st, ''), 'ok'); end if;
  end loop;
  -- No claims at all (the setting unset, or empty).
  perform set_config('request.jwt.claims', '', true);
  st := test_helpers.state($q$select * from app_auth.require_staff('overview', 'r')$q$);
  if st <> '42501' then raise exception 'CRITICAL: require_staff with no claims: state %', coalesce(nullif(st, ''), 'ok'); end if;

  -- The messages say which check failed.
  perform set_config('request.jwt.claims', (select claims from test_helpers.personas where who = 'aal1 superadmin'), true);
  msg := test_helpers.try($q$select * from app_auth.require_staff('overview', 'r')$q$);
  if msg not like '%aal2%' then raise exception 'FAIL: aal1 message: %', msg; end if;
  perform set_config('request.jwt.claims', (select claims from test_helpers.personas where who = 'switched-off superadmin'), true);
  msg := test_helpers.try($q$select * from app_auth.require_staff('overview', 'r')$q$);
  if msg not like '%switched off%' then raise exception 'FAIL: switched-off message: %', msg; end if;
  perform set_config('request.jwt.claims', (select claims from test_helpers.personas where who = 'no profile'), true);
  msg := test_helpers.try($q$select * from app_auth.require_staff('overview', 'r')$q$);
  if msg not like '%no staff profile%' then raise exception 'FAIL: no-profile message: %', msg; end if;
  perform set_config('request.jwt.claims', (select claims from test_helpers.personas where who = 'brand user'), true);
  msg := test_helpers.try($q$select * from app_auth.require_staff('overview', 'r')$q$);
  if msg not like '%not a staff member%' then raise exception 'FAIL: brand-user message: %', msg; end if;

  -- An unknown area or action is a programming error, for anyone.
  perform set_config('request.jwt.claims', (select claims from test_helpers.personas where who = 'superadmin'), true);
  foreach st in array array[
      $q$select * from app_auth.require_staff('nowhere', 'r')$q$, $q$select * from app_auth.require_staff(null, 'r')$q$,
      $q$select * from app_auth.require_staff('overview', 'rw')$q$, $q$select * from app_auth.require_staff('overview', null)$q$,
      $q$select * from app_auth.require_staff('overview', 'W')$q$] loop
    if test_helpers.state(st) <> '22023' then raise exception 'FAIL: % is not refused as a bad argument', st; end if;
  end loop;

  -- It returns the caller's id and role.
  select * into r from app_auth.require_staff('catalogue', 'w');
  if r.user_id is distinct from '00000000-0000-0000-0000-0000000033b0'::uuid or r.role is distinct from 'superadmin' then
    raise exception 'FAIL: require_staff returned % %', r.user_id, r.role;
  end if;
  raise notice 'PASS: require_staff refuses aal1, missing and null aal, a non-user role, no sub, empty and no claims, a switched-off profile, no profile and a brand user (42501), and bad areas and actions (22023)';
end $$;

-- Each of the ten roles against one allowed and one refused area, typed from the owner's table.
do $$
declare c record; st text;
begin
  for c in select * from (values
      ('superadmin', 'catalogue', 'w', true),  ('superadmin', 'changes',   'w', false),
      ('ops',        'catalogue', 'w', true),  ('ops',        'prices',    'w', false),
      ('sales',      'clients',   'w', true),  ('sales',      'catalogue', 'w', false),
      ('finance',    'finance',   'w', true),  ('finance',    'catalogue', 'r', false),
      ('artist',     'catalogue', 'w', true),  ('artist',     'clients',   'w', false),
      ('tech',       'system',    'w', true),  ('tech',       'leads',     'r', false),
      ('advisor',    'finance',   'r', true),  ('advisor',    'catalogue', 'w', false),
      ('marketing',  'brochures', 'w', true),  ('marketing',  'catalogue', 'w', false),
      ('hr',         'staff',     'w', true),  ('hr',         'clients',   'r', false),
      ('read_only',  'overview',  'r', true),  ('read_only',  'overview',  'w', false)
    ) v(who, area, action, allowed) loop
    perform set_config('request.jwt.claims', (select claims from test_helpers.personas where who = c.who), true);
    st := test_helpers.state(format('select * from app_auth.require_staff(%L, %L)', c.area, c.action));
    if c.allowed and st <> '' then
      raise exception 'FAIL: require_staff refused % %/% (state %)', c.who, c.area, c.action, st;
    elsif not c.allowed and st <> '42501' then
      raise exception 'CRITICAL: require_staff let % %/% through (state %)', c.who, c.area, c.action, coalesce(nullif(st, ''), 'ok');
    end if;
  end loop;
  raise notice 'PASS: each of the ten roles is allowed one area and refused another, as the owner''s table says';
end $$;

-- Every role x area x action agrees with A2's table (app_auth.role_area_access, which test 0028
-- checks cell by cell against the owner's).
do $$
declare p record; x record; a text; st text; want boolean;
begin
  for p in select * from test_helpers.personas where role is not null loop
    perform set_config('request.jwt.claims', p.claims, true);
    for x in select * from app_auth.role_area_access where role::text = p.role loop
      foreach a in array array['r', 'w'] loop
        want := case a when 'r' then x.access in ('r', 'rw') else x.access = 'rw' end;
        st := test_helpers.state(format('select * from app_auth.require_staff(%L, %L)', x.area, a));
        if (st = '') is distinct from want or (not want and st <> '42501') then
          raise exception 'CRITICAL: require_staff(%, %) for % is state % (want %)', x.area, a, p.who, coalesce(nullif(st, ''), 'ok'), want;
        end if;
      end loop;
    end loop;
  end loop;
  raise notice 'PASS: require_staff agrees with the role x area table for all 300 role x area x action cells';
end $$;

-- ---- 2. the rate limit ----
savepoint rate;
do $$
declare lim int := app_auth.staff_write_limit(); i int; st text; n int;
begin
  if lim <> 60 then raise exception 'FAIL: the write limit is % a minute (want 60)', lim; end if;
  perform set_config('request.jwt.claims', (select claims from test_helpers.personas where who = 'ops'), true);
  for i in 1 .. lim loop
    if app_auth.take_staff_write() <> i then raise exception 'FAIL: write % counted wrong', i; end if;
  end loop;
  st := test_helpers.state('select app_auth.take_staff_write()');
  if st <> 'PT429' then raise exception 'CRITICAL: write % of % a minute was not refused (state %)', lim + 1, lim, coalesce(nullif(st, ''), 'ok'); end if;
  st := test_helpers.state('select app_auth.take_staff_write()');
  if st <> 'PT429' then raise exception 'CRITICAL: a refused write freed a slot (state %)', coalesce(nullif(st, ''), 'ok'); end if;
  -- Per user: another person still has the whole minute.
  perform set_config('request.jwt.claims', (select claims from test_helpers.personas where who = 'artist'), true);
  if app_auth.take_staff_write() <> 1 then raise exception 'FAIL: the limit is not per user'; end if;
  -- A closed window is cleared by the next call (anyone's), with no timer.
  insert into app_auth.staff_write_hits (user_id, window_start, hits)
  values ('00000000-0000-0000-0000-0000000033b5', now() - interval '2 minutes', 7);
  perform app_auth.take_staff_write();
  select count(*) into n from app_auth.staff_write_hits where window_start < date_trunc('minute', now());
  if n <> 0 then raise exception 'FAIL: % closed window(s) left after a call', n; end if;
  -- No user, no count.
  perform set_config('request.jwt.claims', '{}', true);
  if test_helpers.state('select app_auth.take_staff_write()') <> '42501' then raise exception 'FAIL: take_staff_write counted for no user'; end if;
  raise notice 'PASS: % writes a minute per user, the next raises PT429 (and stays refused), and the same call clears closed windows', lim;
end $$;
rollback to savepoint rate;

-- ---- 3. audit_context ----
do $$
declare got text;
begin
  perform set_config('request.jwt.claims', (select claims from test_helpers.personas where who = 'ops'), true);
  got := app_auth.audit_context('trace-0033-abcdef');
  if got is distinct from 'trace-0033-abcdef' or current_setting('app.trace_id', true) <> 'trace-0033-abcdef' then
    raise exception 'FAIL: a valid trace id was not kept (%)', got;
  end if;
  got := app_auth.audit_context('bad trace id; drop');
  if got is not null or current_setting('app.trace_id', true) <> '' then raise exception 'FAIL: a bad trace id was kept'; end if;
  perform set_config('request.headers', '{"x-trace-id":"header-trace-0033"}', true);
  got := app_auth.audit_context(null);
  if got is distinct from 'header-trace-0033' then raise exception 'FAIL: the X-Trace-Id header was not used (%)', got; end if;
  perform set_config('request.headers', '{"x-trace-id":"x"}', true);
  if app_auth.audit_context(null) is not null then raise exception 'FAIL: a too-short header trace id was kept'; end if;
  perform set_config('request.headers', '', true);
  perform set_config('request.jwt.claims', '{}', true);
  if test_helpers.state($q$select app_auth.audit_context('trace-0033-abcdef')$q$) <> '42501' then
    raise exception 'CRITICAL: audit_context let a write with no actor through';
  end if;
  raise notice 'PASS: audit_context keeps a valid trace id (argument or header), drops a bad one, and refuses no actor';
end $$;

-- ---- 4. the RPCs ----
-- 4a. admin_soft_delete, model: artist (catalogue rw) succeeds; sales (catalogue r), aal1, a brand
--     user and anon fail.
do $$
declare got jsonb; st text; a ops.audit_log;
begin
  foreach st in array array['sales', 'aal1 superadmin', 'brand user', 'no profile', 'superadmin, no aal', 'empty claims'] loop
    perform test_helpers.be(st);
    if test_helpers.state($q$select public.admin_soft_delete('model', '00000000-0000-0000-0000-0000000033e1')$q$) <> '42501' then
      raise exception 'CRITICAL: % soft-deleted a model', st;
    end if;
    perform test_helpers.back();
  end loop;
  perform test_helpers.be('anon');
  if test_helpers.state($q$select public.admin_soft_delete('model', '00000000-0000-0000-0000-0000000033e1')$q$) <> '42501' then
    raise exception 'CRITICAL: anon reached admin_soft_delete';
  end if;
  perform test_helpers.back();
  if (select deleted_at from public.models where id = '00000000-0000-0000-0000-0000000033e1') is not null then
    raise exception 'CRITICAL: a refused call soft-deleted the model';
  end if;

  perform test_helpers.be('artist');
  got := public.admin_soft_delete('model', '00000000-0000-0000-0000-0000000033e1', 'trace-0033-model-del');
  perform test_helpers.back();
  if got ->> 'id' <> '00000000-0000-0000-0000-0000000033e1' or got ->> 'deleted_at' is null
     or (got ->> 'deleted_by')::uuid is distinct from test_helpers.uid('artist') then
    raise exception 'FAIL: admin_soft_delete returned %', got;
  end if;
  a := test_helpers.last_audit('public.models', '00000000-0000-0000-0000-0000000033e1');
  if a.actor_id is distinct from test_helpers.uid('artist') or a.action <> 'update' or a.area <> 'catalogue'
     or a.before ->> 'deleted_at' is not null or a.after ->> 'deleted_at' is null
     or (a.after ->> 'deleted_by')::uuid is distinct from test_helpers.uid('artist')
     or a.trace_id is distinct from 'trace-0033-model-del' then
    raise exception 'CRITICAL: the model soft delete''s audit row is wrong: actor %, action %, area %, before %, after %, trace %',
      a.actor_id, a.action, a.area, a.before, a.after, a.trace_id;
  end if;

  -- Again: a no-op that returns the row as it is, and writes no audit row.
  perform test_helpers.be('ops');
  got := public.admin_soft_delete('model', '00000000-0000-0000-0000-0000000033e1');
  perform test_helpers.back();
  if (got ->> 'deleted_by')::uuid is distinct from test_helpers.uid('artist')
     or (test_helpers.last_audit('public.models', '00000000-0000-0000-0000-0000000033e1')).id <> a.id then
    raise exception 'FAIL: a second soft delete changed the row or wrote an audit row';
  end if;
  raise notice 'PASS: admin_soft_delete(model): artist succeeds with the row and an audit row (actor, area, before, after, trace); sales, aal1, a brand user, no profile, no aal, empty claims and anon are refused; a repeat is a no-op';
end $$;

-- 4b. admin_soft_delete, brand: sales (clients rw) succeeds; artist (clients none) and aal1 fail;
--     a live brand and a published model are refused; bad arguments are refused.
do $$
declare got jsonb; st text; a ops.audit_log;
begin
  foreach st in array array['artist', 'aal1 superadmin', 'read_only'] loop
    perform test_helpers.be(st);
    if test_helpers.state($q$select public.admin_soft_delete('brand', '00000000-0000-0000-0000-0000000033f1')$q$) <> '42501' then
      raise exception 'CRITICAL: % soft-deleted a brand', st;
    end if;
    perform test_helpers.back();
  end loop;

  perform test_helpers.be('sales');
  if test_helpers.state($q$select public.admin_soft_delete('brand', '00000000-0000-0000-0000-0000000033f2')$q$) <> 'PT409' then
    raise exception 'FAIL: a live brand was soft-deleted';
  end if;
  if test_helpers.state($q$select public.admin_soft_delete('Brand', '00000000-0000-0000-0000-0000000033f1')$q$) <> '22023'
     or test_helpers.state($q$select public.admin_soft_delete('brands', '00000000-0000-0000-0000-0000000033f1')$q$) <> '22023'
     or test_helpers.state($q$select public.admin_soft_delete('public.brands', '00000000-0000-0000-0000-0000000033f1')$q$) <> '22023'
     or test_helpers.state($q$select public.admin_soft_delete('profile', '00000000-0000-0000-0000-0000000033f1')$q$) <> '22023'
     or test_helpers.state($q$select public.admin_soft_delete(null, '00000000-0000-0000-0000-0000000033f1')$q$) <> '22023' then
    raise exception 'CRITICAL: an unknown entity was not refused';
  end if;
  if test_helpers.state($q$select public.admin_soft_delete('brand', null)$q$) <> '22023' then
    raise exception 'FAIL: a null id was not refused';
  end if;
  if test_helpers.state($q$select public.admin_soft_delete('brand', '00000000-0000-0000-0000-0000000033ff')$q$) <> 'PT404' then
    raise exception 'FAIL: an unknown id was not refused';
  end if;
  got := public.admin_soft_delete('brand', '00000000-0000-0000-0000-0000000033f1', 'trace-0033-brand-del');
  perform test_helpers.back();

  perform test_helpers.be('ops');
  if test_helpers.state($q$select public.admin_soft_delete('model', '00000000-0000-0000-0000-0000000033e2')$q$) <> 'PT409' then
    raise exception 'FAIL: a published model was soft-deleted';
  end if;
  perform test_helpers.back();

  if got ->> 'deleted_at' is null or (got ->> 'deleted_by')::uuid is distinct from test_helpers.uid('sales') then
    raise exception 'FAIL: admin_soft_delete(brand) returned %', got;
  end if;
  a := test_helpers.last_audit('public.brands', '00000000-0000-0000-0000-0000000033f1');
  if a.actor_id is distinct from test_helpers.uid('sales') or a.area <> 'clients' or a.action <> 'update'
     or a.before ->> 'deleted_at' is not null or a.after ->> 'deleted_at' is null
     or a.trace_id is distinct from 'trace-0033-brand-del' or a.after ? 'name' then
    raise exception 'CRITICAL: the brand soft delete''s audit row is wrong: %', row_to_json(a);
  end if;
  raise notice 'PASS: admin_soft_delete(brand): sales succeeds with an audit row; artist, aal1 and read_only are refused; a live brand and a published model are refused (PT409); unknown entities (22023), a null id (22023) and an unknown id (PT404) are refused';
end $$;

-- ---- 5. soft-deleted rows are hidden; the recycle bin shows them; restore ----
-- SELECT is granted here for the policy check only (live doesn't grant it yet: a later PR will).
savepoint policies;
grant select on public.brands, public.models to authenticated;
do $$
declare n int; st text;
begin
  -- Hidden from staff (any role) and from the owning brand's user.
  foreach st in array array['superadmin', 'ops', 'read_only', 'brand user'] loop
    perform test_helpers.be(st);
    select count(*) into n from public.models where id = '00000000-0000-0000-0000-0000000033e1';
    if n <> 0 then raise exception 'CRITICAL: % reads a soft-deleted model', st; end if;
    select count(*) into n from public.brands where id = '00000000-0000-0000-0000-0000000033f1';
    if n <> 0 then raise exception 'CRITICAL: % reads a soft-deleted brand', st; end if;
    perform test_helpers.back();
  end loop;
  -- Not blind: the same reader sees a model that isn't deleted.
  perform test_helpers.be('ops');
  select count(*) into n from public.models where id = '00000000-0000-0000-0000-0000000033e3';
  perform test_helpers.back();
  if n <> 1 then raise exception 'FAIL: ops can''t read a model that isn''t deleted (the check is blind)'; end if;

  -- The recycle bin: staff who can read the area; nobody else.
  perform test_helpers.be('read_only');
  select count(*) into n from public.admin_recycle_bin('model') where id = '00000000-0000-0000-0000-0000000033e1';
  if n <> 1 then raise exception 'FAIL: the recycle bin doesn''t show the deleted model to read_only'; end if;
  select count(*) into n from public.admin_recycle_bin('brand') where id = '00000000-0000-0000-0000-0000000033f1'
     and purge_after = deleted_at + interval '30 days';
  if n <> 1 then raise exception 'FAIL: the recycle bin doesn''t show the deleted brand'; end if;
  select count(*) into n from public.admin_recycle_bin('model') where deleted_at is null;
  if n <> 0 then raise exception 'FAIL: the recycle bin shows a row that isn''t deleted'; end if;
  perform test_helpers.back();
  foreach st in array array['brand user', 'aal1 superadmin', 'no profile', 'hr'] loop
    perform test_helpers.be(st);
    if test_helpers.state($q$select * from public.admin_recycle_bin('model')$q$) <> '42501' then
      raise exception 'CRITICAL: % read the model recycle bin', st;
    end if;
    perform test_helpers.back();
  end loop;
  perform test_helpers.be('anon');
  if test_helpers.state($q$select * from public.admin_recycle_bin('brand')$q$) <> '42501' then
    raise exception 'CRITICAL: anon read the recycle bin';
  end if;
  perform test_helpers.back();
  perform test_helpers.be('superadmin');
  if test_helpers.state($q$select * from public.admin_recycle_bin('profile')$q$) <> '22023' then
    raise exception 'FAIL: the recycle bin took an unknown entity';
  end if;
  perform test_helpers.back();
  raise notice 'PASS: a soft-deleted brand or model is hidden from staff and its brand; the recycle bin shows it to staff who can read the area, and refuses a brand user, aal1, no profile, a role without the area and anon';
end $$;

-- admin_restore: a model of a deleted brand is refused; the brand comes back, then the model.
do $$
declare got jsonb; st text; a ops.audit_log; n int;
begin
  foreach st in array array['sales', 'aal1 superadmin', 'brand user'] loop
    perform test_helpers.be(st);
    if test_helpers.state($q$select public.admin_restore('model', '00000000-0000-0000-0000-0000000033e1')$q$) <> '42501' then
      raise exception 'CRITICAL: % restored a model', st;
    end if;
    perform test_helpers.back();
  end loop;
  perform test_helpers.be('anon');
  if test_helpers.state($q$select public.admin_restore('model', '00000000-0000-0000-0000-0000000033e1')$q$) <> '42501' then
    raise exception 'CRITICAL: anon reached admin_restore';
  end if;
  perform test_helpers.back();

  perform test_helpers.be('tech');
  if test_helpers.state($q$select public.admin_restore('model', '00000000-0000-0000-0000-0000000033e1')$q$) <> 'PT409' then
    raise exception 'FAIL: a model was restored under a deleted brand';
  end if;
  if test_helpers.state($q$select public.admin_restore('car', '00000000-0000-0000-0000-0000000033e1')$q$) <> '22023'
     or test_helpers.state($q$select public.admin_restore('model', null)$q$) <> '22023'
     or test_helpers.state($q$select public.admin_restore('model', '00000000-0000-0000-0000-0000000033ff')$q$) <> 'PT404' then
    raise exception 'FAIL: admin_restore took a bad argument';
  end if;
  perform test_helpers.back();

  perform test_helpers.be('ops');
  got := public.admin_restore('brand', '00000000-0000-0000-0000-0000000033f1', 'trace-0033-brand-back');
  perform test_helpers.back();
  if got ->> 'deleted_at' is not null or got ->> 'deleted_by' is not null then raise exception 'FAIL: the brand restore returned %', got; end if;
  a := test_helpers.last_audit('public.brands', '00000000-0000-0000-0000-0000000033f1');
  if a.actor_id is distinct from test_helpers.uid('ops') or a.before ->> 'deleted_at' is null or a.after ->> 'deleted_at' is not null
     or a.trace_id is distinct from 'trace-0033-brand-back' then
    raise exception 'CRITICAL: the brand restore''s audit row is wrong: %', row_to_json(a);
  end if;

  perform test_helpers.be('tech');
  got := public.admin_restore('model', '00000000-0000-0000-0000-0000000033e1', 'trace-0033-model-back');
  perform test_helpers.back();
  if got ->> 'deleted_at' is not null then raise exception 'FAIL: the model restore returned %', got; end if;
  a := test_helpers.last_audit('public.models', '00000000-0000-0000-0000-0000000033e1');
  if a.actor_id is distinct from test_helpers.uid('tech') or a.before ->> 'deleted_at' is null or a.after ->> 'deleted_at' is not null
     or (a.before ->> 'deleted_by')::uuid is distinct from test_helpers.uid('artist') or a.after ->> 'deleted_by' is not null
     or a.trace_id is distinct from 'trace-0033-model-back' then
    raise exception 'CRITICAL: the model restore''s audit row is wrong: %', row_to_json(a);
  end if;

  -- Back in every read.
  perform test_helpers.be('read_only');
  select count(*) into n from public.models where id = '00000000-0000-0000-0000-0000000033e1';
  if n <> 1 then raise exception 'FAIL: a restored model is still hidden'; end if;
  perform test_helpers.back();
  -- A restore of a row that isn't deleted is a no-op.
  perform test_helpers.be('ops');
  got := public.admin_restore('model', '00000000-0000-0000-0000-0000000033e1');
  perform test_helpers.back();
  if (test_helpers.last_audit('public.models', '00000000-0000-0000-0000-0000000033e1')).id <> a.id then
    raise exception 'FAIL: a restore of a row that isn''t deleted wrote an audit row';
  end if;
  raise notice 'PASS: admin_restore: a model under a deleted brand is refused (PT409); the brand then the model come back, each with its audit row; sales, aal1, a brand user and anon are refused; bad arguments are refused; a repeat is a no-op';
end $$;
rollback to savepoint policies;

-- 4c. admin_set_brand_link_market: the clients area.
do $$
declare got jsonb; st text; a ops.audit_log; v text;
begin
  foreach st in array array['artist', 'tech', 'read_only', 'finance', 'aal1 superadmin', 'brand user', 'no profile'] loop
    perform test_helpers.be(st);
    if test_helpers.state($q$select public.admin_set_brand_link_market('00000000-0000-0000-0000-0000000033d1', 'brand-33-one', 'eg')$q$) <> '42501' then
      raise exception 'CRITICAL: % set a brand link''s market', st;
    end if;
    perform test_helpers.back();
  end loop;
  perform test_helpers.be('anon');
  if test_helpers.state($q$select public.admin_set_brand_link_market('00000000-0000-0000-0000-0000000033d1', 'brand-33-one', 'eg')$q$) <> '42501' then
    raise exception 'CRITICAL: anon reached admin_set_brand_link_market';
  end if;
  perform test_helpers.back();

  perform test_helpers.be('sales');
  -- Bad markets: the check constraint's rule, refused before the write.
  foreach v in array array['GLOBAL', 'Eg', 'internal', 'company', 'global', 'a', 'eg-1', 'e g', '', 'abcdefghijklm', 'eg1', 'ég', E'eg\n'] loop
    st := test_helpers.state(format('select public.admin_set_brand_link_market(%L, %L, %L)',
                                    '00000000-0000-0000-0000-0000000033d1', 'brand-33-one', v));
    if st <> '22023' then raise exception 'CRITICAL: market % was not refused (state %)', quote_literal(v), coalesce(nullif(st, ''), 'ok'); end if;
  end loop;
  if test_helpers.state($q$select public.admin_set_brand_link_market(null, 'brand-33-one', 'eg')$q$) <> '22023'
     or test_helpers.state($q$select public.admin_set_brand_link_market('00000000-0000-0000-0000-0000000033d1', null, 'eg')$q$) <> '22023'
     or test_helpers.state($q$select public.admin_set_brand_link_market('00000000-0000-0000-0000-0000000033d1', '', 'eg')$q$) <> '22023'
     or test_helpers.state($q$select public.admin_set_brand_link_market('00000000-0000-0000-0000-0000000033d1', 'brand-33-two', 'eg')$q$) <> 'PT404' then
    raise exception 'FAIL: a bad organisation or brand id was not refused';
  end if;
  got := public.admin_set_brand_link_market('00000000-0000-0000-0000-0000000033d1', 'brand-33-one', 'eg', 'trace-0033-market');
  perform test_helpers.back();
  if got ->> 'market' <> 'eg' or got ->> 'brand_id' <> 'brand-33-one' then raise exception 'FAIL: the market RPC returned %', got; end if;
  a := test_helpers.last_audit('accounts.organisation_brands', '00000000-0000-0000-0000-0000000033d1:brand-33-one');
  if a.actor_id is distinct from test_helpers.uid('sales') or a.area <> 'clients' or a.action <> 'update'
     or a.before ->> 'market' is not null or a.after ->> 'market' <> 'eg' or a.trace_id is distinct from 'trace-0033-market' then
    raise exception 'CRITICAL: the market change''s audit row is wrong: %', row_to_json(a);
  end if;

  -- The longest and a cleared value; ops (clients rw) too.
  perform test_helpers.be('ops');
  got := public.admin_set_brand_link_market('00000000-0000-0000-0000-0000000033d1', 'brand-33-one', 'abcdefghijkl');
  got := public.admin_set_brand_link_market('00000000-0000-0000-0000-0000000033d1', 'brand-33-one', null);
  perform test_helpers.back();
  if got ->> 'market' is not null then raise exception 'FAIL: the market was not cleared'; end if;
  a := test_helpers.last_audit('accounts.organisation_brands', '00000000-0000-0000-0000-0000000033d1:brand-33-one');
  if a.actor_id is distinct from test_helpers.uid('ops') or a.before ->> 'market' <> 'abcdefghijkl' or a.after ->> 'market' is not null then
    raise exception 'CRITICAL: the market clear''s audit row is wrong: %', row_to_json(a);
  end if;
  raise notice 'PASS: admin_set_brand_link_market: sales and ops set and clear it, with audit rows; seven refused personas and anon fail; 13 bad markets, a bad organisation or brand id are refused';
end $$;

-- 4d. Each RPC's rate limit trips at limit + 1 (each in its own savepoint, so counts start at 0).
savepoint rl_delete;
do $$
declare i int; lim int := app_auth.staff_write_limit();
begin
  delete from app_auth.staff_write_hits;  -- the counts of the sections above
  perform test_helpers.be('artist');
  for i in 1 .. lim loop
    perform public.admin_soft_delete('model', '00000000-0000-0000-0000-0000000033e3');
  end loop;
  if test_helpers.state($q$select public.admin_soft_delete('model', '00000000-0000-0000-0000-0000000033e3')$q$) <> 'PT429' then
    raise exception 'CRITICAL: admin_soft_delete call % was not rate-limited', lim + 1;
  end if;
  perform test_helpers.back();
  raise notice 'PASS: admin_soft_delete trips the rate limit at % calls', lim + 1;
end $$;
rollback to savepoint rl_delete;
savepoint rl_restore;
do $$
declare i int; lim int := app_auth.staff_write_limit();
begin
  delete from app_auth.staff_write_hits;  -- the counts of the sections above
  perform test_helpers.be('artist');
  for i in 1 .. lim loop
    perform public.admin_restore('model', '00000000-0000-0000-0000-0000000033e3');
  end loop;
  if test_helpers.state($q$select public.admin_restore('model', '00000000-0000-0000-0000-0000000033e3')$q$) <> 'PT429' then
    raise exception 'CRITICAL: admin_restore call % was not rate-limited', lim + 1;
  end if;
  perform test_helpers.back();
  raise notice 'PASS: admin_restore trips the rate limit at % calls', lim + 1;
end $$;
rollback to savepoint rl_restore;
savepoint rl_market;
do $$
declare i int; lim int := app_auth.staff_write_limit();
begin
  delete from app_auth.staff_write_hits;  -- the counts of the sections above
  perform test_helpers.be('sales');
  for i in 1 .. lim loop
    perform public.admin_set_brand_link_market('00000000-0000-0000-0000-0000000033d1', 'brand-33-one',
                                               case when i % 2 = 0 then 'eg' else 'ae' end);
  end loop;
  if test_helpers.state($q$select public.admin_set_brand_link_market('00000000-0000-0000-0000-0000000033d1', 'brand-33-one', 'sa')$q$) <> 'PT429' then
    raise exception 'CRITICAL: admin_set_brand_link_market call % was not rate-limited', lim + 1;
  end if;
  perform test_helpers.back();
  raise notice 'PASS: admin_set_brand_link_market trips the rate limit at % calls', lim + 1;
end $$;
rollback to savepoint rl_market;

-- ---- 6. no table DML for browsers ----
do $$
declare bad text;
begin
  select string_agg(format('%s %s on %s.%s', grantee, privilege, object_schema, object_name), '; ') into bad
    from app_auth.browser_table_dml();
  if bad is not null then raise exception 'CRITICAL: a browser can write: %', bad; end if;

  -- Independently: every relation in public and catalog, and every one in the adopted schemas
  -- but the Studio's (DB-1's adopted_exposure is what knows them: it reports nothing at all).
  select string_agg(format('%s %s on %s', r.r, p.p, c.oid::regclass), '; ') into bad
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    cross join (values ('anon'), ('authenticated')) r(r)
    cross join (values ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) p(p)
   where n.nspname in ('public', 'catalog') and c.relkind in ('r', 'p', 'v', 'm', 'f')
     and (has_table_privilege(r.r, c.oid, p.p)
          or (p.p in ('INSERT', 'UPDATE') and has_any_column_privilege(r.r, c.oid, p.p)));
  if bad is not null then raise exception 'CRITICAL: a browser can write: %', bad; end if;
  select string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; ') into bad
    from app_auth.adopted_exposure();
  if bad is not null then raise exception 'CRITICAL: the adopted schemas are exposed: %', bad; end if;
  raise notice 'PASS: anon and authenticated hold no INSERT, UPDATE, DELETE or TRUNCATE on any table in public, accounts, ops, analytics, brochures or catalog';
end $$;

-- Not blind: a table grant, a column grant, and a grant to PUBLIC are each found.
savepoint not_blind;
create table public.t33_scratch (id int);
grant insert on public.t33_scratch to authenticated;
grant update (id) on public.brands to anon;
grant truncate on ops.alerts to public;
do $$
declare n int;
begin
  select count(*) into n from app_auth.browser_table_dml()
   where (object_schema, object_name, grantee, privilege) in
         (('public', 't33_scratch', 'authenticated', 'INSERT'), ('public', 'brands', 'anon', 'UPDATE'),
          ('ops', 'alerts', 'anon', 'TRUNCATE'), ('ops', 'alerts', 'authenticated', 'TRUNCATE'));
  if n <> 4 then raise exception 'CRITICAL: browser_table_dml() is blind (% of 4 grants found)', n; end if;
  raise notice 'PASS: browser_table_dml() finds a table grant, a column grant and a grant to PUBLIC';
end $$;
rollback to savepoint not_blind;

-- Direct writes as authenticated (a superadmin at aal2) and anon fail at the grant layer, on every
-- table the RPCs write and their neighbours.
do $$
declare who text; s text; st text;
begin
  foreach who in array array['superadmin', 'anon'] loop
    perform test_helpers.be(who);
    foreach s in array array[
        $q$insert into public.brands (slug, name) values ('x33', 'x')$q$,
        $q$update public.brands set name = 'x' where true$q$,
        $q$delete from public.brands where true$q$,
        $q$truncate public.brands cascade$q$,
        $q$insert into public.models (brand_id, slug, name_en, name_ar) values ('00000000-0000-0000-0000-0000000033f1', 'x', 'x', 'x')$q$,
        $q$update public.models set deleted_at = now() where true$q$,
        $q$delete from public.models where true$q$,
        $q$truncate public.models cascade$q$,
        $q$update public.profiles set active = false where true$q$,
        $q$update accounts.organisation_brands set market = 'eg' where true$q$,
        $q$delete from accounts.organisation_brands where true$q$,
        $q$insert into ops.audit_log (actor, action, target) values ('x', 'x', 'x')$q$,
        $q$insert into app_auth.staff_write_hits (user_id, window_start, hits) values (gen_random_uuid(), now(), 1)$q$,
        $q$delete from public.leads where true$q$,
        $q$truncate public.invoices cascade$q$] loop
      st := test_helpers.state(s);
      if st <> '42501' then raise exception 'CRITICAL: % ran "%" (state %)', who, s, coalesce(nullif(st, ''), 'ok'); end if;
    end loop;
    perform test_helpers.back();
  end loop;
  raise notice 'PASS: direct INSERT, UPDATE, DELETE and TRUNCATE as a superadmin''s token and as anon are refused at the grant layer';
end $$;

-- ---- 7. the service role: what it can and can't touch directly ----
-- Asserted: it holds nothing on the two app_auth tables A4a reads (staff_write_hits,
-- audited_tables), and an UPDATE attempt agrees with what the grants say. The rest (its privileges
-- on Engine and adopted tables, which come from the default privileges in force when each table was
-- made, not from A4a) is printed for the PR, not asserted.
do $$
declare t text; cols text; st text; can boolean; line text := ''; s text;
begin
  foreach t in array array['public.brands', 'public.models', 'public.leads', 'public.invoices', 'public.profiles',
                           'accounts.organisation_brands', 'ops.audit_log', 'app_auth.staff_write_hits',
                           'app_auth.audited_tables'] loop
    select string_agg(p, ',') into cols
      from unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p
     where has_table_privilege('service_role', t, p)
        or (p in ('SELECT', 'INSERT', 'UPDATE') and has_any_column_privilege('service_role', t, p));
    -- The named grant decides; the attempt (rolled back) must agree.
    can := has_table_privilege('service_role', t, 'UPDATE') or has_any_column_privilege('service_role', t, 'UPDATE');
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    execute 'set local role service_role';
    s := case t
           when 'public.brands' then $q$update public.brands set slug = slug where id = '00000000-0000-0000-0000-0000000033f3'$q$
           when 'public.models' then $q$update public.models set slug = slug where id = '00000000-0000-0000-0000-0000000033e3'$q$
           when 'public.leads' then $q$update public.leads set city = city where false$q$
           when 'public.invoices' then $q$update public.invoices set currency = currency where false$q$
           when 'public.profiles' then $q$update public.profiles set display_name = display_name where false$q$
           when 'accounts.organisation_brands' then $q$update accounts.organisation_brands set market = market where false$q$
           when 'ops.audit_log' then $q$update ops.audit_log set action = action where false$q$
           when 'app_auth.staff_write_hits' then $q$update app_auth.staff_write_hits set hits = hits where false$q$
           else $q$update app_auth.audited_tables set area = area where false$q$
         end;
    st := test_helpers.state(s);
    execute 'reset role';
    if can and st = '42501' then raise exception 'FAIL: service_role holds UPDATE on % but was refused', t; end if;
    if not can and st <> '42501' then raise exception 'CRITICAL: service_role updated % with no grant naming it (state %)', t, coalesce(nullif(st, ''), 'ok'); end if;
    line := line || format(E'\n  %-30s %s', t, coalesce(cols, 'nothing'));
  end loop;
  perform set_config('request.jwt.claims', '', true);
  if has_table_privilege('service_role', 'app_auth.staff_write_hits', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
     or has_table_privilege('service_role', 'app_auth.audited_tables', 'INSERT, UPDATE, DELETE, TRUNCATE') then
    raise exception 'CRITICAL: service_role holds a privilege on app_auth.staff_write_hits or can write app_auth.audited_tables';
  end if;
  raise notice 'PASS: service_role writes only where a grant names it; its privileges after A4a:%', line;
end $$;

-- ---- 8. the new functions: owner, SECURITY DEFINER, search_path, EXECUTE ----
do $$
declare f record; bad text := ''; line text := ''; who text;
begin
  for f in
    select p.oid, p.oid::regprocedure::text as sig, pg_get_userbyid(p.proowner) as owner, p.prosecdef,
           coalesce(array_to_string(p.proconfig, ','), '') as config,
           coalesce((select string_agg(r, ',' order by r) from unnest(array['anon', 'authenticated', 'service_role']) r
                      where has_function_privilege(r, p.oid, 'EXECUTE')), '') as callers,
           exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') as public_exec,
           v.want_definer, v.want_callers
      from (values
        ('app_auth.require_staff(text,text)',                          true,  ''),
        ('app_auth.staff_write_limit()',                               false, ''),
        ('app_auth.take_staff_write()',                                true,  ''),
        ('app_auth.audit_context(text)',                               true,  ''),
        ('app_auth.browser_table_dml()',                               false, ''),
        ('app_auth.soft_delete_area(text)',                            false, ''),
        ('public.admin_recycle_bin(text)',                             true,  'authenticated'),
        ('public.admin_soft_delete(text,uuid,text)',                   true,  'authenticated'),
        ('public.admin_restore(text,uuid,text)',                       true,  'authenticated'),
        ('public.admin_set_brand_link_market(uuid,text,text,text)',    true,  'authenticated'),
        ('app_auth.slug_rows_elsewhere(text,text)',                    false, ''),
        ('app_auth.purge_soft_deleted(interval)',                      true,  '')
      ) v(sig, want_definer, want_callers)
      join pg_proc p on p.oid = v.sig::regprocedure
  loop
    if f.owner <> 'postgres' then bad := bad || f.sig || ' owner ' || f.owner || '; '; end if;
    if f.prosecdef is distinct from f.want_definer then bad := bad || f.sig || ' security definer ' || f.prosecdef || '; '; end if;
    if f.config <> 'search_path=""' then bad := bad || f.sig || ' config ' || f.config || '; '; end if;
    if f.callers <> f.want_callers then bad := bad || f.sig || ' EXECUTE for ' || f.callers || '; '; end if;
    if f.public_exec then bad := bad || f.sig || ' EXECUTE for PUBLIC; '; end if;
    line := line || format(E'\n  %-58s owner %s, security definer %s, %s, EXECUTE: %s', f.sig, f.owner, f.prosecdef,
                           f.config, coalesce(nullif(f.callers, ''), 'owner only'));
  end loop;
  if bad <> '' then raise exception 'CRITICAL: %', bad; end if;
  raise notice 'PASS: every new function as the migration says:%', line;
end $$;

-- ---- 9. the purge ----
-- Depends on sections 4 and 5 only through f1 and e1: soft-deleted and restored there at this
-- transaction's now(), so neither is old enough for the purge. Every other row it looks at is
-- aged here.
-- Fixtures aged as the owner: deleted 40 days ago (f3-f5, f7-fc; e3, e4, e6-e8) or 5 days ago
-- (f6, e5).
update public.brands set deleted_at = now() - interval '40 days'
 where id in ('00000000-0000-0000-0000-0000000033f3', '00000000-0000-0000-0000-0000000033f4',
              '00000000-0000-0000-0000-0000000033f5', '00000000-0000-0000-0000-0000000033f7',
              '00000000-0000-0000-0000-0000000033f8', '00000000-0000-0000-0000-0000000033f9',
              '00000000-0000-0000-0000-0000000033fa', '00000000-0000-0000-0000-0000000033fb',
              '00000000-0000-0000-0000-0000000033fc', '00000000-0000-0000-0000-0000000033fd',
              '00000000-0000-0000-0000-0000000033fe');
update public.brands set deleted_at = now() - interval '5 days' where id = '00000000-0000-0000-0000-0000000033f6';
update public.models set deleted_at = now() - interval '40 days'
 where id in ('00000000-0000-0000-0000-0000000033e3', '00000000-0000-0000-0000-0000000033e4',
              '00000000-0000-0000-0000-0000000033e6', '00000000-0000-0000-0000-0000000033e7',
              '00000000-0000-0000-0000-0000000033e8', '00000000-0000-0000-0000-0000000033e9',
              '00000000-0000-0000-0000-0000000033ea');
update public.models set deleted_at = now() - interval '5 days' where id = '00000000-0000-0000-0000-0000000033e5';

-- A deleted row can't be put back on a public path by any writer: a deleted brand is never live, a
-- deleted model never published (the checks, so even the owner is refused).
do $$
begin
  if test_helpers.state($q$update public.brands set status = 'live' where id = '00000000-0000-0000-0000-0000000033f6'$q$) <> '23514'
     or test_helpers.state($q$update public.models set publish_state = 'published' where id = '00000000-0000-0000-0000-0000000033e5'$q$) <> '23514' then
    raise exception 'CRITICAL: a soft-deleted brand went live or a soft-deleted model was published';
  end if;
  if test_helpers.state($q$update public.brands set deleted_at = now() where id = '00000000-0000-0000-0000-0000000033f2'$q$) <> '23514' then
    raise exception 'CRITICAL: a live brand was soft-deleted around the RPC';
  end if;
  raise notice 'PASS: a soft-deleted brand can''t go live and a soft-deleted model can''t be published, whoever writes it';
end $$;

-- The slug lookup finds rows keyed by brand (and model) slug in the adopted schemas.
do $$
begin
  if app_auth.slug_rows_elsewhere('brand-33-link') is not true         -- accounts.organisation_brands
     or app_auth.slug_rows_elsewhere('brand-33-oldlead') is not true   -- ops.leads
     or app_auth.slug_rows_elsewhere('brand-33-one', 'm33-health') is not true  -- ops.model_state
     or app_auth.slug_rows_elsewhere('brand-33-clean') is not false
     or app_auth.slug_rows_elsewhere('brand-33-one', 'm33-clean') is not false then
    raise exception 'FAIL: the slug lookup is wrong';
  end if;
  if test_helpers.state($q$select app_auth.slug_rows_elsewhere(null)$q$) <> '22023' then
    raise exception 'FAIL: the slug lookup took a null slug';
  end if;
  raise notice 'PASS: the slug lookup finds slug-keyed rows in accounts and ops (brand, and brand and model) and nothing for a clean slug';
end $$;

-- It finds a varchar key, and fails closed when it can't see every row: it raises rather than
-- answer false, so the purge never deletes on a hidden pointer. Run as two scratch roles that
-- really lack the rights (a revoke from the database owner proves nothing where the owner still
-- reads through pg_read_all_data or BYPASSRLS, as CI's Supabase postgres does, or as a superuser).
-- The first-table query below copies the function's own filter and order
-- (app_auth.slug_rows_elsewhere, migration section 6): change both together.
--   - t33_nosel: no SELECT on the tables it scans;
--   - t33_rls:   SELECT on the first table it scans, which has row-level security, and no BYPASSRLS.
-- The scratch table and roles are rolled back.
do $$
declare st text; msg text; first_rel regclass; first_rls boolean;
begin
  begin
    create table ops.t33_slugs (brand_id varchar(80));
    insert into ops.t33_slugs values ('brand-33-clean');
    if app_auth.slug_rows_elsewhere('brand-33-clean') is not true then
      raise exception 'FAIL: the slug lookup missed a varchar brand_id';
    end if;

    -- The first table the lookup scans (its own filter and order).
    select c.oid::regclass, c.relrowsecurity into first_rel, first_rls
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('accounts', 'analytics', 'brochures', 'ops') and c.relkind in ('r', 'p')
       and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'brand_id' and a.attnum > 0
                     and not a.attisdropped and a.atttypid in ('text'::regtype, 'character varying'::regtype))
     order by n.nspname, c.relname limit 1;
    if not first_rls then raise exception 'FAIL: % has no row-level security (DB-1 says it must)', first_rel; end if;

    create role t33_nosel nologin noinherit;
    create role t33_rls nologin noinherit;
    execute format('grant t33_nosel, t33_rls to %I', current_user);
    grant usage on schema app_auth to t33_nosel, t33_rls;
    grant execute on function app_auth.slug_rows_elsewhere(text, text) to t33_nosel, t33_rls;
    execute format('grant usage on schema %s to t33_rls', (select relnamespace::regnamespace::text from pg_class where oid = first_rel));
    execute format('grant select on %s to t33_rls', first_rel);

    -- No SELECT: raises, naming a table it can't read.
    st := ''; msg := '';
    execute 'set local role t33_nosel';
    begin
      perform app_auth.slug_rows_elsewhere('brand-33-clean');
    exception when others then st := sqlstate; msg := sqlerrm;
    end;
    execute 'reset role';
    if st <> '42501' or msg not like '%can''t read%' then
      raise exception 'CRITICAL: the slug lookup answered for a role that can''t read its tables (state %, %)',
        coalesce(nullif(st, ''), 'ok'), msg;
    end if;

    -- SELECT but row-level security in the way: raises, rather than count the visible rows.
    st := ''; msg := '';
    execute 'set local role t33_rls';
    begin
      perform app_auth.slug_rows_elsewhere('brand-33-clean');
    exception when others then st := sqlstate; msg := sqlerrm;
    end;
    execute 'reset role';
    if st <> '42501' or msg not like '%row-level security%' then
      raise exception 'CRITICAL: the slug lookup answered through row-level security (state %, %)',
        coalesce(nullif(st, ''), 'ok'), msg;
    end if;

    raise exception using errcode = 'T3333';  -- roll the scratch table and roles back
  exception when sqlstate 'T3333' then null;
  end;
  if to_regclass('ops.t33_slugs') is not null or exists (select 1 from pg_roles where rolname in ('t33_nosel', 't33_rls')) then
    raise exception 'FAIL: the scratch table or roles are still there';
  end if;
  raise notice 'PASS: the slug lookup finds a varchar key, and raises (42501) for a reader without SELECT and for one that row-level security would filter';
end $$;

do $$
declare n int; st text; leads_before int; inv_before int; oleads_before int; ainv_before int; r record;
begin
  -- Nobody but the owner can run it.
  foreach st in array array['anon', 'authenticated', 'service_role'] loop
    if has_function_privilege(st, 'app_auth.purge_soft_deleted(interval)', 'EXECUTE') then
      raise exception 'CRITICAL: % can run the purge', st;
    end if;
  end loop;
  if test_helpers.state($q$select * from app_auth.purge_soft_deleted(interval '1 hour')$q$) <> '22023'
     or test_helpers.state($q$select * from app_auth.purge_soft_deleted(null)$q$) <> '22023'
     or test_helpers.state($q$select * from app_auth.purge_soft_deleted(interval '-30 days')$q$) <> '22023' then
    raise exception 'FAIL: the purge took a period under a day';
  end if;

  select count(*) into leads_before from public.leads;
  select count(*) into inv_before from public.invoices;
  select count(*) into oleads_before from ops.leads;
  select count(*) into ainv_before from accounts.invoices;

  for r in select * from app_auth.purge_soft_deleted() loop
    if r.entity = 'model' and (r.deleted, r.archived) is distinct from (1::bigint, 6::bigint) then
      raise exception 'FAIL: the purge counted models % deleted, % archived (want 1, 6)', r.deleted, r.archived;
    end if;
    if r.entity = 'brand' and (r.deleted, r.archived) is distinct from (1::bigint, 10::bigint) then
      raise exception 'FAIL: the purge counted brands % deleted, % archived (want 1, 10)', r.deleted, r.archived;
    end if;
  end loop;

  -- Deleted: the old ones with nothing to keep.
  if exists (select 1 from public.brands where id = '00000000-0000-0000-0000-0000000033f3')
     or exists (select 1 from public.models where id = '00000000-0000-0000-0000-0000000033e3') then
    raise exception 'FAIL: an old soft-deleted row with nothing to keep was not purged';
  end if;
  -- Archived, not deleted: leads (Engine, legacy), invoices (Engine, legacy), a client-company
  -- link, a subscription, a brand user, an asset, a consent text, an event.
  select count(*) into n from public.brands
   where id in ('00000000-0000-0000-0000-0000000033f4', '00000000-0000-0000-0000-0000000033f5',
                '00000000-0000-0000-0000-0000000033f7', '00000000-0000-0000-0000-0000000033f8',
                '00000000-0000-0000-0000-0000000033f9', '00000000-0000-0000-0000-0000000033fa',
                '00000000-0000-0000-0000-0000000033fb', '00000000-0000-0000-0000-0000000033fc',
                '00000000-0000-0000-0000-0000000033fd', '00000000-0000-0000-0000-0000000033fe')
     and archived_at is not null and deleted_at is not null;
  if n <> 10 then raise exception 'CRITICAL: % of 10 brands something points at were archived (the rest deleted?)', n; end if;
  -- Models: a lead (Engine, legacy, on a trim), a legacy health state, an asset, an event.
  select count(*) into n from public.models
   where id in ('00000000-0000-0000-0000-0000000033e4', '00000000-0000-0000-0000-0000000033e6',
                '00000000-0000-0000-0000-0000000033e7', '00000000-0000-0000-0000-0000000033e8',
                '00000000-0000-0000-0000-0000000033e9', '00000000-0000-0000-0000-0000000033ea')
     and archived_at is not null and deleted_at is not null;
  if n <> 6 then raise exception 'CRITICAL: % of 6 models something points at were archived', n; end if;
  -- What pointed at them is all still there.
  if (select count(*) from accounts.organisation_brands where brand_id = 'brand-33-link') <> 1
     or (select count(*) from public.subscriptions where brand_id = '00000000-0000-0000-0000-0000000033fa') <> 1
     or (select brand_id from public.profiles where id = '00000000-0000-0000-0000-0000000033a2') is distinct from '00000000-0000-0000-0000-0000000033fb'::uuid
     or (select count(*) from public.assets where brand_id = '00000000-0000-0000-0000-0000000033fc') <> 1
     or (select count(*) from public.assets where model_id = '00000000-0000-0000-0000-0000000033e8') <> 1
     or (select count(*) from ops.model_state where brand_id = 'brand-33-one' and model_id = 'm33-health') <> 1 then
    raise exception 'CRITICAL: the purge removed or cut a link, subscription, brand user, asset or legacy row';
  end if;
  -- Leads and invoices are all still there, the model's lead still points at its model.
  if (select count(*) from public.leads) <> leads_before or (select count(*) from public.invoices) <> inv_before
     or (select count(*) from ops.leads) <> oleads_before or (select count(*) from accounts.invoices) <> ainv_before then
    raise exception 'CRITICAL: the purge deleted leads or invoices';
  end if;
  if not exists (select 1 from public.leads where model_id = '00000000-0000-0000-0000-0000000033e4') then
    raise exception 'CRITICAL: the purge cut a lead from its model';
  end if;
  -- Recent ones untouched.
  if not exists (select 1 from public.brands where id = '00000000-0000-0000-0000-0000000033f6' and archived_at is null)
     or not exists (select 1 from public.models where id = '00000000-0000-0000-0000-0000000033e5' and archived_at is null) then
    raise exception 'FAIL: the purge touched a recent soft delete';
  end if;
  -- Its deletes are audited, by the server.
  if not exists (select 1 from ops.audit_log where entity_type = 'public.brands' and entity_id = '00000000-0000-0000-0000-0000000033f3'
                    and action = 'delete' and actor_id is null and actor = 'server') then
    raise exception 'FAIL: the purge''s brand delete has no audit row';
  end if;

  -- The recycle bin shows an archived row, with no purge date.
  perform test_helpers.be('sales');
  select count(*) into n from public.admin_recycle_bin('brand')
   where id = '00000000-0000-0000-0000-0000000033f5' and archived_at is not null and purge_after is null;
  perform test_helpers.back();
  if n <> 1 then raise exception 'FAIL: the recycle bin does not show an archived brand without a purge date'; end if;

  -- A second run finds nothing: archived rows are never looked at again.
  for r in select * from app_auth.purge_soft_deleted() loop
    if r.deleted <> 0 or r.archived <> 0 then raise exception 'FAIL: a second purge did % %', r.deleted, r.archived; end if;
  end loop;
  -- And an archived row can still be restored.
  perform test_helpers.be('sales');
  perform public.admin_restore('brand', '00000000-0000-0000-0000-0000000033f4');
  perform test_helpers.back();
  if exists (select 1 from public.brands where id = '00000000-0000-0000-0000-0000000033f4'
                and (deleted_at is not null or archived_at is not null)) then
    raise exception 'FAIL: an archived brand could not be restored';
  end if;
  raise notice 'PASS: the purge deletes an old soft delete with nothing to keep, archives brands with Engine or legacy leads or invoices, a client-company link, a subscription, a brand user, an asset, a consent text or an event, and models with leads (on them or a trim), a legacy slug-keyed row, an asset or an event (never deleting what pointed at them), leaves recent ones, shows archived rows in the recycle bin with no purge date, finds nothing the second time, audits its deletes, and only its owner can run it';
end $$;

-- The purge has no schedule: no cron job names it.
do $$
begin
  if to_regclass('cron.job') is not null
     and exists (select 1 from cron.job where command ilike '%purge_soft_deleted%') then
    raise exception 'FAIL: the purge is scheduled';
  end if;
  raise notice 'PASS: the purge is not scheduled';
end $$;

-- ---- 9b. TRUNCATE: nobody but postgres on leads, lead_activities and invoices; and the live grants go ----
-- Now: no role but postgres, a superuser or a role acting as postgres holds TRUNCATE on the three,
-- and the service role's attempt is refused.
do $$
declare bad text; t text; st text;
begin
  select string_agg(format('%s on %s', ro.rolname, c.oid::regclass), '; ') into bad
    from pg_class c cross join pg_roles ro
   where c.oid in ('public.leads'::regclass, 'public.lead_activities'::regclass, 'public.invoices'::regclass)
     and ro.rolname <> 'postgres' and not ro.rolsuper and not pg_has_role(ro.oid, 'postgres', 'USAGE')
     and has_table_privilege(ro.oid, c.oid, 'TRUNCATE');
  if bad is not null then raise exception 'CRITICAL: TRUNCATE held: %', bad; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  foreach t in array array['public.leads', 'public.lead_activities', 'public.invoices'] loop
    execute 'set local role service_role';
    st := test_helpers.state(format('truncate %s', t));  -- no cascade: each table's own check
    execute 'reset role';
    if st <> '42501' then raise exception 'CRITICAL: service_role truncated % (state %)', t, coalesce(nullif(st, ''), 'ok'); end if;
  end loop;
  perform set_config('request.jwt.claims', '', true);
  raise notice 'PASS: no role but postgres can TRUNCATE leads, lead_activities or invoices; the service role''s attempt is refused (42501)';
end $$;

-- The live project's grants today (owner's read, 2026-12-15): anon and authenticated hold TRUNCATE
-- on these eight public tables; the service role holds it from its default privileges. Granted
-- here, with two extra cases (PUBLIC, which section 2 takes back, and a scratch role, which only
-- 2b can), then the migration again: it must take every one back.
grant truncate on public.brand_market_private, public.brand_markets, public.invoices, public.models,
                  public.subscriptions, public.tier_modules, public.trim_prices, public.trims
   to anon, authenticated;
grant truncate on public.leads, public.lead_activities, public.invoices to service_role, public;
create role t33_trunc nologin;
grant truncate on public.leads, public.lead_activities, public.invoices to t33_trunc;

\ir ../migrations/20261215120000_staff_write_pattern.sql

do $$
declare bad text;
begin
  select string_agg(format('%s on %s', r.r, t.t), '; ') into bad
    from unnest(array['public.brand_market_private', 'public.brand_markets', 'public.invoices', 'public.models',
                      'public.subscriptions', 'public.tier_modules', 'public.trim_prices', 'public.trims']) t(t)
    cross join unnest(array['anon', 'authenticated']) r(r)
   where has_table_privilege(r.r, t.t, 'TRUNCATE');
  if bad is not null then raise exception 'CRITICAL: the migration left browser TRUNCATE: %', bad; end if;
  select string_agg(format('%s on %s', ro.rolname, c.oid::regclass), '; ') into bad
    from pg_class c cross join pg_roles ro
   where c.oid in ('public.leads'::regclass, 'public.lead_activities'::regclass, 'public.invoices'::regclass)
     and ro.rolname <> 'postgres' and not ro.rolsuper and not pg_has_role(ro.oid, 'postgres', 'USAGE')
     and has_table_privilege(ro.oid, c.oid, 'TRUNCATE');
  if bad is not null then raise exception 'CRITICAL: the migration left TRUNCATE on leads, lead_activities or invoices: %', bad; end if;
  if has_table_privilege('t33_trunc', 'public.leads', 'TRUNCATE') then
    raise exception 'FAIL: the scratch role still holds TRUNCATE (not blind?)';
  end if;
  raise notice 'PASS: with the live TRUNCATE grants in place (anon and authenticated on the eight tables, the service role, PUBLIC and a scratch role on the three), the migration takes every one back';
end $$;

-- ---- 10. another apply (the third) changes nothing ----
create table test_helpers.fp (k text primary key, v text);
create function test_helpers.fingerprint() returns text language sql stable as $$
  select md5(string_agg(x, E'\n' order by x)) from (
    -- the new and changed functions
    select p.oid::regprocedure::text || ' ' || md5(p.prosrc) || ' ' || p.prosecdef || ' ' || p.provolatile::text
           || ' ' || coalesce(array_to_string(p.proconfig, ','), '') || ' ' || coalesce(p.proacl::text, '')
           || ' ' || pg_get_userbyid(p.proowner) as x
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where (n.nspname, p.proname) in (('app_auth', 'require_staff'), ('app_auth', 'staff_write_limit'),
             ('app_auth', 'take_staff_write'), ('app_auth', 'audit_context'), ('app_auth', 'browser_table_dml'),
             ('app_auth', 'soft_delete_area'), ('public', 'admin_recycle_bin'), ('public', 'admin_soft_delete'),
             ('public', 'admin_restore'), ('public', 'admin_set_brand_link_market'), ('app_auth', 'purge_soft_deleted'), ('app_auth', 'slug_rows_elsewhere'))
    union all
    -- policies, columns, constraints, indexes and triggers on the changed tables
    select 'policy ' || polrelid::regclass || ' ' || polname || ' ' || polcmd::text || ' ' || polroles::text || ' '
           || coalesce(pg_get_expr(polqual, polrelid), '') || ' ' || coalesce(pg_get_expr(polwithcheck, polrelid), '')
      from pg_policy where polrelid in ('public.brands'::regclass, 'public.models'::regclass, 'app_auth.staff_write_hits'::regclass)
    union all
    select 'column ' || attrelid::regclass || ' ' || attname || ' ' || format_type(atttypid, atttypmod) || ' ' || attnotnull
           || ' ' || coalesce(attacl::text, '')
      from pg_attribute where attrelid in ('public.brands'::regclass, 'public.models'::regclass,
                                           'accounts.organisation_brands'::regclass, 'app_auth.staff_write_hits'::regclass)
       and attnum > 0 and not attisdropped
    union all
    select 'constraint ' || conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid)
      from pg_constraint where conrelid in ('public.brands'::regclass, 'public.models'::regclass, 'app_auth.staff_write_hits'::regclass)
    union all
    select 'index ' || indexrelid::regclass || ' ' || pg_get_indexdef(indexrelid)
      from pg_index where indrelid in ('public.brands'::regclass, 'public.models'::regclass, 'app_auth.staff_write_hits'::regclass)
    union all
    select 'trigger ' || tgrelid::regclass || ' ' || tgname || ' ' || pg_get_triggerdef(oid)
      from pg_trigger where not tgisinternal
       and tgrelid in ('public.brands'::regclass, 'public.models'::regclass, 'accounts.organisation_brands'::regclass)
    union all
    -- every relation's grants in public and app_auth, and the audit allow-lists
    select 'acl ' || c.oid::regclass || ' ' || coalesce(c.relacl::text, '') || ' ' || c.relrowsecurity
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'app_auth') and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
    union all
    select 'audited ' || entity_type || ' ' || area || ' ' || key_columns::text || ' ' || value_columns::text || ' ' || money_columns::text
      from app_auth.audited_tables
  ) s
$$;
insert into test_helpers.fp
select 'catalogue', test_helpers.fingerprint()
union all select 'audit rows', (select count(*)::text from ops.audit_log)
union all select 'brands', (select md5(string_agg(to_jsonb(b)::text, ',' order by id)) from public.brands b)
union all select 'models', (select md5(string_agg(to_jsonb(m)::text, ',' order by id)) from public.models m);

\ir ../migrations/20261215120000_staff_write_pattern.sql

do $$
declare bad text;
begin
  select string_agg(k, ', ') into bad from test_helpers.fp f
   where f.v is distinct from case f.k
     when 'catalogue' then test_helpers.fingerprint()
     when 'audit rows' then (select count(*)::text from ops.audit_log)
     when 'brands' then (select md5(string_agg(to_jsonb(b)::text, ',' order by id)) from public.brands b)
     when 'models' then (select md5(string_agg(to_jsonb(m)::text, ',' order by id)) from public.models m)
   end;
  if bad is not null then raise exception 'FAIL: another apply changed: %', bad; end if;
  if current_setting('search_path') = '' then raise exception 'FAIL: the migration left search_path empty'; end if;
  raise notice 'PASS: another apply (the third) changes nothing (functions, policies, columns, constraints, indexes, triggers, grants, allow-lists, audit rows, data)';
end $$;

rollback;
