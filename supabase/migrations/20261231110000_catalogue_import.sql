-- 20261231110000_catalogue_import.sql
-- A11, the one-button import, part 1: the database (docs/runbooks/catalogue-import.md; D3, D14, D25).
-- An owner asks for a check; the job worker reads today's car files, works out what an import would do
-- and stores that plan with a report; the owner reads the report and approves that plan by its name; the
-- approval writes exactly the stored plan, in one transaction, or nothing.
--
--   as the signed-in owner (superadmin, aal2), at /rest/v1/rpc/<name>:
--     public.admin_catalogue_import_check       ask for a check (queues one catalogue-check job)
--     public.admin_catalogue_import             the newest check, its report and where it stands
--     public.admin_catalogue_import_approve     write the plan of that name
--   as staff who read the catalogue:
--     public.admin_catalogue_links              where each car is in today's configurator
--   as the service role (the job worker) only:
--     public.catalogue_import_snapshot          what the tables hold now, with its hash
--     public.catalogue_import_store             store a check's plan and report, or why it failed
--
--   public.catalogue_imports     one row for each check
--   public.configurator_cars     each car of today's configurator, as it is there
--
-- WHAT THE DATABASE HOLDS THE IMPORT TO, whatever the worker sends:
--   - eleven tables and their listed columns, nothing else. It never deletes;
--   - what it adds is a draft, and a market it adds is not live: those values are written here, not read
--     from the plan;
--   - it updates only draft cars that aren't deleted, and the name of a brand that isn't live;
--   - it stops if anything it was worked out from has changed since (the snapshot's hash), and if a row
--     it means to update isn't there.
--
-- ONE BRAND IN SEVERAL MARKETS (owner, 2026-12-29). Today a brand sold in two markets can be two brands
-- in the configurator, and a car sold in both is two cars with their own trims, colours, frames and
-- settings. In the Engine it is one car with a price per market. A car's trims, options, names, frames
-- address and settings hold for every market: the tables have no place for a difference between two.
-- public.configurator_cars keeps each side as it is today, its market, its names (the live
-- configurator's address is made from them), its frames address and, for a side that isn't the car's
-- main one, its whole settings document. Nothing of either side is lost, and today's ids and addresses
-- don't change.
--
-- THE CURRENT ADMIN STAYS THE ONLY WRITER of cars (D14): this copies, on an owner's click. No timer: the
-- job runs in the worker's existing minute. No row is inserted, changed or deleted by this migration
-- except two entries in the audit trigger's own list. Safe to run twice (supabase/tests/0050).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('a11i.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('a11i.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. Each car of today's configurator. brand_key and model_key are its ids there, exactly.
-- =================================================================================================
create table if not exists public.configurator_cars (
  id          uuid        primary key default gen_random_uuid(),
  brand_id    uuid        not null references public.brands (id) on delete cascade,
  model_id    uuid        not null,
  brand_key   text        not null,
  model_key   text        not null,
  market_code text,
  is_main     boolean     not null,
  brand_name  text        not null,
  model_name  text        not null,
  frames_url  text,
  document    jsonb,
  created_at  timestamptz not null default pg_catalog.now(),
  updated_at  timestamptz not null default pg_catalog.now(),
  constraint configurator_cars_key unique (brand_key, model_key),
  constraint configurator_cars_model_fk  foreign key (model_id, brand_id) references public.models (id, brand_id) on delete cascade,
  constraint configurator_cars_market_fk foreign key (brand_id, market_code) references public.brand_markets (brand_id, market_code),
  constraint configurator_cars_document_ck check (document is null
    or (not is_main and pg_catalog.jsonb_typeof(document) = 'object' and pg_catalog.pg_column_size(document) <= 1048576)),
  constraint configurator_cars_lengths_ck check (pg_catalog.length(brand_key) between 1 and 200 and pg_catalog.length(model_key) between 1 and 200
    and pg_catalog.length(brand_name) between 1 and 200 and pg_catalog.length(model_name) between 1 and 200
    and pg_catalog.length(frames_url) <= 1024)
);
create unique index if not exists configurator_cars_main_uq on public.configurator_cars (model_id) where is_main;
create index if not exists configurator_cars_model_idx on public.configurator_cars (model_id);
create index if not exists configurator_cars_brand_idx on public.configurator_cars (brand_id, market_code);
alter table public.configurator_cars enable row level security;
comment on table public.configurator_cars is
  'Each car of today''s configurator as it is there: its ids, market, names (its public address is made from them) and frames address. Two can be one Engine car sold in two markets; the one that isn''t the main one keeps its whole settings document here (the main one''s is in configurator_configs).';

-- =================================================================================================
-- 2. The checks. plan and snapshot_hash are only for the approval, and are cleared when a plan is used
--    or replaced; the report stays.
-- =================================================================================================
create table if not exists public.catalogue_imports (
  id            uuid        primary key default gen_random_uuid(),
  status        text        not null default 'checking',
  requested_by  uuid,
  requested_at  timestamptz not null default pg_catalog.clock_timestamp(),
  checked_at    timestamptz,
  source_commit text,
  plan_name     text,
  plan          jsonb,
  snapshot_hash text,
  report        jsonb,
  reason        text,
  approved_by   uuid,
  approved_at   timestamptz,
  constraint catalogue_imports_status_ck check (status in ('checking', 'ready', 'empty', 'failed', 'replaced', 'imported')),
  constraint catalogue_imports_ready_ck  check (status <> 'ready' or (plan is not null and snapshot_hash is not null
                                                and plan_name is not null and report is not null)),
  constraint catalogue_imports_imported_ck check ((status = 'imported') = (approved_at is not null)
                                                and (approved_at is null) = (approved_by is null)),
  constraint catalogue_imports_shapes_ck check ((plan_name is null or plan_name ~ '^[0-9a-f]{12}$')
    and (source_commit is null or source_commit ~ '^[0-9a-f]{40}$')
    and (reason is null or reason ~ '^[a-z][a-z0-9_]{0,62}$')
    and (plan is null or (pg_catalog.jsonb_typeof(plan) = 'object' and pg_catalog.pg_column_size(plan) <= 8388608))
    and (report is null or (pg_catalog.jsonb_typeof(report) = 'object' and pg_catalog.pg_column_size(report) <= 1048576)))
);
-- At most one check is under way or waiting for an answer.
create unique index if not exists catalogue_imports_open_uq on public.catalogue_imports ((true)) where status in ('checking', 'ready');
create index if not exists catalogue_imports_requested_idx on public.catalogue_imports (requested_at desc);
alter table public.catalogue_imports enable row level security;
comment on table public.catalogue_imports is
  'A11: one row for each check of today''s cars: who asked, the plan the job worker stored, its report, and who approved it. Read and approved by owners through functions.';

-- =================================================================================================
-- 3. The audit trigger on both (A2). The plan, its name, the report, the documents and
--    today's keys are recorded by name only.
-- =================================================================================================
insert into app_auth.audited_tables (entity_type, area, key_columns, value_columns) values
  ('public.catalogue_imports', 'catalogue', array['id'],
     array['id', 'status', 'requested_by', 'requested_at', 'checked_at', 'source_commit', 'reason',
           'approved_by', 'approved_at']),
  ('public.configurator_cars', 'catalogue', array['id'],
     array['id', 'brand_id', 'model_id', 'market_code', 'is_main', 'created_at', 'updated_at'])
on conflict (entity_type) do nothing;

do $triggers$
begin
  if not exists (select 1 from pg_catalog.pg_trigger where tgrelid = 'public.catalogue_imports'::pg_catalog.regclass and tgname = 'catalogue_imports_audit') then
    create trigger catalogue_imports_audit after insert or update or delete on public.catalogue_imports
      for each row execute function app_auth.audit_row();
  end if;
  if not exists (select 1 from pg_catalog.pg_trigger where tgrelid = 'public.configurator_cars'::pg_catalog.regclass and tgname = 'configurator_cars_audit') then
    create trigger configurator_cars_audit after insert or update or delete on public.configurator_cars
      for each row execute function app_auth.audit_row();
  end if;
  if not exists (select 1 from pg_catalog.pg_trigger where tgrelid = 'public.configurator_cars'::pg_catalog.regclass and tgname = 'configurator_cars_set_updated_at') then
    create trigger configurator_cars_set_updated_at before update on public.configurator_cars
      for each row execute function app_auth.set_updated_at();
  end if;
end
$triggers$;

-- =================================================================================================
-- 4. What the tables hold now: the snapshot a plan is worked out from. The showroom's catalog.* is read
--    when this database has it. Never a booking, a lead or a frame key: from ops.frame_keys, only the
--    names of the cars that have one.
-- =================================================================================================
create or replace function app_auth.catalogue_snapshot()
returns jsonb
language plpgsql stable set search_path = '' as $fn$
declare
  v jsonb;
  v_show jsonb;
begin
  select pg_catalog.jsonb_build_object(
    'brands', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.id), '[]'::jsonb) from (
        select b.id, b.slug, b.name, b.status, b.deleted_at from public.brands b) x),
    'markets', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.id), '[]'::jsonb) from (
        select k.id, k.brand_id, k.market_code, k.currency from public.brand_markets k) x),
    'models', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.id), '[]'::jsonb) from (
        select m.id, m.brand_id, m.slug, m.name_en, m.name_ar, m.order_index, m.publish_state, m.sale_status,
               m.enhanced_url, m.asset_base_path, m.deleted_at from public.models m) x),
    'trims', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.id), '[]'::jsonb) from (
        select t.id, t.brand_id, t.model_id, t.slug, t.name_en, t.name_ar, t.fuel, t.order_index, t.publish_state from public.trims t) x),
    'trimPrices', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.id), '[]'::jsonb) from (
        select p.id, p.brand_id, p.trim_id, p.market_code, p.price_amount, p.on_request from public.trim_prices p) x),
    'vocabulary', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.id), '[]'::jsonb) from (
        select v.id, v.kind, v.display_en from public.vocabulary_registry v) x),
    'options', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.id), '[]'::jsonb) from (
        select o.id, o.brand_id, o.model_id, o.kind, o.vocabulary_id, o.display_en, o.display_ar, o.swatch_hex, o.swatch_hex_2,
               o.all_trims, o.trim_ids, o.order_index, o.selectable, o.unavailable_reason_en from public.option_assignments o) x),
    'optionPrices', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.id), '[]'::jsonb) from (
        select p.id, p.brand_id, p.option_assignment_id, p.market_code, p.price_amount, p.on_request from public.option_prices p) x),
    'configs', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.model_id), '[]'::jsonb) from (
        select distinct on (c.model_id) c.model_id, c.version, c.document from public.configurator_configs c order by c.model_id, c.version desc) x),
    'configuratorCars', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.id), '[]'::jsonb) from (
        select c.id, c.brand_id, c.model_id, c.brand_key, c.model_key, c.market_code, c.is_main, c.brand_name, c.model_name,
               c.frames_url, c.document from public.configurator_cars c) x),
    'legacyIds', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.id), '[]'::jsonb) from (
        select l.id, l.system, l.kind, l.legacy_key, l.brand_id, l.model_id, l.trim_id, l.vocabulary_id from public.legacy_ids l) x),
    'modelIds', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.admin_model_id), '[]'::jsonb) from (
        select r.admin_model_id, r.brand_id, r.catalog_model_id, r.trim_of from brochures.model_ids r) x),
    'frameKeys', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.brand, x.model), '[]'::jsonb) from (
        select distinct f.brand, f.model from ops.frame_keys f) x))
    into v;

  if pg_catalog.to_regclass('catalog.models') is not null then
    -- Run as text: a database without the schema (CI, Preview) must still have this function.
    execute $show$
      select pg_catalog.jsonb_build_object(
        'models', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.id), '[]'::jsonb) from (
            select m.id, m.brand, m.name, m.status, s.enhanced_url, coalesce(s.coming_soon, false) as coming_soon
              from catalog.models m left join catalog.settings s on s.model_id = m.id) x),
        'trims', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.model_id, x.id), '[]'::jsonb) from (
            select t.model_id, t.id, t.name, t.powertrain from catalog.trims t) x),
        'options', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.model_id, x.id), '[]'::jsonb) from (
            select o.model_id, o.id, o.kind, o.name, o.swatch from catalog.options o) x),
        'rules', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.model_id, x.trim_id, x.option_id), '[]'::jsonb) from (
            select r.model_id, r.trim_id, r.option_id, r.selectable, r.reason from catalog.option_rules r) x),
        'prices', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.market_code, x.model_id, x.trim_id, x.option_id), '[]'::jsonb) from (
            select distinct on (p.market_code, p.model_id, p.trim_id, p.option_id) p.market_code, p.model_id, p.trim_id, p.option_id, p.amount
              from catalog.prices p where p.valid_from <= pg_catalog.now()
             order by p.market_code, p.model_id, p.trim_id, p.option_id, p.valid_from desc, p.id desc) x),
        'markets', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.code), '[]'::jsonb) from (
            select k.code, k.currency from catalog.markets k) x),
        'stock', (select count(*) from catalog.stock))
    $show$ into v_show;
    v := v || pg_catalog.jsonb_build_object('showroom', v_show);
  end if;
  return v;
