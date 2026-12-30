-- 20261231310000_showroom_publish.sql
-- A showroom has its own on and off for each market, and shows a frozen copy of what was published (the
-- showroom plan, step 1; owner, 2026-12-30). Publishing a showroom never publishes the car: its publish_state
-- isn't touched, so the import goes on updating it.
--
--   public.showrooms            one row for each brand and market that was ever published: on or off, and which
--                               version it shows. The first publish makes it, OFF.
--   public.showroom_versions    every published copy, kept for good: the content, who published it, and the
--                               client's agreement: who agreed, on which day, and where it is kept.
--
--   public.admin_showroom              read: a brand's showrooms and their versions (catalogue)
--   public.admin_showroom_preview      read: what publishing these cars would show, and its fingerprint (brochures, w)
--   public.admin_publish_showroom      keeps a new version, and shows it from now on if the showroom is on
--   public.admin_set_showroom          switches it on or off, or brings an earlier version back
--   public.showroom_catalog            the visitors' read: below
--
-- WHO. Only the owner and operations publish, switch and bring back (owner, 2026-12-30): area distribution, and
-- the two roles by name. Marketing may preview. Nobody publishes without the client's written agreement: the
-- function refuses, and so does the table.
--
-- WHAT YOU SAW IS WHAT IS PUBLISHED. The preview gives a fingerprint of the content, and publishing takes it
-- back. If anything changed in between: PT409, and nothing is published. That is also what keeps a trim nobody
-- looked at out: a chosen car comes with all its trims, drafts too.
--
-- WHAT IS FROZEN, AND WHAT ISN'T. Frozen: the cars, their order, trims, pictures, technical data, words, theme.
-- Read each time: the official prices (never another price), the consent text and the form's key. And taken away
-- at once: a car that is deleted or no longer sold in the market, a trim that is gone, a picture that isn't public.
--
-- WHAT VISITORS SEE TODAY DOESN'T CHANGE. A brand and market with no row in public.showrooms is read as before:
-- its published cars that are sold there. The sample brand is read that way. As before, a brand or a market that
-- isn't live shows nothing, whatever its showroom says. Same name, argument, answer's shape and grants.
--
-- No row is written, and no existing table, column or policy is changed. Safe to run twice (supabase/tests/0071).
-- Undo: switch the showroom off (admin_set_showroom). To undo the migration, run showroom_catalog from the
-- migration before it: nothing else reads the new tables.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('shp.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('shp.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The two tables. Closed: read and written through functions only.
-- =================================================================================================
-- No foreign key to the brand: a version, with the client's agreement, outlives it, as the history does. So a
-- brand that was once published doesn't stop the purge of deleted brands either.
create table if not exists public.showroom_versions (
  id                uuid        primary key default gen_random_uuid(),
  brand_id          uuid        not null,
  market_code       text        not null,
  version           integer     not null,
  content           jsonb       not null,
  agreed_by         text        not null,
  agreed_on         date        not null,
  agreement_kept_at text        not null,
  published_by      uuid        not null,
  published_at      timestamptz not null default pg_catalog.now(),
  constraint showroom_versions_key        unique (brand_id, market_code, version),
  constraint showroom_versions_version_ck check (version >= 1),
  constraint showroom_versions_content_ck check (pg_catalog.jsonb_typeof(content) = 'object'
                                                 and not content ?| array['prices', 'lead_consent', 'capture_key']),
  constraint showroom_versions_agreed_ck  check (pg_catalog.length(agreed_by) between 2 and 120 and agreed_by ~ '[^[:space:]]'
                                                 and pg_catalog.length(agreement_kept_at) between 3 and 500 and agreement_kept_at ~ '[^[:space:]]')
);
create table if not exists public.showrooms (
  id           uuid        primary key default gen_random_uuid(),
  brand_id     uuid        not null references public.brands (id) on delete cascade,
  market_code  text        not null,
  is_on        boolean     not null default false,
  version      integer     not null,
  created_at   timestamptz not null default pg_catalog.now(),
  updated_at   timestamptz not null default pg_catalog.now(),
  constraint showrooms_key        unique (brand_id, market_code),
  constraint showrooms_version_fk foreign key (brand_id, market_code, version)
    references public.showroom_versions (brand_id, market_code, version)
);
alter table public.showroom_versions enable row level security;
alter table public.showrooms         enable row level security;
alter table public.showroom_versions owner to postgres;
alter table public.showrooms         owner to postgres;
revoke all on table public.showroom_versions, public.showrooms from public, anon, authenticated, service_role;

comment on table public.showroom_versions is
  'Every published copy of a showroom, with the client''s agreement. Never changed or deleted. Read through functions only.';
comment on column public.showroom_versions.agreed_by is 'Who agreed at the client, by name. In the history by column name only.';
comment on column public.showroom_versions.agreement_kept_at is 'Where the written agreement is kept: a folder, a file or an email.';
comment on table public.showrooms is
  'Whether a brand''s showroom is on in a market, and which version it shows. No row: never published. Read through functions only.';

insert into app_auth.audited_tables (entity_type, area, key_columns, value_columns) values
  ('public.showrooms', 'distribution', array['id'],
     array['id', 'brand_id', 'market_code', 'is_on', 'version', 'created_at', 'updated_at']),
  ('public.showroom_versions', 'distribution', array['id'],
     array['id', 'brand_id', 'market_code', 'version', 'agreed_on', 'published_by', 'published_at'])
on conflict (entity_type) do nothing;

do $triggers$
declare
  t record;
begin
  for t in select * from (values
      ('public.showrooms',         'showrooms_audit',               'after insert or update or delete', 'row',       'app_auth.audit_row'),
      ('public.showroom_versions', 'showroom_versions_audit',       'after insert',                     'row',       'app_auth.audit_row'),
      ('public.showroom_versions', 'showroom_versions_append_only', 'before update or delete',          'row',       'app_auth.forbid_mutation'),
      ('public.showroom_versions', 'showroom_versions_no_truncate', 'before truncate',                  'statement', 'app_auth.forbid_mutation')
    ) v(tab, name, moment, each_, fn) loop
    if not exists (select 1 from pg_catalog.pg_trigger x where x.tgrelid = t.tab::pg_catalog.regclass and x.tgname = t.name) then
      execute pg_catalog.format('create trigger %I %s on %s for each %s execute function %s()', t.name, t.moment, t.tab, t.each_, t.fn);
    end if;
  end loop;
end
$triggers$;

-- =================================================================================================
-- 2. What a showroom holds, and what a visitor gets.
-- =================================================================================================
-- The content of one brand's market, without what is read each time (prices, consent text, the form's key).
-- p_model_ids: the chosen cars, in order, with all their trims, whatever their publish_state. Null: the
-- published cars and trims, as the page showed before a showroom could be published.
create or replace function app_auth.showroom_content(p_brand_id uuid, p_market_code text, p_model_ids uuid[])
returns jsonb
language sql stable set search_path = '' as $fn$
  with bm as (
    select k.* from public.brand_markets k where k.brand_id = p_brand_id and k.market_code = p_market_code
  ),
  -- Only cars that are sold in this market (one row at most: car_markets_key), chosen ones in the order chosen.
  m as (
    select mo.*, coalesce(pg_catalog.array_position(p_model_ids, mo.id), mo.order_index) as place
      from public.models mo
      join bm on mo.brand_id = bm.brand_id
      join public.car_markets k on k.model_id = mo.id and k.market_code = bm.market_code
     where mo.deleted_at is null
       and case when p_model_ids is null then mo.publish_state = 'published' else mo.id = any (p_model_ids) end
  ),
  t as (
    select tr.* from public.trims tr
      join m on tr.model_id = m.id and tr.brand_id = m.brand_id
     where p_model_ids is not null or tr.publish_state = 'published'
  ),
  used_keys as (
    select unnest(array[m.body_type, m.fuel, m.fuel_category, m.drive, m.transmission]) as id from m
    union
    select t.drive from t
  ),
  -- The spec ledger of the shown models only (joined on model AND brand, as everywhere above).
  st as (
    select s.* from public.spec_tabs s
      join m on s.model_id = m.id and s.brand_id = m.brand_id
  ),
  sg as (
    select g.* from public.spec_groups g
      join st on g.tab_id = st.id and g.model_id = st.model_id and g.brand_id = st.brand_id
  ),
  -- A per-trim value the page may show: a shown trim of this model, and exactly two strings.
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
  -- A per-trim row with nothing for any shown trim is left out entirely: its label alone
  -- ("Launch Edition carbon pack") would announce a pre-launch trim.
  sr as (
    select r.* from public.spec_rows r
      join sg on r.group_id = sg.id and r.model_id = sg.model_id and r.brand_id = sg.brand_id
     where r.scope = 'all_trims' or exists (select 1 from tv where tv.row_id = r.id)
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
    'models', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'slug', m.slug, 'name_en', m.name_en, 'name_ar', m.name_ar, 'year', m.year,
        'badge_label', m.badge_label, 'body_type', m.body_type, 'fuel', m.fuel,
        'fuel_category', m.fuel_category, 'drive', m.drive, 'transmission', m.transmission,
        'seats', m.seats, 'accel_0_100_s', m.accel_0_100_s, 'power_hp', m.power_hp,
        'top_speed_kph', m.top_speed_kph, 'torque_nm', m.torque_nm,
        'efficiency_label_en', m.efficiency_label_en, 'efficiency_label_ar', m.efficiency_label_ar,
        'efficiency_value', m.efficiency_value, 'efficiency_icon_kind', m.efficiency_icon_kind,
        'order_index', m.place) order by m.place, m.slug)
        from m), '[]'::jsonb),
    'trims', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'model_id', t.model_id, 'slug', t.slug, 'name_en', t.name_en,
        'name_ar', t.name_ar, 'drive', t.drive, 'seats', t.seats,
        'accel_0_100_s', t.accel_0_100_s, 'power_hp', t.power_hp,
        'top_speed_kph', t.top_speed_kph, 'torque_nm', t.torque_nm,
        'order_index', t.order_index) order by t.model_id, t.order_index, t.slug)
        from t), '[]'::jsonb),
    -- Card (side) and hero (front-34) images of the shown models and trims, public copies only.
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
          -- Per-trim values of this showroom's trims only, well-formed only, rebuilt as {en, ar}. Never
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

