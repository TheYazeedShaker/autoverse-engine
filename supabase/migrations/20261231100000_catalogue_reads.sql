-- 20261231100000_catalogue_reads.sql
-- A12, the first part: what the Cars pages show (docs/merge-map/order.md A12, A13; D7, D8, D14;
-- ADR 0032), in the style of A15's reads. Read only, and additive only: two public functions the admin
-- calls as the signed-in person at /rest/v1/rpc/<name>, and one helper nobody can call.
--
--   public.admin_catalogue_cars             every car, by brand and order                 area catalogue
--   public.admin_catalogue_car              one car with its trims, options, specs,
--                                           pictures and configurator settings            area catalogue
--
-- Each checks app_auth.require_staff('catalogue', 'r') first (aal2, an active staff profile, a role
-- whose area allows reading; every refusal 42501), then its arguments (22023; a missing or deleted car
-- PT404). Drafts are included: this is the staff's own view. Nothing here is public, and the showroom's
-- read is not touched.
--
-- AMOUNTS (D7 rule 1). Whether a car's retail price is an "amount" is still the owner's to say (A10's
-- header left it open), so the rule is applied as written: every price is null unless
-- app_auth.can_see_money() (owner, finance, advisor), and money_withheld says so. If the owner decides
-- that a retail price is not one, v_money becomes true in the two functions and nothing else changes.
--
-- THE SETTINGS are the newest configurator document without what is shown from tables (colours,
-- interiors, trims, and the prices its trims hold), its folders, fonts and icons.
--
-- THE CURRENT ADMIN STAYS THE ONLY WRITER (D14). Every function is STABLE. No table, column, policy,
-- trigger, row or existing function is created, changed or dropped, and no table is granted. Safe to
-- run twice (supabase/tests/0048).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('a12.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('a12.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The helper: a car's own columns, with its brand and its words.
-- =================================================================================================
-- in_configurator: the live configurator has this car (it came with one of its keys).
create or replace function app_auth.catalogue_car_record(p_model public.models)
returns jsonb
language sql stable set search_path = '' as $fn$
  select pg_catalog.jsonb_build_object(
    'id', p_model.id, 'slug', p_model.slug, 'name_en', p_model.name_en, 'name_ar', p_model.name_ar,
    'brand_slug', b.slug, 'brand_name', b.name, 'year', p_model.year, 'badge_label', p_model.badge_label,
    'body_type', (select v.display_en from public.vocabulary_registry v where v.id = p_model.body_type),
    'fuel', (select v.display_en from public.vocabulary_registry v where v.id = p_model.fuel),
    'order_index', p_model.order_index, 'publish_state', p_model.publish_state, 'sale_status', p_model.sale_status,
    'in_configurator', exists (select 1 from public.legacy_ids l
                                where l.system = 'nmesis' and l.kind = 'model' and l.model_id = p_model.id))
    from public.brands b
   where b.id = p_model.brand_id
$fn$;

-- =================================================================================================
-- 2. Every car. {money_withheld, cars: [...]}, by brand name, then the car's order. A car's prices_from
--    is its lowest trim price in each market; trims whose price is on request don't count.
-- =================================================================================================
create or replace function public.admin_catalogue_cars()
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_money boolean;
  v_cars  jsonb;
begin
  perform 1 from app_auth.require_staff('catalogue', 'r');
  v_money := app_auth.can_see_money();
  select coalesce(pg_catalog.jsonb_agg(
           app_auth.catalogue_car_record(m) || pg_catalog.jsonb_build_object(
             'trims', (select count(*) from public.trims t where t.model_id = m.id),
             'prices_from', case when v_money then (
               select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                        'market_code', x.market_code, 'currency', x.currency, 'amount', x.amount) order by x.market_code), '[]'::jsonb)
                 from (select p.market_code, k.currency, min(p.price_amount) as amount
                         from public.trims t
                         join public.trim_prices p on p.trim_id = t.id
                         join public.brand_markets k on k.brand_id = p.brand_id and k.market_code = p.market_code
                        where t.model_id = m.id and p.price_amount is not null
                        group by p.market_code, k.currency) x) end)
           order by b.name, b.id, m.order_index, m.name_en, m.id), '[]'::jsonb)
    into v_cars
    from public.models m
    join public.brands b on b.id = m.brand_id
   where m.deleted_at is null and b.deleted_at is null;
  return pg_catalog.jsonb_build_object('money_withheld', not v_money, 'cars', v_cars);
end $fn$;

comment on function public.admin_catalogue_cars() is
  'A12: every car with its state, trims and lowest prices, for staff who read the catalogue area at aal2. Prices only for the money roles.';

