-- 20261231130000_catalogue_sides.sql
-- A12, the second part of the database: where a trim's price came from, and what the Cars pages couldn't
-- know yet (owner, 2026-12-29).
--
--   public.trim_prices                  + is_official (default true), source_url, seen_on. Every price that
--                                       is there stays official, with no source.
--   a price that isn't official         is for staff only: a restrictive policy, whichever other policy lets
--                                       a reader in, and public.showroom_catalog leaves it out.
--   public.admin_catalogue_sides(uuid)  NEW, the only new function: each car's market sides and whether the
--                                       showroom has the car; for one car, also each side's configurator
--                                       settings. Area catalogue.
--   public.admin_catalogue_cars         + colours and interiors (counts); prices_from says is_official, and
--                                       an official and an unofficial price are never one row.
--   public.admin_catalogue_car          + is_official, source_url and seen_on on each trim's price.
--   app_auth.catalogue_snapshot         + is_official and source_url, so the import can leave such a price be.
--
-- The four functions that were there are replaced whole, each as its last migration has it plus the lines
-- above, and keep their owner and EXECUTE. Nothing is dropped, no row is written, no table is granted. Safe
-- to run twice (supabase/tests/0052).
--
-- THE SHOWROOM'S DATA (catalog.*) is display data: from it, only whether it has the car and in which markets.
-- NOT HERE: a car's brochures (a read of their own) and whether its pictures are protected (only the
-- configurator server knows for certain, because part of the switch is its own setting).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('a12s.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('a12s.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. Where a price came from.
-- =================================================================================================
alter table public.trim_prices
  add column if not exists is_official boolean not null default true,
  add column if not exists source_url  text,
  add column if not exists seen_on     date;

do $checks$
begin
  if not exists (select 1 from pg_catalog.pg_constraint
                  where conrelid = 'public.trim_prices'::pg_catalog.regclass and conname = 'trim_prices_source_ck') then
    -- A price that isn't the maker's own always says where it was seen, and when.
    alter table public.trim_prices add constraint trim_prices_source_ck check (
      (source_url is null or (source_url ~ '^https://[^[:space:]"<>]+$' and length(source_url) <= 2048))
      and (is_official or (source_url is not null and seen_on is not null)));
  end if;
end
$checks$;

comment on column public.trim_prices.is_official is
  'The maker''s or its distributor''s own published price. False: seen somewhere else, for staff only; the public showroom never shows it.';
comment on column public.trim_prices.source_url is 'The page the price was seen on. Null: not recorded.';
comment on column public.trim_prices.seen_on is 'The day it was seen there.';

-- Restrictive: it narrows every policy that lets somebody read a price, today's and later ones.
do $policy$
begin
  if not exists (select 1 from pg_catalog.pg_policy
                  where polrelid = 'public.trim_prices'::pg_catalog.regclass and polname = 'trim_prices_unofficial_staff_only') then
    create policy trim_prices_unofficial_staff_only on public.trim_prices as restrictive
      for select using (is_official or (select app_auth.is_autoverse_staff()));
  end if;
end
$policy$;

-- =================================================================================================
-- 2. The public showroom's read: as in 20260928140000, without a price that isn't official.
-- =================================================================================================
create or replace function public.showroom_catalog(p_subdomain text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $fn$
  with bm as (
    select bm.*
      from public.brand_markets bm
      join public.brands b on b.id = bm.brand_id
     where bm.subdomain = p_subdomain
       and bm.live
       and b.status = 'live'
  ),
  m as (
    select mo.* from public.models mo
      join bm on mo.brand_id = bm.brand_id
     where mo.publish_state = 'published'
  ),
  t as (
    select tr.* from public.trims tr
      join m on tr.model_id = m.id and tr.brand_id = m.brand_id
     where tr.publish_state = 'published'
  ),
  used_keys as (
    select unnest(array[m.body_type, m.fuel, m.fuel_category, m.drive, m.transmission]) as id from m
    union
    select t.drive from t
  ),
  -- The spec ledger of the published models only (joined on model AND brand, as everywhere above).
  st as (
    select s.* from public.spec_tabs s
      join m on s.model_id = m.id and s.brand_id = m.brand_id
  ),
  sg as (
    select g.* from public.spec_groups g
      join st on g.tab_id = st.id and g.model_id = st.model_id and g.brand_id = st.brand_id
  ),
  -- A per-trim value the page may show: a PUBLISHED trim of this model, and exactly two strings.
  -- (The database doesn't enforce the {en, ar} shape at write time, so a malformed entry is dropped
  -- here rather than breaking the whole catalogue's parse on the page.)
  tv as (
    select r.id as row_id, e.key, e.value
      from public.spec_rows r
      join sg on r.group_id = sg.id and r.model_id = sg.model_id and r.brand_id = sg.brand_id
      cross join lateral jsonb_each(r.trim_values) e
     where r.scope = 'per_trim'
       and jsonb_typeof(e.value) = 'object'
       and jsonb_typeof(e.value -> 'en') = 'string'
       and jsonb_typeof(e.value -> 'ar') = 'string'
       and exists (select 1 from t where t.id::text = e.key and t.model_id = r.model_id)
  ),
  -- A per-trim row with nothing for any published trim is left out entirely: its label alone
  -- ("Launch Edition carbon pack") would announce a pre-launch trim.
  sr as (
    select r.* from public.spec_rows r
      join sg on r.group_id = sg.id and r.model_id = sg.model_id and r.brand_id = sg.brand_id
     where r.scope = 'all_trims' or exists (select 1 from tv where tv.row_id = r.id)
  ),
  -- The current consent text of this brand-market: the latest one already published.
  lc as (
    select c.version, c.text_en, c.text_ar
      from public.consent_texts c
      join bm on c.brand_id = bm.brand_id and c.market_code = bm.market_code
     where c.published_at <= now()
     order by c.published_at desc, c.created_at desc, c.id
     limit 1
  ),
  -- The brand's newest unrevoked web key. The key string only.
  ck as (
    select k.key
      from public.brand_publishable_keys k
      join bm on k.brand_id = bm.brand_id
     where k.revoked_at is null
       and k.label = 'web'
     order by k.created_at desc, k.id
     limit 1
  )
  select jsonb_build_object(
    'brand', (
      select jsonb_build_object('slug', b.slug, 'name', b.name)
        from public.brands b join bm on b.id = bm.brand_id),
    'market', (
      select jsonb_build_object(
        'market_code', bm.market_code, 'currency', bm.currency, 'locale', bm.locale, 'rtl', bm.rtl,
        'subdomain', bm.subdomain, 'whatsapp_number', bm.whatsapp_number,
        'footer_description_en', bm.footer_description_en,
        'footer_description_ar', bm.footer_description_ar,
        'footer_tagline_en', bm.footer_tagline_en, 'footer_tagline_ar', bm.footer_tagline_ar,
        'footer_link_columns', bm.footer_link_columns, 'social_links', bm.social_links,
        'hotline', bm.hotline, 'contact_email', bm.contact_email,
        'cities_en', bm.cities_en, 'cities_ar', bm.cities_ar, 'lead_cities', bm.lead_cities)
        from bm),
    'theme', (
      select jsonb_build_object(
        'accent_hex', th.accent_hex, 'on_accent', th.on_accent, 'hover_hex', th.hover_hex,
        'muted_hex', th.muted_hex, 'focus_hex', th.focus_hex,
        'logo_light_asset_ref', th.logo_light_asset_ref,
        'logo_dark_asset_ref', th.logo_dark_asset_ref,
        'favicon_asset_ref', th.favicon_asset_ref)
        from public.brand_themes th join bm on th.brand_id = bm.brand_id and th.market_code = bm.market_code),
    -- Slice 7: the lead form's consent text (null: no lead CTAs) and the capture key (null: none).
    'lead_consent', (
      select jsonb_build_object('version', lc.version, 'en', lc.text_en, 'ar', lc.text_ar) from lc),
    'capture_key', (select ck.key from ck),
    'models', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'slug', m.slug, 'name_en', m.name_en, 'name_ar', m.name_ar, 'year', m.year,
        'badge_label', m.badge_label, 'body_type', m.body_type, 'fuel', m.fuel,
        'fuel_category', m.fuel_category, 'drive', m.drive, 'transmission', m.transmission,
        'seats', m.seats, 'accel_0_100_s', m.accel_0_100_s, 'power_hp', m.power_hp,
        'top_speed_kph', m.top_speed_kph, 'torque_nm', m.torque_nm,
        'efficiency_label_en', m.efficiency_label_en, 'efficiency_label_ar', m.efficiency_label_ar,
        'efficiency_value', m.efficiency_value, 'efficiency_icon_kind', m.efficiency_icon_kind,
        'order_index', m.order_index) order by m.order_index, m.slug)
        from m), '[]'::jsonb),
    'trims', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'model_id', t.model_id, 'slug', t.slug, 'name_en', t.name_en,
        'name_ar', t.name_ar, 'drive', t.drive, 'seats', t.seats,
        'accel_0_100_s', t.accel_0_100_s, 'power_hp', t.power_hp,
        'top_speed_kph', t.top_speed_kph, 'torque_nm', t.torque_nm,
        'order_index', t.order_index) order by t.model_id, t.order_index, t.slug)
        from t), '[]'::jsonb),
    -- This market's prices only; currency is the market's (price_amount, #67).
    'prices', coalesce((
      select jsonb_agg(jsonb_build_object(
        'trim_id', p.trim_id, 'price_amount', p.price_amount, 'on_request', p.on_request)
        order by p.trim_id)
        from public.trim_prices p
        join t on p.trim_id = t.id and p.brand_id = t.brand_id
        join bm on p.brand_id = bm.brand_id and p.market_code = bm.market_code
       -- Never a price that isn't the maker's own (20261231130000).
       where p.is_official), '[]'::jsonb),
    -- Card (side) and hero (front-34) images of published models and trims, public copies only.
    -- Per-colour renders are left out: without their colour key the page couldn't choose one, and
    -- colour belongs to the configurator.
    'assets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'model_id', a.model_id, 'trim_id', a.trim_id, 'view_key', a.view_key,
        'public_path', a.public_path, 'width', a.width, 'height', a.height)
        order by a.public_path)
        from public.assets a
        join m on a.model_id = m.id and a.brand_id = m.brand_id
       where a.public_path is not null
         and a.kind in ('render', 'image')
         and a.view_key in ('side', 'front-34')
         and (a.trim_id is null or exists (select 1 from t where t.id = a.trim_id))), '[]'::jsonb),
    -- Display names for the attribute keys this catalogue uses (vocabulary decision, #69).
    'vocabulary', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'kind', v.kind, 'display_en', v.display_en, 'display_ar', v.display_ar)
        order by v.kind, v.id)
        from public.vocabulary_registry v
       where v.id in (select id from used_keys where id is not null)
         and v.kind in ('body_type', 'fuel', 'drive', 'transmission')), '[]'::jsonb),
    -- The spec ledger (slice 5, spec §5.8). The drawer resolves a row for one trim
    -- (resolveLedgerRow): the shared value of an all-trims row, or that trim's entry.
    'spec', jsonb_build_object(
      'tabs', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', st.id, 'model_id', st.model_id, 'key', st.key,
          'title_en', st.title_en, 'title_ar', st.title_ar, 'order_index', st.order_index)
          order by st.model_id, st.order_index, st.key)
          from st), '[]'::jsonb),
      'groups', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', sg.id, 'tab_id', sg.tab_id, 'model_id', sg.model_id,
          'title_en', sg.title_en, 'title_ar', sg.title_ar,
          'note_en', sg.note_en, 'note_ar', sg.note_ar, 'order_index', sg.order_index)
          order by sg.model_id, sg.tab_id, sg.order_index, sg.id)
          from sg), '[]'::jsonb),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', sr.id, 'group_id', sr.group_id, 'model_id', sr.model_id,
          'key_en', sr.key_en, 'key_ar', sr.key_ar, 'scope', sr.scope,
          'value_en', sr.value_en, 'value_ar', sr.value_ar,
          -- Per-trim values of PUBLISHED trims only, well-formed only, rebuilt as {en, ar}. Never
          -- empty: a per-trim row with none is left out above.
          'trim_values', case when sr.scope = 'per_trim' then (
              select jsonb_object_agg(tv.key, jsonb_build_object('en', tv.value ->> 'en', 'ar', tv.value ->> 'ar'))
                from tv where tv.row_id = sr.id
            ) end,
          'order_index', sr.order_index)
          order by sr.model_id, sr.group_id, sr.order_index, sr.id)
          from sr), '[]'::jsonb)
    )
  )
  where exists (select 1 from bm)