end $fn$;

create or replace function public.catalogue_import_snapshot()
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v jsonb := app_auth.catalogue_snapshot();
begin
  return pg_catalog.jsonb_build_object('hash', pg_catalog.md5(v::text), 'snapshot', v);
end $fn$;

comment on function public.catalogue_import_snapshot() is
  'A11: what the catalogue tables (and the showroom''s) hold now, and its hash. For the job worker only.';

-- =================================================================================================
-- 5. The job worker stores what a check found. Running the job again after an answer changes nothing.
--    p_result: {reason} for a check that couldn't be done; {report, source_commit} when there is
--    nothing to import; or {report, source_commit, plan_name, plan, snapshot_hash}.
-- =================================================================================================
create or replace function public.catalogue_import_store(p_id uuid, p_result jsonb)
returns text
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  r public.catalogue_imports%rowtype;
begin
  if p_id is null or p_result is null or pg_catalog.jsonb_typeof(p_result) <> 'object' then
    raise exception 'an id and a result are required' using errcode = '22023';
  end if;
  select * into r from public.catalogue_imports i where i.id = p_id for update;
  if not found then
    raise exception 'no such check' using errcode = 'PT404';
  end if;
  if r.status <> 'checking' then
    return r.status;
  end if;
  update public.catalogue_imports i set
      status        = case when p_result ->> 'reason' is not null then 'failed'
                           when p_result ->> 'plan_name' is null then 'empty' else 'ready' end,
      checked_at    = pg_catalog.now(),
      reason        = p_result ->> 'reason',
      source_commit = p_result ->> 'source_commit',
      report        = p_result -> 'report',
      plan_name     = p_result ->> 'plan_name',
      plan          = case when p_result ->> 'reason' is null and p_result ->> 'plan_name' is not null then p_result -> 'plan' end,
      snapshot_hash = p_result ->> 'snapshot_hash'
   where i.id = p_id returning i.status into r.status;
  return r.status;
