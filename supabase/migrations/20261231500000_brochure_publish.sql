-- 20261231500000_brochure_publish.sql
-- A brochure published, put back and taken down from the new admin (the brochures plan, release 1; D14). Area
-- brochures: who reads brochures reads; only the owner and operations change, as for showrooms.
--
--   read   public.admin_brochure                   one brochure: where its page stands, and who did what, when
--   read   public.admin_brochures_offline          the brochures that were taken fully offline
--   write  public.admin_request_brochure_publish   asks for the page to be published, or an older one put back
--   write  public.admin_take_down_brochure         back to the earlier page, or offline; at once, by itself
--   server brochures.take_publish                  the configurator server takes a request, once
--   server brochures.finish_publish                and hands the page back, or says why not
--
-- THE CONFIGURATOR SERVER STAYS THE ONLY ONE THAT MAKES A PAGE. A request has the fingerprint of the page the person
-- saw. That server makes the page again and hands it over only if it is still that page. finish_publish then writes the
-- page, its history line and the outcome in one transaction: a publish is whole, or it isn't there. So there is no
-- "nobody knows" here, unlike an email: whoever gets no answer reads the brochure again. A request lives five minutes.
--
-- TWO WAYS DOWN. The brochure site draws some brochures from its own files. Taken down, such a page is that file again
-- ("back to the earlier page"). Offline is the new column: taken down, and no page at all. Taking down never waits for
-- another server, works for a brochure that was never published here, and cancels a publish that is still under way.
--
-- THE CLIENT AGREES FIRST. A brand's first publish in a market needs who agreed, on which day and where it is kept, as
-- a showroom's does. The function refuses without, and nobody else reads who agreed.
--
-- One new table and one new column with a default; no existing row, column, function, policy or grant is changed
-- (the comment of brochures.published is).
-- Nothing is published by applying it. Safe to run twice (supabase/tests/0090). To take it back while nothing is
-- offline: drop the functions, the trigger, brochures.publish_requests and the column.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('brp.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('brp.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. Offline, beside taken down.
-- =================================================================================================
alter table brochures.published add column if not exists offline boolean not null default false;
comment on column brochures.published.offline is
  'With taken_down_at: there is no page at all, not even the brochure site''s own file. Cleared whenever the page is live again.';

comment on table brochures.published is
  'One row per brochure and market: the page as it was when it was last published. The showcase draws the page from it while taken_down_at is null. Written by the current admin''s Publish and Take down until they move to the new admin, and then only by brochures.finish_publish and public.admin_take_down_brochure.';

-- The current admin publishes without knowing the column, so a page that is live again is never left marked.
create or replace function app_auth.brochure_live_again()
returns trigger
language plpgsql set search_path = '' as $fn$
begin
  if new.taken_down_at is null then
    new.offline := false;
  end if;
  return new;
end $fn$;

do $trigger$
begin
  if not exists (select 1 from pg_catalog.pg_trigger where tgrelid = 'brochures.published'::regclass and tgname = 'published_live_again') then
    create trigger published_live_again before insert or update on brochures.published for each row execute function app_auth.brochure_live_again();
  end if;
end $trigger$;

-- =================================================================================================
-- 2. What was asked, and what came of it.
-- =================================================================================================
create table if not exists brochures.publish_requests (
  id                uuid        not null default pg_catalog.gen_random_uuid(),
  brand_id          text        not null,
  market            text        not null,
  model_id          text        not null,
  action            text        not null,
  fingerprint       text,
  from_version      bigint,
  made_version      bigint,
  agreed_by         text,
  agreed_on         date,
  agreement_kept_at text,
  state             text        not null default 'asked',
  code              text,
  asked_by          uuid        not null,
  asked_at          timestamptz not null default pg_catalog.clock_timestamp(),
  taken_at          timestamptz,
  finished_at       timestamptz,
  constraint publish_requests_pkey primary key (id),
  constraint publish_requests_shape_check check (brand_id ~ '^[a-z0-9][a-z0-9-]{0,79}$' and model_id ~ '^[a-z0-9][a-z0-9-]{0,79}$' and market ~ '^[A-Z]{2}$'),
  constraint publish_requests_action_check check (action in ('publish', 'put_back', 'earlier_page', 'offline')),
  constraint publish_requests_what_check check ((action = 'publish') = (fingerprint is not null) and (action = 'put_back') = (from_version is not null)
                                                and (fingerprint is null or fingerprint ~ '^[0-9a-f]{32}$')),
  constraint publish_requests_state_check check (state in ('asked', 'taken', 'done', 'failed')),
  constraint publish_requests_code_check check (code ~ '^[a-z0-9_]{1,40}$'),
  constraint publish_requests_made_check check ((made_version is not null) = (state = 'done' and action in ('publish', 'put_back'))),
  constraint publish_requests_agreed_check check ((agreed_by is null) = (agreed_on is null) and (agreed_by is null) = (agreement_kept_at is null)
                                                  and pg_catalog.length(agreed_by) between 2 and 120 and pg_catalog.length(agreement_kept_at) between 3 and 500)
);
comment on table brochures.publish_requests is
  'Each time somebody published a brochure, put an older version back or took it down in the new admin. asked and taken: under way, for five minutes at most. Read and written through functions only.';
comment on column brochures.publish_requests.from_version is 'The line of brochures.publish_history that was put back.';
comment on column brochures.publish_requests.made_version is 'The line of brochures.publish_history that this made.';
comment on column brochures.publish_requests.agreed_by is 'Who agreed at the client, by name. Never in the history.';
-- One publish at a time for each brochure.
create unique index if not exists publish_requests_one_open on brochures.publish_requests (brand_id, market, model_id) where (state in ('asked', 'taken'));
create index if not exists publish_requests_page_idx on brochures.publish_requests (brand_id, market, model_id, asked_at desc);
alter table brochures.publish_requests enable row level security;
revoke all on brochures.publish_requests from public, anon, authenticated, service_role;

-- =================================================================================================
-- 3. Small parts of the functions below.
-- =================================================================================================
create or replace function app_auth.require_brochure_publisher()
returns uuid
language plpgsql volatile set search_path = '' as $fn$
declare s record;
begin
  select * into s from app_auth.require_staff('brochures', 'w');
  if s.role is null or s.role not in ('superadmin', 'ops') then
    raise exception 'not allowed: only the owner and operations publish a brochure or take one down' using errcode = '42501';
  end if;
  return s.user_id;
end $fn$;

-- The ids, and one change to a brochure at a time until the transaction ends.
create or replace function app_auth.brochure_locked(p_brand_id text, p_market text, p_model_id text)
returns void
language plpgsql volatile set search_path = '' as $fn$
begin
  if p_brand_id is null or p_market is null or p_model_id is null or p_brand_id !~ '^[a-z0-9][a-z0-9-]{0,79}$' or p_model_id !~ '^[a-z0-9][a-z0-9-]{0,79}$' or p_market !~ '^[A-Z]{2}$' then
    raise exception 'brand, market and model are required' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('brochure:' || p_brand_id || ':' || p_market || ':' || p_model_id, 0));