$fn$;

-- =================================================================================================
-- 3. The import's snapshot: as in 20261231110000, with where a price came from.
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
        select p.id, p.brand_id, p.trim_id, p.market_code, p.price_amount, p.on_request, p.is_official, p.source_url from public.trim_prices p) x),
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

-- =================================================================================================
-- 4. The Cars pages' two reads: as in 20261231100000, with the prices' sources and two counts.
-- =================================================================================================
create or replace function public.admin_catalogue_cars()
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_cars  jsonb;
begin
  perform 1 from app_auth.require_staff('catalogue', 'r');
  select coalesce(pg_catalog.jsonb_agg(
           app_auth.catalogue_car_record(m) || pg_catalog.jsonb_build_object(
             'trims', (select count(*) from public.trims t where t.model_id = m.id),
             'colours', (select count(*) from public.option_assignments o where o.model_id = m.id and o.kind = 'exterior_color'),
             'interiors', (select count(*) from public.option_assignments o where o.model_id = m.id and o.kind = 'interior_color'),
             'prices_from', (
               select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                        'market_code', x.market_code, 'currency', x.currency, 'amount', x.amount,
                        'is_official', x.is_official) order by x.market_code, x.is_official desc), '[]'::jsonb)
                 from (select p.market_code, k.currency, p.is_official, min(p.price_amount) as amount
                         from public.trims t
                         join public.trim_prices p on p.trim_id = t.id
                         join public.brand_markets k on k.brand_id = p.brand_id and k.market_code = p.market_code
                        where t.model_id = m.id and p.price_amount is not null
                        group by p.market_code, k.currency, p.is_official) x))
           order by b.name, b.id, m.order_index, m.name_en, m.id), '[]'::jsonb)
    into v_cars
    from public.models m
    join public.brands b on b.id = m.brand_id
   where m.deleted_at is null and b.deleted_at is null;
  return pg_catalog.jsonb_build_object('cars', v_cars);
