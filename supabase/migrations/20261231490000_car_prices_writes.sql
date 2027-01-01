-- 20261231490000_car_prices_writes.sql
-- A car's prices and its Arabic name, changed in the admin (owner, 2026-12-31), on the staff write pattern
-- (20261215120000; ADR 0032; supabase/README.md "How to add a write (staff)").
--
--   public.admin_car_prices            read: one car's trims with their price in each market, every earlier price,
--                                      and its name in both languages
--   public.admin_set_trim_price        a trim's price in one market: a number, official or not, with where it was
--                                      seen and when; or on request
--   public.admin_remove_trim_price     it has no price there any more
--   public.admin_set_car_arabic_name   a car's Arabic name, or none (the English one stands in again)
--
-- WHO. Area catalogue. Prices: the owner and operations only, although artists and tech change the rest of the
-- catalogue. This answers the question 20261216220000_catalogue_expand.sql left open.
--
-- A PRICE THAT ISN'T OFFICIAL IS FOR STAFF ONLY. Nothing here changes that: the restrictive policy and
-- public.showroom_catalog of 20261231130000 and 20261231310000 stay as they are (supabase/tests/0089 checks both).
--
-- EVERY PRICE IS KEPT. public.price_history already had a row for each change. From here on the row also says
-- whether the price was official, where it was seen and when. For the prices that are there today it is copied once
-- from public.trim_prices, or the first change would lose it; null on an older row: not recorded.
--
-- WHAT SOMEBODY TYPED, THE IMPORT LEAVES. trim_prices.set_by says who set a price (null: it was imported). The
-- import's snapshot carries it and the prices somebody removed, and app_auth.apply_catalogue_plan refuses a plan
-- that would change or put back one of them, or change an Arabic name somebody wrote.
--
-- SOMEBODY ELSE SAVED THIS FIRST. A change names what the person was looking at: when the price last changed (null:
-- none), or the Arabic name. If that isn't so any more: PT409, and nothing changes.
--
-- Three functions that were there are replaced whole, each as its last migration has it plus the lines above, and
-- keep their owner and EXECUTE. Four columns are added. Nothing is dropped, no price or name is changed, no table is
-- granted; the only rows written are today's prices' own history rows, in the three new columns.
-- Safe to run twice (supabase/tests/0089).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('cpw.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('cpw.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. Who set a price, and what its history says.
-- =================================================================================================
alter table public.trim_prices add column if not exists set_by uuid;
comment on column public.trim_prices.set_by is 'Who set the price in the admin. Null: it was imported, and the import may change it.';

alter table public.price_history
  add column if not exists is_official boolean,
  add column if not exists source_url  text,
  add column if not exists seen_on     date;
comment on column public.price_history.is_official is 'As public.trim_prices had it. Null: an option''s price, or a change from before this was recorded.';

create or replace function app_auth.record_price_change()
returns trigger language plpgsql security definer set search_path = '' as $fn$
declare
  v     jsonb;
  v_old jsonb;
  v_tr  text := nullif(pg_catalog.current_setting('app.trace_id', true), '');
begin
  if tg_op = 'DELETE' then
    v := pg_catalog.to_jsonb(old);
  else
    v := pg_catalog.to_jsonb(new);
  end if;
  if tg_op = 'UPDATE' then
    v_old := pg_catalog.to_jsonb(old);
    if (v -> 'price_amount') is not distinct from (v_old -> 'price_amount')
       and (v -> 'on_request') is not distinct from (v_old -> 'on_request')
       and (v -> 'market_code') is not distinct from (v_old -> 'market_code')
       -- A trim's price only: an option's has none of these.
       and (v -> 'is_official') is not distinct from (v_old -> 'is_official')
       and (v -> 'source_url') is not distinct from (v_old -> 'source_url')
       and (v -> 'seen_on') is not distinct from (v_old -> 'seen_on') then
      return null;  -- nothing about the price changed
    end if;
  end if;
  if v_tr is not null and v_tr !~ '^[A-Za-z0-9-]{8,64}$' then
    v_tr := null;
  end if;
  insert into public.price_history
    (brand_id, entity, trim_id, option_assignment_id, market_code, price_amount, on_request, change, changed_by, trace_id,
     is_official, source_url, seen_on, changed_at)
  values
    ((v ->> 'brand_id')::uuid,
     case tg_table_name when 'trim_prices' then 'trim' else 'option' end,
     (v ->> 'trim_id')::uuid,
     (v ->> 'option_assignment_id')::uuid,
     v ->> 'market_code',
     (v ->> 'price_amount')::numeric,
     (v ->> 'on_request')::boolean,
     pg_catalog.lower(tg_op),
     auth.uid(),
     v_tr,
     (v ->> 'is_official')::boolean,
     v ->> 'source_url',
     (v ->> 'seen_on')::date,
     -- The clock, not the start of the transaction: one that waited for another's comes after it.
     pg_catalog.clock_timestamp());
  return null;
end $fn$;

-- Where each of today's prices is from, in its own history row: the newest one, when it is this price and says nothing
-- of it. The history is append-only for everybody, so its trigger is off for this one statement.
alter table public.price_history disable trigger price_history_append_only;
update public.price_history h
   set is_official = p.is_official, source_url = p.source_url, seen_on = p.seen_on
  from public.trim_prices p
 where h.entity = 'trim' and h.trim_id = p.trim_id and h.market_code = p.market_code and h.is_official is null and h.change <> 'delete'
   and h.price_amount is not distinct from p.price_amount and h.on_request = p.on_request
   and not exists (select 1 from public.price_history l
                    where l.trim_id = h.trim_id and l.market_code = h.market_code and l.changed_at > h.changed_at);
alter table public.price_history enable trigger price_history_append_only;

-- In the audit log too (A2). The price is blanked there for a role that doesn't see money; where it was seen is
-- recorded by name only.
insert into app_auth.audited_tables (entity_type, area, key_columns, value_columns, money_columns) values
  ('public.trim_prices', 'catalogue', array['id'],
     array['id', 'brand_id', 'trim_id', 'market_code', 'price_amount', 'on_request', 'is_official', 'seen_on', 'set_by', 'created_at', 'updated_at'],
     array['price_amount'])
on conflict (entity_type) do nothing;

do $trigger$
begin
  if not exists (select 1 from pg_catalog.pg_trigger
                  where tgrelid = 'public.trim_prices'::pg_catalog.regclass and tgname = 'trim_prices_audit') then
    create trigger trim_prices_audit after insert or update or delete on public.trim_prices
      for each row execute function app_auth.audit_row();
  end if;
end
$trigger$;

-- =================================================================================================
-- 2. The import leaves what somebody typed.
-- =================================================================================================
-- A trim's market with no price, because somebody removed it.
create or replace function app_auth.removed_trim_prices()
returns table (trim_id uuid, market_code text)
language sql stable set search_path = '' as $fn$
  select distinct h.trim_id, h.market_code
    from public.price_history h
   where h.entity = 'trim' and h.change = 'delete' and h.changed_by is not null
     and not exists (select 1 from public.trim_prices p where p.trim_id = h.trim_id and p.market_code = h.market_code)
     and not exists (select 1 from public.price_history l
                      where l.trim_id = h.trim_id and l.market_code = h.market_code and l.changed_at > h.changed_at)
$fn$;
comment on function app_auth.removed_trim_prices() is
  'Where somebody removed a trim''s price and nobody has set one since. The import doesn''t put it back.';

-- As in 20261231130000, with who set a price and the prices somebody removed.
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
        select p.id, p.brand_id, p.trim_id, p.market_code, p.price_amount, p.on_request, p.is_official, p.source_url, p.set_by from public.trim_prices p) x),
    'removedTrimPrices', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.trim_id, x.market_code), '[]'::jsonb)
        from app_auth.removed_trim_prices() x),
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