end $fn$;

comment on function public.catalogue_import_store(uuid, jsonb) is
  'A11: the job worker stores a check''s plan and report, or why it failed. Never writes a car.';

-- =================================================================================================
-- 6. The writes of a plan. Columns and tables are fixed here. Nobody can call it but its owner: only
--    the approval below does.
--    p_plan: {"inserts": {"<table>": [row, ...]}, "updates": {"<table>": [row, ...]}}.
-- =================================================================================================
create or replace function app_auth.apply_catalogue_plan(p_plan jsonb)
returns void
language plpgsql volatile set search_path = '' as $fn$
declare
  i jsonb := coalesce(p_plan -> 'inserts', '{}'::jsonb);
  u jsonb := coalesce(p_plan -> 'updates', '{}'::jsonb);
  n bigint;
  k text;
begin
  for k in select x from pg_catalog.jsonb_object_keys(i) x union all select x from pg_catalog.jsonb_object_keys(u) x loop
    if k not in ('brands', 'brand_markets', 'models', 'trims', 'vocabulary_registry', 'option_assignments', 'trim_prices',
                 'option_prices', 'configurator_configs', 'configurator_cars', 'legacy_ids') then
      raise exception 'the plan names a table an import never writes' using errcode = '22023';
    end if;
  end loop;
  for k in select x from pg_catalog.jsonb_object_keys(u) x loop
    if k in ('brand_markets', 'vocabulary_registry', 'configurator_configs', 'legacy_ids') and pg_catalog.jsonb_array_length(u -> k) > 0 then
      raise exception 'the plan changes rows an import only ever adds' using errcode = '22023';
    end if;
  end loop;

  -- ---- what it adds ----
  insert into public.brands (id, slug, name, status)
    select x.id, x.slug, x.name, 'draft'
      from pg_catalog.jsonb_to_recordset(i -> 'brands') x(id uuid, slug text, name text);
  insert into public.brand_markets (id, brand_id, market_code, currency, locale, rtl, live)
    select x.id, x.brand_id, x.market_code, x.currency, x.locale, x.rtl, false
      from pg_catalog.jsonb_to_recordset(i -> 'brand_markets') x(id uuid, brand_id uuid, market_code text, currency text, locale text, rtl boolean);
  insert into public.models (id, brand_id, slug, name_en, name_ar, order_index, asset_base_path, sale_status, enhanced_url, publish_state)
    select x.id, x.brand_id, x.slug, x.name_en, x.name_ar, x.order_index, x.asset_base_path, x.sale_status, x.enhanced_url, 'draft'
      from pg_catalog.jsonb_to_recordset(i -> 'models') x(id uuid, brand_id uuid, slug text, name_en text, name_ar text, order_index integer,
             asset_base_path text, sale_status text, enhanced_url text);
  insert into public.trims (id, brand_id, model_id, slug, name_en, name_ar, fuel, order_index, publish_state)
    select x.id, x.brand_id, x.model_id, x.slug, x.name_en, x.name_ar, x.fuel, x.order_index, 'draft'
      from pg_catalog.jsonb_to_recordset(i -> 'trims') x(id uuid, brand_id uuid, model_id uuid, slug text, name_en text, name_ar text,
             fuel text, order_index integer);
  insert into public.vocabulary_registry (id, kind, display_en, display_ar)
    select x.id, x.kind, x.display_en, x.display_ar
      from pg_catalog.jsonb_to_recordset(i -> 'vocabulary_registry') x(id text, kind public.option_kind, display_en text, display_ar text);
  insert into public.option_assignments (id, brand_id, model_id, kind, vocabulary_id, display_en, display_ar, swatch_hex, swatch_hex_2,
         all_trims, trim_ids, order_index, selectable, unavailable_reason_en)
    select x.id, x.brand_id, x.model_id, x.kind, x.vocabulary_id, x.display_en, x.display_ar, x.swatch_hex, x.swatch_hex_2,
           x.all_trims, x.trim_ids, x.order_index, x.selectable, x.unavailable_reason_en
      from pg_catalog.jsonb_to_recordset(i -> 'option_assignments') x(id uuid, brand_id uuid, model_id uuid, kind public.option_kind,
             vocabulary_id text, display_en text, display_ar text, swatch_hex text, swatch_hex_2 text, all_trims boolean, trim_ids uuid[],
             order_index integer, selectable boolean, unavailable_reason_en text);
  insert into public.trim_prices (id, brand_id, trim_id, market_code, price_amount, on_request)
    select x.id, x.brand_id, x.trim_id, x.market_code, x.price_amount, x.on_request
      from pg_catalog.jsonb_to_recordset(i -> 'trim_prices') x(id uuid, brand_id uuid, trim_id uuid, market_code text, price_amount numeric, on_request boolean);
  insert into public.option_prices (id, brand_id, option_assignment_id, market_code, price_amount, on_request)
    select x.id, x.brand_id, x.option_assignment_id, x.market_code, x.price_amount, x.on_request
      from pg_catalog.jsonb_to_recordset(i -> 'option_prices') x(id uuid, brand_id uuid, option_assignment_id uuid, market_code text,
             price_amount numeric, on_request boolean);
  insert into public.configurator_configs (id, brand_id, model_id, version, document, created_by)
    select x.id, x.brand_id, x.model_id, x.version, x.document, auth.uid()
      from pg_catalog.jsonb_to_recordset(i -> 'configurator_configs') x(id uuid, brand_id uuid, model_id uuid, version integer, document jsonb);
  insert into public.configurator_cars (id, brand_id, model_id, brand_key, model_key, market_code, is_main, brand_name, model_name, frames_url, document)
    select x.id, x.brand_id, x.model_id, x.brand_key, x.model_key, x.market_code, x.is_main, x.brand_name, x.model_name, x.frames_url,
           nullif(x.document, 'null'::jsonb)
      from pg_catalog.jsonb_to_recordset(i -> 'configurator_cars') x(id uuid, brand_id uuid, model_id uuid, brand_key text, model_key text,
             market_code text, is_main boolean, brand_name text, model_name text, frames_url text, document jsonb);
  insert into public.legacy_ids (id, system, kind, legacy_key, brand_id, model_id, trim_id, vocabulary_id)
    select x.id, x.system, x.kind, x.legacy_key, x.brand_id, x.model_id, x.trim_id, x.vocabulary_id
      from pg_catalog.jsonb_to_recordset(i -> 'legacy_ids') x(id uuid, system text, kind text, legacy_key text, brand_id uuid, model_id uuid,
             trim_id uuid, vocabulary_id text);

  -- An option, a trim or a price added to a car customers can see would show at once.
  if exists (select 1 from public.models m
              where (m.publish_state <> 'draft' or m.deleted_at is not null)
                and m.id in (select (x ->> 'model_id')::uuid
                               from pg_catalog.jsonb_array_elements(coalesce(i -> 'trims', '[]'::jsonb) || coalesce(i -> 'option_assignments', '[]'::jsonb)
                                      || coalesce(i -> 'configurator_configs', '[]'::jsonb)) x
                             union all
                             select t.model_id from public.trims t
                              where t.id in (select (x ->> 'trim_id')::uuid from pg_catalog.jsonb_array_elements(coalesce(i -> 'trim_prices', '[]'::jsonb)) x)
                             union all
                             select o.model_id from public.option_assignments o
                              where o.id in (select (x ->> 'option_assignment_id')::uuid from pg_catalog.jsonb_array_elements(coalesce(i -> 'option_prices', '[]'::jsonb)) x))) then
    raise exception 'the plan adds to a car that is published or deleted' using errcode = '22023';
  end if;

  -- ---- what it changes: every row must be there and be a draft, or nothing is written ----
  update public.brands t set name = x.name
    from pg_catalog.jsonb_to_recordset(u -> 'brands') x(id uuid, name text)
   where t.id = x.id and t.status <> 'live' and t.deleted_at is null;
  get diagnostics n = row_count;
  perform app_auth.expect_plan_rows(u -> 'brands', n);

  update public.models t set name_en = x.name_en, name_ar = x.name_ar, order_index = x.order_index, asset_base_path = x.asset_base_path,
         sale_status = x.sale_status, enhanced_url = x.enhanced_url
    from pg_catalog.jsonb_to_recordset(u -> 'models') x(id uuid, name_en text, name_ar text, order_index integer, asset_base_path text,
           sale_status text, enhanced_url text)
   where t.id = x.id and t.publish_state = 'draft' and t.deleted_at is null;
  get diagnostics n = row_count;
  perform app_auth.expect_plan_rows(u -> 'models', n);

  update public.trims t set name_en = x.name_en, name_ar = x.name_ar, fuel = x.fuel, order_index = x.order_index
    from pg_catalog.jsonb_to_recordset(u -> 'trims') x(id uuid, name_en text, name_ar text, fuel text, order_index integer), public.models m
   where t.id = x.id and t.publish_state = 'draft' and m.id = t.model_id and m.publish_state = 'draft' and m.deleted_at is null;
  get diagnostics n = row_count;
  perform app_auth.expect_plan_rows(u -> 'trims', n);

  update public.option_assignments t set display_en = x.display_en, display_ar = x.display_ar, swatch_hex = x.swatch_hex,
         swatch_hex_2 = x.swatch_hex_2, all_trims = x.all_trims, trim_ids = x.trim_ids, order_index = x.order_index,
         selectable = x.selectable, unavailable_reason_en = x.unavailable_reason_en,
         unavailable_reason_ar = case when x.selectable then null else t.unavailable_reason_ar end
    from pg_catalog.jsonb_to_recordset(u -> 'option_assignments') x(id uuid, display_en text, display_ar text, swatch_hex text, swatch_hex_2 text,
           all_trims boolean, trim_ids uuid[], order_index integer, selectable boolean, unavailable_reason_en text), public.models m
   where t.id = x.id and m.id = t.model_id and m.publish_state = 'draft' and m.deleted_at is null;
  get diagnostics n = row_count;
  perform app_auth.expect_plan_rows(u -> 'option_assignments', n);

  update public.trim_prices t set price_amount = x.price_amount, on_request = x.on_request
    from pg_catalog.jsonb_to_recordset(u -> 'trim_prices') x(id uuid, price_amount numeric, on_request boolean), public.trims r, public.models m
   where t.id = x.id and r.id = t.trim_id and m.id = r.model_id and m.publish_state = 'draft' and m.deleted_at is null;
  get diagnostics n = row_count;
  perform app_auth.expect_plan_rows(u -> 'trim_prices', n);

  update public.option_prices t set price_amount = x.price_amount, on_request = x.on_request
    from pg_catalog.jsonb_to_recordset(u -> 'option_prices') x(id uuid, price_amount numeric, on_request boolean), public.option_assignments o, public.models m
   where t.id = x.id and o.id = t.option_assignment_id and m.id = o.model_id and m.publish_state = 'draft' and m.deleted_at is null;
  get diagnostics n = row_count;
  perform app_auth.expect_plan_rows(u -> 'option_prices', n);

  update public.configurator_cars t set market_code = x.market_code, brand_name = x.brand_name, model_name = x.model_name,
         frames_url = x.frames_url, document = nullif(x.document, 'null'::jsonb)
    from pg_catalog.jsonb_to_recordset(u -> 'configurator_cars') x(id uuid, market_code text, brand_name text, model_name text, frames_url text, document jsonb)
   where t.id = x.id;
  get diagnostics n = row_count;
  perform app_auth.expect_plan_rows(u -> 'configurator_cars', n);