end $fn$;

create or replace function public.admin_catalogue_car(p_model_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_answer jsonb;
begin
  perform 1 from app_auth.require_staff('catalogue', 'r');
  if p_model_id is null then
    raise exception 'model_id is required' using errcode = '22023';
  end if;
  select app_auth.catalogue_car_record(m) || pg_catalog.jsonb_build_object(
    'fuel_category', (select v.display_en from public.vocabulary_registry v where v.id = m.fuel_category),
    'drive', (select v.display_en from public.vocabulary_registry v where v.id = m.drive),
    'transmission', (select v.display_en from public.vocabulary_registry v where v.id = m.transmission),
    'seats', m.seats, 'accel_0_100_s', m.accel_0_100_s, 'power_hp', m.power_hp, 'top_speed_kph', m.top_speed_kph,
    'torque_nm', m.torque_nm, 'efficiency_label_en', m.efficiency_label_en, 'efficiency_label_ar', m.efficiency_label_ar,
    'efficiency_value', m.efficiency_value, 'enhanced_url', m.enhanced_url, 'asset_base_path', m.asset_base_path,
    'markets', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                         'market_code', k.market_code, 'currency', k.currency) order by k.market_code), '[]'::jsonb)
                  from public.brand_markets k where k.brand_id = m.brand_id),
    'trims', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                  'id', t.id, 'name_en', t.name_en, 'name_ar', t.name_ar, 'publish_state', t.publish_state,
                  'fuel', (select v.display_en from public.vocabulary_registry v where v.id = t.fuel),
                  'drive', (select v.display_en from public.vocabulary_registry v where v.id = t.drive),
                  'seats', t.seats, 'accel_0_100_s', t.accel_0_100_s, 'power_hp', t.power_hp,
                  'top_speed_kph', t.top_speed_kph, 'torque_nm', t.torque_nm,
                  'prices', (
                    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                             'market_code', p.market_code, 'amount', p.price_amount, 'on_request', p.on_request,
                             'is_official', p.is_official, 'source_url', p.source_url, 'seen_on', p.seen_on)
                             order by p.market_code), '[]'::jsonb)
                      from public.trim_prices p where p.trim_id = t.id))
                  order by t.order_index, t.name_en, t.id), '[]'::jsonb)
                from public.trims t where t.model_id = m.id),
    'options', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                  'id', o.id, 'kind', o.kind, 'name_en', coalesce(o.display_en, v.display_en),
                  'name_ar', coalesce(o.display_ar, v.display_ar), 'swatch_hex', o.swatch_hex, 'swatch_hex_2', o.swatch_hex_2,
                  'all_trims', o.all_trims, 'trim_ids', coalesce(pg_catalog.to_jsonb(o.trim_ids), '[]'::jsonb),
                  'selectable', o.selectable, 'unavailable_reason_en', o.unavailable_reason_en,
                  'prices', (
                    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                             'market_code', p.market_code, 'amount', p.price_amount, 'on_request', p.on_request)
                             order by p.market_code), '[]'::jsonb)
                      from public.option_prices p where p.option_assignment_id = o.id))
                  order by o.kind, o.order_index, o.vocabulary_id), '[]'::jsonb)
                  from public.option_assignments o
                  join public.vocabulary_registry v on v.id = o.vocabulary_id
                 where o.model_id = m.id),
    'specs', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                'id', s.id, 'title_en', s.title_en, 'title_ar', s.title_ar,
                'groups', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'id', g.id, 'title_en', g.title_en, 'title_ar', g.title_ar, 'note_en', g.note_en,
                    'rows', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                        'id', r.id, 'key_en', r.key_en, 'key_ar', r.key_ar, 'scope', r.scope,
                        'value_en', r.value_en, 'value_ar', r.value_ar, 'trim_values', r.trim_values)
                        order by r.order_index, r.id), '[]'::jsonb)
                      from public.spec_rows r where r.group_id = g.id))
                    order by g.order_index, g.id), '[]'::jsonb)
                  from public.spec_groups g where g.tab_id = s.id))
                order by s.order_index, s.id), '[]'::jsonb)
                from public.spec_tabs s where s.model_id = m.id),
    'pictures', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                   'id', a.id, 'kind', a.kind, 'view_key', a.view_key, 'width', a.width, 'height', a.height,
                   'trim_id', a.trim_id, 'published', a.public_path is not null)
                   order by a.kind, a.view_key, a.id), '[]'::jsonb)
                   from (select x.* from public.assets x where x.model_id = m.id and x.kind in ('render', 'image')
                          order by x.kind, x.view_key, x.id limit 200) a),
    'settings', (select pg_catalog.jsonb_build_object('version', c.version, 'saved_at', c.created_at,
                   'document', c.document - array['colors', 'interiors', 'grades', 'paths', 'availableFonts', 'availableIcons'])
                   from public.configurator_configs c where c.model_id = m.id order by c.version desc limit 1))
    into v_answer
    from public.models m
    join public.brands b on b.id = m.brand_id
   where m.id = p_model_id and m.deleted_at is null and b.deleted_at is null;
  if v_answer is null then
    raise exception 'no such car' using errcode = 'PT404';
  end if;
  return v_answer;