-- As in 20261231110000, and it refuses a plan that touches what somebody typed.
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

  -- ---- what somebody typed here stays ----
  if exists (select 1 from pg_catalog.jsonb_to_recordset(coalesce(i -> 'trim_prices', '[]'::jsonb)) x(trim_id uuid, market_code text)
               join app_auth.removed_trim_prices() r on r.trim_id = x.trim_id and r.market_code = x.market_code) then
    raise exception 'the plan puts back a price somebody removed' using errcode = '22023';
  end if;
  if exists (select 1 from pg_catalog.jsonb_to_recordset(coalesce(u -> 'trim_prices', '[]'::jsonb)) x(id uuid)
               join public.trim_prices p on p.id = x.id where p.set_by is not null) then
    raise exception 'the plan changes a price somebody set' using errcode = '22023';
  end if;
  -- English stands in for a missing Arabic name, so one that differs was written by somebody; and one that doesn't may
  -- have been taken off by somebody, so a car that is there gets an Arabic name from a person only.
  if exists (select 1 from pg_catalog.jsonb_to_recordset(coalesce(u -> 'models', '[]'::jsonb)) x(id uuid, name_en text, name_ar text)
               join public.models m on m.id = x.id where x.name_ar is distinct from case when m.name_ar = m.name_en then x.name_en else m.name_ar end) then
    raise exception 'the plan changes an Arabic name, which only a person does' using errcode = '22023';
  end if;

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