comment on function app_auth.showroom_content(uuid, text, uuid[]) is
  'What a showroom holds: the chosen cars sold in the market, or with null its published ones. Without prices, consent text and key.';

-- The answer: the content, less what may no longer be shown, with today's official prices, consent text and key.
create or replace function app_auth.showroom_answer(p_brand_id uuid, p_market_code text, p_content jsonb)
returns jsonb
language sql stable set search_path = '' as $fn$
  with bm as (
    select k.* from public.brand_markets k where k.brand_id = p_brand_id and k.market_code = p_market_code
  ),
  m as (
    select x.value as car, mo.id, x.n
      from pg_catalog.jsonb_array_elements(p_content -> 'models') with ordinality x(value, n)
      join public.models mo on mo.id = (x.value ->> 'id')::uuid and mo.brand_id = p_brand_id and mo.deleted_at is null
      join public.car_markets k on k.model_id = mo.id and k.market_code = p_market_code
  ),
  t as (
    select x.value as trim_, tr.id, x.n
      from pg_catalog.jsonb_array_elements(p_content -> 'trims') with ordinality x(value, n)
      join public.trims tr on tr.id = (x.value ->> 'id')::uuid and tr.brand_id = p_brand_id
      join m on m.id = tr.model_id
  )
  select p_content || pg_catalog.jsonb_build_object(
    -- The address and the currency are the market's own: the page checks the one, and prices are in the other.
    'market', (p_content -> 'market') || (select pg_catalog.jsonb_build_object('subdomain', bm.subdomain, 'currency', bm.currency) from bm),
    'lead_consent', (
      select pg_catalog.jsonb_build_object('version', c.version, 'en', c.text_en, 'ar', c.text_ar)
        from public.consent_texts c
       where c.brand_id = p_brand_id and c.market_code = p_market_code and c.published_at <= pg_catalog.now()
       order by c.published_at desc, c.created_at desc, c.id limit 1),
    -- The brand's newest unrevoked web key. The key string only.
    'capture_key', (
      select k.key from public.brand_publishable_keys k
       where k.brand_id = p_brand_id and k.revoked_at is null and k.label = 'web'
       order by k.created_at desc, k.id limit 1),
    'models', (select coalesce(pg_catalog.jsonb_agg(m.car order by m.n), '[]'::jsonb) from m),
    'trims', (select coalesce(pg_catalog.jsonb_agg(t.trim_ order by t.n), '[]'::jsonb) from t),
    -- Never a price that isn't the maker's own (20261231130000).
    'prices', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'trim_id', p.trim_id, 'price_amount', p.price_amount, 'on_request', p.on_request) order by p.trim_id), '[]'::jsonb)
        from public.trim_prices p join t on t.id = p.trim_id
       where p.brand_id = p_brand_id and p.market_code = p_market_code and p.is_official),
    -- A picture that was taken down isn't public any more, whenever the copy was made.
    'assets', (
      select coalesce(pg_catalog.jsonb_agg(x.value order by x.n), '[]'::jsonb)
        from pg_catalog.jsonb_array_elements(p_content -> 'assets') with ordinality x(value, n)
        join m on m.id = (x.value ->> 'model_id')::uuid
       where (x.value ->> 'trim_id' is null or exists (select 1 from t where t.id = (x.value ->> 'trim_id')::uuid))
         and exists (select 1 from public.assets a where a.brand_id = p_brand_id and a.public_path = x.value ->> 'public_path')),
    'spec', (
      select pg_catalog.jsonb_object_agg(part.name, (
               select coalesce(pg_catalog.jsonb_agg(x.value order by x.n), '[]'::jsonb)
                 from pg_catalog.jsonb_array_elements(p_content -> 'spec' -> part.name) with ordinality x(value, n)
                 join m on m.id = (x.value ->> 'model_id')::uuid))
        from (values ('tabs'), ('groups'), ('rows')) part(name)))
