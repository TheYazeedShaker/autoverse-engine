-- 20261216220000_catalogue_expand.sql
-- A10 (DB-5 Crosswalk and catalogue expand). docs/merge-map/order.md (A10; consumed by A11's
-- backfill and publish-config, A12 Catalog I, A13 Catalog II, C2 the embed route), decisions D25
-- (the crosswalk) and D26 (the catalogue gaps), docs/merge-map/data.md sections 4, 5.1, 5.2, 5.3,
-- 5.4, 5.5 and 5.7, ADR 0027 point 5 (the nullable brand_uuid exception), ADR 0030 (catalogue
-- publishing), ADR 0032 (aal2, areas). Builds on A4a's write pattern (app_auth.require_staff,
-- take_staff_write, audit_context, audited_tables, browser_table_dml) without changing it.
--
-- What this does, in order:
--   0. a 1 s lock timeout and an empty search_path, restored at the end (as in DB-1 and since);
--   1. D26's option kind: option_kind gains 'package' (ADD VALUE IF NOT EXISTS; nothing in this
--      file uses the value, which Postgres refuses inside the transaction that adds it), and the
--      option_assignments_kind_is_option CHECK is widened to allow it. It compares kind as text,
--      for the same reason;
--   2. D26's new columns on Engine tables (public, not adopted):
--      - models.sale_status (on_sale / coming_soon; not null, constant default on_sale),
--        models.enhanced_url (https only), models.asset_base_path;
--      - trims.fuel (a vocabulary key, kind fuel, as models.fuel is) with its fixed-kind column and
--        foreign key, and a trigger that marks a used fuel key, as models' trigger does;
--      - option_assignments.selectable (not null, constant default true),
--        unavailable_reason_en / _ar, swatch_hex_2 (two-tone), and unique (id, brand_id) so the
--        option prices below can carry a composite foreign key;
--   3. the crosswalk, public.legacy_ids (D25, data.md section 4): every Nmesis and showcase key
--      (brand, model, trim, colour, interior, CDN prefix) to Engine ids;
--   4. public.configurator_configs (ADR 0030): the configurator server's own document per model,
--      brand-scoped, versioned;
--   5. public.embed_hosts (data.md 5.2, ADR 0029): a brand's allowed and blocked embedding hosts;
--   6. D26's money and stock tables: public.option_prices (as trim_prices, per option and market),
--      public.price_history (every change to a trim or option price, written by a trigger,
--      append-only) and public.stock (empty: today's rows are demo data);
--   7. the nullable brand_uuid columns on the adopted tables data.md names (ADR 0027 point 5):
--      accounts.organisation_brands, ops.shared_configs and analytics.daily_model_stats (with
--      model_uuid). Nullable, no default, foreign keys (and one CHECK) NOT VALID and never
--      validated here: no existing row is read, checked or changed. A11 fills them;
--   8. the audit trigger and allow-lists on option_assignments and configurator_configs, and
--      sale_status recorded by value for models;
--   9. the catalogue RPCs, area catalogue (D7's table: owner, ops, artist and tech write; sales,
--      advisor, marketing and viewer read; finance and hr nothing):
--        write  public.admin_set_model_sale_status(model, sale_status)
--        write  public.admin_set_option_selectable(option, selectable, reason_en, reason_ar)
--        write  public.admin_save_configurator_config(model, document)   (a new version)
--        read   public.admin_catalogue_crosswalk(brand, model)
--        read   public.admin_configurator_config_versions(model)
--        read   public.admin_configurator_config(model, version)
--  10. owners and EXECUTE, by name; every new table closed to anon, authenticated and the service
--      role (RLS on, no policy, no grant: reads go through the RPCs, writes through the RPCs or the
--      server jobs A11 brings with its own grants);
--  11. asserts, which only read; then the settings from section 0 restored.
--
-- Left out on purpose (each needs a decision, or belongs to a later PR):
--   - writes and reads of prices (trim_prices, option_prices, price_history): who may set a car's
--     price (the catalogue area, or the prices area) and whether a car's retail price counts as an
--     amount under the money rule (app_auth.can_see_money) are open;
--   - writes of enhanced_url and asset_base_path: they need the host allow-lists (admin-pages #53,
--     ADR 0030), which are not decided;
--   - writes and reads of embed_hosts (Brands II, A17, and C2), of stock (D26: confirm a real stock
--     feed first) and of the crosswalk (A11's job writes it);
--   - the rest of the catalogue editor's writes (identity, card stats, trims, option assignments,
--     swatches, specs, media): A12 and A13 bring each with its page;
--   - brand_uuid on the other adopted tables with a text brand key: data.md names only the three
--     above. Indexes on the new adopted columns: after A11's backfill, built concurrently.
--
-- Live safety. Additive only. On the adopted tables: three nullable columns with no default and
-- four NOT VALID foreign keys and one NOT VALID CHECK (a catalogue change: no rewrite, no scan, no existing row checked;
-- each takes a brief lock under the 1 s lock timeout); nothing else there changes, and no policy,
-- grant, trigger or function the configurator server or the AI Studio uses is touched. Their
-- inserts name their columns, so they write exactly what they wrote before, and the new columns
-- stay null. On the Engine's own tables: new columns that are nullable with no default or carry a
-- constant default (no rewrite), CHECKs that every existing row passes, one CHECK widened (to allow
-- one more kind), one unique constraint on a column that is already unique, triggers, new tables
-- and functions. No row is inserted, changed or deleted. Safe to run twice: test 0037 applies it
-- again and compares.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('a10.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('a10.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. D26: the package option kind.
-- =================================================================================================
alter type public.option_kind add value if not exists 'package';

do $kind$
declare v_def text;
begin
  select pg_catalog.pg_get_constraintdef(k.oid) into v_def
    from pg_catalog.pg_constraint k
   where k.conrelid = 'public.option_assignments'::pg_catalog.regclass
     and k.conname = 'option_assignments_kind_is_option';
  if v_def is null or v_def not like '%package%' then
    alter table public.option_assignments drop constraint if exists option_assignments_kind_is_option;
    alter table public.option_assignments add constraint option_assignments_kind_is_option
      check ((kind)::text in ('exterior_color', 'interior_color', 'wheel', 'interior_theme', 'package'));
  end if;
end
$kind$;

-- =================================================================================================
-- 2. D26's new columns on the Engine's catalogue tables.
-- =================================================================================================
alter table public.models add column if not exists sale_status     text not null default 'on_sale';
alter table public.models add column if not exists enhanced_url    text;
alter table public.models add column if not exists asset_base_path text;

alter table public.trims add column if not exists fuel      text;
alter table public.trims add column if not exists fuel_kind public.option_kind not null default 'fuel';

alter table public.option_assignments add column if not exists selectable            boolean not null default true;
alter table public.option_assignments add column if not exists unavailable_reason_en text;
alter table public.option_assignments add column if not exists unavailable_reason_ar text;
alter table public.option_assignments add column if not exists swatch_hex_2          text;

do $cols$
declare c record;
begin
  for c in
    select * from (values
      ('public.models', 'models_sale_status_ck',
       $c$check (sale_status in ('on_sale', 'coming_soon'))$c$),
      ('public.models', 'models_enhanced_url_ck',
       $c$check (enhanced_url is null or (pg_catalog.length(enhanced_url) <= 2048
                 and enhanced_url ~ '^https:/{2}[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]]*)?$'))$c$),
      ('public.models', 'models_asset_base_path_ck',
       $c$check (asset_base_path is null or (pg_catalog.length(asset_base_path) between 1 and 1024
                 and asset_base_path !~ '[[:space:][:cntrl:]\\]'
                 and asset_base_path !~ '(^|/)\.\.?(/|$)'
                 and (asset_base_path ~ '^https:/{2}[A-Za-z0-9.-]+(:[0-9]{1,5})?(/|$)'
                      or asset_base_path ~ '^[A-Za-z0-9][A-Za-z0-9._~/-]*$')))$c$),
      ('public.trims', 'trims_fuel_kind_fixed',
       $c$check (fuel_kind = 'fuel')$c$),
      ('public.trims', 'trims_fuel_vocab',
       $c$foreign key (fuel, fuel_kind) references public.vocabulary_registry (id, kind) on update restrict$c$),
      ('public.option_assignments', 'option_assignments_swatch_hex_2_format',
       $c$check (swatch_hex_2 is null or (swatch_hex is not null and swatch_hex_2 ~ '^#[0-9A-Fa-f]{6}$'))$c$),
      ('public.option_assignments', 'option_assignments_unavailable_reason_ck',
       $c$check ((not selectable or (unavailable_reason_en is null and unavailable_reason_ar is null))
                 and (unavailable_reason_en is null or pg_catalog.length(unavailable_reason_en) between 1 and 200)
                 and (unavailable_reason_ar is null or pg_catalog.length(unavailable_reason_ar) between 1 and 200))$c$),
      ('public.option_assignments', 'option_assignments_id_brand_key',
       $c$unique (id, brand_id)$c$)
    ) v(tbl, name, def)
  loop
    if not exists (select 1 from pg_catalog.pg_constraint k
                    where k.conrelid = c.tbl::pg_catalog.regclass and k.conname = c.name) then
      execute pg_catalog.format('alter table %s add constraint %I %s', c.tbl, c.name, c.def);
    end if;
  end loop;
end
$cols$;

comment on column public.models.sale_status is
  'D26. on_sale or coming_soon (a coming-soon car shows, but can''t be ordered). Beside publish_state, which says whether it shows at all.';
comment on column public.models.enhanced_url is
  'D26. The Enhanced (remote configurator) link: https only. Its host allow-list is checked by the write that sets it.';
comment on column public.models.asset_base_path is
  'D26. Where the model''s frames live (the configurator''s carBaseUrl): a relative path or an https URL. publish-config checks it against its allow-lists (ADR 0030).';
comment on column public.trims.fuel is 'D26. vocabulary_registry key, kind fuel; null inherits the model''s';
comment on column public.option_assignments.selectable is
  'D26. false: shown but can''t be ordered (the Build page''s strict mode), with an optional reason in both languages.';
comment on column public.option_assignments.swatch_hex_2 is 'D26. The second colour of a two-tone swatch; needs swatch_hex.';

-- A used fuel key is frozen, as a model's attribute keys are (app_auth.mark_attribute_vocabulary_used
-- is left as it is: it reads trims.drive only).
create or replace function app_auth.mark_trim_fuel_vocabulary_used()
returns trigger language plpgsql security definer set search_path = '' as $fn$
begin
  if new.fuel is not null then
    update public.vocabulary_registry v set ever_used = true
     where not v.ever_used and v.id = new.fuel and v.kind = 'fuel';
  end if;
  return new;
end $fn$;

do $trg$
begin
  if not exists (select 1 from pg_catalog.pg_trigger
                  where tgrelid = 'public.trims'::pg_catalog.regclass and tgname = 'trims_mark_fuel_vocabulary_used') then
    create trigger trims_mark_fuel_vocabulary_used
      after insert or update of fuel on public.trims
      for each row execute function app_auth.mark_trim_fuel_vocabulary_used();
  end if;
end
$trg$;

-- =================================================================================================
-- 3. The crosswalk (D25; data.md section 4). One row per legacy key. Which Engine ids a row carries
--    depends on its kind (legacy_ids_shape). Keys are unique where the legacy system keeps them
--    unique: a brand slug and a CDN prefix in the whole system, a model slug in its brand, and a
--    trim, colour or interior id in its model's config. Written by A11's job; staff read it
--    through public.admin_catalogue_crosswalk. A row goes with the Engine row it points at.
-- =================================================================================================
create table if not exists public.legacy_ids (
  id            uuid        primary key default gen_random_uuid(),
  system        text        not null,
  kind          text        not null,
  legacy_key    text        not null,
  brand_id      uuid        not null references public.brands (id) on delete cascade,
  model_id      uuid,
  trim_id       uuid,
  vocabulary_id text        references public.vocabulary_registry (id) on update restrict on delete restrict,
  created_at    timestamptz not null default pg_catalog.now(),
  constraint legacy_ids_system_ck check (system in ('nmesis', 'showcase')),
  constraint legacy_ids_kind_ck   check (kind in ('brand', 'model', 'trim', 'colour', 'interior', 'cdn_prefix')),
  constraint legacy_ids_key_ck    check (pg_catalog.length(legacy_key) between 1 and 512 and legacy_key !~ '[[:cntrl:]]'),
  constraint legacy_ids_shape check (
    case kind
      when 'brand'      then model_id is null     and trim_id is null     and vocabulary_id is null
      when 'model'      then model_id is not null and trim_id is null     and vocabulary_id is null
      when 'cdn_prefix' then model_id is not null and trim_id is null     and vocabulary_id is null
      when 'trim'       then model_id is not null and trim_id is not null and vocabulary_id is null
      else                   model_id is not null and trim_id is null     and vocabulary_id is not null
    end),
  constraint legacy_ids_model_fk foreign key (model_id, brand_id) references public.models (id, brand_id) on delete cascade,
  constraint legacy_ids_trim_fk  foreign key (trim_id, brand_id)  references public.trims (id, brand_id)  on delete cascade
);
create unique index if not exists legacy_ids_system_key_uq on public.legacy_ids (system, kind, legacy_key)
  where kind in ('brand', 'cdn_prefix');
create unique index if not exists legacy_ids_brand_key_uq on public.legacy_ids (system, kind, brand_id, legacy_key)
  where kind = 'model';
create unique index if not exists legacy_ids_model_key_uq on public.legacy_ids (system, kind, model_id, legacy_key)
  where kind in ('trim', 'colour', 'interior');
create index if not exists legacy_ids_brand_idx on public.legacy_ids (brand_id);
create index if not exists legacy_ids_model_idx on public.legacy_ids (model_id) where model_id is not null;
create index if not exists legacy_ids_trim_idx  on public.legacy_ids (trim_id) where trim_id is not null;
create index if not exists legacy_ids_vocabulary_idx on public.legacy_ids (vocabulary_id) where vocabulary_id is not null;
alter table public.legacy_ids enable row level security;
comment on table public.legacy_ids is
  'D25: the crosswalk from Nmesis and showcase keys (text slugs and ids) to Engine ids. Staff read it through public.admin_catalogue_crosswalk.';

-- =================================================================================================
-- 4. The configurator server's own document per model (ADR 0030), one row per version. Saved by
--    public.admin_save_configurator_config as a new version; published_at is set by publish-config
--    (A11), never by a browser. The document's shape is checked by Zod at the boundary (admin-mutate
--    and publish-config); the database holds it to a JSON object of at most 1 MB.
-- =================================================================================================
create table if not exists public.configurator_configs (
  id           uuid        primary key default gen_random_uuid(),
  brand_id     uuid        not null references public.brands (id) on delete cascade,
  model_id     uuid        not null,
  version      integer     not null,
  document     jsonb       not null,
  created_at   timestamptz not null default pg_catalog.now(),
  created_by   uuid,
  published_at timestamptz,
  constraint configurator_configs_version_ck  check (version >= 1),
  constraint configurator_configs_document_ck check (pg_catalog.jsonb_typeof(document) = 'object'
                                                     and pg_catalog.pg_column_size(document) <= 1048576),
  constraint configurator_configs_model_version_key unique (model_id, version),
  constraint configurator_configs_model_fk foreign key (model_id, brand_id) references public.models (id, brand_id) on delete cascade
);
create index if not exists configurator_configs_brand_idx on public.configurator_configs (brand_id);
alter table public.configurator_configs enable row level security;
comment on table public.configurator_configs is
  'ADR 0030: the configurator server''s document per model (lightings, interactions, day and night, ui, frames), versioned.';

