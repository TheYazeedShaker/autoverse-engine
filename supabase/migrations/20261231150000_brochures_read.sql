-- 20261231150000_brochures_read.sql
-- The Brochures page's read, which the Cars pages use too (D7, D14; ADR 0032), in the style of A12's.
-- Read only and additive only: one function the admin calls as the signed-in person, and nothing else.
--
--   public.admin_brochures     where each car's brochure stands in each market          area brochures
--
-- It checks app_auth.require_staff('brochures', 'r') first (aal2, an active staff profile, a role whose
-- area allows reading; every refusal 42501). Every role that reads the catalogue also reads brochures
-- (D7), so the Cars pages call this one and there is no second read of the same rows.
--
-- WHAT COMES BACK is where a brochure stands: a state, dates, ids and counts. Never its words, figures,
-- pictures, sources, or who wrote or published it. The brochures tables stay closed to every browser role.
--
-- STATE
--   published     a row in brochures.published that isn't taken down, with a date that has come
--   in_progress   no such row, and somebody has started: words, figures, photos or clips; or a publish
--                 date still to come
--   taken_down    it was published and taken down, whether or not there is newer work
--   none          nothing yet
-- A brochure the showcase still draws from its own files has no row here: the page learns of those from
-- the showcase's own open list. brochures.model_content (the first brochure tool) isn't read.
--
-- WHICH ROW IS WHICH CAR'S. public.configurator_cars holds each car's ids in the current admin, one row
-- for each market side. A brochure can be under another id: brochures.model_ids says so, or the id of the
-- showcase file it was imported from. And a car held as two brands can have both markets' brochures under
-- one of them, also in a market where the configurator doesn't have the car. So rows match on any of the
-- car's brand ids, any of its brochure ids, and the market; under another of the brand's ids, only in a
-- market the car is sold in. brochures.model_copy holds one market for each car: its content counts for
-- that market if the car, the brand's kit or a published page has it, and otherwise (it was saved before
-- anybody chose one) for the market of the side it is under. A brochure that matches no car comes back
-- with no model_id, so that nothing live is left out.
--
-- MISSING is worked out from the rows alone:
--   text      no name, title or browser title; no section on; a section on with no headline (the first
--             screen: no opening line)
--   photos    no leading photo and no still in its place, unless it came from a showcase file
--   figures   none confirmed, or some waiting for an answer
--   design    no design chosen for the brand in that market
-- The current admin's own list also asks the configurator and the design, which the database can't, so an
-- empty list here doesn't mean ready to publish.
--
-- THE CURRENT ADMIN STAYS THE ONLY WRITER (D14). STABLE. No table, column, policy, trigger, row or existing
-- function is created, changed or dropped, and no table is granted. Safe to run twice (supabase/tests/0054).
-- To take it back: drop function public.admin_brochures(uuid).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('brr.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('brr.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The read: a row for each car and market, or for one car's markets with p_model_id.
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
      left join public.configurator_cars c on c.model_id = m.id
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

comment on function public.admin_brochures(uuid) is
  'Where each car''s brochure stands in each market, and what is missing in one that isn''t finished: states, dates, ids and counts, never its content. For staff who read the brochures area at aal2.';

-- =================================================================================================
-- 2. Owner and EXECUTE, by name: authenticated only.
-- =================================================================================================
alter function public.admin_brochures(uuid) owner to postgres;
revoke execute on function public.admin_brochures(uuid) from public, anon, service_role;
grant  execute on function public.admin_brochures(uuid) to authenticated;

-- =================================================================================================
-- 3. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  t record;
  f record;
  v_bypass boolean;
  v_bad text := '';
begin
  -- 3a. postgres reads every table past row-level security, so no row is silently missing.
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  for t in
    select c.oid::pg_catalog.regclass::text as rel, c.relowner, c.relrowsecurity, c.relforcerowsecurity
      from pg_catalog.unnest(array['public.brands', 'public.models', 'public.configurator_cars', 'brochures.published', 'brochures.model_ids',
             'brochures.model_copy', 'brochures.model_specs', 'brochures.model_assets', 'brochures.brand_kits']) n
      join pg_catalog.pg_class c on c.oid = n::pg_catalog.regclass
  loop
    if not t.relrowsecurity then
      v_bad := v_bad || 'row-level security is off on ' || t.rel || '; ';
    elsif not v_bypass and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.rel || ' would hide rows from postgres; ';
    end if;
  end loop;
  -- 3b. Who may run it, whose it is, its search_path, and that it only reads.
  select p.oid, p.prosecdef, pg_catalog.pg_get_userbyid(p.proowner) as owner, p.provolatile,
         coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
    into f from pg_catalog.pg_proc p where p.oid = 'public.admin_brochures(uuid)'::pg_catalog.regprocedure;
  if pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE') or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE')
     or not pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') then
    v_bad := v_bad || 'the wrong roles can execute admin_brochures; ';
  end if;
  if f.owner <> 'postgres' or f.config <> 'search_path=""' or f.provolatile <> 's' or not f.prosecdef then
    v_bad := v_bad || 'admin_brochures is owned by ' || f.owner || ', ' || f.provolatile || ', with ' || f.config || '; ';
  end if;
  -- 3c. The brochures tables are still closed, and no browser role may write a table.
  if exists (select 1 from app_auth.adopted_exposure()) then
    v_bad := v_bad || 'the adopted schemas are exposed; ';
  end if;
  if exists (select 1 from app_auth.browser_table_dml()) then
    v_bad := v_bad || 'a browser role can write a table; ';
  end if;
  if v_bad <> '' then
    raise exception 'admin_brochures: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 4. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('brr.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('brr.lock_timeout'), false);