$fn$;

comment on function app_auth.showroom_answer(uuid, text, jsonb) is
  'A showroom''s content as a visitor gets it: without cars, trims and pictures that may no longer be shown, with today''s official prices.';

-- One live brand-market by its address. A showroom that was published: its version, only while it is on. None:
-- the published cars, as before.
create or replace function public.showroom_catalog(p_subdomain text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $fn$
  -- showroom_content picks the cars by public.car_markets (20261231300000 looks for that name here).
  select app_auth.showroom_answer(bm.brand_id, bm.market_code, case
           when s.id is null then app_auth.showroom_content(bm.brand_id, bm.market_code, null)
           else (select v.content from public.showroom_versions v
                  where v.brand_id = s.brand_id and v.market_code = s.market_code and v.version = s.version) end)
    from public.brand_markets bm
    join public.brands b on b.id = bm.brand_id
    left join public.showrooms s on s.brand_id = bm.brand_id and s.market_code = bm.market_code
   where bm.subdomain = p_subdomain and bm.live and b.status = 'live'
     and (s.id is null or s.is_on)
$fn$;

comment on function public.showroom_catalog(text) is
  'ADR 0018: one live brand-market''s showroom, for anon: its published version while it is on, or its published cars if it never had one.';

-- =================================================================================================
-- 3. What keeps a brand's market: as in 20261231220000, and a showroom that was published there (settings).
-- =================================================================================================
create or replace function app_auth.brand_markets_kept(p_brand_id uuid)
returns table (market_code text, kept_by text[])
language sql stable set search_path = '' as $fn$
  select k.market_code, pg_catalog.array_remove(array[
           case when exists (select 1 from public.car_markets x where x.brand_id = k.brand_id and x.market_code = k.market_code)
                  or exists (select 1 from public.configurator_cars x where x.brand_id = k.brand_id and x.market_code = k.market_code) then 'cars' end,
           case when k.live then 'live' end,
           case when exists (select 1 from public.trim_prices x where x.brand_id = k.brand_id and x.market_code = k.market_code)
                  or exists (select 1 from public.option_prices x where x.brand_id = k.brand_id and x.market_code = k.market_code) then 'prices' end,
           case when exists (select 1 from public.stock x where x.brand_id = k.brand_id and x.market_code = k.market_code) then 'stock' end,
           case when exists (select 1 from brochures.published p
                              where p.market = k.market_code and p.taken_down_at is null
                                and p.brand_id in (select c.brand_key from public.configurator_cars c where c.brand_id = k.brand_id)) then 'brochures' end,
           case when exists (select 1 from public.leads x where x.brand_id = k.brand_id and x.market_code = k.market_code) then 'leads' end,
           case when exists (select 1 from public.consent_texts x where x.brand_id = k.brand_id and x.market_code = k.market_code) then 'consent' end,
           case when exists (select 1 from public.brand_themes x where x.brand_id = k.brand_id and x.market_code = k.market_code)
                  or exists (select 1 from public.brand_market_private x where x.brand_id = k.brand_id and x.market_code = k.market_code)
                  or exists (select 1 from public.showrooms x where x.brand_id = k.brand_id and x.market_code = k.market_code) then 'settings' end], null)
    from public.brand_markets k where k.brand_id = p_brand_id
$fn$;

-- =================================================================================================
-- 4. The staff functions.
-- =================================================================================================
-- Only the owner and operations: the owner's decision names them, so it doesn't follow the area's table alone.
create or replace function app_auth.require_showroom_publisher()
returns uuid
language plpgsql stable set search_path = '' as $fn$
declare
  s record;
begin
  select x.user_id, x.role into s from app_auth.require_staff('distribution', 'w') x;
  if s.role not in ('superadmin', 'ops') then
    raise exception 'not allowed: only the owner and operations publish a showroom' using errcode = '42501';
  end if;
  return s.user_id;
end $fn$;

comment on function app_auth.require_showroom_publisher() is
  'The person publishing a showroom: owner or operations at aal2. Anybody else: 42501.';

-- The cars somebody chose for a showroom: checked, or an error that says what is wrong.
create or replace function app_auth.check_showroom_cars(p_brand_id uuid, p_market_code text, p_model_ids uuid[])
returns void
language plpgsql stable set search_path = '' as $fn$
begin
  if p_brand_id is null then
    raise exception 'brand_id is required' using errcode = '22023';
  end if;
  if p_market_code is null or p_market_code !~ '^[A-Z]{2}$' then
    raise exception 'market must be a two-letter country code in capitals' using errcode = '22023';
  end if;
  if p_model_ids is null or pg_catalog.cardinality(p_model_ids) not between 1 and 200 or pg_catalog.array_ndims(p_model_ids) <> 1
     or pg_catalog.array_position(p_model_ids, null) is not null
     or pg_catalog.cardinality(p_model_ids) <> (select pg_catalog.count(distinct x) from pg_catalog.unnest(p_model_ids) x) then
    raise exception 'choose 1 to 200 cars, each once' using errcode = '22023';
  end if;
  if not exists (select 1 from public.brand_markets k join public.brands b on b.id = k.brand_id
                  where k.brand_id = p_brand_id and k.market_code = p_market_code and b.deleted_at is null) then
    raise exception 'the brand isn''t in this market' using errcode = 'PT404';
  end if;
  if exists (select 1 from pg_catalog.unnest(p_model_ids) x(id)
              where not exists (select 1 from public.models m join public.car_markets k on k.model_id = m.id and k.market_code = p_market_code
                                 where m.id = x.id and m.brand_id = p_brand_id and m.deleted_at is null)) then
    raise exception 'a chosen car isn''t this brand''s, is deleted, or isn''t sold in this market' using errcode = 'PT409';
  end if;
end $fn$;

comment on function app_auth.check_showroom_cars(uuid, text, uuid[]) is
  'The brand is in the market, and every chosen car is its own, not deleted and sold there. 22023, PT404 or PT409.';

-- {brand_id, markets: [{market_code, subdomain, market_live, is_on, version, versions: [{version, published_at,
--  published_by, cars, agreed_on, agreed_by, agreement_kept_at}]}]}. The last two are null for whoever may not publish.
create or replace function public.admin_showroom(p_brand_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_role   public.platform_role;
  v_answer jsonb;
begin
  select s.role into v_role from app_auth.require_staff('catalogue', 'r') s;
  if p_brand_id is null then
    raise exception 'brand_id is required' using errcode = '22023';
  end if;
  select pg_catalog.jsonb_build_object('brand_id', b.id, 'markets', (
           select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'market_code', k.market_code, 'subdomain', k.subdomain, 'market_live', k.live and b.status = 'live',
                    'is_on', coalesce(s.is_on, false), 'version', s.version,
                    'versions', (
                      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                               'version', v.version, 'published_at', v.published_at,
                               'published_by', (select p.display_name from public.profiles p where p.id = v.published_by),
                               'cars', pg_catalog.jsonb_array_length(v.content -> 'models'), 'agreed_on', v.agreed_on,
                               'agreed_by', case when v_role in ('superadmin', 'ops') then v.agreed_by end,
                               'agreement_kept_at', case when v_role in ('superadmin', 'ops') then v.agreement_kept_at end)
                               order by v.version desc), '[]'::jsonb)
                        from public.showroom_versions v where v.brand_id = k.brand_id and v.market_code = k.market_code))
                    order by k.market_code), '[]'::jsonb)
             from public.brand_markets k
             left join public.showrooms s on s.brand_id = k.brand_id and s.market_code = k.market_code
            where k.brand_id = b.id))
    into v_answer
    from public.brands b where b.id = p_brand_id and b.deleted_at is null;
  if v_answer is null then
    raise exception 'no such brand' using errcode = 'PT404';
  end if;
  return v_answer;