-- =================================================================================================
-- 5. A brand's embedding hosts (data.md 5.2, ADR 0029): allowed (the embed takes commands from that
--    origin) or blocked (its embeds get a neutral page). A host is a lowercase host name with an
--    optional port; the scheme is https. Empty: both source files are empty today.
-- =================================================================================================
create table if not exists public.embed_hosts (
  id         uuid        primary key default gen_random_uuid(),
  brand_id   uuid        not null references public.brands (id) on delete cascade,
  host       text        not null,
  state      text        not null,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint embed_hosts_state_ck check (state in ('allowed', 'blocked')),
  constraint embed_hosts_host_ck  check (pg_catalog.length(host) between 1 and 260
    and host ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*(:[0-9]{1,5})?$'),
  constraint embed_hosts_brand_host_key unique (brand_id, host)
);
alter table public.embed_hosts enable row level security;
comment on table public.embed_hosts is
  'data.md 5.2, ADR 0029: a brand''s allowed and blocked embedding hosts (host[:port], https).';

-- =================================================================================================
-- 6. D26: option prices, the price history and stock.
-- =================================================================================================
-- An option's price per market, as public.trim_prices is a trim's: in the market's currency
-- (brand_markets.currency), null exactly when on request.
create table if not exists public.option_prices (
  id                   uuid          primary key default gen_random_uuid(),
  brand_id             uuid          not null references public.brands (id) on delete cascade,
  option_assignment_id uuid          not null,
  market_code          text          not null,
  price_amount         numeric(12,2),
  on_request           boolean       not null default false,
  created_at           timestamptz   not null default pg_catalog.now(),
  updated_at           timestamptz   not null default pg_catalog.now(),
  constraint option_prices_option_market_key unique (option_assignment_id, market_code),
  constraint option_prices_option_fk foreign key (option_assignment_id, brand_id)
    references public.option_assignments (id, brand_id) on delete cascade,
  constraint option_prices_market_fk foreign key (brand_id, market_code)
    references public.brand_markets (brand_id, market_code) on delete cascade,
  constraint option_prices_price_or_request check (
    (on_request and price_amount is null) or (not on_request and price_amount is not null)),
  constraint option_prices_non_negative check (price_amount is null or price_amount >= 0)
);
create index if not exists option_prices_brand_idx on public.option_prices (brand_id, market_code);
alter table public.option_prices enable row level security;
comment on table public.option_prices is
  'D26: an option''s price per market (paid colours), in the market''s currency; null exactly when on request.';

-- Every change to a trim or an option price, written by app_auth.record_price_change (below), never
-- by a caller. Append-only. No foreign keys: the history outlives the rows it records.
create table if not exists public.price_history (
  id                   uuid          primary key default gen_random_uuid(),
  brand_id             uuid          not null,
  entity               text          not null,
  trim_id              uuid,
  option_assignment_id uuid,
  market_code          text          not null,
  price_amount         numeric(12,2),
  on_request           boolean       not null,
  change               text          not null,
  changed_at           timestamptz   not null default pg_catalog.now(),
  changed_by           uuid,
  trace_id             text,
  constraint price_history_entity_ck check (
    (entity = 'trim' and trim_id is not null and option_assignment_id is null)
    or (entity = 'option' and option_assignment_id is not null and trim_id is null)),
  constraint price_history_change_ck check (change in ('insert', 'update', 'delete'))
);
create index if not exists price_history_trim_idx   on public.price_history (trim_id, changed_at) where trim_id is not null;
create index if not exists price_history_option_idx on public.price_history (option_assignment_id, changed_at) where option_assignment_id is not null;
create index if not exists price_history_brand_idx  on public.price_history (brand_id, changed_at);
alter table public.price_history enable row level security;
comment on table public.price_history is
  'D26: every change to a trim or option price (the price after it; for a delete, the price removed). Append-only, written by a trigger.';

create or replace function app_auth.price_history_append_only()
returns trigger language plpgsql set search_path = '' as $fn$
begin
  raise exception 'price_history is append-only' using errcode = '42501';
end $fn$;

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
       and (v -> 'market_code') is not distinct from (v_old -> 'market_code') then
      return null;  -- no price changed
    end if;
  end if;
  if v_tr is not null and v_tr !~ '^[A-Za-z0-9-]{8,64}$' then
    v_tr := null;
  end if;
  insert into public.price_history
    (brand_id, entity, trim_id, option_assignment_id, market_code, price_amount, on_request, change, changed_by, trace_id)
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
     v_tr);
  return null;
