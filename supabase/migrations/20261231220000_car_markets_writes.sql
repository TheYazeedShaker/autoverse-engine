-- 20261231220000_car_markets_writes.sql
-- Step 1 of editing in the admin (owner, 2026-12-30): a car's markets and a brand's markets, on the staff
-- write pattern (20261215120000; ADR 0032; supabase/README.md "How to add a write (staff)").
--
--   public.admin_add_car_market                a car is sold in one more market, served by one of its
--                                              configurators or by none
--   public.admin_set_car_market_configurator   another of its configurators serves a market, or none
--   public.admin_remove_car_market             it isn't sold there any more
--   public.admin_add_brand_market              the brand sells in one more market
--   public.admin_remove_brand_market           it doesn't any more
--   public.admin_car_markets                   read: one car's markets, its configurators, and what keeps each
--   public.admin_brand_markets                 read: one brand's markets, and what keeps each
--
-- Area catalogue. Each write checks require_staff('catalogue', 'w'), then take_staff_write, then sets the
-- audit context, then its arguments (22023), then the rows, locked (PT404 missing, PT409 the wrong state).
--
-- THE CONFIGURATOR'S OWN MARKET. Today's admin gives each configurator one market
-- (configurator_cars.market_code). In that market the car is served by that configurator and stays: anything
-- else would make the two admins disagree. It is changed there.
--
-- WHAT KEEPS A MARKET. Nothing is ever removed with it. A car's market stays while it has a price or a
-- published brochure (one with a date still to come too). A brand's stays while a car is sold there, it is
-- live, or anything else belongs to it: a market's own rows would be deleted with it otherwise.
-- One thing the database can't know: a brochure the showcase draws from its own files. The admin's page asks
-- the showcase and says so.
--
-- SOMEBODY ELSE SAVED THIS FIRST. A change names what the person was looking at: the configurator that served
-- the market, or when the brand's market last changed. If that isn't so any more: PT409, and nothing changes.
--
-- NOT HERE: a brand market's currency, language and the showroom's texts. Prices are kept in the market's
-- currency, so changing it would change what every price means.
--
-- brand_markets is audited from here on. No table, column or row is created, changed or dropped otherwise, and
-- no table is granted. Safe to run twice (supabase/tests/0061).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('cmw.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('cmw.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. brand_markets in the audit log (A2). Its contact details and texts are recorded by name only.
-- =================================================================================================
insert into app_auth.audited_tables (entity_type, area, key_columns, value_columns) values
  ('public.brand_markets', 'catalogue', array['id'],
     array['id', 'brand_id', 'market_code', 'currency', 'locale', 'rtl', 'subdomain', 'live', 'created_at', 'updated_at'])
on conflict (entity_type) do nothing;

do $trigger$
begin
  if not exists (select 1 from pg_catalog.pg_trigger
                  where tgrelid = 'public.brand_markets'::pg_catalog.regclass and tgname = 'brand_markets_audit') then
    create trigger brand_markets_audit after insert or update or delete on public.brand_markets
      for each row execute function app_auth.audit_row();
  end if;
end
$trigger$;

-- =================================================================================================
-- 2. What keeps a market: a row for each, with an empty list when it may be removed.
-- =================================================================================================
-- own_market, prices, brochure. The brochures' own read decides which brochure is the car's; it checks the
-- brochures area, which every role that reads the catalogue has.
create or replace function app_auth.car_markets_kept(p_model_id uuid)
returns table (market_code text, kept_by text[])
language sql stable set search_path = '' as $fn$
  with published as (
    select b.market_code from public.admin_brochures(p_model_id) b where b.state = 'published'
    union
    -- A date still to come: not published yet, and it will be.
    select p.market
      from brochures.published p
      join public.configurator_cars c on c.model_id = p_model_id
      left join brochures.model_ids i on i.admin_model_id = c.model_key and i.brand_id = c.brand_key
     where p.taken_down_at is null and p.at > pg_catalog.now()
       and p.model_id in (c.model_key, i.brochure_model_id)
       and p.brand_id in (select o.brand_key from public.configurator_cars o where o.brand_id = c.brand_id)
  )
  select k.market_code, pg_catalog.array_remove(array[
           case when exists (select 1 from public.configurator_cars c
                              where c.model_id = k.model_id and c.market_code = k.market_code) then 'own_market' end,
           case when exists (select 1 from public.trims t join public.trim_prices p on p.trim_id = t.id
                              where t.model_id = k.model_id and p.market_code = k.market_code)
                  or exists (select 1 from public.option_assignments o join public.option_prices p on p.option_assignment_id = o.id
                              where o.model_id = k.model_id and p.market_code = k.market_code) then 'prices' end,
           case when exists (select 1 from published b where b.market_code = k.market_code) then 'brochure' end], null)
    from public.car_markets k where k.model_id = p_model_id
$fn$;

comment on function app_auth.car_markets_kept(uuid) is
  'What keeps each of a car''s markets: own_market, prices, brochure. Empty: it may be removed.';

-- cars, live, prices, stock, brochures, leads, consent (its published texts), settings (its theme, or where its leads go).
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
                  or exists (select 1 from public.brand_market_private x where x.brand_id = k.brand_id and x.market_code = k.market_code) then 'settings' end], null)
    from public.brand_markets k where k.brand_id = p_brand_id