end $fn$;

-- A request nobody finished in time never will be: both servers' functions refuse it.
create or replace function app_auth.brochure_requests_expired(p_brand_id text, p_market text, p_model_id text)
returns void
language sql volatile set search_path = '' as $fn$
  update brochures.publish_requests r set state = 'failed', code = 'too_late', finished_at = pg_catalog.clock_timestamp()
   where r.brand_id = p_brand_id and r.market = p_market and r.model_id = p_model_id and r.state in ('asked', 'taken')
     and r.asked_at <= pg_catalog.now() - interval '5 minutes'
$fn$;

create or replace function app_auth.brochure_agreed(p_brand_id text, p_market text)
returns boolean
language sql stable set search_path = '' as $fn$
  select exists (select 1 from brochures.publish_requests r where r.brand_id = p_brand_id and r.market = p_market and r.state = 'done' and r.agreed_by is not null)
$fn$;

-- The change log: who, what and which brochure. Never who agreed.
create or replace function app_auth.brochure_history(p_request brochures.publish_requests)
returns void
language sql volatile set search_path = '' as $fn$
  insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, before, after, trace_id, area)
  values (p_request.asked_by::text,
          case p_request.action when 'publish' then 'brochure.published' when 'put_back' then 'brochure.put_back' when 'offline' then 'brochure.offline' else 'brochure.earlier_page' end,
          p_request.brand_id || ' ' || p_request.model_id || ' ' || p_request.market, p_request.asked_by, 'brochures.published',
          p_request.brand_id || ':' || p_request.market || ':' || p_request.model_id, null,
          pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('market', p_request.market, 'version', p_request.made_version, 'from_version', p_request.from_version)),
          nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'brochures')