-- =================================================================================================
-- 3. One car, whole.
-- =================================================================================================
create or replace function public.admin_catalogue_car(p_model_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_money  boolean;
  v_answer jsonb;
begin
  perform 1 from app_auth.require_staff('catalogue', 'r');
  if p_model_id is null then
    raise exception 'model_id is required' using errcode = '22023';
  end if;
  v_money := app_auth.can_see_money();
  select app_auth.catalogue_car_record(m) || pg_catalog.jsonb_build_object(
    'money_withheld', not v_money,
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
                  'prices', case when v_money then (
                    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                             'market_code', p.market_code, 'amount', p.price_amount, 'on_request', p.on_request)
                             order by p.market_code), '[]'::jsonb)
                      from public.trim_prices p where p.trim_id = t.id) end)
                  order by t.order_index, t.name_en, t.id), '[]'::jsonb)
                from public.trims t where t.model_id = m.id),
    'options', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                  'id', o.id, 'kind', o.kind, 'name_en', coalesce(o.display_en, v.display_en),
                  'name_ar', coalesce(o.display_ar, v.display_ar), 'swatch_hex', o.swatch_hex, 'swatch_hex_2', o.swatch_hex_2,
                  'all_trims', o.all_trims, 'trim_ids', coalesce(pg_catalog.to_jsonb(o.trim_ids), '[]'::jsonb),
                  'selectable', o.selectable, 'unavailable_reason_en', o.unavailable_reason_en,
                  'prices', case when v_money then (
                    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                             'market_code', p.market_code, 'amount', p.price_amount, 'on_request', p.on_request)
                             order by p.market_code), '[]'::jsonb)
                      from public.option_prices p where p.option_assignment_id = o.id) end)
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

comment on function public.admin_catalogue_car(uuid) is
  'A12: one car with its trims, options, specs, pictures and configurator settings, for staff who read the catalogue area at aal2. Prices only for the money roles.';

-- =================================================================================================
-- 4. Owners and EXECUTE, by name. The reads: authenticated only. The helper: its owner only.
-- =================================================================================================
alter function app_auth.catalogue_car_record(public.models) owner to postgres;
alter function public.admin_catalogue_cars()                owner to postgres;
alter function public.admin_catalogue_car(uuid)             owner to postgres;

revoke execute on function app_auth.catalogue_car_record(public.models) from public, anon, authenticated, service_role;
revoke execute on function public.admin_catalogue_cars()                from public, anon, service_role;
revoke execute on function public.admin_catalogue_car(uuid)             from public, anon, service_role;
grant  execute on function public.admin_catalogue_cars()                to authenticated;
grant  execute on function public.admin_catalogue_car(uuid)             to authenticated;

-- =================================================================================================
-- 5. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  t record;
  f record;
  v_bypass boolean;
  v_bad text := '';
begin
  -- 5a. postgres reads every table past row-level security, so no row is silently missing.
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  for t in
    select c.oid, c.oid::pg_catalog.regclass::text as rel, c.relowner, c.relrowsecurity, c.relforcerowsecurity
      from pg_catalog.unnest(array['brands', 'brand_markets', 'models', 'trims', 'trim_prices', 'vocabulary_registry',
             'option_assignments', 'option_prices', 'spec_tabs', 'spec_groups', 'spec_rows', 'assets',
             'configurator_configs', 'legacy_ids']) n
      join pg_catalog.pg_class c on c.oid = ('public.' || n)::pg_catalog.regclass
  loop
    if not t.relrowsecurity then
      v_bad := v_bad || 'row-level security is off on ' || t.rel || '; ';
    elsif not v_bypass and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.rel || ' would hide rows from postgres; ';
    end if;
  end loop;
  -- 5b. Who may run the new functions, whose they are, their search_path, and that they only read.
  for f in
    select v.sig, v.is_read, p.oid, p.prosecdef, pg_catalog.pg_get_userbyid(p.proowner) as owner, p.provolatile,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from (values ('app_auth.catalogue_car_record(public.models)', false),
                   ('public.admin_catalogue_cars()', true),
                   ('public.admin_catalogue_car(uuid)', true)) v(sig, is_read)
      join pg_catalog.pg_proc p on p.oid = v.sig::pg_catalog.regprocedure
  loop
    if pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') is distinct from f.is_read then
      v_bad := v_bad || 'the wrong roles can execute ' || f.sig || '; ';
    end if;
    if f.owner <> 'postgres' or f.config <> 'search_path=""' or f.provolatile <> 's' or f.prosecdef <> f.is_read then
      v_bad := v_bad || f.sig || ' is owned by ' || f.owner || ', ' || f.provolatile || ', with ' || f.config || '; ';
    end if;
  end loop;
  -- 5c. No browser role may write a table.
  if exists (select 1 from app_auth.browser_table_dml()) then
    v_bad := v_bad || 'a browser role can write a table; ';
  end if;
  if v_bad <> '' then
    raise exception 'A12: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 6. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('a12.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('a12.lock_timeout'), false);