end $fn$;

-- =================================================================================================
-- 5. Each car's sides and showroom.
--    {cars: [{model_id, showroom: [market] | null, sides: [{brand_key, model_key, market_code, is_main,
--             frames_url, settings?}]}]}, the main side first.
--    showroom    null: this database has no showroom.
--    settings    only when one car is asked for; null when a side has none. {saved_at, document, turns,
--                ambient}: the document without its colours, interiors, trims, folders, fonts and icons.
--                turns: each trim's pictures in a full turn. ambient: frames, spherical, or null for a car
--                without ambient light.
-- =================================================================================================
create or replace function public.admin_catalogue_sides(p_model_id uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_show   jsonb;
  v_answer jsonb;
begin
  perform 1 from app_auth.require_staff('catalogue', 'r');
  if p_model_id is not null and not exists (
       select 1 from public.models m join public.brands b on b.id = m.brand_id
        where m.id = p_model_id and m.deleted_at is null and b.deleted_at is null) then
    raise exception 'no such car' using errcode = 'PT404';
  end if;
  if pg_catalog.to_regclass('catalog.models') is not null then
    -- Run as text: a database without the schema (CI, Preview) must still have this function.
    execute $show$
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('brand', m.brand, 'id', m.id, 'markets', (
               select coalesce(pg_catalog.jsonb_agg(distinct x.market_code), '[]'::jsonb)
                 from (select p.market_code from catalog.prices p where p.model_id = m.id
                       union select k.market_code from catalog.stock k where k.model_id = m.id) x))), '[]'::jsonb)
        from catalog.models m where m.status <> 'hidden'
    $show$ into v_show;
  end if;

  with sides as (
    select c.model_id, c.brand_key, c.model_key, c.market_code, c.is_main, c.frames_url, c.document, c.updated_at,
           -- The showroom's id for the car: the registry's where it has one.
           coalesce((select i.catalog_model_id from brochures.model_ids i
                      where i.admin_model_id = c.model_key and i.brand_id = c.brand_key), c.model_key) as show_id
      from public.configurator_cars c
      join public.models m on m.id = c.model_id and m.deleted_at is null
      join public.brands b on b.id = c.brand_id and b.deleted_at is null
     where p_model_id is null or c.model_id = p_model_id
  )
  select pg_catalog.jsonb_build_object('cars', coalesce(pg_catalog.jsonb_agg(q.car order by q.model_id), '[]'::jsonb))
    into v_answer
    from (
      select s.model_id, pg_catalog.jsonb_build_object(
        'model_id', s.model_id,
        'showroom', case when v_show is not null then (
           select coalesce(pg_catalog.jsonb_agg(distinct k.market), '[]'::jsonb)
             from sides a
             join pg_catalog.jsonb_array_elements(v_show) x(car) on x.car ->> 'brand' = a.brand_key and x.car ->> 'id' = a.show_id
             cross join lateral pg_catalog.jsonb_array_elements_text(x.car -> 'markets') k(market)
            where a.model_id = s.model_id) end,
        'sides', pg_catalog.jsonb_agg(
           pg_catalog.jsonb_build_object(
             'brand_key', s.brand_key, 'model_key', s.model_key, 'market_code', s.market_code, 'is_main', s.is_main,
             'frames_url', s.frames_url)
           || case when p_model_id is null then '{}'::jsonb else pg_catalog.jsonb_build_object('settings', (
                select pg_catalog.jsonb_build_object(
                         'saved_at', d.saved_at,
                         'document', d.document - array['colors', 'interiors', 'grades', 'paths', 'availableFonts', 'availableIcons'],
                         'turns', (
                           select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                    'trim', coalesce(g.trim ->> 'label', g.trim ->> 'id'), 'pictures', g.trim -> 'totalFrames') order by g.n), '[]'::jsonb)
                             from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(d.document -> 'grades') = 'array'
                                    then d.document -> 'grades' else '[]'::jsonb end) with ordinality g(trim, n)
                            where pg_catalog.jsonb_typeof(g.trim) = 'object'),
                         'ambient', (
                           select coalesce(a.interior ->> 'sequenceType', 'frames')
                             from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(d.document -> 'interiors') = 'array'
                                    then d.document -> 'interiors' else '[]'::jsonb end) a(interior)
                            where a.interior ->> 'id' = 'ambient_light' limit 1))
                  from (select s.document, s.updated_at as saved_at where not s.is_main and s.document is not null
                        union all
                        (select c.document, c.created_at from public.configurator_configs c
                          where s.is_main and c.model_id = s.model_id order by c.version desc limit 1)) d)) end
           order by s.is_main desc, s.market_code, s.brand_key)) as car
        from sides s group by s.model_id) q;
  return v_answer;
