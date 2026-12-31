-- 20261231480000_client_reports.sql
-- The monthly report a client gets (A17a; order.md): its figures, the note our team writes, sending it once, and the
-- private link the client opens it with. Area clients: who reads clients reads; only the owner and operations change (the
-- owner's decision: operations checks a report, adds the note and presses Send).
--
--   read   public.admin_client_reports        a month's reports: whose, and where each stands
--   read   public.admin_client_report         one client's report for one month: its figures, note and last sending
--   write  public.admin_save_client_report    the note and the language, until it is sent
--   write  public.admin_send_client_report    keeps the figures as they are and claims one email
--   write  public.admin_settle_report_send    a person says whether an email that nobody could confirm arrived
--   server accounts.take_report_send          the configurator server takes a claimed email, once, with the link's key
--   server accounts.finish_report_send        and says how it went
--   client public.client_report_by_link       the report, for whoever has the key of a link that still works
--
-- WHO GETS ONE: a client whose plan has dashboard.email_report (Growth and Enterprise, or an exception).
--
-- THE FIGURES come from the raw events, not from the daily ones: days are Cairo's, our own visits are left out, and a
-- car that opens on its interior by itself isn't "used" (the two-second rule of 20261231460000_used_visits.sql). They
-- are worked out each time until the report is sent. Then they are kept, and the client always sees what was sent.
--
-- WHAT A CLIENT NEVER GETS is left out here, not on a page: what we pay or earn, another client, a visitor's name,
-- phone or email, one of our own people. A city, country or website with fewer than 5 visits is "other", and so is a
-- colour or a trim: anybody can tell the configurator a name, so one that hardly anybody picked is never repeated. Under 50 used
-- visits there are no colours, trims, places, websites, devices or days: numbers that small say nothing.
--
-- THE LINK. Its key is 244 random bits, made when the server takes the email and given to nobody else. Only its SHA-256
-- is kept, so this table opens no report. It works for 30 days, and reads one report.
--
-- AN EMAIL IS NEVER SENT TWICE BY ITSELF: the claim and its outcomes are the invoices' (20261231400000_invoices_edit.sql).
-- Failed makes the report a draft again; unknown waits for a person. Nothing here sends anything, or runs on a clock.
--
-- Two new tables; no existing table, column, trigger, function, policy or grant is changed. Safe to run twice
-- (supabase/tests/0088). To take it back: drop the functions, then accounts.report_sends and accounts.client_reports.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('crp.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('crp.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The tables, only where they don't exist.
-- =================================================================================================
do $tables$
begin
  if pg_catalog.to_regclass('accounts.client_reports') is not null then
    raise notice 'accounts.client_reports exists: left exactly as it is';
    return;
  end if;

  create table accounts.client_reports (
    org_id     uuid not null,
    month      date not null,
    lang       text not null default 'en',
    note       text,
    state      text not null default 'draft',
    figures    jsonb,
    sent_at    timestamptz,
    sent_by    uuid,
    updated_at timestamptz not null default pg_catalog.clock_timestamp(),
    constraint client_reports_pkey primary key (org_id, month),
    constraint client_reports_org_id_fkey foreign key (org_id) references accounts.organisations (id) on delete restrict,
    constraint client_reports_month_check check (extract(day from month) = 1 and month >= date '2026-11-01'),
    constraint client_reports_lang_check check (lang in ('en', 'ar')),
    constraint client_reports_note_check check (pg_catalog.length(note) between 1 and 600),
    constraint client_reports_state_check check (state in ('draft', 'sent')),
    -- Sent and kept are one step.
    constraint client_reports_kept_check check ((state = 'sent') = (figures is not null) and (state = 'sent') = (sent_at is not null))
  );
  comment on table accounts.client_reports is
    'A client''s monthly report: our note, and once it is sent the figures as they were. No row: nobody has written or sent anything.';

  create table accounts.report_sends (
    id          uuid not null default pg_catalog.gen_random_uuid(),
    org_id      uuid not null,
    month       date not null,
    sent_to     text not null,
    subject     text not null,
    lines       jsonb not null,
    state       text not null default 'asked',
    asked_by    uuid not null,
    asked_at    timestamptz not null default pg_catalog.clock_timestamp(),
    taken_at    timestamptz,
    finished_at timestamptz,
    code        text,
    key_hash    text,
    key_ends_at timestamptz,
    constraint report_sends_pkey primary key (id),
    constraint report_sends_report_fkey foreign key (org_id, month) references accounts.client_reports (org_id, month) on delete restrict,
    constraint report_sends_state_check check (state in ('asked', 'taken', 'sent', 'failed', 'unknown')),
    constraint report_sends_code_check check (code ~ '^[a-z0-9_]{1,40}$'),
    constraint report_sends_key_check check ((key_hash is null) = (key_ends_at is null) and key_hash ~ '^[0-9a-f]{64}$')
  );
  comment on table accounts.report_sends is
    'Each time somebody sent a report. asked: claimed. taken: the configurator server has it. unknown: nobody can say, until a person does. key_hash: SHA-256 of the link''s key, which is kept nowhere.';
  -- One sending at a time that isn't settled.
  create unique index report_sends_one_open on accounts.report_sends (org_id, month) where (state in ('asked', 'taken', 'unknown'));
  create unique index report_sends_key_idx on accounts.report_sends (key_hash);
  create index report_sends_report_idx on accounts.report_sends (org_id, month, asked_at desc);

  create trigger client_reports_refuse_delete before delete on accounts.client_reports for each row execute function accounts.refuse_delete();
  create trigger report_sends_refuse_delete before delete on accounts.report_sends for each row execute function accounts.refuse_delete();
  alter table accounts.client_reports enable row level security;
  alter table accounts.report_sends enable row level security;
  revoke all on accounts.client_reports from public, anon, authenticated, service_role;
  revoke all on accounts.report_sends from public, anon, authenticated, service_role;
end
$tables$;

-- =================================================================================================
-- 2. The figures.
-- =================================================================================================
-- Our own places: our sites and previews, pages still being made, a computer of ours, a link in our chat.
create or replace function app_auth.our_own_site(p_host text)
returns boolean
language sql immutable set search_path = '' as $fn$
  select coalesce(pg_catalog.lower(p_host) ~ '(^|[.-])nmesis|(^|[.])(framercanvas[.]com|framer[.]invalid|chatgpt[.]site)$|^(localhost|127[.]|10[.]|192[.]168[.]|172[.](1[6-9]|2[0-9]|3[01])[.])|^com[.]slack$', false)
$fn$;

-- {name: visits}: the names with fewer than p_least visits, and those past the first p_most, together as "other".
create or replace function app_auth.report_places(p_names jsonb, p_least integer, p_most integer)
returns jsonb
language sql immutable set search_path = '' as $fn$
  with r as (
    select e.key, e.value::text::bigint as n,
           pg_catalog.row_number() over (order by (e.key = 'unknown'), e.value::text::bigint desc, e.key) as place
      from pg_catalog.jsonb_each(coalesce(p_names, '{}'::jsonb)) e
  ), named as (
    select case when r.key = 'unknown' or (r.n >= p_least and r.place <= p_most) then r.key else 'other' end as key, sum(r.n) as n from r group by 1
  )
  select coalesce(pg_catalog.jsonb_object_agg(n.key, n.n), '{}'::jsonb) from named n
$fn$;

-- Visits to a client's cars in a month and the month before; null for a client with no car of its own. A brand given to
-- the client after the month was over isn't in it: that month was somebody else's.
-- No nested loops: the visits are counted inside this one statement, so the planner can't know how many there are, and
-- for a brand it has no statistics of yet it guesses a handful and takes minutes.
create or replace function app_auth.report_cars(p_org_id uuid, p_month date)
returns jsonb
language plpgsql stable set search_path = '' set enable_nestloop = off as $fn$
declare
  c_enough constant integer := 50;
  c_few    constant integer := 5;
  v_brands text[];
  v_was    date := (p_month - interval '1 month')::date;
  v_next   date := (p_month + interval '1 month')::date;
  v_first  timestamptz;
  v_out    jsonb;
begin
  select pg_catalog.array_agg(b.brand_id) into v_brands from accounts.organisation_brands b
   where b.org_id = p_org_id and b.added_at < (v_next::timestamp at time zone 'Africa/Cairo');
  if v_brands is null or not exists (select 1 from accounts.cars c where c.brand_id = any (v_brands) and c.live)
     and not exists (select 1 from analytics.events e where e.brand_id = any (v_brands)
                      and e.at >= (p_month::timestamp at time zone 'Africa/Cairo') and e.at < (v_next::timestamp at time zone 'Africa/Cairo')) then
    return null;
  end if;
  -- The month before is compared only when all of it was recorded.
  select min(e.at) into v_first from analytics.events e;

  with e as materialized (
    select e.brand_id, e.model_id, e.session, e.kind, e.props, e.country, e.city, e.device, pg_catalog.regexp_replace(pg_catalog.lower(e.referrer_host), '^www[.]', '') as site,
           (e.at at time zone 'Africa/Cairo')::date as day,
           -- What a visitor did, and not the page by itself as it opened.
           e.kind in ('rotated', 'colour_changed', 'trim_changed', 'interior_opened', 'interaction_played', 'daynight_toggled', 'build_price_clicked', 'test_drive_clicked')
             and not (e.kind in ('rotated', 'interior_opened') and e.view is not null
                      and exists (select 1 from analytics.events o
                                   where o.kind = 'opened' and o.brand_id = e.brand_id and o.model_id = e.model_id and o.session = e.session
                                     and o.at between e.at - interval '2 seconds' and e.at + interval '2 seconds')) as acted
      from analytics.events e
     -- An opening alone is most of the rows and none of the figures: every event of a visit has its place, device and website.
     where e.brand_id = any (v_brands) and e.session is not null and e.kind <> 'opened'
       and e.at >= (v_was::timestamp at time zone 'Africa/Cairo') and e.at < (v_next::timestamp at time zone 'Africa/Cairo')
  ), ours as materialized (
    select x.site from (select distinct e.site from e) x where app_auth.our_own_site(x.site)
  ), v as materialized (
    -- A visit: one car, one day, one session. A session that looks at two cars is a visit to each.
    select e.day >= p_month as now, e.day, e.brand_id, e.model_id, e.session,
           pg_catalog.bool_or(e.acted) as used, pg_catalog.bool_or(e.kind = 'seen') as seen,
           sum((e.props ->> 'seconds')::numeric) filter (where e.kind = 'time_spent') as seconds,
           max(e.country) as country, max(e.city) as city, max(e.device) as device, max(e.site) as site
      from e left join ours o on o.site = e.site
     group by 1, 2, 3, 4, 5
    having count(o.site) = 0
  ), picked as (
    select e.kind, e.brand_id, e.model_id, coalesce(e.props ->> 'colour', e.props ->> 'trim') as name, count(*) as n, count(distinct e.session) as visits
      from e join v using (day, brand_id, model_id, session)
     where v.now and (e.kind = 'colour_changed' and e.props ->> 'colour' is not null or e.kind = 'trim_changed' and e.props ->> 'trim' is not null)
     group by 1, 2, 3, 4
  ), totals as (
    select count(*) filter (where v.now and v.used) as used, count(*) filter (where not v.now and v.used) as used_before,
           count(*) filter (where v.now and v.seen) as seen,
           pg_catalog.round(avg(v.seconds) filter (where v.now and v.used)) as seconds,
           pg_catalog.round(avg(v.seconds) filter (where not v.now and v.used)) as seconds_before
      from v
  ), per_car as (
    select v.brand_id, v.model_id, count(*) filter (where v.now and v.used) as used, count(*) filter (where not v.now and v.used) as used_before,
           pg_catalog.round(avg(v.seconds) filter (where v.now and v.used)) as seconds
      from v group by 1, 2
  ), cars as (
    select b.brand_id, c.model_id, b.market, nullif(pg_catalog.btrim(max(x.brand_name || ' ' || x.model_name)), '') as name, nullif(pg_catalog.btrim(max(x.model_name_ar)), '') as name_ar,
           coalesce(max(p.used), 0) as used, coalesce(max(p.used_before), 0) as used_before, max(p.seconds) as seconds,
           (select count(*) from ops.leads l where l.kind = 'test_drive' and l.brand_id = b.brand_id and l.model_id = c.model_id
               and l.at >= (p_month::timestamp at time zone 'Africa/Cairo') and l.at < (v_next::timestamp at time zone 'Africa/Cairo')) as test_drives,
           (select k.name from picked k where k.kind = 'colour_changed' and k.visits >= c_few and k.brand_id = b.brand_id and k.model_id = c.model_id order by k.n desc, k.name limit 1) as colour
      from accounts.organisation_brands b
      join (select x.brand_id, x.model_id from accounts.cars x where x.live
            union select p.brand_id, p.model_id from per_car p
            union select l.brand_id, l.model_id from ops.leads l where l.kind = 'test_drive'
               and l.at >= (p_month::timestamp at time zone 'Africa/Cairo') and l.at < (v_next::timestamp at time zone 'Africa/Cairo')) c on c.brand_id = b.brand_id
      left join accounts.cars x on x.brand_id = c.brand_id and x.model_id = c.model_id
      left join per_car p on p.brand_id = b.brand_id and p.model_id = c.model_id
     where b.org_id = p_org_id and b.brand_id = any (v_brands)
     group by b.brand_id, c.model_id, b.market
  ), by_day as (
    select d.day::date as day, count(v.day) as n
      from pg_catalog.generate_series(v_was::timestamp, v_next::timestamp - interval '1 day', interval '1 day') d(day)
      left join v on v.day = d.day::date and v.used
     group by 1
  ), named as (
    select (select pg_catalog.jsonb_object_agg(x.k, x.n) from (select coalesce(v.country, 'unknown') as k, count(*) as n from v where v.now and v.used group by 1) x) as countries,
           (select pg_catalog.jsonb_object_agg(x.k, x.n) from (select v.city || coalesce(', ' || v.country, '') as k, count(*) as n from v where v.now and v.used and v.city is not null group by 1) x) as cities,
           (select pg_catalog.jsonb_object_agg(x.k, x.n) from (select coalesce(v.site, 'unknown') as k, count(*) as n from v where v.now and v.used group by 1) x) as sites,
           (select pg_catalog.jsonb_object_agg(x.k, x.n) from (select coalesce(v.device, 'unknown') as k, count(*) as n from v where v.now and v.used group by 1) x) as devices,
           (select pg_catalog.jsonb_object_agg(x.k, x.n) from (select case when q.visits >= c_few then q.name else 'other' end as k, sum(q.n) as n
              from (select p.name, sum(p.n) as n, sum(p.visits) as visits from picked p where p.kind = 'colour_changed' group by 1) q group by 1) x) as colours,
           (select pg_catalog.jsonb_object_agg(x.k, x.n) from (select case when q.visits >= c_few then q.name else 'other' end as k, sum(q.n) as n
              from (select p.name, sum(p.n) as n, sum(p.visits) as visits from picked p where p.kind = 'trim_changed' group by 1) q group by 1) x) as trims
  )
  select pg_catalog.jsonb_build_object(
           'used', t.used, 'used_before', case when o.whole then t.used_before end, 'seen', case when p_month >= date '2026-12-01' then t.seen end,   -- recorded since 18 November 2026
          
           'seconds', t.seconds, 'seconds_before', case when o.whole then t.seconds_before end,
           'test_drives', (select sum(c.test_drives) from cars c),
           'test_drives_before', case when o.whole then (select count(*) from ops.leads l where l.kind = 'test_drive' and l.brand_id = any (v_brands)
              and l.at >= (v_was::timestamp at time zone 'Africa/Cairo') and l.at < (p_month::timestamp at time zone 'Africa/Cairo')) end,
           'list', (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('brand', c.brand_id, 'model', c.model_id, 'name', c.name, 'name_ar', c.name_ar, 'market', c.market,
                      'used', c.used, 'used_before', case when o.whole then c.used_before end, 'seconds', c.seconds, 'test_drives', c.test_drives,
                      'colour', case when t.used >= c_enough then c.colour end) order by c.used desc, c.name, c.model_id) from cars c))
         || case when t.used < c_enough then '{}'::jsonb else pg_catalog.jsonb_build_object(
              'days', (select pg_catalog.jsonb_agg(d.n order by d.day) from by_day d where d.day >= p_month),
              'days_before', case when o.whole then (select pg_catalog.jsonb_agg(d.n order by d.day) from by_day d where d.day < p_month) end,
              'countries', app_auth.report_places(n.countries, c_few, 8), 'cities', app_auth.report_places(n.cities, c_few, 6),
              'sites', app_auth.report_places(n.sites, c_few, 8), 'devices', app_auth.report_places(n.devices, 1, 9),
              'colours', app_auth.report_places(n.colours, 1, 8), 'trims', app_auth.report_places(n.trims, 1, 8)) end
    into v_out
    from totals t cross join named n cross join (select coalesce(v_first <= (v_was::timestamp at time zone 'Africa/Cairo'), false) as whole) o;
  return v_out;
end $fn$;

-- A client's month in N-Gen; null when its plan has no N-Gen.
-- What counts as a picture is the admin's own rule (apps/admin/app/analytics/ngen/figures.ts): a check or a plan isn't.
create or replace function app_auth.report_ngen(p_org_id uuid, p_month date)
returns jsonb
language plpgsql stable set search_path = '' as $fn$
declare
  c_other constant text := '^(Key visual check|Image check|Check again|Auto Correct: checking|Smart prompt|Improve my notes|Creative directions|Story plan|Auto Retouch|Auto Correct: )';
  v_was    date := (p_month - interval '1 month')::date;
  v_next   date := (p_month + interval '1 month')::date;
  v_days   integer := (pg_catalog.now() at time zone 'Africa/Cairo')::date - v_was + 1;
  v_raw    jsonb;
  v_mine   jsonb;
begin
  if pg_catalog.to_regprocedure('accounts.studio_analytics(integer)') is null
     or (accounts.entitlements(p_org_id) -> 'features' -> 'studio.enabled') is distinct from 'true'::jsonb or v_days > 120 then
    return null;
  end if;
  v_raw := accounts.studio_analytics(v_days);
  select c into v_mine from pg_catalog.jsonb_array_elements(v_raw -> 'clients') c where c ->> 'id' = p_org_id::text;
  return (
    with g as (
      select (x ->> 'day')::date as day, x ->> 'actor' as actor, nullif(x ->> 'car', '') as car,
             case when x ->> 'action' ~ c_other then 0 else (x ->> 'n')::bigint end as n, coalesce((x ->> 'tokens')::numeric, 0) as tokens
        from pg_catalog.jsonb_array_elements(v_raw -> 'groups') x where x ->> 'org' = p_org_id::text
    ), m as (select * from g where g.day >= p_month and g.day < v_next)
    select pg_catalog.jsonb_build_object(
             'pictures', (select coalesce(sum(m.n), 0) from m), 'pictures_before', (select coalesce(sum(g.n), 0) from g where g.day < p_month and g.day >= v_was),
             'tokens', (select coalesce(sum(m.tokens), 0) from m), 'people', (select count(distinct m.actor) from m where m.n > 0),
             'cars', app_auth.report_places((select pg_catalog.jsonb_object_agg(k.car, k.n) from (select coalesce(m.car, 'unknown') as car, sum(m.n) as n from m where m.n > 0 group by 1) k), 1, 8),
             'days', (select pg_catalog.jsonb_agg((select coalesce(sum(m.n), 0) from m where m.day = d.day::date) order by d.day)
                        from pg_catalog.generate_series(p_month::timestamp, v_next::timestamp - interval '1 day', interval '1 day') d(day)),
             -- As they are when this is worked out, not at the month's end.
             'left', v_mine #> '{balance,total}', 'used', v_mine #> '{balance,used}', 'period_to', v_mine #> '{balance,period_to}'));
end $fn$;

create or replace function app_auth.report_figures(p_org_id uuid, p_month date)
returns jsonb
language sql stable set search_path = '' as $fn$
  select pg_catalog.jsonb_build_object('format', 1, 'cars', app_auth.report_cars(p_org_id, p_month), 'ngen', app_auth.report_ngen(p_org_id, p_month))
$fn$;

-- =================================================================================================
-- 3. What several of them use.
-- =================================================================================================
-- What a person looked at, as one word. The tokens left aren't in it: they move while the client works.
create or replace function app_auth.report_mark(p_figures jsonb)
returns text
language sql immutable set search_path = '' as $fn$
  select pg_catalog.md5((p_figures #- '{ngen,left}' #- '{ngen,used}' #- '{ngen,period_to}')::text)
$fn$;

create or replace function app_auth.report_month(p_month date)
returns date
language plpgsql stable set search_path = '' as $fn$
begin
  if p_month is null or extract(day from p_month) <> 1 or p_month < date '2026-11-01'
     or p_month > (pg_catalog.now() at time zone 'Africa/Cairo')::date then
    raise exception 'month must be the first day of a month, from November 2026 to this one' using errcode = '22023';
  end if;
  return p_month;
end $fn$;

create or replace function app_auth.gets_report(p_org_id uuid)
returns boolean
language sql stable set search_path = '' as $fn$
  select coalesce((select o.kind = 'client' and o.status <> 'ended' from accounts.organisations o where o.id = p_org_id), false)
     and coalesce(accounts.entitlements(p_org_id) -> 'features' -> 'dashboard.email_report' = 'true'::jsonb, false)
$fn$;

-- Who a report may go to: who we write to about the client's brands, then the billing email.
create or replace function app_auth.report_addresses(p_org_id uuid)
returns jsonb
language sql stable set search_path = '' as $fn$
  select coalesce(pg_catalog.jsonb_agg(a.email order by a.place, a.email), '[]'::jsonb)
    from (select x.email, min(x.place) as place
            from (select pg_catalog.lower(pg_catalog.btrim(k.contact_email)) as email, 1 as place
                    from accounts.organisation_brands b join ops.clients k on k.brand_id = b.brand_id where b.org_id = p_org_id
                  union all
                  select pg_catalog.lower(pg_catalog.btrim(o.billing_email)), 2 from accounts.organisations o where o.id = p_org_id) x
           where x.email ~ '^[^@\s,;<>]+@[^@\s,;<>]+[.][^@\s,;<>]+$'
           group by x.email) a
$fn$;

create or replace function app_auth.report_last_send(p_org_id uuid, p_month date)
returns jsonb
language sql stable set search_path = '' as $fn$
  select pg_catalog.jsonb_build_object('id', s.id, 'state', s.state, 'sent_to', s.sent_to, 'asked_at', s.asked_at,
           'asked_by', app_auth.readable_person_name(s.asked_by), 'finished_at', s.finished_at, 'link_ends_at', s.key_ends_at)
    from accounts.report_sends s where s.org_id = p_org_id and s.month = p_month order by s.asked_at desc, s.id limit 1
$fn$;

-- Never the note's words or an address: only that there is one.
create or replace function app_auth.report_history(p_action text, p_actor uuid, p_org_id uuid, p_month date, p_after jsonb)
returns void
language sql volatile set search_path = '' as $fn$
  insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, before, after, trace_id, area)
  select p_actor::text, p_action, o.name, p_actor, 'accounts.client_reports', p_org_id::text || ':' || p_month::text, null,
         pg_catalog.jsonb_build_object('month', p_month) || coalesce(p_after, '{}'::jsonb),
         nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'clients'
    from accounts.organisations o where o.id = p_org_id
$fn$;

-- The email didn't go: a draft again, unless the report reached somebody another time.
create or replace function app_auth.report_not_sent(p_org_id uuid, p_month date, p_send_id uuid)
returns void
language sql volatile set search_path = '' as $fn$
  update accounts.client_reports r
     set state = 'draft', figures = null, sent_at = null, sent_by = null, updated_at = pg_catalog.clock_timestamp()
   where r.org_id = p_org_id and r.month = p_month and r.state = 'sent'
     and not exists (select 1 from accounts.report_sends s where s.org_id = p_org_id and s.month = p_month and s.id <> p_send_id and s.state = 'sent')
$fn$;

-- Only the owner and operations: the owner's decision names them, so it doesn't follow the area's table alone (sales
-- change clients, not reports). As app_auth.require_showroom_publisher().
create or replace function app_auth.require_report_sender(p_role public.platform_role)
returns void
language plpgsql immutable set search_path = '' as $fn$
begin
  if p_role is null or p_role not in ('superadmin', 'ops') then
    raise exception 'not allowed: only the owner and operations change or send a report' using errcode = '42501';
  end if;
end $fn$;

-- =================================================================================================
-- 4. The reads.
-- =================================================================================================
create or replace function public.admin_client_reports(p_month date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('clients', 'r');
  perform app_auth.report_month(p_month);
  return (
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('org_id', o.id, 'name', o.name, 'plan_name', accounts.entitlements(o.id) ->> 'plan_name',
             'state', coalesce(r.state, 'draft'), 'has_note', r.note is not null, 'has_address', app_auth.report_addresses(o.id) <> '[]'::jsonb,
             'sent_at', r.sent_at, 'send_state', app_auth.report_last_send(o.id, p_month) ->> 'state') order by o.name, o.id), '[]'::jsonb)
      from accounts.organisations o left join accounts.client_reports r on r.org_id = o.id and r.month = p_month
     where r.state = 'sent' or app_auth.gets_report(o.id));
end $fn$;

comment on function public.admin_client_reports(date) is
  'A17a: the clients who get a monthly report and where each stands for a month, for staff who read the clients area at aal2.';

create or replace function public.admin_client_report(p_org_id uuid, p_month date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_org     accounts.organisations%rowtype;
  v_report  accounts.client_reports%rowtype;
  v_figures jsonb;
  v_role    public.platform_role;
begin
  select s.role into v_role from app_auth.require_staff('clients', 'r') s;
  perform app_auth.report_month(p_month);
  select o.* into v_org from accounts.organisations o where o.id = p_org_id;
  if not found then
    raise exception 'no such client' using errcode = 'PT404';
  end if;
  select r.* into v_report from accounts.client_reports r where r.org_id = p_org_id and r.month = p_month;
  v_figures := coalesce(v_report.figures, app_auth.report_figures(p_org_id, p_month));
  return pg_catalog.jsonb_build_object(
    'client', pg_catalog.jsonb_build_object('id', v_org.id, 'name', v_org.name, 'name_ar', v_org.name_ar),
    'month', p_month, 'ready', p_month + interval '1 month' <= (pg_catalog.now() at time zone 'Africa/Cairo')::date,
    'gets_report', app_auth.gets_report(p_org_id), 'may_change', app_auth.can_write('clients') and v_role in ('superadmin', 'ops'),
    -- A new month starts in the language of the last one.
    'lang', coalesce(v_report.lang, (select r.lang from accounts.client_reports r where r.org_id = p_org_id and r.month < p_month order by r.month desc limit 1), 'en'),
    'note', v_report.note, 'state', coalesce(v_report.state, 'draft'), 'sent_at', v_report.sent_at,
    'sent_by', case when v_report.sent_by is not null then app_auth.readable_person_name(v_report.sent_by) end,
    'updated_at', v_report.updated_at, 'addresses', app_auth.report_addresses(p_org_id), 'send', app_auth.report_last_send(p_org_id, p_month),
    'figures', v_figures, 'figures_mark', app_auth.report_mark(v_figures));
end $fn$;

comment on function public.admin_client_report(uuid, date) is
  'A17a: one client''s monthly report, as it was sent or as it is worked out now, for staff who read the clients area at aal2. figures_mark goes back with a sending.';

-- =================================================================================================
-- 5. The writes.
-- =================================================================================================
create or replace function public.admin_save_client_report(p_org_id uuid, p_month date, p_note text, p_lang text, p_expected_updated_at timestamptz, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_note text := nullif(pg_catalog.btrim(p_note, E' \t\r\n'), '');
  v_was  accounts.client_reports%rowtype;
begin
  perform app_auth.require_report_sender(s.role) from app_auth.require_staff('clients', 'w') s;
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  perform app_auth.report_month(p_month);
  if p_lang is null or p_lang not in ('en', 'ar') then
    raise exception 'lang must be en or ar' using errcode = '22023';
  end if;
  if pg_catalog.length(v_note) > 600 then
    raise exception 'note must be at most 600 characters' using errcode = '22023';
  end if;
  perform app_auth.client_locked(p_org_id, true);
  if not app_auth.gets_report(p_org_id) then
    raise exception 'this client''s plan has no monthly report' using errcode = 'PT409';
  end if;
  select r.* into v_was from accounts.client_reports r where r.org_id = p_org_id and r.month = p_month for update;
  if v_was.updated_at is distinct from p_expected_updated_at then
    raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
  end if;
  if v_was.state = 'sent' then
    raise exception 'this report was sent, so it stays as it is' using errcode = 'PT409';
  end if;
  if v_was.org_id is not null and (v_was.note, v_was.lang) is not distinct from (v_note, p_lang) then
    return pg_catalog.jsonb_build_object('updated_at', v_was.updated_at, 'changed', false);
  end if;
  insert into accounts.client_reports as r (org_id, month, lang, note) values (p_org_id, p_month, p_lang, v_note)
  on conflict (org_id, month) do update set lang = excluded.lang, note = excluded.note, updated_at = pg_catalog.clock_timestamp()
  returning * into v_was;
  perform app_auth.report_history('report.changed', auth.uid(), p_org_id, p_month, pg_catalog.jsonb_build_object('lang', p_lang, 'has_note', v_note is not null));
  return pg_catalog.jsonb_build_object('updated_at', v_was.updated_at, 'changed', true);
end $fn$;

comment on function public.admin_save_client_report(uuid, date, text, text, timestamptz, text) is
  'A17a: our note on a client''s monthly report and its language, until it is sent, for the owner and operations at aal2. PT409 when somebody else changed it first.';

-- p_lines: 1 to 6 short sentences, the email's own words as the person saw them. p_figures_mark: the read's, so what is
-- kept and sent is what was looked at. A report that was sent can go to somebody again: it is the same report.
create or replace function public.admin_send_client_report(p_org_id uuid, p_month date, p_send_to text, p_subject text, p_lines jsonb,
  p_figures_mark text, p_expected_updated_at timestamptz, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_to      text := pg_catalog.lower(pg_catalog.btrim(p_send_to));
  v_was     accounts.client_reports%rowtype;
  v_figures jsonb;
  v_send    uuid;
begin
  perform app_auth.require_report_sender(s.role) from app_auth.require_staff('clients', 'w') s;
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  perform app_auth.report_month(p_month);
  if p_month + interval '1 month' > (pg_catalog.now() at time zone 'Africa/Cairo')::date then
    raise exception 'this month isn''t over yet' using errcode = 'PT409';
  end if;
  if p_subject is null or p_subject <> pg_catalog.btrim(p_subject) or pg_catalog.length(p_subject) not between 1 and 200 or p_subject ~ '[[:cntrl:]]' then
    raise exception 'subject must be one line of 1 to 200 characters' using errcode = '22023';
  end if;
  if p_lines is null or pg_catalog.jsonb_typeof(p_lines) <> 'array' or pg_catalog.jsonb_array_length(p_lines) not between 1 and 6
     or exists (select 1 from pg_catalog.jsonb_array_elements(p_lines) l
                 where pg_catalog.jsonb_typeof(l) <> 'string' or pg_catalog.length(l #>> '{}') not between 1 and 300 or l #>> '{}' ~ '[[:cntrl:]]') then
    raise exception 'lines must be 1 to 6 sentences of 1 to 300 characters' using errcode = '22023';
  end if;
  perform app_auth.client_locked(p_org_id, true);
  select r.* into v_was from accounts.client_reports r where r.org_id = p_org_id and r.month = p_month for update;
  if v_was.updated_at is distinct from p_expected_updated_at then
    raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
  end if;
  if not app_auth.gets_report(p_org_id) then
    raise exception 'this client''s plan has no monthly report' using errcode = 'PT409';
  end if;
  if v_to is null or not app_auth.report_addresses(p_org_id) ? v_to then
    raise exception 'that isn''t an address we have for this client: look at it again' using errcode = 'PT409';
  end if;
  if exists (select 1 from accounts.report_sends s where s.org_id = p_org_id and s.month = p_month and s.state in ('asked', 'taken', 'unknown')) then
    raise exception 'say first whether its last email arrived' using errcode = 'PT409';
  end if;
  v_figures := coalesce(v_was.figures, app_auth.report_figures(p_org_id, p_month));
  if p_figures_mark is distinct from app_auth.report_mark(v_figures) then
    raise exception 'the figures aren''t the ones shown any more: look at it again' using errcode = 'PT409';
  end if;
  insert into accounts.client_reports as r (org_id, month, state, figures, sent_at, sent_by)
  values (p_org_id, p_month, 'sent', v_figures, pg_catalog.clock_timestamp(), auth.uid())
  on conflict (org_id, month) do update
     set state = 'sent', figures = excluded.figures, sent_at = coalesce(r.sent_at, excluded.sent_at), sent_by = coalesce(r.sent_by, excluded.sent_by),
         updated_at = pg_catalog.clock_timestamp()
  returning * into v_was;
  insert into accounts.report_sends as s (org_id, month, sent_to, subject, lines, asked_by)
  values (p_org_id, p_month, v_to, p_subject, p_lines, auth.uid()) returning s.id into v_send;
  perform app_auth.report_history('report.send_asked', auth.uid(), p_org_id, p_month, null);
  return pg_catalog.jsonb_build_object('send_id', v_send, 'updated_at', v_was.updated_at);
end $fn$;

comment on function public.admin_send_client_report(uuid, date, text, text, jsonb, text, timestamptz, text) is
  'A17a: keeps a finished month''s report as it is and claims one email of it, for the owner and operations at aal2. It sends nothing itself.';

create or replace function public.admin_settle_report_send(p_send_id uuid, p_arrived boolean, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_send accounts.report_sends%rowtype;
begin
  perform app_auth.require_report_sender(s.role) from app_auth.require_staff('clients', 'w') s;
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_send_id is null or p_arrived is null then
    raise exception 'send_id and arrived are required' using errcode = '22023';
  end if;
  select s.* into v_send from accounts.report_sends s where s.id = p_send_id;
  if not found then
    raise exception 'no such sending' using errcode = 'PT404';
  end if;
  -- The report first, as every other change here, then the sending as it is now.
  perform 1 from accounts.client_reports r where r.org_id = v_send.org_id and r.month = v_send.month for update;
  select s.* into v_send from accounts.report_sends s where s.id = p_send_id for update;
  if v_send.state in ('sent', 'failed') then
    raise exception 'this sending is settled already' using errcode = 'PT409';
  end if;
  if v_send.state = 'asked' and p_arrived then
    raise exception 'this email never left, so it can''t have arrived' using errcode = 'PT409';
  end if;
  if v_send.state = 'taken' and v_send.taken_at > pg_catalog.now() - interval '2 minutes' then
    raise exception 'it may still be on its way: look again in two minutes' using errcode = 'PT409';
  end if;
  update accounts.report_sends s
     set state = case when p_arrived then 'sent' else 'failed' end, finished_at = pg_catalog.clock_timestamp(), code = 'said_by_a_person'
   where s.id = p_send_id;
  if not p_arrived then
    perform app_auth.report_not_sent(v_send.org_id, v_send.month, p_send_id);
  end if;
  perform app_auth.report_history(case when p_arrived then 'report.sent' else 'report.not_sent' end, auth.uid(), v_send.org_id, v_send.month, '{"said_by":"a person"}'::jsonb);
  return (select pg_catalog.jsonb_build_object('state', r.state, 'updated_at', r.updated_at) from accounts.client_reports r where r.org_id = v_send.org_id and r.month = v_send.month);
end $fn$;

comment on function public.admin_settle_report_send(uuid, boolean, text) is
  'A17a: a person says whether a report''s email arrived when nobody could confirm it, for the owner and operations at aal2. If not, the report is a draft again. It sends nothing.';

-- =================================================================================================
-- 6. The configurator server's two, and the client's one.
-- =================================================================================================
-- Once, and within five minutes of the claim. The key is in this answer and nowhere else.
create or replace function accounts.take_report_send(p_send_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_key  text := pg_catalog.replace(pg_catalog.gen_random_uuid()::text || pg_catalog.gen_random_uuid()::text, '-', '');
  v_send accounts.report_sends%rowtype;
begin
  update accounts.report_sends s
     set state = 'taken', taken_at = pg_catalog.clock_timestamp(), key_ends_at = pg_catalog.now() + interval '30 days',
         key_hash = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_key, 'UTF8')), 'hex')
   where s.id = p_send_id and s.state = 'asked' and s.asked_at > pg_catalog.now() - interval '5 minutes'
  returning s.* into v_send;
  if not found then
    return null;
  end if;
  return (select pg_catalog.jsonb_build_object('client', o.name, 'client_ar', o.name_ar, 'lang', r.lang, 'month', v_send.month, 'sent_to', v_send.sent_to,
                   'subject', v_send.subject, 'lines', v_send.lines, 'key', v_key)
            from accounts.client_reports r join accounts.organisations o on o.id = r.org_id where r.org_id = v_send.org_id and r.month = v_send.month);
end $fn$;

comment on function accounts.take_report_send(uuid) is
  'A17a: the configurator server takes a claimed report email, once, with the key of its link. Null when it was taken, is older than five minutes or isn''t there. The server only.';

create or replace function accounts.finish_report_send(p_send_id uuid, p_outcome text, p_code text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_send accounts.report_sends%rowtype;
begin
  if p_outcome is null or p_outcome not in ('sent', 'failed', 'unknown') then
    raise exception 'outcome must be sent, failed or unknown' using errcode = '22023';
  end if;
  select s.* into v_send from accounts.report_sends s where s.id = p_send_id;
  if not found then
    raise exception 'no such sending' using errcode = 'PT404';
  end if;
  perform 1 from accounts.client_reports r where r.org_id = v_send.org_id and r.month = v_send.month for update;
  -- Said once: a person may have settled it meanwhile.
  update accounts.report_sends s
     set state = p_outcome, finished_at = pg_catalog.clock_timestamp(), code = case when p_code ~ '^[a-z0-9_]{1,40}$' then p_code end
   where s.id = p_send_id and s.state = 'taken';
  if found then
    if p_outcome = 'failed' then
      perform app_auth.report_not_sent(v_send.org_id, v_send.month, p_send_id);
    end if;
    perform app_auth.report_history(case p_outcome when 'sent' then 'report.sent' when 'failed' then 'report.not_sent' else 'report.send_unknown' end,
      v_send.asked_by, v_send.org_id, v_send.month, null);
  end if;
  return (select pg_catalog.jsonb_build_object('state', s.state) from accounts.report_sends s where s.id = p_send_id);
end $fn$;

comment on function accounts.finish_report_send(uuid, text, text) is
  'A17a: the configurator server says how a report''s email went: sent, failed (a draft again) or unknown (a person says). The server only.';

-- Null for any key that doesn't open one, and never which part was wrong.
create or replace function public.client_report_by_link(p_key text)
returns jsonb
language sql stable security definer set search_path = '' as $fn$
  select pg_catalog.jsonb_build_object('client', pg_catalog.jsonb_build_object('name', o.name, 'name_ar', o.name_ar), 'month', r.month, 'lang', r.lang,
           'note', r.note, 'figures', r.figures, 'sent_at', r.sent_at, 'link_ends_at', s.key_ends_at)
    from accounts.report_sends s
    join accounts.client_reports r on r.org_id = s.org_id and r.month = s.month and r.state = 'sent'
    join accounts.organisations o on o.id = s.org_id
   where p_key ~ '^[0-9a-f]{64}$' and s.key_hash = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_key, 'UTF8')), 'hex')
     and s.key_ends_at > pg_catalog.now() and s.state in ('taken', 'sent', 'unknown')
$fn$;

comment on function public.client_report_by_link(text) is
  'A17a: a sent report, for whoever has the key of its private link, for 30 days. No sign-in: the key is the permission. It reads that one report and nothing else.';

-- =================================================================================================
-- 7. Owner and EXECUTE, by name.
-- =================================================================================================
alter function app_auth.our_own_site(text) owner to postgres;
alter function app_auth.report_places(jsonb, integer, integer) owner to postgres;
alter function app_auth.report_cars(uuid, date) owner to postgres;
alter function app_auth.report_ngen(uuid, date) owner to postgres;
alter function app_auth.report_figures(uuid, date) owner to postgres;
alter function app_auth.report_mark(jsonb) owner to postgres;
alter function app_auth.report_month(date) owner to postgres;
alter function app_auth.gets_report(uuid) owner to postgres;
alter function app_auth.report_addresses(uuid) owner to postgres;
alter function app_auth.report_last_send(uuid, date) owner to postgres;
alter function app_auth.report_history(text, uuid, uuid, date, jsonb) owner to postgres;
alter function app_auth.report_not_sent(uuid, date, uuid) owner to postgres;
alter function app_auth.require_report_sender(public.platform_role) owner to postgres;
alter function public.admin_client_reports(date) owner to postgres;
alter function public.admin_client_report(uuid, date) owner to postgres;
alter function public.admin_save_client_report(uuid, date, text, text, timestamptz, text) owner to postgres;
alter function public.admin_send_client_report(uuid, date, text, text, jsonb, text, timestamptz, text) owner to postgres;
alter function public.admin_settle_report_send(uuid, boolean, text) owner to postgres;
alter function accounts.take_report_send(uuid) owner to postgres;
alter function accounts.finish_report_send(uuid, text, text) owner to postgres;
alter function public.client_report_by_link(text) owner to postgres;

revoke execute on function app_auth.our_own_site(text) from public, anon, authenticated, service_role;
revoke execute on function app_auth.report_places(jsonb, integer, integer) from public, anon, authenticated, service_role;
revoke execute on function app_auth.report_cars(uuid, date) from public, anon, authenticated, service_role;
revoke execute on function app_auth.report_ngen(uuid, date) from public, anon, authenticated, service_role;
revoke execute on function app_auth.report_figures(uuid, date) from public, anon, authenticated, service_role;
revoke execute on function app_auth.report_mark(jsonb) from public, anon, authenticated, service_role;
revoke execute on function app_auth.report_month(date) from public, anon, authenticated, service_role;
revoke execute on function app_auth.gets_report(uuid) from public, anon, authenticated, service_role;
revoke execute on function app_auth.report_addresses(uuid) from public, anon, authenticated, service_role;
revoke execute on function app_auth.report_last_send(uuid, date) from public, anon, authenticated, service_role;
revoke execute on function app_auth.report_history(text, uuid, uuid, date, jsonb) from public, anon, authenticated, service_role;
revoke execute on function app_auth.report_not_sent(uuid, date, uuid) from public, anon, authenticated, service_role;
revoke execute on function app_auth.require_report_sender(public.platform_role) from public, anon, authenticated, service_role;
revoke execute on function public.admin_client_reports(date) from public, anon, service_role;
grant  execute on function public.admin_client_reports(date) to authenticated;
revoke execute on function public.admin_client_report(uuid, date) from public, anon, service_role;
grant  execute on function public.admin_client_report(uuid, date) to authenticated;
revoke execute on function public.admin_save_client_report(uuid, date, text, text, timestamptz, text) from public, anon, service_role;
grant  execute on function public.admin_save_client_report(uuid, date, text, text, timestamptz, text) to authenticated;
revoke execute on function public.admin_send_client_report(uuid, date, text, text, jsonb, text, timestamptz, text) from public, anon, service_role;
grant  execute on function public.admin_send_client_report(uuid, date, text, text, jsonb, text, timestamptz, text) to authenticated;
revoke execute on function public.admin_settle_report_send(uuid, boolean, text) from public, anon, service_role;
grant  execute on function public.admin_settle_report_send(uuid, boolean, text) to authenticated;
revoke execute on function accounts.take_report_send(uuid) from public, anon, authenticated;
grant  execute on function accounts.take_report_send(uuid) to service_role;
revoke execute on function accounts.finish_report_send(uuid, text, text) from public, anon, authenticated;
grant  execute on function accounts.finish_report_send(uuid, text, text) to service_role;
revoke execute on function public.client_report_by_link(text) from public, authenticated, service_role;
grant  execute on function public.client_report_by_link(text) to anon;

-- =================================================================================================
-- 8. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad text := '';
  f     record;
begin
  -- 8a. The owner and operations may still change clients, or nobody could send a report.
  select v_bad || coalesce(string_agg(w.role || ' may not change clients; ', ''), '') into v_bad
    from (values ('superadmin'), ('ops')) w(role)
   where not exists (select 1 from app_auth.role_area_access r where r.area = 'clients' and r.access = 'rw' and r.role::text = w.role);
  -- 8b. Whose the functions are, their search_path, and who may run them.
  for f in
    select p.oid, n.nspname, p.proname, p.oid::pg_catalog.regprocedure::text as sig, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config, w.who
      from (values
        ('app_auth.our_own_site(text)', 'nobody'),
        ('app_auth.report_places(jsonb, integer, integer)', 'nobody'),
        ('app_auth.report_cars(uuid, date)', 'nobody'),
        ('app_auth.report_ngen(uuid, date)', 'nobody'),
        ('app_auth.report_figures(uuid, date)', 'nobody'),
        ('app_auth.report_mark(jsonb)', 'nobody'),
        ('app_auth.report_month(date)', 'nobody'),
        ('app_auth.gets_report(uuid)', 'nobody'),
        ('app_auth.report_addresses(uuid)', 'nobody'),
        ('app_auth.report_last_send(uuid, date)', 'nobody'),
        ('app_auth.report_history(text, uuid, uuid, date, jsonb)', 'nobody'),
        ('app_auth.report_not_sent(uuid, date, uuid)', 'nobody'),
        ('app_auth.require_report_sender(public.platform_role)', 'nobody'),
        ('public.admin_client_reports(date)', 'authenticated'),
        ('public.admin_client_report(uuid, date)', 'authenticated'),
        ('public.admin_save_client_report(uuid, date, text, text, timestamptz, text)', 'authenticated'),
        ('public.admin_send_client_report(uuid, date, text, text, jsonb, text, timestamptz, text)', 'authenticated'),
        ('public.admin_settle_report_send(uuid, boolean, text)', 'authenticated'),
        ('accounts.take_report_send(uuid)', 'service_role'),
        ('accounts.finish_report_send(uuid, text, text)', 'service_role'),
        ('public.client_report_by_link(text)', 'anon')) w(sig, who)
      join pg_catalog.pg_proc p on p.oid = pg_catalog.to_regprocedure(w.sig) join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  loop
    if f.owner <> 'postgres' or f.config <> 'search_path=""' || (case when f.proname = 'report_cars' then ',enable_nestloop=off' else '' end)
       or pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE') <> (f.who = 'anon')
       or pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') <> (f.who = 'authenticated')
       or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE') <> (f.who = 'service_role') then
      v_bad := v_bad || f.sig || ' has another owner, search_path or EXECUTE; ';
    end if;
  end loop;
  -- 8c. Nobody reaches the tables but through the functions.
  if exists (select 1 from pg_catalog.unnest(array['accounts.client_reports', 'accounts.report_sends']) t, pg_catalog.unnest(array['anon', 'authenticated', 'service_role']) r
              where pg_catalog.has_table_privilege(r, t, 'SELECT, INSERT, UPDATE, DELETE')) then
    v_bad := v_bad || 'a role reaches the tables directly; ';
  end if;
  -- 8d. DB-1's assert still holds.
  select v_bad || coalesce(string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; '), '')
    into v_bad from app_auth.adopted_exposure();
  if v_bad <> '' then
    raise exception 'client reports: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 9. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('crp.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('crp.lock_timeout'), false);
