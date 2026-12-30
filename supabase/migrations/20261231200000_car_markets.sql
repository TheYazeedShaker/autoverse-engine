-- 20261231200000_car_markets.sql
-- One configurator can serve more than one market (owner, 2026-12-29).
--
-- WHY. public.configurator_cars holds each car of today's configurator once, with one market. A car sold in
-- two markets from one and the same configurator was therefore missing from the second. A second row would
-- be a second copy of the configurator, which there isn't.
--
--   public.car_markets                   NEW: the markets a car is sold in, and the configurator that serves
--                                        each. Two markets can name the same one; none is allowed too.
--   public.configurator_cars             + a trigger that adds the market the import gives a configurator.
--   app_auth.configurator_markets(uuid)  NEW: the markets one configurator serves.
--   public.admin_catalogue_links         + markets. Still one row for each configurator.
--   public.admin_analytics_cars          + markets. Still one row for each configurator.
--   public.admin_catalogue_sides         + markets on each side. Still one side for each configurator.
--   public.admin_brochures               a line for each market a car is sold in, as before, from the new table.
--
-- ONE ROW FOR EACH CONFIGURATOR stays, so its opens, pictures and links are never counted twice.
-- market_code stays too: the configurator's own market in the current admin.
--
-- OPENS HAVE NO MARKET. The configurator records which car was opened, not where. For a configurator that
-- serves two markets nothing here can split its opens, and nothing here guesses.
--
-- THE IMPORT is not changed: it reads and writes configurator_cars as before and never this table. The
-- trigger never fails an import or a save: a market it can't add is left out, and the pages say the market
-- isn't known. It never removes a market somebody added.
--
-- The second market of a shared configurator is a fact about real cars, so it isn't in this file.
-- No function here writes for the admin: the editor comes later and can use the table as it is.
--
-- Two functions get another column, so they are dropped and made again, with the same owner and EXECUTE.
-- Safe to run twice (supabase/tests/0059): the rows are filled in only when the table is made.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('cmk.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('cmk.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);
select pg_catalog.set_config('cmk.first_run', (pg_catalog.to_regclass('public.car_markets') is null)::text, false);

-- =================================================================================================
-- 1. The markets a car is sold in.
-- =================================================================================================
do $key$
begin
  -- For the reference below: a market can only name a configurator of the same car.
  if not exists (select 1 from pg_catalog.pg_constraint
                  where conrelid = 'public.configurator_cars'::pg_catalog.regclass and conname = 'configurator_cars_id_model_key') then
    alter table public.configurator_cars add constraint configurator_cars_id_model_key unique (id, model_id);
  end if;
end
$key$;

create table if not exists public.car_markets (
  id                  uuid        primary key default gen_random_uuid(),
  brand_id            uuid        not null,
  model_id            uuid        not null,
  market_code         text        not null,
  configurator_car_id uuid,
  added_by            uuid,
  created_at          timestamptz not null default pg_catalog.now(),
  constraint car_markets_key unique (model_id, market_code),
  constraint car_markets_model_fk  foreign key (model_id, brand_id) references public.models (id, brand_id) on delete cascade,
  constraint car_markets_market_fk foreign key (brand_id, market_code) references public.brand_markets (brand_id, market_code),
  constraint car_markets_configurator_fk foreign key (configurator_car_id, model_id)
    references public.configurator_cars (id, model_id) on update cascade on delete set null (configurator_car_id)
);
create index if not exists car_markets_configurator_idx on public.car_markets (configurator_car_id);
create index if not exists car_markets_brand_idx on public.car_markets (brand_id, market_code);
alter table public.car_markets enable row level security;
alter table public.car_markets owner to postgres;
revoke all on table public.car_markets from public, anon, authenticated, service_role;

comment on table public.car_markets is
  'The markets each car is sold in, and the configurator that serves it there: one configurator can serve several. Read through functions only.';
comment on column public.car_markets.configurator_car_id is 'Null: sold in this market without a configurator.';
comment on column public.car_markets.added_by is 'Who added the market. Null: it came with the configurator, or was set up once.';