end $fn$;

comment on function public.admin_catalogue_sides(uuid) is
  'A12: each car''s market sides and showroom, and one car''s settings for each side, for staff who read the catalogue area at aal2.';

-- =================================================================================================
-- 6. Owner and EXECUTE of the new function. The replaced ones keep theirs; section 7 checks them all.
-- =================================================================================================
alter function public.admin_catalogue_sides(uuid) owner to postgres;
revoke execute on function public.admin_catalogue_sides(uuid) from public, anon, service_role;
grant  execute on function public.admin_catalogue_sides(uuid) to authenticated;

-- =================================================================================================
-- 7. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  f record;
  t record;
  r text;
  v_bypass boolean;
  v_bad text := '';
begin
  if not exists (select 1 from pg_catalog.pg_policy p where p.polrelid = 'public.trim_prices'::pg_catalog.regclass
                   and p.polname = 'trim_prices_unofficial_staff_only' and not p.polpermissive) then
    v_bad := v_bad || 'an unofficial price is not for staff only; ';
  end if;
  select x.rolsuper or x.rolbypassrls into v_bypass from pg_catalog.pg_roles x where x.rolname = 'postgres';
  for t in
    select c.oid::pg_catalog.regclass::text as rel, c.relowner, c.relrowsecurity, c.relforcerowsecurity
      from pg_catalog.pg_class c
     where c.oid in ('public.configurator_cars'::pg_catalog.regclass, 'public.trim_prices'::pg_catalog.regclass,
                     'brochures.model_ids'::pg_catalog.regclass)
  loop
    if not t.relrowsecurity then
      v_bad := v_bad || 'row-level security is off on ' || t.rel || '; ';
    elsif not v_bypass and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.rel || ' would hide rows from postgres; ';
    end if;
  end loop;
  for f in
    select v.sig, v.caller, v.definer, p.oid, p.prosecdef, p.provolatile, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from (values ('public.showroom_catalog(text)',      'anon',          true),
                   ('public.admin_catalogue_cars()',      'authenticated', true),
                   ('public.admin_catalogue_car(uuid)',   'authenticated', true),
                   ('public.admin_catalogue_sides(uuid)', 'authenticated', true),
                   ('app_auth.catalogue_snapshot()',      null,            false)) v(sig, caller, definer)
      join pg_catalog.pg_proc p on p.oid = v.sig::pg_catalog.regprocedure
  loop
    foreach r in array array['anon', 'authenticated', 'service_role'] loop
      if pg_catalog.has_function_privilege(r, f.oid, 'EXECUTE') is distinct from (r is not distinct from f.caller) then
        v_bad := v_bad || r || ' and EXECUTE on ' || f.sig || '; ';
      end if;
    end loop;
    if f.owner <> 'postgres' or f.config <> 'search_path=""' or f.provolatile <> 's' or f.prosecdef <> f.definer then
      v_bad := v_bad || f.sig || ' is owned by ' || f.owner || ', ' || f.provolatile || ', with ' || f.config || '; ';
    end if;
  end loop;
  if exists (select 1 from app_auth.browser_table_dml()) then
    v_bad := v_bad || 'a browser role can write a table; ';
  end if;
  if v_bad <> '' then
    raise exception 'A12 sides: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 8. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('a12s.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('a12s.lock_timeout'), false);