-- =================================================================================================
-- 3. What the writes share.
-- =================================================================================================
-- The owner's decision names the two roles, so it doesn't follow the area's table alone.
create or replace function app_auth.may_set_prices()
returns boolean
language sql stable set search_path = '' as $fn$
  select coalesce(app_auth.can_write('catalogue') and app_auth.staff_role() in ('superadmin', 'ops'), false)
$fn$;
comment on function app_auth.may_set_prices() is 'Whether the caller sets cars'' prices: the owner and operations, at aal2.';

create or replace function app_auth.require_price_setter()
returns uuid
language plpgsql stable set search_path = '' as $fn$
declare
  s record;
begin
  select x.user_id, x.role into s from app_auth.require_staff('catalogue', 'w') x;
  if app_auth.may_set_prices() is not true then
    raise exception 'not allowed: only the owner and operations change prices' using errcode = '42501';
  end if;
  return s.user_id;
end $fn$;
comment on function app_auth.require_price_setter() is
  'The person changing a car''s price: owner or operations at aal2. Anybody else: 42501.';

-- The trim's car, locked so that two people's changes follow one another and its markets stay. Returns its brand.
create or replace function app_auth.trim_for_price(p_trim_id uuid, p_market_code text)
returns table (brand_id uuid, model_id uuid)
language plpgsql volatile set search_path = '' as $fn$
begin
  if p_trim_id is null then
    raise exception 'trim_id is required' using errcode = '22023';
  end if;
  if p_market_code is null or p_market_code !~ '^[A-Z]{2}$' then
    raise exception 'market must be a two-letter country code in capitals' using errcode = '22023';
  end if;
  select t.model_id into model_id from public.trims t where t.id = p_trim_id;
  if not found then
    raise exception 'no such trim' using errcode = 'PT404';
  end if;
  brand_id := app_auth.car_for_markets(model_id);
  return next;
end $fn$;
comment on function app_auth.trim_for_price(uuid, text) is
  'Locks the car of a trim whose price is about to change. PT404 missing, PT409 deleted.';

-- =================================================================================================
-- 4. The read.
-- =================================================================================================
-- {model_id, publish_state, name_en, name_ar, may_set_prices, may_set_name,
--  markets: [{market_code, currency, sold}], the car's markets and any other one it has or had a price in,
--  trims: [{id, name_en, prices: [{market_code, amount, on_request, is_official, source_url, seen_on, updated_at}]}],
--  history: [{id, trim_id, market_code, amount, on_request, is_official, source_url, seen_on, change, at, by}], newest first}
create or replace function public.admin_car_prices(p_model_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_answer jsonb;
begin
  perform 1 from app_auth.require_staff('catalogue', 'r');
  if p_model_id is null then
    raise exception 'model_id is required' using errcode = '22023';
  end if;
  select pg_catalog.jsonb_build_object(
    'model_id', m.id, 'publish_state', m.publish_state, 'name_en', m.name_en, 'name_ar', m.name_ar,
    'may_set_prices', app_auth.may_set_prices(), 'may_set_name', coalesce(app_auth.can_write('catalogue'), false),
    'markets', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'market_code', x.market_code, 'currency', x.currency, 'sold', x.sold) order by x.market_code), '[]'::jsonb)
        from (select k.market_code, k.currency,
                     exists (select 1 from public.car_markets c where c.model_id = m.id and c.market_code = k.market_code) as sold,
                     exists (select 1 from public.price_history p join public.trims t on t.id = p.trim_id
                              where t.model_id = m.id and p.market_code = k.market_code) as priced
                from public.brand_markets k where k.brand_id = m.brand_id) x
       where x.sold or x.priced),
    'trims', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', t.id, 'name_en', t.name_en, 'prices', (
               select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                        'market_code', p.market_code, 'amount', p.price_amount, 'on_request', p.on_request, 'is_official', p.is_official,
                        'source_url', p.source_url, 'seen_on', p.seen_on, 'updated_at', p.updated_at) order by p.market_code), '[]'::jsonb)
                 from public.trim_prices p where p.trim_id = t.id))
               order by t.order_index, t.name_en, t.id), '[]'::jsonb)
        from public.trims t where t.model_id = m.id),
    'history', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'id', h.id, 'trim_id', h.trim_id, 'market_code', h.market_code, 'amount', h.price_amount, 'on_request', h.on_request,
               'is_official', h.is_official, 'source_url', h.source_url, 'seen_on', h.seen_on, 'change', h.change,
               'at', h.changed_at, 'by', app_auth.readable_person_name(h.changed_by)) order by h.changed_at desc, h.id), '[]'::jsonb)
        from (select y.* from public.price_history y
               where y.trim_id in (select t.id from public.trims t where t.model_id = m.id)
               order by y.changed_at desc, y.id limit 200) h))
    into v_answer
    from public.models m join public.brands b on b.id = m.brand_id
   where m.id = p_model_id and m.deleted_at is null and b.deleted_at is null;
  if v_answer is null then
    raise exception 'no such car' using errcode = 'PT404';
  end if;
  return v_answer;