$fn$;

comment on function app_auth.brand_markets_kept(uuid) is
  'What keeps each of a brand''s markets: cars, live, prices, stock, brochures, leads, consent, settings. Empty: it may be removed.';

-- The car a write is about, locked so that two people's changes to its markets follow one another.
create or replace function app_auth.car_for_markets(p_model_id uuid)
returns uuid
language plpgsql volatile set search_path = '' as $fn$
declare
  m record;
begin
  if p_model_id is null then
    raise exception 'model_id is required' using errcode = '22023';
  end if;
  select x.brand_id, x.deleted_at into m from public.models x where x.id = p_model_id for no key update;
  if not found then
    raise exception 'no such car' using errcode = 'PT404';
  end if;
  if m.deleted_at is not null then
    raise exception 'this car is deleted: restore it first' using errcode = 'PT409';
  end if;
  return m.brand_id;
end $fn$;

comment on function app_auth.car_for_markets(uuid) is
  'Locks the car whose markets are about to change and returns its brand. PT404 missing, PT409 deleted.';

-- Which configurator may serve a car in a market: one of its own, and where one has this as its own market, that one.
create or replace function app_auth.check_car_market_configurator(p_model_id uuid, p_market_code text, p_configurator_id uuid)
returns void
language plpgsql stable set search_path = '' as $fn$
begin
  if p_configurator_id is not null and not exists (
       select 1 from public.configurator_cars c where c.id = p_configurator_id and c.model_id = p_model_id) then
    raise exception 'this car has no such configurator' using errcode = 'PT404';
  end if;
  if exists (select 1 from public.configurator_cars c where c.model_id = p_model_id and c.market_code = p_market_code)
     and not exists (select 1 from public.configurator_cars c
                      where c.model_id = p_model_id and c.market_code = p_market_code and c.id = p_configurator_id) then
    raise exception 'the current admin has a configurator for this market: it serves the car here, and is changed there'
      using errcode = 'PT409';
  end if;
end $fn$;

comment on function app_auth.check_car_market_configurator(uuid, text, uuid) is
  'PT404 for another car''s configurator; PT409 where today''s admin gives the market to a different one.';

-- =================================================================================================
-- 3. The two reads.
-- =================================================================================================
-- {model_id, brand_id, markets: [{market_code, configurator_id, kept_by}], configurators: [{id, brand_key,
--  model_key, is_main, own_market}], brand_markets: [market]}
create or replace function public.admin_car_markets(p_model_id uuid)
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
    'model_id', m.id, 'brand_id', m.brand_id,
    'markets', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                         'market_code', k.market_code, 'configurator_id', k.configurator_car_id, 'kept_by', w.kept_by)
                         order by k.market_code), '[]'::jsonb)
                  from public.car_markets k
                  join app_auth.car_markets_kept(m.id) w on w.market_code = k.market_code
                 where k.model_id = m.id),
    'configurators', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                         'id', c.id, 'brand_key', c.brand_key, 'model_key', c.model_key, 'is_main', c.is_main,
                         'own_market', c.market_code) order by c.is_main desc, c.brand_key, c.model_key), '[]'::jsonb)
                        from public.configurator_cars c where c.model_id = m.id),
    'brand_markets', (select coalesce(pg_catalog.jsonb_agg(k.market_code order by k.market_code), '[]'::jsonb)
                        from public.brand_markets k where k.brand_id = m.brand_id))
    into v_answer
    from public.models m join public.brands b on b.id = m.brand_id
   where m.id = p_model_id and m.deleted_at is null and b.deleted_at is null;
  if v_answer is null then
    raise exception 'no such car' using errcode = 'PT404';
  end if;
  return v_answer;