end $fn$;

-- Stock per market, trim and colour pair (D26). Empty: every row today is demo data. status is a
-- short lowercase word; its values are decided with the stock feed.
create table if not exists public.stock (
  id          uuid        primary key default gen_random_uuid(),
  brand_id    uuid        not null references public.brands (id) on delete cascade,
  market_code text        not null,
  trim_id     uuid        not null,
  exterior_id text        references public.vocabulary_registry (id) on update restrict on delete restrict,
  interior_id text        references public.vocabulary_registry (id) on update restrict on delete restrict,
  quantity    integer     not null,
  status      text,
  created_at  timestamptz not null default pg_catalog.now(),
  updated_at  timestamptz not null default pg_catalog.now(),
  constraint stock_quantity_ck check (quantity >= 0),
  constraint stock_status_ck   check (status is null or status ~ '^[a-z][a-z_]{0,31}$'),
  constraint stock_trim_fk   foreign key (trim_id, brand_id) references public.trims (id, brand_id) on delete cascade,
  constraint stock_market_fk foreign key (brand_id, market_code) references public.brand_markets (brand_id, market_code) on delete cascade,
  constraint stock_cell_key unique nulls not distinct (market_code, trim_id, exterior_id, interior_id)
);
create index if not exists stock_brand_idx on public.stock (brand_id, market_code);
alter table public.stock enable row level security;
comment on table public.stock is 'D26: stock per market, trim and colour pair. Ships empty; confirm a real stock feed first.';