$fn$;

-- =================================================================================================
-- 4. The reads.
-- =================================================================================================
-- {page, can_publish, needs_agreement, agreement, under_way, history}. page.state: none (never published here), published,
-- earlier_page, offline. history: newest first; `version` is what can be put back, and `current` the one that shows.
create or replace function public.admin_brochure(p_brand_id text, p_market text, p_model_id text)
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_role    public.platform_role;
  v_page    brochures.published%rowtype;
  v_current bigint;
begin
  select s.role into v_role from app_auth.require_staff('brochures', 'r') s;
  if p_brand_id is null or p_market is null or p_model_id is null then
    raise exception 'brand, market and model are required' using errcode = '22023';
  end if;
  select * into v_page from brochures.published p where p.brand_id = p_brand_id and p.market = p_market and p.model_id = p_model_id;
  if v_page.taken_down_at is null then
    select h.id into v_current from brochures.publish_history h
     where h.brand_id = p_brand_id and h.model_id = p_model_id and h.snapshot ->> 'market' = p_market order by h.at desc, h.id desc limit 1;
  end if;
  return pg_catalog.jsonb_build_object(
    'page', pg_catalog.jsonb_build_object(
      'state', case when v_page.brand_id is null then 'none' when v_page.taken_down_at is null then 'published' when v_page.offline then 'offline' else 'earlier_page' end,
      'published_at', case when v_page.design <> 'none' then v_page.at end, 'taken_down_at', v_page.taken_down_at,
      'design', nullif(v_page.design, 'none'), 'page_brand', v_page.payload #>> '{brand,id}', 'updated_at', v_page.updated_at),
    'can_publish', v_role in ('superadmin', 'ops'),
    'needs_agreement', not app_auth.brochure_agreed(p_brand_id, p_market),
    'agreement', (select pg_catalog.jsonb_build_object('agreed_by', r.agreed_by, 'agreed_on', r.agreed_on, 'kept_at', r.agreement_kept_at)
                    from brochures.publish_requests r
                   where v_role in ('superadmin', 'ops') and r.brand_id = p_brand_id and r.market = p_market and r.state = 'done' and r.agreed_by is not null
                   order by r.finished_at desc, r.id limit 1),
    'under_way', (select pg_catalog.jsonb_build_object('id', r.id, 'action', r.action, 'asked_at', r.asked_at, 'by', app_auth.readable_person_name(r.asked_by))
                    from brochures.publish_requests r
                   where r.brand_id = p_brand_id and r.market = p_market and r.model_id = p_model_id and r.state in ('asked', 'taken')
                     and r.asked_at > pg_catalog.now() - interval '5 minutes' limit 1),
    'history', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('action', x.action, 'at', x.at, 'by', x.who, 'version', x.version, 'from_at', x.from_at,
                                  'current', x.version is not null and x.version is not distinct from v_current) order by x.at desc, x.version desc nulls last), '[]'::jsonb)
                  from (select r.action, r.finished_at as at, app_auth.readable_person_name(r.asked_by) as who, r.made_version as version,
                               (select h.at from brochures.publish_history h where h.id = r.from_version) as from_at
                          from brochures.publish_requests r
                         where r.brand_id = p_brand_id and r.market = p_market and r.model_id = p_model_id and r.state = 'done'
                        union all
                        -- Published in the current admin.
                        select 'publish', h.at, nullif(h.by, ''), h.id, null
                          from brochures.publish_history h
                         where h.brand_id = p_brand_id and h.model_id = p_model_id and h.snapshot ->> 'market' = p_market
                           and not exists (select 1 from brochures.publish_requests r where r.made_version = h.id)
                         order by 2 desc limit 50) x));
end $fn$;

comment on function public.admin_brochure(text, text, text) is
  'One brochure''s page: where it stands, who published it or took it down and when, and the versions that can be put back. Never its words. For staff who read the brochures area at aal2; who agreed at the client only for the owner and operations.';

create or replace function public.admin_brochures_offline()
returns table (brand_key text, market_code text, page_brand text, page_model text)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('brochures', 'r');
  return query
    select p.brand_id, p.market, p.payload #>> '{brand,id}', p.model_id from brochures.published p
     where p.offline and p.taken_down_at is not null order by 1, 4, 2;
end $fn$;