end $fn$;
comment on function public.admin_car_prices(uuid) is
  'One car''s trims with their price in each market, its last 200 price changes and its names, for staff who read the catalogue area at aal2.';

-- =================================================================================================
-- 5. The writes.
-- =================================================================================================
-- p_expected_updated_at: the price's updated_at as the person saw it, null when they saw none.
create or replace function public.admin_set_trim_price(
  p_trim_id uuid, p_market_code text, p_expected_updated_at timestamptz, p_price_amount numeric, p_on_request boolean,
  p_is_official boolean, p_source_url text, p_seen_on date, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_actor uuid;
  c       record;
  k       public.trim_prices%rowtype;
  v_found boolean;
  v_row   jsonb;
begin
  v_actor := app_auth.require_price_setter();
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_on_request is null or p_is_official is null then
    raise exception 'on_request and is_official are required' using errcode = '22023';
  end if;
  if p_on_request then
    -- Nobody saw a number, so there is nothing to say about where.
    if p_price_amount is not null or not p_is_official or p_source_url is not null or p_seen_on is not null then
      raise exception 'on request goes without a price, a link or a date' using errcode = '22023';
    end if;
  else
    -- Written so that NaN is refused too: it is greater than every number.
    if p_price_amount is null or not (p_price_amount > 0 and p_price_amount <= 9999999999.99)
       or p_price_amount <> pg_catalog.round(p_price_amount, 2) then
      raise exception 'price must be more than 0, with at most 2 decimals' using errcode = '22023';
    end if;
    if p_seen_on is null or p_seen_on < date '2000-01-01' or p_seen_on > (pg_catalog.now() at time zone 'UTC')::date + 1 then
      raise exception 'the day the price was seen is required, and can''t be later than today' using errcode = '22023';
    end if;
    if not p_is_official and p_source_url is null then
      raise exception 'a price that isn''t official needs the link it was seen on' using errcode = '22023';
    end if;
    if p_source_url is not null and (pg_catalog.length(p_source_url) > 2048
         or p_source_url !~* '^https://([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}([/?#][^[:space:]"<>]*)?$') then
      raise exception 'the link must start with https:// and a website''s name' using errcode = '22023';
    end if;
  end if;
  select * into c from app_auth.trim_for_price(p_trim_id, p_market_code);

  select * into k from public.trim_prices x where x.trim_id = p_trim_id and x.market_code = p_market_code for update;
  v_found := found;
  if (v_found and k.updated_at is distinct from p_expected_updated_at) or (not v_found and p_expected_updated_at is not null) then
    raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
  end if;
  if not v_found then
    if not exists (select 1 from public.car_markets x where x.model_id = c.model_id and x.market_code = p_market_code) then
      raise exception 'the car isn''t sold in this market: add the market to the car first' using errcode = 'PT409';
    end if;
    insert into public.trim_prices as x (brand_id, trim_id, market_code, price_amount, on_request, is_official, source_url, seen_on, set_by)
    values (c.brand_id, p_trim_id, p_market_code, p_price_amount, p_on_request, p_is_official, p_source_url, p_seen_on, v_actor)
    returning pg_catalog.to_jsonb(x.*) into v_row;
    return v_row;
  end if;
  if k.set_by is not null and k.price_amount is not distinct from p_price_amount and k.on_request = p_on_request
     and k.is_official = p_is_official and k.source_url is not distinct from p_source_url and k.seen_on is not distinct from p_seen_on then
    return pg_catalog.to_jsonb(k);
  end if;
  update public.trim_prices x
     set price_amount = p_price_amount, on_request = p_on_request, is_official = p_is_official,
         source_url = p_source_url, seen_on = p_seen_on, set_by = v_actor
   where x.id = k.id returning pg_catalog.to_jsonb(x.*) into v_row;
  return v_row;
end $fn$;
comment on function public.admin_set_trim_price(uuid, text, timestamptz, numeric, boolean, boolean, text, date, text) is
  'A trim''s price in one of its car''s markets, in the market''s currency, or on request. Owner and operations. PT409 when somebody else changed it first.';

create or replace function public.admin_remove_trim_price(
  p_trim_id uuid, p_market_code text, p_expected_updated_at timestamptz, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  k public.trim_prices%rowtype;
begin
  perform app_auth.require_price_setter();
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_expected_updated_at is null then
    raise exception 'expected_updated_at is required' using errcode = '22023';
  end if;
  perform 1 from app_auth.trim_for_price(p_trim_id, p_market_code);
  select * into k from public.trim_prices x where x.trim_id = p_trim_id and x.market_code = p_market_code for update;
  if not found then
    raise exception 'there is no price here: somebody may have just removed it' using errcode = 'PT404';
  end if;
  if k.updated_at <> p_expected_updated_at then
    raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
  end if;
  delete from public.trim_prices x where x.id = k.id;
  return pg_catalog.to_jsonb(k);
end $fn$;
comment on function public.admin_remove_trim_price(uuid, text, timestamptz, text) is
  'A trim has no price in a market any more. The history keeps it. Owner and operations. PT409 when somebody else changed it first.';

-- p_name_ar null: none, and the English name stands in. p_expected_name_ar: the name as the person saw it.
create or replace function public.admin_set_car_arabic_name(
  p_model_id uuid, p_name_ar text, p_expected_name_ar text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_name text := app_auth.person_name(p_name_ar);
  m      record;
begin
  perform 1 from app_auth.require_staff('catalogue', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_model_id is null or p_expected_name_ar is null then
    raise exception 'model_id and expected_name_ar are required' using errcode = '22023';
  end if;
  -- An Arabic letter: a name without one is the English name, which stands in already.
  if p_name_ar is not null and (v_name is null or v_name !~ U&'[\0621-\064A\0671-\06D3]') then
    raise exception 'the Arabic name must have Arabic letters, on one line, with at most 120 characters' using errcode = '22023';
  end if;
  perform app_auth.car_for_markets(p_model_id);
  select x.name_en, x.name_ar into m from public.models x where x.id = p_model_id;
  if m.name_ar <> p_expected_name_ar then
    raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
  end if;
  v_name := coalesce(v_name, m.name_en);
  update public.models x set name_ar = v_name where x.id = p_model_id and x.name_ar <> v_name;
  return pg_catalog.jsonb_build_object('model_id', p_model_id, 'name_ar', v_name);
end $fn$;
comment on function public.admin_set_car_arabic_name(uuid, text, text, text) is
  'A car''s Arabic name, or none (null: the English one stands in). PT409 when somebody else changed it first.';

-- =================================================================================================
-- 6. Owners and EXECUTE, by name. The three that were replaced keep theirs.
-- =================================================================================================
alter function app_auth.removed_trim_prices()        owner to postgres;
alter function app_auth.may_set_prices()             owner to postgres;
alter function app_auth.require_price_setter()       owner to postgres;
alter function app_auth.trim_for_price(uuid, text)   owner to postgres;
alter function public.admin_car_prices(uuid)         owner to postgres;
alter function public.admin_set_trim_price(uuid, text, timestamptz, numeric, boolean, boolean, text, date, text) owner to postgres;
alter function public.admin_remove_trim_price(uuid, text, timestamptz, text) owner to postgres;
alter function public.admin_set_car_arabic_name(uuid, text, text, text) owner to postgres;

revoke execute on function app_auth.removed_trim_prices()      from public, anon, authenticated, service_role;
revoke execute on function app_auth.may_set_prices()           from public, anon, authenticated, service_role;
revoke execute on function app_auth.require_price_setter()     from public, anon, authenticated, service_role;
revoke execute on function app_auth.trim_for_price(uuid, text) from public, anon, authenticated, service_role;
revoke execute on function public.admin_car_prices(uuid)       from public, anon, service_role;
revoke execute on function public.admin_set_trim_price(uuid, text, timestamptz, numeric, boolean, boolean, text, date, text) from public, anon, service_role;
revoke execute on function public.admin_remove_trim_price(uuid, text, timestamptz, text) from public, anon, service_role;
revoke execute on function public.admin_set_car_arabic_name(uuid, text, text, text) from public, anon, service_role;
grant  execute on function public.admin_car_prices(uuid)       to authenticated;
grant  execute on function public.admin_set_trim_price(uuid, text, timestamptz, numeric, boolean, boolean, text, date, text) to authenticated;
grant  execute on function public.admin_remove_trim_price(uuid, text, timestamptz, text) to authenticated;
grant  execute on function public.admin_set_car_arabic_name(uuid, text, text, text) to authenticated;

-- =================================================================================================
-- 7. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  f record;
  r text;
  v_bad text := '';
begin
  for f in
    select v.sig, v.caller, v.definer, v.volatility, p.oid, p.prosecdef, p.provolatile, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from (values
        ('app_auth.record_price_change()',                            null,            true,  'v'),
        ('app_auth.catalogue_snapshot()',                             null,            false, 's'),
        ('app_auth.apply_catalogue_plan(jsonb)',                      null,            false, 'v'),
        ('app_auth.removed_trim_prices()',                            null,            false, 's'),
        ('app_auth.may_set_prices()',                                 null,            false, 's'),
        ('app_auth.require_price_setter()',                           null,            false, 's'),
        ('app_auth.trim_for_price(uuid,text)',                        null,            false, 'v'),
        ('public.admin_car_prices(uuid)',                             'authenticated', true,  's'),
        ('public.admin_set_trim_price(uuid,text,timestamptz,numeric,boolean,boolean,text,date,text)', 'authenticated', true, 'v'),
        ('public.admin_remove_trim_price(uuid,text,timestamptz,text)', 'authenticated', true, 'v'),
        ('public.admin_set_car_arabic_name(uuid,text,text,text)',     'authenticated', true,  'v')
      ) v(sig, caller, definer, volatility)
      join pg_catalog.pg_proc p on p.oid = v.sig::pg_catalog.regprocedure
  loop
    foreach r in array array['anon', 'authenticated', 'service_role'] loop
      if pg_catalog.has_function_privilege(r, f.oid, 'EXECUTE') is distinct from (r is not distinct from f.caller) then
        v_bad := v_bad || r || ' and EXECUTE on ' || f.sig || '; ';
      end if;
    end loop;
    if f.owner <> 'postgres' or f.config <> 'search_path=""' or f.provolatile::text <> f.volatility or f.prosecdef <> f.definer then
      v_bad := v_bad || f.sig || ' is owned by ' || f.owner || ', ' || f.provolatile || ', with ' || f.config || '; ';
    end if;
  end loop;
  -- A price that isn't official never reaches a visitor: the rule that narrows every other one is still there.
  if not exists (select 1 from pg_catalog.pg_policy p
                  where p.polrelid = 'public.trim_prices'::pg_catalog.regclass and p.polname = 'trim_prices_unofficial_staff_only'
                    and not p.polpermissive and p.polcmd = 'r' and p.polroles = array[0::pg_catalog.oid]) then
    v_bad := v_bad || 'the rule that keeps unofficial prices for staff is missing; ';
  end if;
  if exists (select 1 from app_auth.browser_table_dml()) then
    v_bad := v_bad || 'a browser role can write a table; ';
  end if;
  if exists (select 1 from app_auth.adopted_exposure()) then
    v_bad := v_bad || 'the adopted schemas are exposed; ';
  end if;
  if v_bad <> '' then
    raise exception 'car prices writes: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 8. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('cpw.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('cpw.lock_timeout'), false);