do $trg$
declare t record;
begin
  for t in
    select * from (values
      ('public.option_prices', 'option_prices_set_updated_at',  'before update', 'app_auth.set_updated_at()'),
      ('public.embed_hosts',   'embed_hosts_set_updated_at',    'before update', 'app_auth.set_updated_at()'),
      ('public.stock',         'stock_set_updated_at',          'before update', 'app_auth.set_updated_at()'),
      ('public.trim_prices',   'trim_prices_price_history',     'after insert or update or delete', 'app_auth.record_price_change()'),
      ('public.option_prices', 'option_prices_price_history',   'after insert or update or delete', 'app_auth.record_price_change()'),
      ('public.price_history', 'price_history_append_only',     'before update or delete', 'app_auth.price_history_append_only()')
    ) v(tbl, name, timing, fn)
  loop
    if not exists (select 1 from pg_catalog.pg_trigger
                    where tgrelid = t.tbl::pg_catalog.regclass and tgname = t.name) then
      execute pg_catalog.format('create trigger %I %s on %s for each row execute function %s',
                                t.name, t.timing, t.tbl, t.fn);
    end if;
  end loop;
end
$trg$;

-- =================================================================================================
-- 7. The nullable brand_uuid columns on the adopted tables (ADR 0027 point 5; data.md 5.3, 5.4,
--    5.5). No default, foreign keys NOT VALID (no scan, no existing row checked), on delete
--    restrict. Until A11 fills them and a brand-read policy is reviewed, these tables keep their
--    staff policies only.
-- =================================================================================================
alter table accounts.organisation_brands add column if not exists brand_uuid uuid;
alter table ops.shared_configs           add column if not exists brand_uuid uuid;
alter table analytics.daily_model_stats  add column if not exists brand_uuid uuid;
alter table analytics.daily_model_stats  add column if not exists model_uuid uuid;