comment on function public.admin_brochures_offline() is
  'The brochures that were taken fully offline: their address shows no page. For staff who read the brochures area at aal2.';

-- =================================================================================================
-- 5. The writes.
-- =================================================================================================
-- p_fingerprint for publish, p_version for put_back. p_expected_updated_at: the page's, as it was shown; null for none.
create or replace function public.admin_request_brochure_publish(
  p_brand_id text, p_market text, p_model_id text, p_action text, p_fingerprint text, p_version bigint,
  p_agreed_by text, p_agreed_on date, p_agreement_kept_at text, p_expected_updated_at timestamptz, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_actor  uuid;
  v_by     text := nullif(pg_catalog.btrim(p_agreed_by), '');
  v_kept   text := nullif(pg_catalog.btrim(p_agreement_kept_at), '');
  v_seen   timestamptz;
  v_id     uuid;
begin
  v_actor := app_auth.require_brochure_publisher();
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_action is null or p_action not in ('publish', 'put_back') then
    raise exception 'action must be publish or put_back' using errcode = '22023';
  end if;
  if (p_action = 'publish') <> (p_fingerprint is not null) or p_fingerprint !~ '^[0-9a-f]{32}$' then
    raise exception 'look at the page first: its fingerprint is required' using errcode = '22023';
  end if;
  if (p_action = 'put_back') <> (p_version is not null) then
    raise exception 'say which version to put back' using errcode = '22023';
  end if;
  perform app_auth.brochure_locked(p_brand_id, p_market, p_model_id);
  select p.updated_at into v_seen from brochures.published p where p.brand_id = p_brand_id and p.market = p_market and p.model_id = p_model_id;
  if v_seen is distinct from p_expected_updated_at then
    raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
  end if;
  perform app_auth.brochure_requests_expired(p_brand_id, p_market, p_model_id);
  if exists (select 1 from brochures.publish_requests r where r.brand_id = p_brand_id and r.market = p_market and r.model_id = p_model_id and r.state in ('asked', 'taken')) then
    raise exception 'this brochure is being published right now: look again in a minute' using errcode = 'PT409';
  end if;
  if p_version is not null and not exists (select 1 from brochures.publish_history h
       where h.id = p_version and h.brand_id = p_brand_id and h.model_id = p_model_id and h.snapshot ->> 'market' = p_market) then
    raise exception 'there is no such version' using errcode = 'PT404';
  end if;
  if not app_auth.brochure_agreed(p_brand_id, p_market) or v_by is not null or p_agreed_on is not null or v_kept is not null then
    if v_by is null or pg_catalog.length(v_by) not between 2 and 120 then
      raise exception 'say who agreed at the client: a brand''s first brochure isn''t published without their written agreement' using errcode = '22023';
    end if;
    if p_agreed_on is null or p_agreed_on < date '2020-01-01' or p_agreed_on > (pg_catalog.now() at time zone 'UTC')::date + 1 then
      raise exception 'say on which day the client agreed: not a day to come' using errcode = '22023';
    end if;
    if v_kept is null or pg_catalog.length(v_kept) not between 3 and 500 then
      raise exception 'say where the client''s agreement is kept' using errcode = '22023';
    end if;
  end if;
  insert into brochures.publish_requests as r (brand_id, market, model_id, action, fingerprint, from_version, agreed_by, agreed_on, agreement_kept_at, asked_by)
  values (p_brand_id, p_market, p_model_id, p_action, p_fingerprint, p_version, v_by, p_agreed_on, v_kept, v_actor) returning r.id into v_id;
  return pg_catalog.jsonb_build_object('request_id', v_id);
end $fn$;

comment on function public.admin_request_brochure_publish(text, text, text, text, text, bigint, text, date, text, timestamptz, text) is
  'Asks for a brochure''s page to be published as it was seen, or an older version put back, for the owner and operations at aal2. The configurator server does it; nothing is published by this alone.';

-- p_offline: no page at all, or back to the brochure site's earlier page. p_page_brand: the brand in the page's address,
-- needed only for a brochure that was never published here.
create or replace function public.admin_take_down_brochure(
  p_brand_id text, p_market text, p_model_id text, p_offline boolean, p_page_brand text, p_expected_updated_at timestamptz, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_actor uuid;
  v_name  text;
  v_page  brochures.published%rowtype;
  v_line  brochures.publish_requests%rowtype;
begin
  v_actor := app_auth.require_brochure_publisher();
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_offline is null then
    raise exception 'offline must be true or false' using errcode = '22023';
  end if;
  perform app_auth.brochure_locked(p_brand_id, p_market, p_model_id);
  select * into v_page from brochures.published p where p.brand_id = p_brand_id and p.market = p_market and p.model_id = p_model_id for update;
  if v_page.updated_at is distinct from p_expected_updated_at then
    raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
  end if;
  if v_page.brand_id is null and not p_offline then
    raise exception 'nothing was published here: the earlier page is the one that shows' using errcode = 'PT409';
  end if;
  if v_page.brand_id is null and (p_page_brand is null or p_page_brand !~ '^[a-z0-9][a-z0-9-]{0,79}$') then
    raise exception 'page_brand is required for a brochure that was never published here' using errcode = '22023';
  end if;
  -- A publish still under way would bring it back a moment later.
  update brochures.publish_requests r set state = 'failed', code = 'superseded', finished_at = pg_catalog.clock_timestamp()
   where r.brand_id = p_brand_id and r.market = p_market and r.model_id = p_model_id and r.state in ('asked', 'taken');
  if v_page.taken_down_at is not null and v_page.offline = p_offline then
    return pg_catalog.jsonb_build_object('state', case when p_offline then 'offline' else 'earlier_page' end, 'updated_at', v_page.updated_at);
  end if;
  select p.display_name into v_name from public.profiles p where p.id = v_actor;
  if v_page.brand_id is null then
    insert into brochures.published as p (brand_id, market, model_id, design, payload, at, taken_down_at, taken_down_by, offline)
    values (p_brand_id, p_market, p_model_id, 'none', pg_catalog.jsonb_build_object('design', 'none', 'brand', pg_catalog.jsonb_build_object('id', p_page_brand)),
            pg_catalog.now(), pg_catalog.now(), v_name, true) returning p.* into v_page;
  elsif v_page.design = 'none' then
    -- It held nothing but "offline". Without it the brochure is again what it was: the earlier page, or a draft.
    delete from brochures.published p where p.brand_id = p_brand_id and p.market = p_market and p.model_id = p_model_id;
    v_page.updated_at := null;
  else
    update brochures.published p set taken_down_at = greatest(pg_catalog.clock_timestamp(), p.at), taken_down_by = v_name, offline = p_offline
     where p.brand_id = p_brand_id and p.market = p_market and p.model_id = p_model_id returning p.* into v_page;
  end if;
  insert into brochures.publish_requests as r (brand_id, market, model_id, action, state, asked_by, finished_at)
  values (p_brand_id, p_market, p_model_id, case when p_offline then 'offline' else 'earlier_page' end, 'done', v_actor, pg_catalog.clock_timestamp()) returning r.* into v_line;
  perform app_auth.brochure_history(v_line);
  return pg_catalog.jsonb_build_object('state', v_line.action, 'updated_at', v_page.updated_at);
end $fn$;

comment on function public.admin_take_down_brochure(text, text, text, boolean, text, timestamptz, text) is
  'Takes a brochure down at once, for the owner and operations at aal2: back to the brochure site''s earlier page, or fully offline. It cancels a publish that is under way.';

-- =================================================================================================
-- 6. The configurator server's two.
-- =================================================================================================
-- Once, and within five minutes. snapshot: the kept page, for a version that is put back.
create or replace function brochures.take_publish(p_request_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_line brochures.publish_requests%rowtype;
begin
  update brochures.publish_requests r set state = 'taken', taken_at = pg_catalog.clock_timestamp()
   where r.id = p_request_id and r.state = 'asked' and r.asked_at > pg_catalog.now() - interval '5 minutes' returning r.* into v_line;
  if not found then
    return null;
  end if;
  return pg_catalog.jsonb_build_object('action', v_line.action, 'brand_id', v_line.brand_id, 'market', v_line.market, 'model_id', v_line.model_id,
    'fingerprint', v_line.fingerprint, 'by', (select nullif(pg_catalog.btrim(p.display_name), '') from public.profiles p where p.id = v_line.asked_by),
    'snapshot', (select h.snapshot from brochures.publish_history h where h.id = v_line.from_version));
end $fn$;

comment on function brochures.take_publish(uuid) is
  'The configurator server takes a request to publish a brochure, once. Null when it was taken, is older than five minutes, was cancelled or isn''t there. The server only.';

-- With a page: it is published, with its history line, and the request is done. Without: failed, with why.
create or replace function brochures.finish_publish(p_request_id uuid, p_design text, p_payload jsonb, p_code text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_line    brochures.publish_requests%rowtype;
  v_at      timestamptz;
  v_by      text;
  v_version bigint;
begin
  select * into v_line from brochures.publish_requests r where r.id = p_request_id;
  if not found then
    raise exception 'no such request' using errcode = 'PT404';
  end if;
  perform app_auth.brochure_locked(v_line.brand_id, v_line.market, v_line.model_id);
  perform app_auth.brochure_requests_expired(v_line.brand_id, v_line.market, v_line.model_id);
  select * into v_line from brochures.publish_requests r where r.id = p_request_id for update;
  if v_line.state = 'taken' then
    if p_payload is null then
      update brochures.publish_requests r
         set state = 'failed', finished_at = pg_catalog.clock_timestamp(), code = case when p_code ~ '^[a-z0-9_]{1,40}$' then p_code else 'not_said' end
       where r.id = p_request_id returning r.* into v_line;
    else
      if p_payload #>> '{model,model,id}' is distinct from v_line.model_id or p_payload #>> '{brand,market}' is distinct from v_line.market then
        raise exception 'that page is another brochure''s' using errcode = '22023';
      end if;
      v_at := pg_catalog.clock_timestamp();
      select nullif(pg_catalog.btrim(p.display_name), '') into v_by from public.profiles p where p.id = v_line.asked_by;
      insert into brochures.published as p (brand_id, market, model_id, design, payload, at, by)
      values (v_line.brand_id, v_line.market, v_line.model_id, p_design, p_payload, v_at, v_by)
      on conflict (brand_id, market, model_id) do update
         set design = excluded.design, payload = excluded.payload, at = excluded.at, by = excluded.by, taken_down_at = null, taken_down_by = null, offline = false;
      insert into brochures.publish_history as h (brand_id, model_id, at, by, snapshot)
      values (v_line.brand_id, v_line.model_id, v_at, v_by, pg_catalog.jsonb_build_object('market', v_line.market, 'design', p_design, 'payload', p_payload)) returning h.id into v_version;
      update brochures.publish_requests r set state = 'done', finished_at = v_at, made_version = v_version where r.id = p_request_id returning r.* into v_line;
      perform app_auth.brochure_history(v_line);
    end if;
  end if;
  return pg_catalog.jsonb_build_object('state', v_line.state, 'code', v_line.code, 'at', v_line.finished_at);
end $fn$;

comment on function brochures.finish_publish(uuid, text, jsonb, text) is
  'The configurator server hands over the page of a request it took: published, kept in the history and settled in one step. Without a page the request failed, and nothing else changes. The server only.';

-- =================================================================================================
-- 7. Owner and EXECUTE, by name.
-- =================================================================================================
alter table brochures.publish_requests owner to postgres;
alter function app_auth.brochure_live_again() owner to postgres;
alter function app_auth.require_brochure_publisher() owner to postgres;
alter function app_auth.brochure_locked(text, text, text) owner to postgres;
alter function app_auth.brochure_requests_expired(text, text, text) owner to postgres;
alter function app_auth.brochure_agreed(text, text) owner to postgres;
alter function app_auth.brochure_history(brochures.publish_requests) owner to postgres;
alter function public.admin_brochure(text, text, text) owner to postgres;
alter function public.admin_brochures_offline() owner to postgres;
alter function public.admin_request_brochure_publish(text, text, text, text, text, bigint, text, date, text, timestamptz, text) owner to postgres;
alter function public.admin_take_down_brochure(text, text, text, boolean, text, timestamptz, text) owner to postgres;
alter function brochures.take_publish(uuid) owner to postgres;
alter function brochures.finish_publish(uuid, text, jsonb, text) owner to postgres;

revoke execute on function app_auth.brochure_live_again() from public, anon, authenticated, service_role;
revoke execute on function app_auth.require_brochure_publisher() from public, anon, authenticated, service_role;
revoke execute on function app_auth.brochure_locked(text, text, text) from public, anon, authenticated, service_role;
revoke execute on function app_auth.brochure_requests_expired(text, text, text) from public, anon, authenticated, service_role;
revoke execute on function app_auth.brochure_agreed(text, text) from public, anon, authenticated, service_role;
revoke execute on function app_auth.brochure_history(brochures.publish_requests) from public, anon, authenticated, service_role;
revoke execute on function public.admin_brochure(text, text, text) from public, anon, service_role;
grant  execute on function public.admin_brochure(text, text, text) to authenticated;
revoke execute on function public.admin_brochures_offline() from public, anon, service_role;
grant  execute on function public.admin_brochures_offline() to authenticated;
revoke execute on function public.admin_request_brochure_publish(text, text, text, text, text, bigint, text, date, text, timestamptz, text) from public, anon, service_role;
grant  execute on function public.admin_request_brochure_publish(text, text, text, text, text, bigint, text, date, text, timestamptz, text) to authenticated;
revoke execute on function public.admin_take_down_brochure(text, text, text, boolean, text, timestamptz, text) from public, anon, service_role;
grant  execute on function public.admin_take_down_brochure(text, text, text, boolean, text, timestamptz, text) to authenticated;
revoke execute on function brochures.take_publish(uuid) from public, anon, authenticated;
grant  execute on function brochures.take_publish(uuid) to service_role;
revoke execute on function brochures.finish_publish(uuid, text, jsonb, text) from public, anon, authenticated;
grant  execute on function brochures.finish_publish(uuid, text, jsonb, text) to service_role;

-- =================================================================================================
-- 8. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad text := '';
  f     record;
begin
  -- 8a. The owner and operations may still change brochures, or nobody could publish one.
  select v_bad || coalesce(string_agg(w.role || ' may not change brochures; ', ''), '') into v_bad
    from (values ('superadmin'), ('ops')) w(role)
   where not exists (select 1 from app_auth.role_area_access r where r.area = 'brochures' and r.access = 'rw' and r.role::text = w.role);
  -- 8b. Whose the functions are, their search_path, and who may run them.
  for f in
    select p.oid, p.oid::pg_catalog.regprocedure::text as sig, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config, w.who
      from (values
        ('app_auth.brochure_live_again()', 'nobody'),
        ('app_auth.require_brochure_publisher()', 'nobody'),
        ('app_auth.brochure_locked(text, text, text)', 'nobody'),
        ('app_auth.brochure_requests_expired(text, text, text)', 'nobody'),
        ('app_auth.brochure_agreed(text, text)', 'nobody'),
        ('app_auth.brochure_history(brochures.publish_requests)', 'nobody'),
        ('public.admin_brochure(text, text, text)', 'authenticated'),
        ('public.admin_brochures_offline()', 'authenticated'),
        ('public.admin_request_brochure_publish(text, text, text, text, text, bigint, text, date, text, timestamptz, text)', 'authenticated'),
        ('public.admin_take_down_brochure(text, text, text, boolean, text, timestamptz, text)', 'authenticated'),
        ('brochures.take_publish(uuid)', 'service_role'),
        ('brochures.finish_publish(uuid, text, jsonb, text)', 'service_role')) w(sig, who)
      join pg_catalog.pg_proc p on p.oid = pg_catalog.to_regprocedure(w.sig)
  loop
    if f.owner <> 'postgres' or f.config <> 'search_path=""'
       or pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') <> (f.who = 'authenticated')
       or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE') <> (f.who = 'service_role') then
      v_bad := v_bad || f.sig || ' has another owner, search_path or EXECUTE; ';
    end if;
  end loop;
  -- 8c. Nobody reaches the requests but through the functions, and the current admin and the brochure site still reach the pages.
  if exists (select 1 from pg_catalog.unnest(array['anon', 'authenticated', 'service_role']) r
              where pg_catalog.has_table_privilege(r, 'brochures.publish_requests', 'SELECT, INSERT, UPDATE, DELETE')) then
    v_bad := v_bad || 'a role reaches the requests directly; ';
  end if;
  if not (pg_catalog.has_table_privilege('service_role', 'brochures.published', 'SELECT') and pg_catalog.has_table_privilege('service_role', 'brochures.published', 'INSERT')
          and pg_catalog.has_table_privilege('service_role', 'brochures.published', 'UPDATE')) then
    v_bad := v_bad || 'the servers can''t use the published pages; ';
  end if;
  -- 8d. DB-1's assert still holds.
  select v_bad || coalesce(string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; '), '')
    into v_bad from app_auth.adopted_exposure();
  if v_bad <> '' then
    raise exception 'brochure publishing: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 9. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('brp.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('brp.lock_timeout'), false);