end $fn$;

comment on function public.admin_car_markets(uuid) is
  'One car''s markets, the configurator that serves each and what keeps it, for staff who read the catalogue area at aal2.';

-- {brand_id, markets: [{market_code, currency, locale, live, updated_at, kept_by}]}
create or replace function public.admin_brand_markets(p_brand_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_answer jsonb;
begin
  perform 1 from app_auth.require_staff('catalogue', 'r');
  if p_brand_id is null then
    raise exception 'brand_id is required' using errcode = '22023';
  end if;
  select pg_catalog.jsonb_build_object('brand_id', b.id, 'markets', (
           select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'market_code', k.market_code, 'currency', k.currency, 'locale', k.locale, 'live', k.live,
                    'updated_at', k.updated_at, 'kept_by', w.kept_by) order by k.market_code), '[]'::jsonb)
             from public.brand_markets k
             join app_auth.brand_markets_kept(b.id) w on w.market_code = k.market_code
            where k.brand_id = b.id))
    into v_answer
    from public.brands b where b.id = p_brand_id and b.deleted_at is null;
  if v_answer is null then
    raise exception 'no such brand' using errcode = 'PT404';
  end if;
  return v_answer;
end $fn$;

comment on function public.admin_brand_markets(uuid) is
  'One brand''s markets and what keeps each, for staff who read the catalogue area at aal2.';