-- Today's markets, once. The main configurator first, should two have the same market.
insert into public.car_markets (brand_id, model_id, market_code, configurator_car_id)
  select c.brand_id, c.model_id, c.market_code, c.id
    from public.configurator_cars c
   where c.market_code is not null and pg_catalog.current_setting('cmk.first_run') = 'true'
   order by c.is_main desc, c.brand_key, c.model_key
on conflict (model_id, market_code) do nothing;

-- Audited from here on (A2).
insert into app_auth.audited_tables (entity_type, area, key_columns, value_columns) values
  ('public.car_markets', 'catalogue', array['id'],
     array['id', 'brand_id', 'model_id', 'market_code', 'configurator_car_id', 'added_by', 'created_at'])
on conflict (entity_type) do nothing;

-- =================================================================================================
-- 2. A configurator's own market is added when the import adds it or changes its market.
-- =================================================================================================
create or replace function app_auth.keep_car_market()
returns trigger
language plpgsql set search_path = '' as $fn$
begin
  if tg_op = 'UPDATE' and new.market_code is not distinct from old.market_code then
    return null;
  end if;
  begin
    if tg_op = 'UPDATE' then
      delete from public.car_markets k
       where k.configurator_car_id = new.id and k.market_code = old.market_code and k.added_by is null;
    end if;
    if new.market_code is not null then
      insert into public.car_markets as k (brand_id, model_id, market_code, configurator_car_id)
        values (new.brand_id, new.model_id, new.market_code, new.id)
      on conflict (model_id, market_code) do update set configurator_car_id = excluded.configurator_car_id
        where k.configurator_car_id is null;
    end if;
  exception when others then
    -- The import and a save matter more: the market is left out and the pages say it isn't known.
    raise warning 'car_markets: a market was left out (%)', sqlstate;
  end;
  return null;
end $fn$;

comment on function app_auth.keep_car_market() is
  'Adds a configurator''s own market to public.car_markets. Never fails the write it follows.';

do $triggers$
begin
  if not exists (select 1 from pg_catalog.pg_trigger where tgrelid = 'public.car_markets'::pg_catalog.regclass and tgname = 'car_markets_audit') then
    create trigger car_markets_audit after insert or update or delete on public.car_markets
      for each row execute function app_auth.audit_row();
  end if;
  if not exists (select 1 from pg_catalog.pg_trigger where tgrelid = 'public.configurator_cars'::pg_catalog.regclass and tgname = 'configurator_cars_keep_market') then
    create trigger configurator_cars_keep_market after insert or update of market_code on public.configurator_cars
      for each row execute function app_auth.keep_car_market();
  end if;
end
$triggers$;

-- =================================================================================================
-- 3. The markets one configurator serves, in order. Empty: not known.
-- =================================================================================================
create or replace function app_auth.configurator_markets(p_id uuid)
returns text[]
language sql stable set search_path = '' as $fn$
  select coalesce(pg_catalog.array_agg(k.market_code order by k.market_code), '{}')
    from public.car_markets k where k.configurator_car_id = p_id
$fn$;

comment on function app_auth.configurator_markets(uuid) is
  'The markets one configurator serves. Empty when no market is known. Called by the admin''s reads only.';

-- =================================================================================================
-- 4. Where a car is in today's configurator: as in 20261231110000, with markets.
-- =================================================================================================
drop function if exists public.admin_catalogue_links(uuid);
create function public.admin_catalogue_links(p_model_id uuid default null)
returns table (model_id uuid, market_code text, is_main boolean, brand_key text, model_key text, brand_name text, model_name text,
               markets text[])
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('catalogue', 'r');
  return query
    select c.model_id, c.market_code, c.is_main, c.brand_key, c.model_key, c.brand_name, c.model_name,
           app_auth.configurator_markets(c.id)
      from public.configurator_cars c
      join public.models m on m.id = c.model_id
      join public.brands b on b.id = c.brand_id
     where (p_model_id is null or c.model_id = p_model_id) and m.deleted_at is null and b.deleted_at is null
     order by c.model_id, c.is_main desc, c.market_code, c.brand_key;
end $fn$;

comment on function public.admin_catalogue_links(uuid) is
  'A11: where each car is in today''s configurator, a row for each configurator with the markets it serves, for staff who read the catalogue area at aal2.';