do $fk$
declare c record;
begin
  for c in
    select * from (values
      ('accounts.organisation_brands', 'organisation_brands_brand_uuid_fkey',
       'foreign key (brand_uuid) references public.brands (id) on delete restrict not valid'),
      ('ops.shared_configs', 'shared_configs_brand_uuid_fkey',
       'foreign key (brand_uuid) references public.brands (id) on delete restrict not valid'),
      ('analytics.daily_model_stats', 'daily_model_stats_brand_uuid_fkey',
       'foreign key (brand_uuid) references public.brands (id) on delete restrict not valid'),
      ('analytics.daily_model_stats', 'daily_model_stats_model_uuid_fkey',
       'foreign key (model_uuid, brand_uuid) references public.models (id, brand_id) on delete restrict not valid'),
      -- The composite key checks nothing while brand_uuid is null, so a model needs its brand.
      ('analytics.daily_model_stats', 'daily_model_stats_model_uuid_brand_ck',
       'check (model_uuid is null or brand_uuid is not null) not valid')
    ) v(tbl, name, def)
  loop
    if not exists (select 1 from pg_catalog.pg_constraint k
                    where k.conrelid = c.tbl::pg_catalog.regclass and k.conname = c.name) then
      execute pg_catalog.format('alter table %s add constraint %I %s', c.tbl, c.name, c.def);
    end if;
  end loop;
end
$fk$;

comment on column accounts.organisation_brands.brand_uuid is
  'ADR 0027 point 5: the Engine brand (public.brands.id), null until A11 backfills it from public.legacy_ids.';
comment on column ops.shared_configs.brand_uuid is
  'ADR 0027 point 5: the Engine brand (public.brands.id), null until A11 backfills it from public.legacy_ids.';
comment on column analytics.daily_model_stats.brand_uuid is
  'ADR 0027 point 5: the Engine brand (public.brands.id), null until A11 backfills it from public.legacy_ids.';
comment on column analytics.daily_model_stats.model_uuid is
  'data.md 5.5: the Engine model (public.models.id), null until A11 backfills it from public.legacy_ids.';