end $fn$;

comment on function public.admin_showroom(uuid) is
  'A brand''s showrooms and their versions, for staff who read the catalogue area at aal2. Who agreed, and where it is kept: owner and operations only.';

-- {fingerprint, showroom}. Without the form's key and consent text, so a preview can't send a request.
create or replace function public.admin_showroom_preview(p_brand_id uuid, p_market_code text, p_model_ids uuid[])
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_content jsonb;
begin
  perform 1 from app_auth.require_staff('brochures', 'w');
  perform app_auth.check_showroom_cars(p_brand_id, p_market_code, p_model_ids);
  v_content := app_auth.showroom_content(p_brand_id, p_market_code, p_model_ids);
  return pg_catalog.jsonb_build_object(
    'fingerprint', pg_catalog.md5(v_content::text),
    'showroom', app_auth.showroom_answer(p_brand_id, p_market_code, v_content) || '{"lead_consent": null, "capture_key": null}'::jsonb);
end $fn$;

comment on function public.admin_showroom_preview(uuid, text, uuid[]) is
  'What publishing these cars would show, and the fingerprint publishing asks for. Owner, operations and marketing.';

create or replace function public.admin_publish_showroom(
  p_brand_id uuid, p_market_code text, p_model_ids uuid[], p_fingerprint text,
  p_agreed_by text, p_agreed_on date, p_agreement_kept_at text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_actor   uuid;
  v_content jsonb;
  v_version integer;
  v_row     jsonb;
begin
  v_actor := app_auth.require_showroom_publisher();
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_agreed_by is null or pg_catalog.length(pg_catalog.btrim(p_agreed_by)) not between 2 and 120 then
    raise exception 'say who agreed at the client: a showroom isn''t published without their written agreement' using errcode = '22023';
  end if;
  if p_agreed_on is null or p_agreed_on < date '2020-01-01' or p_agreed_on > (pg_catalog.now() at time zone 'UTC')::date + 1 then
    raise exception 'say on which day the client agreed: not a day to come' using errcode = '22023';
  end if;
  if p_agreement_kept_at is null or pg_catalog.length(pg_catalog.btrim(p_agreement_kept_at)) not between 3 and 500 then
    raise exception 'say where the client''s agreement is kept' using errcode = '22023';
  end if;
  if p_fingerprint is null or p_fingerprint !~ '^[0-9a-f]{32}$' then
    raise exception 'look at the preview first: its fingerprint is required' using errcode = '22023';
  end if;
  -- One publish at a time, and the market can't be removed under it.
  perform 1 from public.brand_markets k where k.brand_id = p_brand_id and k.market_code = p_market_code for no key update;
  perform app_auth.check_showroom_cars(p_brand_id, p_market_code, p_model_ids);
  v_content := app_auth.showroom_content(p_brand_id, p_market_code, p_model_ids);
  if pg_catalog.md5(v_content::text) <> p_fingerprint then
    raise exception 'something changed since the preview: look at it again' using errcode = 'PT409';
  end if;
  select coalesce(pg_catalog.max(v.version), 0) + 1 into v_version
    from public.showroom_versions v where v.brand_id = p_brand_id and v.market_code = p_market_code;
  insert into public.showroom_versions (brand_id, market_code, version, content, agreed_by, agreed_on, agreement_kept_at, published_by)
  values (p_brand_id, p_market_code, v_version, v_content, pg_catalog.btrim(p_agreed_by), p_agreed_on, pg_catalog.btrim(p_agreement_kept_at), v_actor);
  insert into public.showrooms as s (brand_id, market_code, version) values (p_brand_id, p_market_code, v_version)
  on conflict (brand_id, market_code) do update set version = excluded.version, updated_at = pg_catalog.now()
  returning pg_catalog.to_jsonb(s.*) into v_row;
  return v_row;
end $fn$;

comment on function public.admin_publish_showroom(uuid, text, uuid[], text, text, date, text, text) is
  'Keeps a new version of a showroom with the client''s agreement, and shows it if the showroom is on. Refuses without who agreed, when, and where it is kept.';

-- p_expected_version, p_expected_is_on: what the person was looking at.
create or replace function public.admin_set_showroom(
  p_brand_id uuid, p_market_code text, p_expected_version integer, p_expected_is_on boolean,
  p_version integer, p_is_on boolean, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  s     public.showrooms%rowtype;
  v_row jsonb;
begin
  perform app_auth.require_showroom_publisher();
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_brand_id is null or p_market_code is null or p_expected_version is null or p_expected_is_on is null
     or p_version is null or p_is_on is null then
    raise exception 'brand, market, version and on or off are required' using errcode = '22023';
  end if;
  select * into s from public.showrooms x where x.brand_id = p_brand_id and x.market_code = p_market_code for update;
  if not found then
    raise exception 'this showroom was never published' using errcode = 'PT404';
  end if;
  if s.version <> p_expected_version or s.is_on <> p_expected_is_on then
    raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
  end if;
  if not exists (select 1 from public.showroom_versions v
                  where v.brand_id = p_brand_id and v.market_code = p_market_code and v.version = p_version) then
    raise exception 'there is no such version' using errcode = 'PT404';
  end if;
  if s.version = p_version and s.is_on = p_is_on then
    return pg_catalog.to_jsonb(s);
  end if;
  update public.showrooms x set version = p_version, is_on = p_is_on, updated_at = pg_catalog.now()
   where x.id = s.id returning pg_catalog.to_jsonb(x.*) into v_row;
  return v_row;
end $fn$;

comment on function public.admin_set_showroom(uuid, text, integer, boolean, integer, boolean, text) is
  'Switches a published showroom on or off, or brings an earlier version back. PT409 when somebody else changed it first.';

-- =================================================================================================
-- 5. Owners and EXECUTE, by name.
-- =================================================================================================
alter function app_auth.showroom_content(uuid, text, uuid[]) owner to postgres;
alter function app_auth.showroom_answer(uuid, text, jsonb) owner to postgres;
alter function app_auth.brand_markets_kept(uuid) owner to postgres;
alter function app_auth.require_showroom_publisher() owner to postgres;
alter function app_auth.check_showroom_cars(uuid, text, uuid[]) owner to postgres;
alter function public.showroom_catalog(text) owner to postgres;
alter function public.admin_showroom(uuid) owner to postgres;
alter function public.admin_showroom_preview(uuid, text, uuid[]) owner to postgres;
alter function public.admin_publish_showroom(uuid, text, uuid[], text, text, date, text, text) owner to postgres;
alter function public.admin_set_showroom(uuid, text, integer, boolean, integer, boolean, text) owner to postgres;

revoke execute on function app_auth.showroom_content(uuid, text, uuid[]) from public, anon, authenticated, service_role;
revoke execute on function app_auth.showroom_answer(uuid, text, jsonb) from public, anon, authenticated, service_role;
revoke execute on function app_auth.brand_markets_kept(uuid) from public, anon, authenticated, service_role;
revoke execute on function app_auth.require_showroom_publisher() from public, anon, authenticated, service_role;
revoke execute on function app_auth.check_showroom_cars(uuid, text, uuid[]) from public, anon, authenticated, service_role;
revoke execute on function public.showroom_catalog(text) from public, authenticated, service_role;
revoke execute on function public.admin_showroom(uuid) from public, anon, service_role;
revoke execute on function public.admin_showroom_preview(uuid, text, uuid[]) from public, anon, service_role;
revoke execute on function public.admin_publish_showroom(uuid, text, uuid[], text, text, date, text, text) from public, anon, service_role;
revoke execute on function public.admin_set_showroom(uuid, text, integer, boolean, integer, boolean, text) from public, anon, service_role;
grant  execute on function public.showroom_catalog(text) to anon;
grant  execute on function public.admin_showroom(uuid) to authenticated;
grant  execute on function public.admin_showroom_preview(uuid, text, uuid[]) to authenticated;
grant  execute on function public.admin_publish_showroom(uuid, text, uuid[], text, text, date, text, text) to authenticated;
grant  execute on function public.admin_set_showroom(uuid, text, integer, boolean, integer, boolean, text) to authenticated;

-- =================================================================================================
-- 6. Asserts (read only): a project that differs from the repo fails and rolls back.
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
        ('app_auth.showroom_content(uuid, text, uuid[])', null, false, 's'),
        ('app_auth.showroom_answer(uuid, text, jsonb)', null, false, 's'),
        ('app_auth.brand_markets_kept(uuid)', null, false, 's'),
        ('app_auth.require_showroom_publisher()', null, false, 's'),
        ('app_auth.check_showroom_cars(uuid, text, uuid[])', null, false, 's'),
        ('public.showroom_catalog(text)', 'anon', true, 's'),
        ('public.admin_showroom(uuid)', 'authenticated', true, 's'),
        ('public.admin_showroom_preview(uuid, text, uuid[])', 'authenticated', true, 's'),
        ('public.admin_publish_showroom(uuid, text, uuid[], text, text, date, text, text)', 'authenticated', true, 'v'),
        ('public.admin_set_showroom(uuid, text, integer, boolean, integer, boolean, text)', 'authenticated', true, 'v')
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
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if pg_catalog.has_table_privilege(r, 'public.showrooms', 'SELECT, INSERT, UPDATE, DELETE')
       or pg_catalog.has_table_privilege(r, 'public.showroom_versions', 'SELECT, INSERT, UPDATE, DELETE') then
      v_bad := v_bad || r || ' holds a privilege on the showroom tables; ';
    end if;
  end loop;
  if exists (select 1 from app_auth.browser_table_dml()) then
    v_bad := v_bad || 'a browser role can write a table; ';
  end if;
  if v_bad <> '' then
    raise exception 'showroom publish: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 7. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('shp.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('shp.lock_timeout'), false);