end $fn$;

create or replace function app_auth.expect_plan_rows(p_rows jsonb, p_changed bigint)
returns void
language plpgsql immutable set search_path = '' as $fn$
begin
  if p_changed <> coalesce(pg_catalog.jsonb_array_length(p_rows), 0) then
    raise exception 'the plan changes a row that isn''t there, or isn''t a draft' using errcode = '22023';
  end if;
end $fn$;

-- =================================================================================================
-- 7. The owner's three. Owners only: the report holds every brand's prices in one place, and one
--    approval writes every car.
-- =================================================================================================
create or replace function app_auth.require_owner(p_action text)
returns uuid
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_user uuid;
  v_role public.platform_role;
begin
  select s.user_id, s.role into v_user, v_role from app_auth.require_staff('catalogue', p_action) s;
  if v_role is distinct from 'superadmin' then
    raise exception 'not allowed: only an owner can do this' using errcode = '42501';
  end if;
  return v_user;
end $fn$;

-- A check nobody is working on any more (its job ended without an answer) is a failed one.
create or replace function app_auth.catalogue_import_abandoned(p_id uuid)
returns boolean
language sql stable set search_path = '' as $fn$
  select not exists (select 1 from public.jobs j
                      where j.kind = 'catalogue-check' and j.payload ->> 'import_id' = p_id::text
                        and j.status in ('pending', 'running'))
