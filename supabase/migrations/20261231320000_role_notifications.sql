-- 20261231320000_role_notifications.sql
-- Notifications for each role in the new admin's bell (owner, 2026-12-30), next to the system's alerts, which
-- stay as they are.
--
--   ops.notification_reads                     NEW: which of them each person has read
--   public.admin_notifications                 the person's own, newest first, at most 50      any staff role
--   public.admin_mark_notifications_read       marks the ones named as read, for that person   any staff role
--   public.server_urgent_notices               the urgent ones, for the alert emails           service_role only
--   app_auth.alert_kinds                       two more kinds: lead_waiting, tokens_out
--
-- NOTHING IS STORED but the read marks. Each notification is worked out when it is asked for, from what is
-- there, so there is no timer, and it goes by itself when its cause has: the lead was called, the invoice paid.
--
--   lead_new        a request nobody has called yet, both forms                          sales, owner       leads
--   lead_waiting    the same after 24 hours: another key, so it is unread again          sales, owner       leads
--   invoice_late    sent, not paid, past its due date                                    finance            finance
--   tokens_low      a client has 20% or less of its period's tokens left, packs counted  operations, owner  clients
--   tokens_out      none left                                                            operations, owner  clients
--   brochure_check  a brochure that looks complete, or was changed since it went live    marketing, owner   brochures
--
-- WHO. Each needs the role above AND that the role reads the area beside it (app_auth.can_read), asked for each
-- call. A late invoice is a system alert already, which the owner has, so here it is finance's alone.
--
-- NOBODY'S DETAILS. A lead's has the car, the kind of request and the city: never a name, phone, email or note.
-- A city is what the visitor typed, so one with a digit or an @ in it is left out.
--
-- LEADS are the last 30 days'. A CLIENT'S TOKENS are accounts.credits_balance's own answer; until is the
-- trial's or the period's last day, null where there is none, and renews says whether new ones come after it.
-- LOOKS COMPLETE is public.admin_brochures' own answer with nothing missing, which isn't "ready to publish".
--
-- THE EMAILS are sent by the configurator server's own alert check, which runs already. It asks for the urgent
-- ones of the last two days: a lead that passed 24 hours, and a client with no tokens left.
--
-- No existing table, column, trigger, policy, row or grant is changed. Safe to run twice (supabase/tests/0072).
-- To take it back: drop the three public functions, app_auth.lead_notices(), app_auth.token_notices(),
-- app_auth.brochure_notices(text) and the table, and run 20261231260000_alert_emails.sql again for the kinds.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('ntf.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('ntf.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. What each person has read. A key says what it is about, by id: never a person's details.
-- =================================================================================================
create table if not exists ops.notification_reads (
  user_id uuid not null,
  key     text not null,
  read_at timestamptz not null default pg_catalog.now(),
  constraint notification_reads_pkey primary key (user_id, key),
  constraint notification_reads_user_id_fkey foreign key (user_id) references public.profiles (id) on delete cascade,
  constraint notification_reads_key_shape check (key ~ '^[a-z_]+:[A-Za-z0-9:._-]{1,200}$')
);
alter table ops.notification_reads enable row level security;
alter table ops.notification_reads owner to postgres;
revoke all on table ops.notification_reads from public, anon, authenticated, service_role;

comment on table ops.notification_reads is
  'Which notifications each person has read in the new admin''s bell. Read and written through functions only.';

-- =================================================================================================
-- 2. The two sources the emails need too. Internal: whoever calls them has checked who is asking.
-- =================================================================================================
-- Both forms' requests nobody has called yet. lead: what the Leads page opens it by.
create or replace function app_auth.lead_notices()
returns table (key text, kind text, at timestamptz, lead text, model_id uuid, brand text, car text, market text, lead_type text, city text)
language sql stable set search_path = '' as $fn$
  select x.kind || ':' || x.lead, x.kind, case x.kind when 'lead_waiting' then x.made + interval '24 hours' else x.made end,
         x.lead, x.model_id, x.brand, x.car, x.market, x.lead_type,
         case when x.city !~ '[0-9@]' then nullif(pg_catalog.left(pg_catalog.btrim(x.city), 60), '') end
    from (select l.id::text as lead, l.created_at as made, l.model_id, b.name as brand, m.name_en as car, l.market_code as market,
                 l.type::text as lead_type, l.city,
                 case when l.created_at <= pg_catalog.now() - interval '24 hours' then 'lead_waiting' else 'lead_new' end as kind
            from public.leads l
            join public.brands b on b.id = l.brand_id
            left join public.models m on m.id = l.model_id
           where l.status = 'new' and l.created_at > pg_catalog.now() - interval '30 days'
          union all
          select 'older-' || l.id, l.at, c.model_id, coalesce(b.name, c.brand_name, l.brand_id), coalesce(m.name_en, c.model_name, l.model_id),
                 c.market_code, case l.kind when 'build_price' then 'quote' else l.kind end, l.city,
                 case when l.at <= pg_catalog.now() - interval '24 hours' then 'lead_waiting' else 'lead_new' end
            from ops.leads l
            left join public.configurator_cars c on c.brand_key = l.brand_id and c.model_key = l.model_id
            left join public.models m on m.id = c.model_id
            left join public.brands b on b.id = c.brand_id
           where l.status = 'new' and l.at > pg_catalog.now() - interval '30 days') x
$fn$;

-- at: the client's last use of tokens, which is what brought it here. A client with none to use isn't named.
create or replace function app_auth.token_notices()
returns table (key text, kind text, at timestamptz, org_id uuid, client text, tokens_left numeric, until date, renews boolean)
language sql stable set search_path = '' as $fn$
  select x.kind || ':' || x.id || ':' || x.period_from, x.kind,
         coalesce((select pg_catalog.max(u.at) from accounts.usage_ledger u where u.org_id = x.id and u.credits < 0),
                  x.period_from::timestamp at time zone 'Africa/Cairo'),
         x.id, x.name, x.total, case when x.trial then x.trial_ends_on else x.period_to end, not x.trial
    from (select o.id, o.name, s.status = 'trial' as trial, s.trial_ends_on, (c.b ->> 'period_from')::date as period_from,
                 (c.b ->> 'period_to')::date as period_to, (c.b ->> 'total')::numeric as total,
                 case when (c.b ->> 'total')::numeric <= 0 then 'tokens_out' else 'tokens_low' end as kind
            from accounts.organisations o
            join lateral (select y.status, y.trial_ends_on from accounts.subscriptions y
                           where y.org_id = o.id and y.status not in ('ended', 'cancelled') limit 1) s on true
           cross join lateral (select accounts.credits_balance(o.id) as b) c
           where o.kind = 'client' and o.status in ('active', 'trial') and s.status <> 'paused'
             and (c.b ->> 'monthly')::numeric > 0
             and (c.b ->> 'total')::numeric <= 0.2 * (c.b ->> 'monthly')::numeric) x
   where x.period_from is not null
$fn$;

-- For a role that is told of brochures and reads them; admin_brochures asks again. at: when its content was last saved.
create or replace function app_auth.brochure_notices(p_role text)
returns table (key text, kind text, at timestamptz, lead text, model_id uuid, brand text, car text, market text, lead_type text, city text,
               org_id uuid, client text, tokens_left numeric, until date, renews boolean, number text, changed boolean)
language plpgsql stable set search_path = '' as $fn$
#variable_conflict use_column
begin
  if p_role is null or p_role not in ('superadmin', 'marketing') or app_auth.can_read('brochures') is not true then
    return;
  end if;
  return query
    select 'brochure_check:' || a.model_id || ':' || coalesce(a.market_code, '-') || ':'
             || case when a.changed_since then pg_catalog.date_part('epoch', a.published_at)::bigint::text else 'new' end,
           'brochure_check', s.saved, null::text, a.model_id, b.name, m.name_en, a.market_code, null::text, null::text,
           null::uuid, null::text, null::numeric, null::date, null::boolean, null::text, a.changed_since
      from public.admin_brochures() a
      join public.models m on m.id = a.model_id
      join public.brands b on b.id = m.brand_id
      cross join lateral (select pg_catalog.max(t.at) as saved from (
             select w.updated_at as at from brochures.model_copy w where w.brand_id = a.brand_key and w.model_id = a.model_key
             union all select w.updated_at from brochures.model_specs w where w.brand_id = a.brand_key and w.model_id = a.model_key
             union all select w.updated_at from brochures.model_assets w where w.brand_id = a.brand_key and w.model_id = a.model_key) t) s
     where s.saved is not null
       and (a.changed_since or (a.state = 'in_progress' and pg_catalog.cardinality(a.missing) = 0));
end $fn$;

-- =================================================================================================
-- 3. The bell's read, and its mark.
-- =================================================================================================
-- Every staff role reads the overview, so that is the first check; then each kind asks for its own area. A
-- column that says nothing about a kind is null.
create or replace function public.admin_notifications()
returns table (
  key text, kind text, at timestamptz, urgent boolean, read boolean, lead text, model_id uuid, brand text, car text, market text,
  lead_type text, city text, org_id uuid, client text, tokens_left numeric, until date, renews boolean, invoice_number text,
  changed_since boolean)
language plpgsql stable security definer set search_path = '' as $fn$
#variable_conflict use_column
declare
  v_me   uuid;
  v_role text;
begin
  select s.user_id, s.role::text into v_me, v_role from app_auth.require_staff('overview', 'r') s;
  return query
  with mine as (
    select n.key, n.kind, n.at, n.lead, n.model_id, n.brand, n.car, n.market, n.lead_type, n.city,
           null::uuid as org_id, null::text as client, null::numeric as tokens_left, null::date as until, null::boolean as renews, null::text as number,
           null::boolean as changed
      from app_auth.lead_notices() n
     where v_role in ('superadmin', 'sales') and app_auth.can_read('leads')
    union all
    select 'invoice_late:' || i.id, 'invoice_late', (i.due_date + 1)::timestamp at time zone 'Africa/Cairo', null, null, null, null, null, null, null,
           i.org_id, o.name, null, i.due_date, null, i.number, null
      from accounts.invoices i
      join accounts.organisations o on o.id = i.org_id
     where v_role = 'finance' and app_auth.can_read('finance')
       and i.status in ('sent', 'partly_paid', 'overdue') and i.due_date < (pg_catalog.now() at time zone 'Africa/Cairo')::date
    union all
    select n.key, n.kind, n.at, null, null, null, null, null, null, null, n.org_id, n.client, n.tokens_left, n.until, n.renews, null, null
      from app_auth.token_notices() n
     where v_role in ('superadmin', 'ops') and app_auth.can_read('clients')
  )
  select x.key, x.kind, x.at, x.kind in ('lead_waiting', 'tokens_out'),
         exists (select 1 from ops.notification_reads r where r.user_id = v_me and r.key = x.key),
         x.lead, x.model_id, x.brand, x.car, x.market, x.lead_type, x.city, x.org_id, x.client, x.tokens_left, x.until, x.renews, x.number, x.changed
    from (select * from mine
          union all
          select * from app_auth.brochure_notices(v_role)) x
   order by x.at desc, x.key
   limit 50;
end $fn$;

comment on function public.admin_notifications() is
  'The signed-in person''s own notifications, newest first, at most 50, for active staff at aal2: each kind only for its roles, and only while they read its area. Never a requester''s name, phone or email.';

-- Only ones the person is given now, so a key can't be made up. A mark older than 90 days goes with the next one.
create or replace function public.admin_mark_notifications_read(p_keys text[], p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_me uuid;
  v_n  integer;
begin
  select s.user_id into v_me from app_auth.require_staff('overview', 'r') s;
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if coalesce(pg_catalog.cardinality(p_keys), 0) not between 1 and 50 or pg_catalog.array_position(p_keys, null) is not null then
    raise exception 'keys must be 1 to 50 notification keys' using errcode = '22023';
  end if;
  delete from ops.notification_reads r where r.user_id = v_me and r.read_at < pg_catalog.now() - interval '90 days';
  insert into ops.notification_reads (user_id, key)
  select v_me, n.key from public.admin_notifications() n where n.key = any (p_keys)
  on conflict (user_id, key) do nothing;
  get diagnostics v_n = row_count;
  return pg_catalog.jsonb_build_object('marked', v_n);
end $fn$;

comment on function public.admin_mark_notifications_read(text[], text) is
  'Marks notifications as read for the signed-in person alone, for active staff at aal2. Not in the change log: it changes nothing anybody else sees.';

-- =================================================================================================
-- 4. For the configurator server's alert check, which sends the emails. key is what it records in ops.alert_sends,
--    so each is told once.
-- =================================================================================================
create or replace function public.server_urgent_notices()
returns table (key text, kind text, at timestamptz, brand text, car text, market text, lead_type text, city text, client text, until date, renews boolean)
language sql stable security definer set search_path = '' as $fn$
  select n.key, n.kind, n.at, n.brand, n.car, n.market, n.lead_type, n.city, null::text, null::date, null::boolean
    from app_auth.lead_notices() n
   where n.kind = 'lead_waiting' and n.at > pg_catalog.now() - interval '2 days'
  union all
  select n.key, n.kind, n.at, null, null, null, null, null, n.client, n.until, n.renews
    from app_auth.token_notices() n
   where n.kind = 'tokens_out' and n.at > pg_catalog.now() - interval '2 days'
   order by 3, 1
$fn$;

comment on function public.server_urgent_notices() is
  'The urgent notifications of the last two days, for the configurator server''s alert emails. Never a requester''s name, phone or email.';

-- =================================================================================================
-- 5. The two new kinds of alert email. The rest of the list is 20261231260000_alert_emails.sql's.
-- =================================================================================================
create or replace function app_auth.alert_kinds()
returns text[]
language sql immutable set search_path = '' as $fn$
  select array['pictures_down', 'pictures_up', 'protected_frames_down', 'unusual', 'budget_80', 'budget_100', 'contract_soon',
    'contract_ended', 'trial_soon', 'trial_ended', 'invoice_overdue', 'invoice_past_due', 'lead_waiting', 'tokens_out']
$fn$;

-- =================================================================================================
-- 6. Owners and EXECUTE, by name: authenticated only, but for the server's own.
-- =================================================================================================
alter function app_auth.lead_notices() owner to postgres;
revoke execute on function app_auth.lead_notices() from public, anon, authenticated, service_role;
alter function app_auth.token_notices() owner to postgres;
revoke execute on function app_auth.token_notices() from public, anon, authenticated, service_role;
alter function app_auth.brochure_notices(text) owner to postgres;
revoke execute on function app_auth.brochure_notices(text) from public, anon, authenticated, service_role;
alter function app_auth.alert_kinds() owner to postgres;
revoke execute on function app_auth.alert_kinds() from public, anon, authenticated, service_role;
alter function public.server_urgent_notices() owner to postgres;
revoke execute on function public.server_urgent_notices() from public, anon, authenticated;
grant  execute on function public.server_urgent_notices() to service_role;

alter function public.admin_notifications()                       owner to postgres;
alter function public.admin_mark_notifications_read(text[], text) owner to postgres;

revoke execute on function public.admin_notifications()                       from public, anon, service_role;
revoke execute on function public.admin_mark_notifications_read(text[], text) from public, anon, service_role;
grant  execute on function public.admin_notifications()                       to authenticated;
grant  execute on function public.admin_mark_notifications_read(text[], text) to authenticated;

-- =================================================================================================
-- 7. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad    text := '';
  v_bypass boolean;
  t        record;
  f        record;
begin
  -- 7a. postgres reaches the tables past row-level security, so no row is silently missing.
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  for t in
    select c.oid, w.rel, c.relowner, c.relrowsecurity, c.relforcerowsecurity, w.priv
      from (values ('ops.notification_reads', 'INSERT'),
                   ('ops.notification_reads', 'DELETE'),
                   ('ops.leads', 'SELECT'),
                   ('public.leads', 'SELECT'),
                   ('public.brands', 'SELECT'),
                   ('public.models', 'SELECT'),
                   ('public.configurator_cars', 'SELECT'),
                   ('accounts.organisations', 'SELECT'),
                   ('accounts.subscriptions', 'SELECT'),
                   ('accounts.usage_ledger', 'SELECT'),
                   ('accounts.invoices', 'SELECT'),
                   ('brochures.model_copy', 'SELECT'),
                   ('brochures.model_specs', 'SELECT'),
                   ('brochures.model_assets', 'SELECT')) w(rel, priv)
      join pg_catalog.pg_class c on c.oid = w.rel::pg_catalog.regclass
  loop
    if not pg_catalog.has_table_privilege('postgres', t.oid, t.priv) then
      v_bad := v_bad || 'postgres lacks ' || t.priv || ' on ' || t.rel || '; ';
    end if;
    if t.relrowsecurity and not v_bypass and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.rel || ' would hide rows from postgres; ';
    end if;
  end loop;
  -- 7b. A change sets nothing else off.
  select v_bad || coalesce(string_agg(g.tgrelid::pg_catalog.regclass || ' has the trigger ' || g.tgname || '; ', ''), '') into v_bad
    from pg_catalog.pg_trigger g
   where g.tgrelid in ('ops.notification_reads'::pg_catalog.regclass)
     and not g.tgisinternal;
  -- 7c. Who may run them, whose they are, and their search_path.
  for f in
    select p.oid, p.oid::pg_catalog.regprocedure::text as sig, p.prosecdef, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from pg_catalog.pg_proc p
     where p.oid in ('public.admin_notifications()'::pg_catalog.regprocedure,
                     'public.admin_mark_notifications_read(text[],text)'::pg_catalog.regprocedure)
  loop
    if f.owner <> 'postgres' or not f.prosecdef or f.config <> 'search_path=""'
       or pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE')
       or not pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') then
      v_bad := v_bad || f.sig || ' has another owner, search_path or EXECUTE; ';
    end if;
  end loop;
  if pg_catalog.has_function_privilege('anon', 'public.server_urgent_notices()', 'EXECUTE')
     or pg_catalog.has_function_privilege('authenticated', 'public.server_urgent_notices()', 'EXECUTE')
     or not pg_catalog.has_function_privilege('service_role', 'public.server_urgent_notices()', 'EXECUTE') then
    v_bad := v_bad || 'server_urgent_notices is not the server''s alone; ';
  end if;
  select v_bad || coalesce(string_agg(r.r || ' holds a privilege on ops.notification_reads; ', ''), '') into v_bad
    from pg_catalog.unnest(array['anon', 'authenticated', 'service_role']) r(r)
   where pg_catalog.has_table_privilege(r.r, 'ops.notification_reads', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER');
  -- 7d. DB-1's assert still holds.
  select v_bad || coalesce(string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; '), '')
    into v_bad from app_auth.adopted_exposure();
  if v_bad <> '' then
    raise exception 'notifications: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 8. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('ntf.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('ntf.lock_timeout'), false);
