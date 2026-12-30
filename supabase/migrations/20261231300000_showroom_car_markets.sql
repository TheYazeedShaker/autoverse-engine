-- 20261231300000_showroom_car_markets.sql
-- The public showroom shows a car only in the markets it is sold in (ADR 0018; the showroom plan, step 1).
--
--   public.showroom_catalog(text)   as in 20261231130000, and a car also needs a public.car_markets row for
--                                   this market, and not to be deleted. A car with no known market shows nowhere.
--
-- Until now a published car showed in every live market of its brand. Same name, arguments, answer's shape and
-- grants: the consumer needs no change.
--
-- ONE THING IS WRITTEN, once: a published car that shows on a live showroom today and has no market at all gets
-- that showroom's market, so nothing on the page changes. Expected to be the sample brand's cars only; the
-- pre-check counts them (docs/runbooks/showroom-car-markets-precheck.sql). On a second run nothing is written.
--
-- No table, column, policy or grant is created or changed. Undo: run the function from 20261231130000 again.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('scm.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('scm.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. What shows today keeps showing. Only while the read doesn't look at markets yet.
-- =================================================================================================
insert into public.car_markets (brand_id, model_id, market_code)
  select m.brand_id, m.id, k.market_code
    from public.models m
    join public.brands b on b.id = m.brand_id and b.status = 'live'
    join public.brand_markets k on k.brand_id = m.brand_id and k.live and k.subdomain is not null
   where m.publish_state = 'published' and m.deleted_at is null
     and not exists (select 1 from public.car_markets x where x.model_id = m.id)
     and not exists (select 1 from pg_catalog.pg_proc p
                      where p.oid = 'public.showroom_catalog(text)'::pg_catalog.regprocedure
                        and p.prosrc like '%public.car_markets%')
on conflict (model_id, market_code) do nothing;

-- =================================================================================================
-- 2. The read.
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
    -- Only a car that is sold in this market (one row at most: car_markets_key).
    select mo.* from public.models mo
      join bm on mo.brand_id = bm.brand_id
      join public.car_markets k on k.model_id = mo.id and k.market_code = bm.market_code
     where mo.publish_state = 'published'
       and mo.deleted_at is null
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

comment on function public.showroom_catalog(text) is
  'ADR 0018: one live brand-market''s showroom, for anon: its published cars that are sold in that market.';

alter function public.showroom_catalog(text) owner to postgres;
revoke execute on function public.showroom_catalog(text) from public, authenticated, service_role;
grant  execute on function public.showroom_catalog(text) to anon;

-- =================================================================================================
-- 3. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  p record;
begin
  select x.prosecdef, x.provolatile::text as volatility, pg_catalog.pg_get_userbyid(x.proowner) as owner,
         coalesce(pg_catalog.array_to_string(x.proconfig, ','), '') as config into p
    from pg_catalog.pg_proc x where x.oid = 'public.showroom_catalog(text)'::pg_catalog.regprocedure;
  if not p.prosecdef or p.volatility <> 's' or p.owner <> 'postgres' or p.config <> 'search_path=""'
     or not pg_catalog.has_function_privilege('anon', 'public.showroom_catalog(text)', 'EXECUTE')
     or pg_catalog.has_function_privilege('authenticated', 'public.showroom_catalog(text)', 'EXECUTE')
     or pg_catalog.has_function_privilege('service_role', 'public.showroom_catalog(text)', 'EXECUTE') then
    raise exception 'showroom car markets: showroom_catalog is not as this migration says';
  end if;
  if exists (select 1 from app_auth.browser_table_dml()) then
    raise exception 'showroom car markets: a browser role can write a table';
  end if;
end $$;

-- =================================================================================================
-- 4. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('scm.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('scm.lock_timeout'), false);