$fn$;

create or replace function public.admin_catalogue_import_check(p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_user uuid;
  v_id   uuid;
begin
  v_user := app_auth.require_owner('w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('catalogue-import'));

  update public.catalogue_imports i set status = 'failed', reason = 'job_ended', checked_at = pg_catalog.now()
   where i.status = 'checking' and app_auth.catalogue_import_abandoned(i.id);
  if exists (select 1 from public.catalogue_imports i where i.status = 'checking') then
    raise exception 'a check is already under way' using errcode = 'PT409';
  end if;
  update public.catalogue_imports i set status = 'replaced', plan = null, snapshot_hash = null where i.status = 'ready';

  insert into public.catalogue_imports (requested_by) values (v_user) returning id into v_id;
  insert into public.jobs (kind, payload, dedupe_key, max_attempts)
  values ('catalogue-check', pg_catalog.jsonb_build_object('import_id', v_id), 'catalogue', 3);
  return pg_catalog.jsonb_build_object('id', v_id, 'status', 'checking');
end $fn$;

comment on function public.admin_catalogue_import_check(text) is
  'A11: an owner asks for a check of today''s cars. Writes no car.';

create or replace function public.admin_catalogue_import()
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v jsonb;
begin
  perform app_auth.require_owner('r');
  select pg_catalog.jsonb_build_object(
           'id', i.id,
           'status', case when i.status = 'checking' and app_auth.catalogue_import_abandoned(i.id) then 'failed' else i.status end,
           'reason', case when i.status = 'checking' and app_auth.catalogue_import_abandoned(i.id) then 'job_ended' else i.reason end,
           'requested_at', i.requested_at, 'requested_by', app_auth.readable_person_name(i.requested_by),
           'checked_at', i.checked_at, 'source_commit', i.source_commit, 'plan_name', i.plan_name, 'report', i.report,
           'approved_at', i.approved_at, 'approved_by', app_auth.readable_person_name(i.approved_by),
           'last_imported_at', (select max(d.approved_at) from public.catalogue_imports d))
    into v
    from public.catalogue_imports i
   order by i.requested_at desc, i.id desc
   limit 1;
  return v;
end $fn$;

comment on function public.admin_catalogue_import() is
  'A11: the newest check of today''s cars with its report, for owners. Null when there has been none.';

-- All or nothing. The plan's name is what the owner read; the hash proves that nothing the plan was
-- worked out from has changed. Approving a plan that is already in is answered as done.
create or replace function public.admin_catalogue_import_approve(p_id uuid, p_plan_name text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_user uuid;
  r      public.catalogue_imports%rowtype;
begin
  v_user := app_auth.require_owner('w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_id is null or p_plan_name is null then
    raise exception 'an id and a plan name are required' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('catalogue-import'));
  select * into r from public.catalogue_imports i where i.id = p_id for update;
  if not found then
    raise exception 'no such check' using errcode = 'PT404';
  end if;
  if r.plan_name is distinct from p_plan_name then
    raise exception 'this is not the plan that was checked' using errcode = 'PT409';
  end if;
  if r.status = 'imported' then
    return pg_catalog.jsonb_build_object('id', r.id, 'status', r.status);
  end if;
  if r.status <> 'ready' then
    raise exception 'this check can''t be imported any more: check again' using errcode = 'PT409';
  end if;

  perform pg_catalog.set_config('lock_timeout', '2s', true);
  lock table public.brands, public.brand_markets, public.models, public.trims, public.vocabulary_registry, public.option_assignments,
             public.trim_prices, public.option_prices, public.configurator_configs, public.configurator_cars, public.legacy_ids
    in share row exclusive mode;
  if pg_catalog.md5(app_auth.catalogue_snapshot()::text) <> r.snapshot_hash then
    raise exception 'the cars changed after this check: check again' using errcode = 'PT409';
  end if;
  perform app_auth.apply_catalogue_plan(r.plan);

  update public.catalogue_imports i
     set status = 'imported', approved_by = v_user, approved_at = pg_catalog.now(), plan = null, snapshot_hash = null
   where i.id = p_id;
  return pg_catalog.jsonb_build_object('id', p_id, 'status', 'imported');
end $fn$;

comment on function public.admin_catalogue_import_approve(uuid, text, text) is
  'A11: an owner writes the plan they read, by its name: one transaction, drafts only, never a delete.';

-- Where a car is in today's configurator: one row for each side. Its live address is made from
-- brand_name and model_name, the names it has there, never from the Engine's: one brand here can be two
-- there. Every car, or one.
create or replace function public.admin_catalogue_links(p_model_id uuid default null)
returns table (model_id uuid, market_code text, is_main boolean, brand_key text, model_key text, brand_name text, model_name text)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('catalogue', 'r');
  return query
    select c.model_id, c.market_code, c.is_main, c.brand_key, c.model_key, c.brand_name, c.model_name
      from public.configurator_cars c
      join public.models m on m.id = c.model_id
      join public.brands b on b.id = c.brand_id
     where (p_model_id is null or c.model_id = p_model_id) and m.deleted_at is null and b.deleted_at is null
     order by c.model_id, c.is_main desc, c.market_code, c.brand_key;
end $fn$;

comment on function public.admin_catalogue_links(uuid) is
  'A11: where each car is in today''s configurator, a row for each market side, for staff who read the catalogue area at aal2.';

-- =================================================================================================
-- 8. Owners, EXECUTE and table privileges, by name.
-- =================================================================================================
alter table public.configurator_cars owner to postgres;
alter table public.catalogue_imports owner to postgres;
revoke all on table public.configurator_cars from public, anon, authenticated, service_role;
revoke all on table public.catalogue_imports from public, anon, authenticated, service_role;

alter function app_auth.catalogue_snapshot()                              owner to postgres;
alter function app_auth.apply_catalogue_plan(jsonb)                       owner to postgres;
alter function app_auth.expect_plan_rows(jsonb, bigint)                   owner to postgres;
alter function app_auth.require_owner(text)                               owner to postgres;
alter function app_auth.catalogue_import_abandoned(uuid)                  owner to postgres;
alter function public.catalogue_import_snapshot()                         owner to postgres;
alter function public.catalogue_import_store(uuid, jsonb)                 owner to postgres;
alter function public.admin_catalogue_links(uuid)                         owner to postgres;
alter function public.admin_catalogue_import_check(text)                  owner to postgres;
alter function public.admin_catalogue_import()                            owner to postgres;
alter function public.admin_catalogue_import_approve(uuid, text, text)    owner to postgres;

revoke execute on function app_auth.catalogue_snapshot()                  from public, anon, authenticated, service_role;
revoke execute on function app_auth.apply_catalogue_plan(jsonb)           from public, anon, authenticated, service_role;
revoke execute on function app_auth.expect_plan_rows(jsonb, bigint)       from public, anon, authenticated, service_role;
revoke execute on function app_auth.require_owner(text)                   from public, anon, authenticated, service_role;
revoke execute on function app_auth.catalogue_import_abandoned(uuid)      from public, anon, authenticated, service_role;

revoke execute on function public.catalogue_import_snapshot()             from public, anon, authenticated;
revoke execute on function public.catalogue_import_store(uuid, jsonb)     from public, anon, authenticated;
grant  execute on function public.catalogue_import_snapshot()             to service_role;
grant  execute on function public.catalogue_import_store(uuid, jsonb)     to service_role;

revoke execute on function public.admin_catalogue_links(uuid)                      from public, anon, service_role;
revoke execute on function public.admin_catalogue_import_check(text)               from public, anon, service_role;
revoke execute on function public.admin_catalogue_import()                         from public, anon, service_role;
revoke execute on function public.admin_catalogue_import_approve(uuid, text, text) from public, anon, service_role;
grant  execute on function public.admin_catalogue_links(uuid)                      to authenticated;
grant  execute on function public.admin_catalogue_import_check(text)               to authenticated;
grant  execute on function public.admin_catalogue_import()                         to authenticated;
grant  execute on function public.admin_catalogue_import_approve(uuid, text, text) to authenticated;

-- =================================================================================================
-- 9. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  f record;
  t text;
  r text;
  v_bad text := '';
begin
  foreach t in array array['public.configurator_cars', 'public.catalogue_imports'] loop
    if not (select c.relrowsecurity from pg_catalog.pg_class c where c.oid = t::pg_catalog.regclass)
       or exists (select 1 from pg_catalog.pg_policy p where p.polrelid = t::pg_catalog.regclass) then
      v_bad := v_bad || t || ' is not closed by row-level security; ';
    end if;
    foreach r in array array['anon', 'authenticated', 'service_role'] loop
      if pg_catalog.has_table_privilege(r, t, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
         or pg_catalog.has_any_column_privilege(r, t, 'SELECT, INSERT, UPDATE') then
        v_bad := v_bad || r || ' holds a privilege on ' || t || '; ';
      end if;
    end loop;
  end loop;
  for f in
    select v.sig, v.caller, p.oid, p.prosecdef, v.definer, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from (values
        ('app_auth.catalogue_snapshot()',                           null,            false),
        ('app_auth.apply_catalogue_plan(jsonb)',                    null,            false),
        ('app_auth.expect_plan_rows(jsonb,bigint)',                 null,            false),
        ('app_auth.require_owner(text)',                            null,            true),
        ('app_auth.catalogue_import_abandoned(uuid)',               null,            false),
        ('public.catalogue_import_snapshot()',                      'service_role',  true),
        ('public.catalogue_import_store(uuid,jsonb)',               'service_role',  true),
        ('public.admin_catalogue_links(uuid)',                      'authenticated', true),
        ('public.admin_catalogue_import_check(text)',               'authenticated', true),
        ('public.admin_catalogue_import()',                         'authenticated', true),
        ('public.admin_catalogue_import_approve(uuid,text,text)',   'authenticated', true)
      ) v(sig, caller, definer)
      join pg_catalog.pg_proc p on p.oid = v.sig::pg_catalog.regprocedure
  loop
    foreach r in array array['anon', 'authenticated', 'service_role'] loop
      if pg_catalog.has_function_privilege(r, f.oid, 'EXECUTE') is distinct from (r is not distinct from f.caller) then
        v_bad := v_bad || r || ' and EXECUTE on ' || f.sig || '; ';
      end if;
    end loop;
    if f.owner <> 'postgres' or f.config <> 'search_path=""' or f.prosecdef <> f.definer then
      v_bad := v_bad || f.sig || ' is owned by ' || f.owner || ', with ' || f.config || '; ';
    end if;
  end loop;
  if exists (select 1 from app_auth.browser_table_dml()) then
    v_bad := v_bad || 'a browser role can write a table; ';
  end if;
  if v_bad <> '' then
    raise exception 'A11 import: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 10. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('a11i.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('a11i.lock_timeout'), false);