-- =================================================================================================
-- 8. The audit trigger (A2's app_auth.audit_row) on the tables the RPCs below write. Free text
--    (display names, reasons) and the configurator document are recorded by name only, under
--    "_changed". None of these columns is an amount.
-- =================================================================================================
insert into app_auth.audited_tables (entity_type, area, key_columns, value_columns) values
  ('public.option_assignments', 'catalogue', array['id'],
     array['id', 'brand_id', 'model_id', 'kind', 'vocabulary_id', 'swatch_hex', 'swatch_hex_2', 'asset_ref',
           'all_trims', 'trim_ids', 'order_index', 'selectable', 'created_at', 'updated_at']),
  ('public.configurator_configs', 'catalogue', array['id'],
     array['id', 'brand_id', 'model_id', 'version', 'created_at', 'created_by', 'published_at'])
on conflict (entity_type) do nothing;

-- models' allow-list (A4a) gains sale_status, recorded by value.
update app_auth.audited_tables a
   set value_columns = a.value_columns || array['sale_status']
 where a.entity_type = 'public.models' and not ('sale_status' = any (a.value_columns));

do $triggers$
begin
  if not exists (select 1 from pg_catalog.pg_trigger
                  where tgrelid = 'public.option_assignments'::pg_catalog.regclass and tgname = 'option_assignments_audit') then
    create trigger option_assignments_audit after insert or update or delete on public.option_assignments
      for each row execute function app_auth.audit_row();
  end if;
  if not exists (select 1 from pg_catalog.pg_trigger
                  where tgrelid = 'public.configurator_configs'::pg_catalog.regclass and tgname = 'configurator_configs_audit') then
    create trigger configurator_configs_audit after insert or update or delete on public.configurator_configs
      for each row execute function app_auth.audit_row();
  end if;
end
$triggers$;

-- =================================================================================================
-- 9. The catalogue RPCs (D8 pattern C; supabase/README.md "How to add a write (staff)" and "How to
--    add a read (staff)"). Writes: require_staff('catalogue', 'w'), take_staff_write(),
--    audit_context(), then the arguments (22023), the row locked (PT404 missing, PT409 wrong
--    state), an allow-list of columns, the changed row returned. Reads: require_staff('catalogue',
--    'r'), then the arguments.
-- =================================================================================================

-- Set a model's sale status: on_sale or coming_soon. A soft-deleted model is refused. Setting the
-- status it already has is a no-op that returns the row as it is.
create or replace function public.admin_set_model_sale_status(p_model_id uuid, p_sale_status text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  m     public.models%rowtype;
  v_row jsonb;
begin
  perform 1 from app_auth.require_staff('catalogue', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_model_id is null then
    raise exception 'model_id is required' using errcode = '22023';
  end if;
  if p_sale_status is null or p_sale_status not in ('on_sale', 'coming_soon') then
    raise exception 'sale_status must be on_sale or coming_soon' using errcode = '22023';
  end if;

  select * into m from public.models x where x.id = p_model_id for update;
  if not found then
    raise exception 'no such model' using errcode = 'PT404';
  end if;
  if m.deleted_at is not null then
    raise exception 'this model is deleted: restore it first' using errcode = 'PT409';
  end if;
  if m.sale_status = p_sale_status then
    return pg_catalog.to_jsonb(m);
  end if;
  update public.models x set sale_status = p_sale_status
   where x.id = p_model_id returning pg_catalog.to_jsonb(x.*) into v_row;
  return v_row;
end $fn$;

-- Mark an option assignment selectable, or not selectable with an optional reason in both
-- languages (both or neither, 1 to 200 characters each after trimming). A selectable option takes
-- no reason. An option of a soft-deleted model is refused.
create or replace function public.admin_set_option_selectable(
  p_option_id uuid, p_selectable boolean, p_reason_en text default null, p_reason_ar text default null,
  p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  o     public.option_assignments%rowtype;
  v_en  text := nullif(pg_catalog.btrim(p_reason_en), '');
  v_ar  text := nullif(pg_catalog.btrim(p_reason_ar), '');
  v_row jsonb;
begin
  perform 1 from app_auth.require_staff('catalogue', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_option_id is null then
    raise exception 'option_id is required' using errcode = '22023';
  end if;
  if p_selectable is null then
    raise exception 'selectable is required' using errcode = '22023';
  end if;
  if p_selectable and (v_en is not null or v_ar is not null) then
    raise exception 'a selectable option takes no reason' using errcode = '22023';
  end if;
  if (v_en is null) <> (v_ar is null) then
    raise exception 'give the reason in both languages, or neither' using errcode = '22023';
  end if;
  if pg_catalog.length(v_en) > 200 or pg_catalog.length(v_ar) > 200 then
    raise exception 'a reason is at most 200 characters' using errcode = '22023';
  end if;

  select * into o from public.option_assignments x where x.id = p_option_id for update;
  if not found then
    raise exception 'no such option' using errcode = 'PT404';
  end if;
  if (select m.deleted_at from public.models m where m.id = o.model_id) is not null then
    raise exception 'this option''s model is deleted: restore it first' using errcode = 'PT409';
  end if;
  update public.option_assignments x
     set selectable = p_selectable, unavailable_reason_en = v_en, unavailable_reason_ar = v_ar
   where x.id = p_option_id returning pg_catalog.to_jsonb(x.*) into v_row;
  return v_row;
end $fn$;

-- Save a model's configurator document as its next version (1, 2, ...). The brand comes from the
-- model, never from the caller. Returns the new version's row without the document, and its size.
-- Concurrent saves for one model queue on the model row, so versions never collide.
create or replace function public.admin_save_configurator_config(p_model_id uuid, p_document jsonb, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_actor   uuid;
  m         public.models%rowtype;
  v_version integer;
  v_row     jsonb;
begin
  select s.user_id into v_actor from app_auth.require_staff('catalogue', 'w') s;
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_model_id is null then
    raise exception 'model_id is required' using errcode = '22023';
  end if;
  if p_document is null or pg_catalog.jsonb_typeof(p_document) <> 'object' then
    raise exception 'document must be a JSON object' using errcode = '22023';
  end if;
  if pg_catalog.pg_column_size(p_document) > 1048576 then
    raise exception 'document is larger than 1 MB' using errcode = '22023';
  end if;

  select * into m from public.models x where x.id = p_model_id for no key update;
  if not found then
    raise exception 'no such model' using errcode = 'PT404';
  end if;
  if m.deleted_at is not null then
    raise exception 'this model is deleted: restore it first' using errcode = 'PT409';
  end if;
  select coalesce(pg_catalog.max(c.version), 0) + 1 into v_version
    from public.configurator_configs c where c.model_id = p_model_id;
  insert into public.configurator_configs as x (brand_id, model_id, version, document, created_by)
  values (m.brand_id, m.id, v_version, p_document, v_actor)
  returning (pg_catalog.to_jsonb(x.*) - 'document')
            || pg_catalog.jsonb_build_object('document_bytes', pg_catalog.pg_column_size(x.document))
    into v_row;
  return v_row;
end $fn$;

-- The crosswalk rows of one brand (and optionally one of its models), by system, kind and key.
create or replace function public.admin_catalogue_crosswalk(p_brand_id uuid, p_model_id uuid default null)
returns table (system text, kind text, legacy_key text, brand_id uuid, model_id uuid, trim_id uuid,
               vocabulary_id text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('catalogue', 'r');
  if p_brand_id is null then
    raise exception 'brand_id is required' using errcode = '22023';
  end if;
  return query
    select l.system, l.kind, l.legacy_key, l.brand_id, l.model_id, l.trim_id, l.vocabulary_id, l.created_at
      from public.legacy_ids l
     where l.brand_id = p_brand_id
       and (p_model_id is null or l.model_id = p_model_id)
     order by l.system, l.kind, l.legacy_key, l.id;
end $fn$;

-- A model's configurator versions, newest first, without their documents (at most 200).
create or replace function public.admin_configurator_config_versions(p_model_id uuid)
returns table (id uuid, brand_id uuid, model_id uuid, version integer, document_bytes integer,
               created_at timestamptz, created_by uuid, published_at timestamptz)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('catalogue', 'r');
  if p_model_id is null then
    raise exception 'model_id is required' using errcode = '22023';
  end if;
  return query
    select c.id, c.brand_id, c.model_id, c.version, pg_catalog.pg_column_size(c.document)::integer,
           c.created_at, c.created_by, c.published_at
      from public.configurator_configs c
     where c.model_id = p_model_id
     order by c.version desc
     limit 200;
end $fn$;

-- One version of a model's configurator document: the given one, or the newest when null. No row
-- when there is none.
create or replace function public.admin_configurator_config(p_model_id uuid, p_version integer default null)
returns table (id uuid, brand_id uuid, model_id uuid, version integer, document jsonb,
               created_at timestamptz, created_by uuid, published_at timestamptz)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('catalogue', 'r');
  if p_model_id is null then
    raise exception 'model_id is required' using errcode = '22023';
  end if;
  if p_version is not null and p_version < 1 then
    raise exception 'version must be at least 1' using errcode = '22023';
  end if;
  return query
    select c.id, c.brand_id, c.model_id, c.version, c.document, c.created_at, c.created_by, c.published_at
      from public.configurator_configs c
     where c.model_id = p_model_id
       and (p_version is null or c.version = p_version)
     order by c.version desc
     limit 1;
end $fn$;

-- =================================================================================================
-- 10. Owners, EXECUTE and table privileges, by name. The six RPCs: authenticated only. The
--     trigger functions: nobody but their owner. The new tables: nobody but their owner (postgres).
-- =================================================================================================
alter function app_auth.mark_trim_fuel_vocabulary_used()                                  owner to postgres;
alter function app_auth.price_history_append_only()                                       owner to postgres;
alter function app_auth.record_price_change()                                             owner to postgres;
alter function public.admin_set_model_sale_status(uuid, text, text)                       owner to postgres;
alter function public.admin_set_option_selectable(uuid, boolean, text, text, text)        owner to postgres;
alter function public.admin_save_configurator_config(uuid, jsonb, text)                   owner to postgres;
alter function public.admin_catalogue_crosswalk(uuid, uuid)                               owner to postgres;
alter function public.admin_configurator_config_versions(uuid)                            owner to postgres;
alter function public.admin_configurator_config(uuid, integer)                            owner to postgres;
alter table public.legacy_ids           owner to postgres;
alter table public.configurator_configs owner to postgres;
alter table public.embed_hosts          owner to postgres;
alter table public.option_prices        owner to postgres;
alter table public.price_history        owner to postgres;
alter table public.stock                owner to postgres;

revoke execute on function app_auth.mark_trim_fuel_vocabulary_used() from public, anon, authenticated, service_role;
revoke execute on function app_auth.price_history_append_only()      from public, anon, authenticated, service_role;
revoke execute on function app_auth.record_price_change()            from public, anon, authenticated, service_role;

revoke execute on function public.admin_set_model_sale_status(uuid, text, text)                from public, anon, service_role;
revoke execute on function public.admin_set_option_selectable(uuid, boolean, text, text, text) from public, anon, service_role;
revoke execute on function public.admin_save_configurator_config(uuid, jsonb, text)            from public, anon, service_role;
revoke execute on function public.admin_catalogue_crosswalk(uuid, uuid)                        from public, anon, service_role;
revoke execute on function public.admin_configurator_config_versions(uuid)                     from public, anon, service_role;
revoke execute on function public.admin_configurator_config(uuid, integer)                     from public, anon, service_role;
grant  execute on function public.admin_set_model_sale_status(uuid, text, text)                to authenticated;
grant  execute on function public.admin_set_option_selectable(uuid, boolean, text, text, text) to authenticated;
grant  execute on function public.admin_save_configurator_config(uuid, jsonb, text)            to authenticated;
grant  execute on function public.admin_catalogue_crosswalk(uuid, uuid)                        to authenticated;
grant  execute on function public.admin_configurator_config_versions(uuid)                     to authenticated;
grant  execute on function public.admin_configurator_config(uuid, integer)                     to authenticated;

revoke all on table public.legacy_ids           from public, anon, authenticated, service_role;
revoke all on table public.configurator_configs from public, anon, authenticated, service_role;
revoke all on table public.embed_hosts          from public, anon, authenticated, service_role;
revoke all on table public.option_prices        from public, anon, authenticated, service_role;
revoke all on table public.price_history        from public, anon, authenticated, service_role;
revoke all on table public.stock                from public, anon, authenticated, service_role;

-- =================================================================================================
-- 11. Asserts (read only). A project that differs from the repo fails and rolls back.
-- =================================================================================================
-- 11a. The new columns: on the adopted tables nullable with no default and NOT VALID foreign keys
--      (no existing row was read or changed); on the Engine's tables, nullable with no default, or
--      the constant default this file gives.
do $$
declare
  v_bad text := '';
  c     record;
begin
  for c in
    select * from (values
      ('accounts.organisation_brands', 'brand_uuid',            false, null),
      ('ops.shared_configs',           'brand_uuid',            false, null),
      ('analytics.daily_model_stats',  'brand_uuid',            false, null),
      ('analytics.daily_model_stats',  'model_uuid',            false, null),
      ('public.models',                'sale_status',           true,  '''on_sale''::text'),
      ('public.models',                'enhanced_url',          false, null),
      ('public.models',                'asset_base_path',       false, null),
      ('public.trims',                 'fuel',                  false, null),
      ('public.trims',                 'fuel_kind',             true,  '''fuel''::public.option_kind'),
      ('public.option_assignments',    'selectable',            true,  'true'),
      ('public.option_assignments',    'unavailable_reason_en', false, null),
      ('public.option_assignments',    'unavailable_reason_ar', false, null),
      ('public.option_assignments',    'swatch_hex_2',          false, null)
    ) v(tbl, col, want_notnull, want_default)
  loop
    if not exists (
      select 1 from pg_catalog.pg_attribute a
        left join pg_catalog.pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
       where a.attrelid = c.tbl::pg_catalog.regclass and a.attname = c.col and not a.attisdropped
         and a.attnotnull = c.want_notnull
         and pg_catalog.pg_get_expr(d.adbin, d.adrelid) is not distinct from c.want_default) then
      v_bad := v_bad || c.tbl || '.' || c.col || ' is missing or not as this file says; ';
    end if;
  end loop;
  for c in
    select * from (values
      ('accounts.organisation_brands', 'organisation_brands_brand_uuid_fkey'),
      ('ops.shared_configs',           'shared_configs_brand_uuid_fkey'),
      ('analytics.daily_model_stats',  'daily_model_stats_brand_uuid_fkey'),
      ('analytics.daily_model_stats',  'daily_model_stats_model_uuid_fkey'),
      ('analytics.daily_model_stats',  'daily_model_stats_model_uuid_brand_ck')
    ) v(tbl, name)
  loop
    if not exists (select 1 from pg_catalog.pg_constraint k
                    where k.conrelid = c.tbl::pg_catalog.regclass and k.conname = c.name
                      and k.contype in ('f', 'c') and not k.convalidated) then
      v_bad := v_bad || c.tbl || '.' || c.name || ' is missing or validated; ';
    end if;
  end loop;
  if v_bad <> '' then
    raise exception 'A10: the new columns are not as this migration says: %', v_bad;
  end if;
end $$;

-- 11b. The new tables: owned by postgres, RLS on, no policy, and no privilege of any kind for
--      PUBLIC, anon, authenticated or the service role.
do $$
declare
  v_bad text := '';
  t     record;
  r     text;
begin
  for t in
    select c.oid, c.oid::pg_catalog.regclass::text as rel, c.relrowsecurity,
           pg_catalog.pg_get_userbyid(c.relowner) as owner
      from pg_catalog.pg_class c
     where c.oid in ('public.legacy_ids'::pg_catalog.regclass, 'public.configurator_configs'::pg_catalog.regclass,
                     'public.embed_hosts'::pg_catalog.regclass, 'public.option_prices'::pg_catalog.regclass,
                     'public.price_history'::pg_catalog.regclass, 'public.stock'::pg_catalog.regclass)
  loop
    if t.owner <> 'postgres' then v_bad := v_bad || t.rel || ' is owned by ' || t.owner || '; '; end if;
    if not t.relrowsecurity then v_bad := v_bad || t.rel || ' has RLS off; '; end if;
    if exists (select 1 from pg_catalog.pg_policy p where p.polrelid = t.oid) then
      v_bad := v_bad || t.rel || ' has a policy; ';
    end if;
    foreach r in array array['anon', 'authenticated', 'service_role'] loop
      if pg_catalog.has_table_privilege(r, t.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
         or pg_catalog.has_any_column_privilege(r, t.oid, 'SELECT, INSERT, UPDATE, REFERENCES') then
        v_bad := v_bad || r || ' holds a privilege on ' || t.rel || '; ';
      end if;
    end loop;
  end loop;
  if v_bad <> '' then
    raise exception 'A10: the new tables are not closed: %', v_bad;
  end if;
end $$;

-- 11c. The new functions: owner postgres, search_path '', EXECUTE for authenticated on the six
--      RPCs only, never anon or the service role.
do $$
declare
  v_bad text := '';
  f     record;
begin
  for f in
    select v.sig, v.want_auth, p.oid, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from (values
        ('app_auth.mark_trim_fuel_vocabulary_used()',                             false),
        ('app_auth.price_history_append_only()',                                  false),
        ('app_auth.record_price_change()',                                        false),
        ('public.admin_set_model_sale_status(uuid,text,text)',                    true),
        ('public.admin_set_option_selectable(uuid,boolean,text,text,text)',       true),
        ('public.admin_save_configurator_config(uuid,jsonb,text)',                true),
        ('public.admin_catalogue_crosswalk(uuid,uuid)',                           true),
        ('public.admin_configurator_config_versions(uuid)',                       true),
        ('public.admin_configurator_config(uuid,integer)',                        true)
      ) v(sig, want_auth)
      join pg_catalog.pg_proc p on p.oid = v.sig::pg_catalog.regprocedure
  loop
    if pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE') then
      v_bad := v_bad || 'anon can execute ' || f.sig || '; ';
    end if;
    if pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE') then
      v_bad := v_bad || 'service_role can execute ' || f.sig || '; ';
    end if;
    if pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') is distinct from f.want_auth then
      v_bad := v_bad || 'authenticated EXECUTE on ' || f.sig || ' is not ' || f.want_auth || '; ';
    end if;
    if f.owner <> 'postgres' then
      v_bad := v_bad || f.sig || ' is owned by ' || f.owner || '; ';
    end if;
    if f.config <> 'search_path=""' then
      v_bad := v_bad || f.sig || ' runs with ' || f.config || '; ';
    end if;
  end loop;
  if v_bad <> '' then
    raise exception 'A10: the new functions are not as this migration says: %', v_bad;
  end if;
  raise notice 'A10: six catalogue RPCs, EXECUTE to authenticated only; anon and service_role can execute no new function';
end $$;

-- 11d. DB-1's assert still holds: nothing in the four adopted schemas is usable by anon or
--      authenticated.
do $$
declare bad text;
begin
  select string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; ')
    into bad from app_auth.adopted_exposure();
  if bad is not null then
    raise exception 'A10: the adopted schemas are exposed: %', bad;
  end if;
end $$;

-- 11e. A4a's no-DML assert: anon and authenticated hold no INSERT, UPDATE, DELETE or TRUNCATE on
--      any table in public, accounts, ops, analytics, brochures or catalog.
do $$
declare
  v record;
  n integer := 0;
begin
  for v in select * from app_auth.browser_table_dml() loop
    raise warning 'A10 no-DML assert: % holds % on %.%', v.grantee, v.privilege, v.object_schema, v.object_name;
    n := n + 1;
  end loop;
  if n > 0 then
    raise exception 'A10 no-DML assert: % table privilege(s) let a browser write (anon or authenticated)', n;
  end if;
end $$;

select pg_catalog.set_config('search_path', pg_catalog.current_setting('a10.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('a10.lock_timeout'), false);