-- =================================================================================================
-- 5. Each configurator car for the figures: as in 20261231120000, with markets.
-- =================================================================================================
drop function if exists public.admin_analytics_cars();
create function public.admin_analytics_cars()
returns table (brand_key text, model_key text, market_code text, car_id uuid, car_name text, brand_slug text, brand_name text,
               markets text[])
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('analytics', 'r');
  return query
    select c.brand_key, c.model_key, c.market_code, m.id, m.name_en, b.slug, b.name,
           app_auth.configurator_markets(c.id)
      from public.configurator_cars c
      join public.models m on m.id = c.model_id
      join public.brands b on b.id = c.brand_id
     where m.deleted_at is null and b.deleted_at is null
     order by c.brand_key, c.model_key;
end $fn$;

comment on function public.admin_analytics_cars() is
  'A19b: which markets each configurator car is sold in and which Catalogue car it is, for staff who read the analytics area at aal2.';

-- =================================================================================================
-- 6. Each car's sides and showroom: as in 20261231130000, with markets on each side.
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
    select c.id, c.model_id, c.brand_key, c.model_key, c.market_code, c.is_main, c.frames_url, c.document, c.updated_at,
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
             'markets', app_auth.configurator_markets(s.id), 'frames_url', s.frames_url)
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

-- =================================================================================================
-- 7. Where each car's brochure stands: as in 20261231160000, with the markets from the new table.
-- =================================================================================================
create or replace function public.admin_brochures(p_model_id uuid default null)
returns table (
  model_id                  uuid,         -- the car; null for a brochure that matches none
  market_code               text,         -- null when no market is known
  brand_key                 text,         -- its brand and model in the current admin's brochure pages
  model_key                 text,
  state                     text,
  published_at              timestamptz,  -- when published or taken_down
  changed_since             boolean,      -- published, and the car's content was saved after that
  page_brand                text,         -- its public address: /brands/<page_brand>/<page_model>
  page_model                text,
  design                    text,
  missing                   text[],
  sections_without_headline integer,
  photo_count               integer,
  figures_confirmed         integer,
  figures_waiting           integer
)
language plpgsql stable security definer set search_path = '' as $fn$
#variable_conflict use_column
begin
  perform 1 from app_auth.require_staff('brochures', 'r');
  return query
  with sides as (
    select m.id as car, m.brand_id, c.brand_key as brand, c.model_key as model, c.market_code as market, c.is_main,
           i.brochure_model_id as named, i.brochure_brand_id as named_brand
      from public.models m
      join public.brands b on b.id = m.brand_id
      -- A row for each market of each configurator, and for each market the car is sold in without one.
      left join lateral (
        select x.brand_key, x.model_key, x.is_main, k.market_code
          from public.configurator_cars x left join public.car_markets k on k.configurator_car_id = x.id
         where x.model_id = m.id
        union all
        select null, null, null, k.market_code from public.car_markets k where k.model_id = m.id and k.configurator_car_id is null) c on true
      left join brochures.model_ids i on i.admin_model_id = c.model_key and i.brand_id = c.brand_key
     where m.deleted_at is null and b.deleted_at is null and (p_model_id is null or m.id = p_model_id)
  ),
  -- Every row of the four tables, by the current admin's brand and brochure id.
  content as (
    select k.brand, k.model, w.market, w.copy, w.display #>> '{showcase,id}' as imported, w.display #> '{stills,hero}' as still,
           s.figures, s.pending, a.photos,
           greatest(w.updated_at, s.updated_at, a.updated_at) as saved_at,
           coalesce(w.copy, '{}') <> '{}' or coalesce(s.figures, '{}') <> '{}' or coalesce(s.pending, '{}') <> '{}'
             or coalesce(a.photos, '{}') <> '{}' or coalesce(a.clips, '[]') <> '[]' as started
      from (select x.brand_id as brand, x.model_id as model from brochures.model_copy x
            union select x.brand_id, x.model_id from brochures.model_specs x
            union select x.brand_id, x.model_id from brochures.model_assets x) k
      left join brochures.model_copy   w on w.brand_id = k.brand and w.model_id = k.model
      left join brochures.model_specs  s on s.brand_id = k.brand and s.model_id = k.model
      left join brochures.model_assets a on a.brand_id = k.brand and a.model_id = k.model
  ),
  -- The brand ids of a car's brand there: its own, and the brand's others, where only a market the car is
  -- sold in counts.
  car_brands as (
    select x.car, x.brand, bool_or(x.own) as own
      from (select s.car, s.brand, true as own from sides s where s.brand is not null
            union all select s.car, c.brand_key, false from (select distinct y.car, y.brand_id from sides y where y.brand is not null) s
                        join public.configurator_cars c on c.brand_id = s.brand_id) x
     group by x.car, x.brand
  ),
  -- The brand and id a car's brochure can be under, the likeliest first.
  car_keys as (
    select b.car, b.brand, b.own, x.id, min(x.place) as place
      from car_brands b
      join (select s.car, null::text as brand, s.named as id, 1 as place from sides s
            union all select s.car, null, s.model, 2 from sides s
            union all select s.car, y.brand, c.imported, 3 from sides s join car_brands y on y.car = s.car
                        join content c on c.brand = y.brand and c.model = s.model) x on x.car = b.car and (x.brand is null or x.brand = b.brand)
     where x.id is not null group by b.car, b.brand, b.own, x.id
  ),
  car_pages as (
    select k.car, p.brand_id as brand, p.model_id as model, p.market, p.design, p.at, p.taken_down_at,
           p.payload #>> '{brand,id}' as page_brand, p.taken_down_at is null and p.at <= pg_catalog.now() as live
      from brochures.published p
      join car_keys k on k.brand = p.brand_id and k.id = p.model_id
     where k.own or exists (select 1 from sides s where s.car = k.car and s.market = p.market)
  ),
  -- The market a car's content is for (see the note above).
  car_content as (
    select k.car, k.place, k.own, c.*,
           case when exists (select 1 from sides s where s.car = k.car and s.market = c.market)
                  or exists (select 1 from brochures.brand_kits t where t.brand_id = c.brand and t.market = c.market)
                  or exists (select 1 from car_pages p where p.car = k.car and p.market = c.market) then c.market
                else coalesce((select s.market from sides s where s.car = k.car and s.market is not null
                                order by s.brand = c.brand desc, s.is_main desc, s.market limit 1), c.market) end as for_market
      from content c
      join car_keys k on k.brand = c.brand and k.id = c.model and k.place < 3
     where c.started and (k.own or exists (select 1 from sides s where s.car = k.car and s.market = c.market))
  ),
  car_markets as (
    select s.car, s.market from sides s where s.market is not null
    union select p.car, p.market from car_pages p
    union select c.car, c.for_market from car_content c where c.for_market is not null
  ),
  -- One line for each car and market, then the brochures that match no car.
  lines as (
    select k.car, k.market, s.brand as side_brand, coalesce(s.named, s.model) as side_model, s.named,
           case when s.market is not distinct from k.market then s.named_brand end as named_brand,
           p.brand as p_brand, p.model as p_model, p.design as p_design, p.at, p.taken_down_at, p.page_brand, p.live,
           c.brand as c_brand, c.model as c_model, c.copy, c.imported, c.still, c.figures, c.pending, c.photos, c.saved_at, c.started
      from (select m.car, m.market from car_markets m
            union select s.car, null from sides s where not exists (select 1 from car_markets m where m.car = s.car)) k
      left join lateral (select x.* from sides x where x.car = k.car
                          order by x.market is not distinct from k.market desc, x.is_main desc nulls last, x.brand limit 1) s on true
      left join lateral (select x.* from car_pages x where x.car = k.car and x.market = k.market
                          order by x.live desc, x.taken_down_at is null desc, x.at desc, x.brand limit 1) p on true
      left join lateral (select x.* from car_content x where x.car = k.car and x.for_market is not distinct from k.market
                          order by x.place, x.brand = s.brand desc, x.saved_at desc, x.brand limit 1) c on true
    union all
    select null, coalesce(p.market, c.market), coalesce(p.brand_id, c.brand), coalesce(p.model_id, c.model), null, null,
           p.brand_id, p.model_id, p.design, p.at, p.taken_down_at, p.payload #>> '{brand,id}',
           p.taken_down_at is null and p.at <= pg_catalog.now(),
           c.brand, c.model, c.copy, c.imported, c.still, c.figures, c.pending, c.photos, c.saved_at, c.started
      from (select x.* from brochures.published x
             where p_model_id is null and not exists (select 1 from car_pages y
                     where y.brand = x.brand_id and y.model = x.model_id and y.market = x.market)) p
      full join (select x.* from content x
                  where p_model_id is null and x.started and not exists (select 1 from car_content y
                          where y.brand = x.brand and y.model = x.model)) c
        on c.brand = p.brand_id and coalesce(c.imported, c.model) = p.model_id and c.market = p.market
  ),
  counted as (
    select l.*, nullif(k.design, 'default-v1') as kit_design,
           (select count(*)::int from pg_catalog.jsonb_array_elements(case pg_catalog.jsonb_typeof(l.copy -> 'sections') when 'array' then l.copy -> 'sections' end) x
             where x ->> 'on' is distinct from 'false') as sections_on,
           (select count(*)::int from pg_catalog.jsonb_array_elements(case pg_catalog.jsonb_typeof(l.copy -> 'sections') when 'array' then l.copy -> 'sections' end) x
             where x ->> 'on' is distinct from 'false' and x ->> 'id' <> 'hero'
               and pg_catalog.btrim(coalesce(x ->> 'headline', '')) in ('', '{}', '[]')) as bare_sections,
           exists (select 1 from pg_catalog.jsonb_array_elements(case pg_catalog.jsonb_typeof(l.copy -> 'sections') when 'array' then l.copy -> 'sections' end) x
             where x ->> 'on' is distinct from 'false' and x ->> 'id' = 'hero' and pg_catalog.btrim(coalesce(x ->> 'lede', '')) in ('', '{}', '[]')) as bare_hero,
           (select count(*)::int from pg_catalog.jsonb_each(l.photos) x where pg_catalog.btrim(coalesce(x.value ->> 'name', '')) <> '') as photos_named,
           (select count(*)::int from pg_catalog.jsonb_each(l.figures) t
              cross join lateral pg_catalog.jsonb_object_keys(case pg_catalog.jsonb_typeof(t.value) when 'object' then t.value end) x) as confirmed,
           (select count(*)::int from pg_catalog.jsonb_each(l.pending) t
              cross join lateral pg_catalog.jsonb_object_keys(case pg_catalog.jsonb_typeof(t.value) when 'object' then t.value end) x) as waiting
      from lines l
      left join brochures.brand_kits k on k.brand_id = coalesce(l.c_brand, l.p_brand, l.side_brand) and k.market = l.market
  )
  select d.car, d.market, coalesce(d.c_brand, d.p_brand, d.side_brand), coalesce(d.c_model, d.p_model, d.side_model),
         case when d.live then 'published' when d.taken_down_at is not null then 'taken_down'
              when d.started or d.at is not null then 'in_progress' else 'none' end,
         case when d.live or d.taken_down_at is not null then d.at end,
         coalesce(d.live and d.saved_at > d.at, false),
         coalesce(d.page_brand, d.named_brand), coalesce(d.p_model, d.named, d.imported, d.c_model, d.side_model),
         coalesce(case when d.live then d.p_design end, d.kit_design),
         pg_catalog.array_remove(array[
           case when pg_catalog.btrim(coalesce(d.copy ->> 'name', '')) = ''
                  or pg_catalog.btrim(coalesce(d.copy ->> 'title', '')) in ('', '{}', '[]', '[""]')
                  or pg_catalog.btrim(coalesce(d.copy #>> '{meta,title}', '')) = ''
                  or d.sections_on = 0 or d.bare_sections > 0 or d.bare_hero then 'text' end,
           case when pg_catalog.btrim(coalesce(d.photos #>> '{galleryLead,name}', '')) = '' and d.still is null and d.imported is null then 'photos' end,
           case when d.confirmed = 0 or d.waiting > 0 then 'figures' end,
           case when d.kit_design is null then 'design' end], null),
         d.bare_sections, d.photos_named, d.confirmed, d.waiting
    from counted d
   order by d.car nulls last, d.market nulls last, 3, 4;
end $fn$;

-- =================================================================================================
-- 8. Owners and EXECUTE, by name. The two replaced ones keep theirs; section 9 checks them all.
-- =================================================================================================
alter function app_auth.keep_car_market()          owner to postgres;
alter function app_auth.configurator_markets(uuid) owner to postgres;
alter function public.admin_catalogue_links(uuid)  owner to postgres;
alter function public.admin_analytics_cars()       owner to postgres;

revoke execute on function app_auth.keep_car_market()          from public, anon, authenticated, service_role;
revoke execute on function app_auth.configurator_markets(uuid) from public, anon, authenticated, service_role;
revoke execute on function public.admin_catalogue_links(uuid)  from public, anon, service_role;
revoke execute on function public.admin_analytics_cars()       from public, anon, service_role;
grant  execute on function public.admin_catalogue_links(uuid)  to authenticated;
grant  execute on function public.admin_analytics_cars()       to authenticated;

-- =================================================================================================
-- 9. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  t record;
  f record;
  r text;
  v_bypass boolean;
  v_bad text := '';
begin
  -- 9a. The new table is closed: no policy, no privilege; and postgres reads past row-level security.
  if exists (select 1 from pg_catalog.pg_policy p where p.polrelid = 'public.car_markets'::pg_catalog.regclass) then
    v_bad := v_bad || 'car_markets has a policy; ';
  end if;
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if pg_catalog.has_table_privilege(r, 'public.car_markets', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
       or pg_catalog.has_any_column_privilege(r, 'public.car_markets', 'SELECT, INSERT, UPDATE') then
      v_bad := v_bad || r || ' holds a privilege on car_markets; ';
    end if;
  end loop;
  select x.rolsuper or x.rolbypassrls into v_bypass from pg_catalog.pg_roles x where x.rolname = 'postgres';
  for t in
    select c.oid::pg_catalog.regclass::text as rel, c.relowner, c.relrowsecurity, c.relforcerowsecurity
      from pg_catalog.pg_class c
     where c.oid in ('public.car_markets'::pg_catalog.regclass, 'public.configurator_cars'::pg_catalog.regclass)
  loop
    if not t.relrowsecurity then
      v_bad := v_bad || 'row-level security is off on ' || t.rel || '; ';
    elsif not v_bypass and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.rel || ' would hide rows from postgres; ';
    end if;
  end loop;
  -- 9b. Every configurator whose market is known is in it when the table is first filled.
  if pg_catalog.current_setting('cmk.first_run') = 'true' and exists (
       select 1 from public.configurator_cars c where c.market_code is not null
          and not exists (select 1 from public.car_markets k where k.model_id = c.model_id and k.market_code = c.market_code)) then
    v_bad := v_bad || 'a car''s market is missing from car_markets; ';
  end if;
  -- 9c. Who may run each function, whose it is, and its search_path.
  for f in
    select v.sig, v.caller, p.oid, p.prosecdef, v.definer, p.provolatile, v.volatility, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from (values ('app_auth.keep_car_market()',          null,            false, 'v'),
                   ('app_auth.configurator_markets(uuid)', null,            false, 's'),
                   ('public.admin_catalogue_links(uuid)',  'authenticated', true,  's'),
                   ('public.admin_analytics_cars()',       'authenticated', true,  's'),
                   ('public.admin_catalogue_sides(uuid)',  'authenticated', true,  's'),
                   ('public.admin_brochures(uuid)',        'authenticated', true,  's')) v(sig, caller, definer, volatility)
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
  if exists (select 1 from app_auth.browser_table_dml()) then
    v_bad := v_bad || 'a browser role can write a table; ';
  end if;
  if exists (select 1 from app_auth.adopted_exposure()) then
    v_bad := v_bad || 'the adopted schemas are exposed; ';
  end if;
  if v_bad <> '' then
    raise exception 'car markets: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 10. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('cmk.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('cmk.lock_timeout'), false);