-- =================================================================================================
-- 4. A car's markets: add, change what serves one, remove.
-- =================================================================================================
create or replace function public.admin_add_car_market(
  p_model_id uuid, p_market_code text, p_configurator_id uuid, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_actor uuid;
  v_brand uuid;
  v_row   jsonb;
begin
  select s.user_id into v_actor from app_auth.require_staff('catalogue', 'w') s;
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_market_code is null or p_market_code !~ '^[A-Z]{2}$' then
    raise exception 'market must be a two-letter country code in capitals' using errcode = '22023';
  end if;
  v_brand := app_auth.car_for_markets(p_model_id);
  -- Held until the end, so the brand's market can't be removed under it.
  perform 1 from public.brand_markets k where k.brand_id = v_brand and k.market_code = p_market_code for key share;
  if not found then
    raise exception 'the brand isn''t sold in this market yet: add it to the brand first' using errcode = 'PT409';
  end if;
  if exists (select 1 from public.car_markets k where k.model_id = p_model_id and k.market_code = p_market_code) then
    raise exception 'the car is already in this market: somebody may have just added it' using errcode = 'PT409';
  end if;
  perform app_auth.check_car_market_configurator(p_model_id, p_market_code, p_configurator_id);
  insert into public.car_markets as x (brand_id, model_id, market_code, configurator_car_id, added_by)
  values (v_brand, p_model_id, p_market_code, p_configurator_id, v_actor)
  returning pg_catalog.to_jsonb(x.*) into v_row;
  return v_row;
end $fn$;

comment on function public.admin_add_car_market(uuid, text, uuid, text) is
  'A car is sold in one more of its brand''s markets, served by one of its configurators or by none (null).';

-- p_expected_configurator_id: the one the person saw serving it, null for none.
create or replace function public.admin_set_car_market_configurator(
  p_model_id uuid, p_market_code text, p_expected_configurator_id uuid, p_configurator_id uuid, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_actor uuid;
  k       public.car_markets%rowtype;
  v_row   jsonb;
begin
  select s.user_id into v_actor from app_auth.require_staff('catalogue', 'w') s;
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_market_code is null or p_market_code !~ '^[A-Z]{2}$' then
    raise exception 'market must be a two-letter country code in capitals' using errcode = '22023';
  end if;
  perform app_auth.car_for_markets(p_model_id);
  select * into k from public.car_markets x where x.model_id = p_model_id and x.market_code = p_market_code for update;
  if not found then
    raise exception 'the car isn''t in this market: somebody may have just removed it' using errcode = 'PT404';
  end if;
  if k.configurator_car_id is distinct from p_expected_configurator_id then
    raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
  end if;
  perform app_auth.check_car_market_configurator(p_model_id, p_market_code, p_configurator_id);
  if k.configurator_car_id is not distinct from p_configurator_id then
    return pg_catalog.to_jsonb(k);
  end if;
  -- added_by: from now on it is this person's choice, so the import leaves it.
  update public.car_markets x set configurator_car_id = p_configurator_id, added_by = v_actor
   where x.id = k.id returning pg_catalog.to_jsonb(x.*) into v_row;
  return v_row;
end $fn$;

comment on function public.admin_set_car_market_configurator(uuid, text, uuid, uuid, text) is
  'Another of the car''s configurators serves it in a market, or none (null). PT409 when somebody else changed it first.';

create or replace function public.admin_remove_car_market(
  p_model_id uuid, p_market_code text, p_expected_configurator_id uuid, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  k      public.car_markets%rowtype;
  v_kept text[];
begin
  perform 1 from app_auth.require_staff('catalogue', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_market_code is null or p_market_code !~ '^[A-Z]{2}$' then
    raise exception 'market must be a two-letter country code in capitals' using errcode = '22023';
  end if;
  perform app_auth.car_for_markets(p_model_id);
  select * into k from public.car_markets x where x.model_id = p_model_id and x.market_code = p_market_code for update;
  if not found then
    raise exception 'the car isn''t in this market: somebody may have just removed it' using errcode = 'PT404';
  end if;
  if k.configurator_car_id is distinct from p_expected_configurator_id then
    raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
  end if;
  select w.kept_by into v_kept from app_auth.car_markets_kept(p_model_id) w where w.market_code = p_market_code;
  if 'own_market' = any (v_kept) then
    raise exception 'this is the configurator''s own market in the current admin: change it there' using errcode = 'PT409';
  end if;
  if 'brochure' = any (v_kept) then
    raise exception 'the car has a published brochure in this market: take it down first' using errcode = 'PT409';
  end if;
  if 'prices' = any (v_kept) then
    raise exception 'the car has prices in this market: remove them first' using errcode = 'PT409';
  end if;
  delete from public.car_markets x where x.id = k.id;
  return pg_catalog.to_jsonb(k);
end $fn$;

comment on function public.admin_remove_car_market(uuid, text, uuid, text) is
  'A car isn''t sold in a market any more. Refused (PT409) for the configurator''s own market, and while the car has prices or a published brochure there.';

-- =================================================================================================
-- 5. A brand's markets: add, remove.
-- =================================================================================================
-- Not live, with no showroom address: nothing a visitor sees changes. The direction comes from the language.
create or replace function public.admin_add_brand_market(
  p_brand_id uuid, p_market_code text, p_currency text, p_locale text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  b     record;
  v_row jsonb;
begin
  perform 1 from app_auth.require_staff('catalogue', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_brand_id is null then
    raise exception 'brand_id is required' using errcode = '22023';
  end if;
  if p_market_code is null or p_market_code !~ '^[A-Z]{2}$' then
    raise exception 'market must be a two-letter country code in capitals' using errcode = '22023';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'currency must be a three-letter code in capitals' using errcode = '22023';
  end if;
  if p_locale is null or p_locale !~ '^[a-z]{2}(-[A-Z]{2})?$' then
    raise exception 'language must be like en or ar-EG' using errcode = '22023';
  end if;
  select x.deleted_at into b from public.brands x where x.id = p_brand_id for no key update;
  if not found then
    raise exception 'no such brand' using errcode = 'PT404';
  end if;
  if b.deleted_at is not null then
    raise exception 'this brand is deleted: restore it first' using errcode = 'PT409';
  end if;
  if exists (select 1 from public.brand_markets k where k.brand_id = p_brand_id and k.market_code = p_market_code) then
    raise exception 'the brand is already in this market: somebody may have just added it' using errcode = 'PT409';
  end if;
  insert into public.brand_markets as x (brand_id, market_code, currency, locale, rtl)
  values (p_brand_id, p_market_code, p_currency, p_locale, pg_catalog.left(p_locale, 2) in ('ar', 'fa', 'he', 'ur'))
  returning pg_catalog.jsonb_build_object('id', x.id, 'brand_id', x.brand_id, 'market_code', x.market_code, 'currency', x.currency,
              'locale', x.locale, 'rtl', x.rtl, 'live', x.live, 'updated_at', x.updated_at) into v_row;
  return v_row;
end $fn$;

comment on function public.admin_add_brand_market(uuid, text, text, text, text) is
  'A brand is sold in one more market, with its currency and language. Not live.';

-- p_expected_updated_at: the row's updated_at as the person saw it.
create or replace function public.admin_remove_brand_market(
  p_brand_id uuid, p_market_code text, p_expected_updated_at timestamptz, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  k      record;
  v_kept text[];
begin
  perform 1 from app_auth.require_staff('catalogue', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_brand_id is null or p_expected_updated_at is null then
    raise exception 'brand_id and expected_updated_at are required' using errcode = '22023';
  end if;
  if p_market_code is null or p_market_code !~ '^[A-Z]{2}$' then
    raise exception 'market must be a two-letter country code in capitals' using errcode = '22023';
  end if;
  -- Locked against a car, a price or a lead that is being added to it.
  select x.id, x.updated_at into k from public.brand_markets x
   where x.brand_id = p_brand_id and x.market_code = p_market_code for update;
  if not found then
    raise exception 'the brand isn''t in this market: somebody may have just removed it' using errcode = 'PT404';
  end if;
  if k.updated_at <> p_expected_updated_at then
    raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
  end if;
  select w.kept_by into v_kept from app_auth.brand_markets_kept(p_brand_id) w where w.market_code = p_market_code;
  if 'cars' = any (v_kept) then
    raise exception 'the brand still has cars in this market: remove them from it first' using errcode = 'PT409';
  end if;
  if pg_catalog.cardinality(v_kept) > 0 then
    raise exception 'this market is still in use (%): it can''t be removed', pg_catalog.array_to_string(v_kept, ', ') using errcode = 'PT409';
  end if;
  delete from public.brand_markets x where x.id = k.id;
  return pg_catalog.jsonb_build_object('id', k.id, 'brand_id', p_brand_id, 'market_code', p_market_code);
end $fn$;

comment on function public.admin_remove_brand_market(uuid, text, timestamptz, text) is
  'A brand isn''t sold in a market any more. Refused (PT409) while a car is sold there, it is live, or anything else belongs to it.';

-- =================================================================================================
-- 6. Owners and EXECUTE, by name.
-- =================================================================================================
alter function app_auth.car_markets_kept(uuid)                                          owner to postgres;
alter function app_auth.brand_markets_kept(uuid)                                        owner to postgres;
alter function app_auth.car_for_markets(uuid)                                           owner to postgres;
alter function app_auth.check_car_market_configurator(uuid, text, uuid)                 owner to postgres;
alter function public.admin_car_markets(uuid)                                           owner to postgres;
alter function public.admin_brand_markets(uuid)                                         owner to postgres;
alter function public.admin_add_car_market(uuid, text, uuid, text)                      owner to postgres;
alter function public.admin_set_car_market_configurator(uuid, text, uuid, uuid, text)   owner to postgres;
alter function public.admin_remove_car_market(uuid, text, uuid, text)                   owner to postgres;
alter function public.admin_add_brand_market(uuid, text, text, text, text)              owner to postgres;
alter function public.admin_remove_brand_market(uuid, text, timestamptz, text)          owner to postgres;

revoke execute on function app_auth.car_markets_kept(uuid)                              from public, anon, authenticated, service_role;
revoke execute on function app_auth.brand_markets_kept(uuid)                            from public, anon, authenticated, service_role;
revoke execute on function app_auth.car_for_markets(uuid)                               from public, anon, authenticated, service_role;
revoke execute on function app_auth.check_car_market_configurator(uuid, text, uuid)     from public, anon, authenticated, service_role;

revoke execute on function public.admin_car_markets(uuid)                                         from public, anon, service_role;
revoke execute on function public.admin_brand_markets(uuid)                                       from public, anon, service_role;
revoke execute on function public.admin_add_car_market(uuid, text, uuid, text)                    from public, anon, service_role;
revoke execute on function public.admin_set_car_market_configurator(uuid, text, uuid, uuid, text) from public, anon, service_role;
revoke execute on function public.admin_remove_car_market(uuid, text, uuid, text)                 from public, anon, service_role;
revoke execute on function public.admin_add_brand_market(uuid, text, text, text, text)            from public, anon, service_role;
revoke execute on function public.admin_remove_brand_market(uuid, text, timestamptz, text)        from public, anon, service_role;
grant  execute on function public.admin_car_markets(uuid)                                         to authenticated;
grant  execute on function public.admin_brand_markets(uuid)                                       to authenticated;
grant  execute on function public.admin_add_car_market(uuid, text, uuid, text)                    to authenticated;
grant  execute on function public.admin_set_car_market_configurator(uuid, text, uuid, uuid, text) to authenticated;
grant  execute on function public.admin_remove_car_market(uuid, text, uuid, text)                 to authenticated;
grant  execute on function public.admin_add_brand_market(uuid, text, text, text, text)            to authenticated;
grant  execute on function public.admin_remove_brand_market(uuid, text, timestamptz, text)        to authenticated;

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
        ('app_auth.car_markets_kept(uuid)',                                   null,            false, 's'),
        ('app_auth.brand_markets_kept(uuid)',                                 null,            false, 's'),
        ('app_auth.car_for_markets(uuid)',                                    null,            false, 'v'),
        ('app_auth.check_car_market_configurator(uuid,text,uuid)',            null,            false, 's'),
        ('public.admin_car_markets(uuid)',                                    'authenticated', true,  's'),
        ('public.admin_brand_markets(uuid)',                                  'authenticated', true,  's'),
        ('public.admin_add_car_market(uuid,text,uuid,text)',                  'authenticated', true,  'v'),
        ('public.admin_set_car_market_configurator(uuid,text,uuid,uuid,text)', 'authenticated', true, 'v'),
        ('public.admin_remove_car_market(uuid,text,uuid,text)',               'authenticated', true,  'v'),
        ('public.admin_add_brand_market(uuid,text,text,text,text)',           'authenticated', true,  'v'),
        ('public.admin_remove_brand_market(uuid,text,timestamptz,text)',      'authenticated', true,  'v')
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
  -- A row deleted with a brand's market must be one brand_markets_kept looks at: every table that refers to it.
  select v_bad || coalesce(pg_catalog.string_agg(distinct k.conrelid::pg_catalog.regclass::text || ' belongs to a brand''s market and isn''t looked at; ', ''), '')
    into v_bad
    from pg_catalog.pg_constraint k
   where k.contype = 'f' and k.confrelid = 'public.brand_markets'::pg_catalog.regclass
     and k.conrelid <> all (array['public.car_markets'::pg_catalog.regclass, 'public.configurator_cars'::pg_catalog.regclass,
           'public.trim_prices'::pg_catalog.regclass, 'public.option_prices'::pg_catalog.regclass, 'public.stock'::pg_catalog.regclass,
           'public.leads'::pg_catalog.regclass, 'public.consent_texts'::pg_catalog.regclass, 'public.brand_themes'::pg_catalog.regclass,
           'public.brand_market_private'::pg_catalog.regclass]);
  -- Every role that reads the catalogue reads brochures: car_markets_kept calls the brochures' read.
  if exists (select 1 from app_auth.role_area_access c where c.area = 'catalogue' and c.access in ('r', 'rw')
              and not exists (select 1 from app_auth.role_area_access b where b.role = c.role and b.area = 'brochures' and b.access in ('r', 'rw'))) then
    v_bad := v_bad || 'a role reads the catalogue and not the brochures; ';
  end if;
  if exists (select 1 from app_auth.browser_table_dml()) then
    v_bad := v_bad || 'a browser role can write a table; ';
  end if;
  if exists (select 1 from app_auth.adopted_exposure()) then
    v_bad := v_bad || 'the adopted schemas are exposed; ';
  end if;
  if v_bad <> '' then
    raise exception 'car markets writes: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 8. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('cmw.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('cmw.lock_timeout'), false);
