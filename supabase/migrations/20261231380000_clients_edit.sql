-- 20261231380000_clients_edit.sql
-- Changing a client from the new admin (A16; ADR 0032, D7's table): the client itself, its brands and its people.
--
--   read   public.admin_client_to_edit         what the forms start from                           clients w
--   write  public.admin_add_client             a new client                                        clients w
--   write  public.admin_update_client          name, country, currency, billing email, notes       clients w
--   write  public.admin_archive_client         archive, by its name typed in full                  clients w
--   write  public.admin_bring_back_client      take it out of the archive                          clients w
--   write  public.admin_add_client_brand       give it a brand                                     clients w
--   write  public.admin_change_client_brand_market   the market a brand of it opens under          clients w
--   write  public.admin_take_off_client_brand  take a brand off it                                 clients w
--   write  public.admin_set_brand_contact      who to write to about a brand of it                 clients w
--   write  public.admin_set_client_person_role the role of one of its people                       clients w
--   write  public.admin_remove_client_person   take one of its people off                          clients w
--   write  public.client_people_invite         its new person (services/client-people only)        clients w
--   write  public.client_people_resend         the same person asked again (the same service)      clients w
--
-- WHO. app_auth.require_staff('clients', 'w') first in every one, the read too (it holds people's addresses): today
-- the owner, operations and sales. Every refusal is 42501.
--
-- SOMEBODY ELSE SAVED FIRST. Each change takes what the screen showed (updated_at, the market, the role) and
-- answers PT409 when that is no longer so. The client's row is locked first, so two changes to one client wait for
-- each other. For its people the lock is also the one the AI Studio takes when a client's owner changes the team.
--
-- ACCESS IS NEVER CHANGED ON THE SIDE.
--   * A client is archived only when no contract of it runs and nobody of it can still open the AI Studio: both are
--     ended first, by their own act. Archiving is status 'ended', as in the current admin, so both show the same.
--   * Taking a brand off leaves the cars somebody picked for the client one by one (accounts.configurator_access)
--     as they are. The read says how many cars of a brand the Studio opens now, and whether they were picked.
--   * No contract, plan, exception, token or picked car is written here.
--
-- NOTHING IS LOST. A client is archived and a person is 'removed'; neither row is deleted. A brand's link is the one
-- row that goes, as today, and the history keeps it (its trigger is A4a's).
--
-- THE HISTORY. One ops.audit_log row for each change, about the client by its name. Country, currency and status before
-- and after; the names, the billing email, the notes and a brand's contact only by which changed, under "_changed"
-- (ADR 0031 decision 5); a person by id and role, never an address.
-- These rows are written by the functions themselves: no trigger is put on accounts.organisations, accounts.members
-- or ops.clients, which the current admin and the AI Studio write too. So they have no entry in
-- app_auth.audited_tables either, and somebody who may not see amounts reads who, what and which client, without the
-- values (app_auth.read_audit_log).
--
-- AMOUNTS. Somebody who may not see amounts doesn't get notes that hold one, and can't write over them either.
--
-- No table, column, policy, trigger or existing function is changed. Safe to run twice (supabase/tests/0078).
-- To take it back: drop the thirteen functions and app_auth's seven helpers.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('cle.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('cle.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. Helpers, for the functions below only.
-- =================================================================================================
create or replace function app_auth.client_history(p_action text, p_target text, p_entity text, p_id text, p_before jsonb, p_after jsonb)
returns void language sql volatile security definer set search_path = '' as $fn$
  insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, before, after, trace_id, area)
  values (auth.uid()::text, p_action, p_target, auth.uid(), p_entity, p_id, p_before, p_after,
          nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'clients');
$fn$;

-- The client, locked for the rest of the transaction. p_open: refuse one that is archived. NO KEY: a row that only
-- points at the client (a visit to the Studio, an invoice) isn't held up.
create or replace function app_auth.client_locked(p_org_id uuid, p_open boolean)
returns accounts.organisations language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v accounts.organisations;
begin
  if p_org_id is null then
    raise exception 'org_id is required' using errcode = '22023';
  end if;
  select * into v from accounts.organisations o where o.id = p_org_id for no key update;
  if not found then
    raise exception 'no such client' using errcode = 'PT404';
  end if;
  if p_open and v.status = 'ended' then
    raise exception 'this client is archived: bring it back first' using errcode = 'PT409';
  end if;
  return v;
end $fn$;

-- The text fields of a form, checked and trimmed: only the keys sent come back, an empty one as null.
-- p_spec: each allowed key with its longest length; 'notes' may have more than one line.
create or replace function app_auth.clean_fields(p_fields jsonb, p_spec jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $fn$
declare
  v_out jsonb := '{}';
  v_text text;
  f record;
begin
  if p_fields is null or pg_catalog.jsonb_typeof(p_fields) <> 'object' or p_fields = '{}' then
    raise exception 'nothing to save' using errcode = '22023';
  end if;
  for f in select e.key, e.value from pg_catalog.jsonb_each(p_fields) e loop
    if not p_spec ? f.key then
      raise exception 'a field that can''t be changed here' using errcode = '22023';
    end if;
    if pg_catalog.jsonb_typeof(f.value) not in ('string', 'null') then
      raise exception '% must be text or empty', f.key using errcode = '22023';
    end if;
    v_text := nullif(pg_catalog.btrim(f.value #>> '{}', E' \t\r\n'), '');
    if pg_catalog.length(v_text) > (p_spec ->> f.key)::integer then
      raise exception '% must be at most % characters', f.key, p_spec ->> f.key using errcode = '22023';
    end if;
    if v_text ~ '[[:cntrl:]]' and (f.key <> 'notes' or pg_catalog.translate(v_text, E'\t\r\n', '') ~ '[[:cntrl:]]') then
      raise exception '% must be on one line', f.key using errcode = '22023';
    end if;
    if f.key in ('billing_email', 'contact_email') and v_text !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
      raise exception '% must be an email address', f.key using errcode = '22023';
    end if;
    if f.key = 'name' and v_text is null then
      raise exception 'a client needs a name' using errcode = '22023';
    end if;
    if f.key = 'currency' and (v_text is null or v_text not in ('USD', 'EGP')) then
      raise exception 'currency must be USD or EGP' using errcode = '22023';
    end if;
    v_out := v_out || pg_catalog.jsonb_build_object(f.key, v_text);
  end loop;
  return v_out;
end $fn$;

-- The lock a client's owner takes in the AI Studio to change the team, so the two never take the last seat together.
create or replace function app_auth.client_team_lock(p_org_id uuid)
returns void language sql volatile set search_path = '' as $fn$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('accounts.studio_team:' || p_org_id::text, 0));
$fn$;

-- =================================================================================================
-- 2. What the forms start from. The page's own read (admin_client) stays as it is.
-- =================================================================================================
create or replace function public.admin_client_to_edit(p_org_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_money   boolean;
  v_org     accounts.organisations;
  v_notes   text;
  v_running boolean;
  v_people  bigint;
  v_picked  boolean;
begin
  perform 1 from app_auth.require_staff('clients', 'w');
  if p_org_id is null then
    raise exception 'org_id is required' using errcode = '22023';
  end if;
  select * into v_org from accounts.organisations o where o.id = p_org_id;
  if not found then
    raise exception 'no such client' using errcode = 'PT404';
  end if;
  v_money   := app_auth.can_see_money();
  v_notes   := app_auth.text_without_money(v_org.notes, v_money);
  v_running := exists (select 1 from accounts.subscriptions s where s.org_id = p_org_id and s.status not in ('ended', 'cancelled'));
  select pg_catalog.count(*) into v_people from accounts.members m where m.org_id = p_org_id and m.status <> 'removed';
  v_picked  := exists (select 1 from accounts.configurator_access a where a.org_id = p_org_id);

  return pg_catalog.jsonb_build_object(
    'client', pg_catalog.jsonb_build_object(
      'id', v_org.id, 'name', v_org.name, 'name_ar', v_org.name_ar, 'kind', v_org.kind, 'country', v_org.country,
      'currency', v_org.currency, 'billing_email', v_org.billing_email, 'notes', v_notes,
      'notes_withheld', v_org.notes is not null and v_notes is null, 'status', v_org.status, 'updated_at', v_org.updated_at),
    'currency_fixed', exists (select 1 from accounts.subscriptions s where s.org_id = p_org_id),
    'archived', v_org.status = 'ended',
    'contract_running', v_running,
    -- Why it can't be archived now; empty when it can.
    'archive_waits_for', pg_catalog.to_jsonb(pg_catalog.array_remove(array[
      case when v_org.kind = 'internal' then 'ours' end,
      case when v_running then 'contract' end,
      case when v_people > 0 then 'people' end], null)),
    -- studio_cars: the cars the AI Studio opens for the client through this brand now. picked: chosen one by one, so
    -- they stay open when the brand is taken off.
    'brands', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'brand_id', b.brand_id, 'market', b.market,
        'studio_cars', (select pg_catalog.count(*) from accounts.cars c
                         where c.live and c.brand_id = b.brand_id
                           and (not v_picked or exists (select 1 from accounts.configurator_access a
                                 where a.org_id = p_org_id and a.brand_id = c.brand_id and a.model_id = c.model_id))),
        'picked', v_picked,
        'contact', pg_catalog.jsonb_build_object(
          'contact_name', k.contact_name, 'contact_email', k.contact_email,
          'notes', app_auth.text_without_money(k.notes, v_money),
          'notes_withheld', k.notes is not null and app_auth.text_without_money(k.notes, v_money) is null,
          'updated_at', k.updated_at)) order by b.brand_id), '[]'::jsonb)
      from accounts.organisation_brands b left join ops.clients k on k.brand_id = b.brand_id where b.org_id = p_org_id),
    -- The configurator's brands that no client has.
    'free_brands', (select coalesce(pg_catalog.jsonb_agg(f.brand_id order by f.brand_id), '[]'::jsonb)
      from (select c.brand_id from accounts.cars c
            union select l.legacy_key from public.legacy_ids l where l.system = 'nmesis' and l.kind = 'brand') f
     where not exists (select 1 from accounts.organisation_brands b where b.brand_id = f.brand_id)),
    'people', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'user_id', p.user_id, 'name', p.name, 'email', p.email, 'role', p.role, 'status', p.status,
        'invited_at', p.invited_at, 'joined_at', p.joined_at, 'last_sign_in_at', p.last_sign_in_at)
        order by p.status, p.name, p.user_id), '[]'::jsonb)
      from accounts.people p where p.kind = 'member' and p.org_id = p_org_id and p.status <> 'removed'),
    'seats', accounts.seats(p_org_id));
end $fn$;

comment on function public.admin_client_to_edit(uuid) is
  'A16: one client as its forms need it, with its people''s addresses, for staff who may change clients at aal2.';

-- =================================================================================================
-- 3. The client.
-- =================================================================================================
create or replace function public.admin_add_client(p_fields jsonb, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v       jsonb;
  v_o     accounts.organisations;
  v_named text[];
begin
  perform 1 from app_auth.require_staff('clients', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  v := app_auth.clean_fields(p_fields, '{"name":160,"name_ar":160,"country":60,"currency":3,"billing_email":200,"notes":2000}');
  if not v ? 'name' then
    raise exception 'a client needs a name' using errcode = '22023';
  end if;
  -- One at a time, so the same name sent twice makes one client.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('admin.client_name', 0));
  if exists (select 1 from accounts.organisations o where pg_catalog.lower(pg_catalog.btrim(o.name)) = pg_catalog.lower(v ->> 'name')) then
    raise exception 'there is already a client with this name' using errcode = 'PT409';
  end if;
  insert into accounts.organisations (name, name_ar, kind, country, currency, billing_email, notes, status)
  values (v ->> 'name', v ->> 'name_ar', 'client', v ->> 'country', coalesce(v ->> 'currency', 'USD'),
          v ->> 'billing_email', v ->> 'notes', 'active')
  returning * into v_o;
  select pg_catalog.array_agg(k order by k) into v_named
    from pg_catalog.jsonb_object_keys(v) k where k in ('name', 'name_ar', 'billing_email', 'notes') and v ->> k is not null;
  perform app_auth.client_history('client.added', v_o.name, 'accounts.organisations', v_o.id::text, null,
    pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('country', v_o.country, 'currency', v_o.currency,
      'status', v_o.status, '_changed', v_named)));
  return pg_catalog.jsonb_build_object('id', v_o.id, 'updated_at', v_o.updated_at);
end $fn$;

comment on function public.admin_add_client(jsonb, text) is
  'A16: a new client, without a brand, a contract or people, for staff who may change clients at aal2.';

-- p_changes holds only what the person changed. currency stays once there has been a contract: its price, invoices and
-- top-ups are in it.
create or replace function public.admin_update_client(p_org_id uuid, p_changes jsonb, p_expected_updated_at timestamptz, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v        jsonb;
  v_was    jsonb;
  v_o      accounts.organisations;
  v_values text[];
  v_named  text[];
begin
  perform 1 from app_auth.require_staff('clients', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  v := app_auth.clean_fields(p_changes, '{"name":160,"name_ar":160,"country":60,"currency":3,"billing_email":200,"notes":2000}');
  v_o := app_auth.client_locked(p_org_id, true);
  if v_o.updated_at is distinct from p_expected_updated_at then
    raise exception 'somebody else changed this client first: look again' using errcode = 'PT409';
  end if;
  v_was := pg_catalog.to_jsonb(v_o);
  if v ? 'notes' and v_o.notes is not null and app_auth.text_without_money(v_o.notes, app_auth.can_see_money()) is null then
    raise exception 'these notes hold an amount you can''t see, so you can''t change them' using errcode = 'PT409';
  end if;
  -- What really changes.
  select pg_catalog.array_agg(k order by k) filter (where k in ('country', 'currency')),
         pg_catalog.array_agg(k order by k) filter (where k not in ('country', 'currency'))
    into v_values, v_named
    from pg_catalog.jsonb_object_keys(v) k where (v ->> k) is distinct from (v_was ->> k);
  if v_values is null and v_named is null then
    return pg_catalog.jsonb_build_object('id', p_org_id, 'updated_at', v_o.updated_at, 'changed', false);
  end if;
  if 'currency' = any (v_values) and exists (select 1 from accounts.subscriptions s where s.org_id = p_org_id) then
    raise exception 'the currency can''t change once there has been a contract' using errcode = 'PT409';
  end if;
  if 'name' = any (v_named) then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('admin.client_name', 0));
    if exists (select 1 from accounts.organisations o
                where o.id <> p_org_id and pg_catalog.lower(pg_catalog.btrim(o.name)) = pg_catalog.lower(v ->> 'name')) then
      raise exception 'there is already a client with this name' using errcode = 'PT409';
    end if;
  end if;
  update accounts.organisations o
     set name          = case when v ? 'name' then v ->> 'name' else o.name end,
         name_ar       = case when v ? 'name_ar' then v ->> 'name_ar' else o.name_ar end,
         country       = case when v ? 'country' then v ->> 'country' else o.country end,
         currency      = case when v ? 'currency' then v ->> 'currency' else o.currency end,
         billing_email = case when v ? 'billing_email' then v ->> 'billing_email' else o.billing_email end,
         notes         = case when v ? 'notes' then v ->> 'notes' else o.notes end
   where o.id = p_org_id returning * into v_o;
  perform app_auth.client_history('client.changed', v_o.name, 'accounts.organisations', p_org_id::text,
    (select pg_catalog.jsonb_object_agg(k, v_was -> k) from pg_catalog.unnest(v_values) k),
    coalesce((select pg_catalog.jsonb_object_agg(k, v -> k) from pg_catalog.unnest(v_values) k), '{}'::jsonb)
      || case when v_named is null then '{}'::jsonb else pg_catalog.jsonb_build_object('_changed', v_named) end);
  return pg_catalog.jsonb_build_object('id', p_org_id, 'updated_at', v_o.updated_at, 'changed', true);
end $fn$;

comment on function public.admin_update_client(uuid, jsonb, timestamptz, text) is
  'A16: a client''s name, country, currency, billing email and notes, for staff who may change clients at aal2. PT409 when somebody else changed it first.';

create or replace function public.admin_archive_client(p_org_id uuid, p_typed_name text, p_expected_updated_at timestamptz, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_o   accounts.organisations;
  v_was text;
begin
  perform 1 from app_auth.require_staff('clients', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if nullif(pg_catalog.btrim(p_typed_name), '') is null then
    raise exception 'type the client''s name to archive it' using errcode = '22023';
  end if;
  v_o := app_auth.client_locked(p_org_id, false);
  if v_o.kind = 'internal' then
    raise exception 'this is our own organisation, not a client: it can''t be archived' using errcode = 'PT409';
  end if;
  if v_o.status = 'ended' then
    raise exception 'this client is archived already' using errcode = 'PT409';
  end if;
  if v_o.updated_at is distinct from p_expected_updated_at then
    raise exception 'somebody else changed this client first: look again' using errcode = 'PT409';
  end if;
  if pg_catalog.btrim(p_typed_name) <> pg_catalog.btrim(v_o.name) then
    raise exception 'the name you typed is not this client''s name' using errcode = '22023';
  end if;
  perform app_auth.client_team_lock(p_org_id);
  if exists (select 1 from accounts.subscriptions s where s.org_id = p_org_id and s.status not in ('ended', 'cancelled')) then
    raise exception 'a contract of this client is still running: end it first' using errcode = 'PT409';
  end if;
  if exists (select 1 from accounts.members m where m.org_id = p_org_id and m.status <> 'removed') then
    raise exception 'people of this client can still open the AI Studio: take them off first' using errcode = 'PT409';
  end if;
  v_was := v_o.status;
  update accounts.organisations o set status = 'ended' where o.id = p_org_id returning * into v_o;
  perform app_auth.client_history('client.archived', v_o.name, 'accounts.organisations', p_org_id::text,
    pg_catalog.jsonb_build_object('status', v_was), '{"status":"ended"}');
  return pg_catalog.jsonb_build_object('id', p_org_id, 'status', v_o.status, 'updated_at', v_o.updated_at);
end $fn$;

comment on function public.admin_archive_client(uuid, text, timestamptz, text) is
  'A16: archives a client whose name is typed in full, once no contract runs and nobody of it can open the AI Studio, for staff who may change clients at aal2. Nothing is deleted.';

-- Back to how it stood when it was archived here; 'active' when the current admin archived it.
create or replace function public.admin_bring_back_client(p_org_id uuid, p_expected_updated_at timestamptz, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_o  accounts.organisations;
  v_to text;
begin
  perform 1 from app_auth.require_staff('clients', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  v_o := app_auth.client_locked(p_org_id, false);
  if v_o.status <> 'ended' then
    raise exception 'this client isn''t archived' using errcode = 'PT409';
  end if;
  if v_o.updated_at is distinct from p_expected_updated_at then
    raise exception 'somebody else changed this client first: look again' using errcode = 'PT409';
  end if;
  -- Only if that archiving is the row's last change (both times are its transaction's), so an older one never
  -- answers for a later one made in the current admin.
  select l.before ->> 'status' into v_to from ops.audit_log l
   where l.entity_type = 'accounts.organisations' and l.entity_id = p_org_id::text and l.action = 'client.archived' and l.at = v_o.updated_at
   order by l.id desc limit 1;
  v_to := case when v_to in ('active', 'trial', 'paused') then v_to else 'active' end;
  update accounts.organisations o set status = v_to where o.id = p_org_id returning * into v_o;
  perform app_auth.client_history('client.brought_back', v_o.name, 'accounts.organisations', p_org_id::text,
    '{"status":"ended"}', pg_catalog.jsonb_build_object('status', v_to));
  return pg_catalog.jsonb_build_object('id', p_org_id, 'status', v_o.status, 'updated_at', v_o.updated_at);
end $fn$;

comment on function public.admin_bring_back_client(uuid, timestamptz, text) is
  'A16: takes a client out of the archive, for staff who may change clients at aal2. It gets no contract, brand or person back that was taken off.';

-- =================================================================================================
-- 4. Its brands. The history is A4a's trigger on accounts.organisation_brands.
-- =================================================================================================
create or replace function app_auth.check_link_market(p_market text)
returns void language plpgsql immutable set search_path = '' as $fn$
begin
  if p_market is not null and (p_market !~ '^[a-z]{2,12}$' or p_market in ('internal', 'company', 'global')) then
    raise exception 'market must be 2 to 12 lowercase letters (a-z), and not internal, company or global' using errcode = '22023';
  end if;
end $fn$;

-- A brand of the configurator that has a car on the list the AI Studio reads, or that the catalogue's import knows.
create or replace function public.admin_add_client_brand(p_org_id uuid, p_brand_id text, p_market text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_holder uuid;
begin
  perform 1 from app_auth.require_staff('clients', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_brand_id is null or pg_catalog.length(p_brand_id) not between 1 and 200 then
    raise exception 'brand_id is required (1 to 200 characters)' using errcode = '22023';
  end if;
  perform app_auth.check_link_market(p_market);
  perform app_auth.client_locked(p_org_id, true);
  if not exists (select 1 from accounts.cars c where c.brand_id = p_brand_id)
     and not exists (select 1 from public.legacy_ids l where l.system = 'nmesis' and l.kind = 'brand' and l.legacy_key = p_brand_id) then
    raise exception 'no such brand' using errcode = 'PT404';
  end if;
  insert into accounts.organisation_brands (org_id, brand_id, market, added_by)
  values (p_org_id, p_brand_id, p_market, auth.uid()::text)
  on conflict do nothing;
  if not found then
    select b.org_id into v_holder from accounts.organisation_brands b where b.brand_id = p_brand_id;
    raise exception '%', case when v_holder = p_org_id then 'this client has this brand already'
      else 'another client has this brand: take it off them first' end using errcode = 'PT409';
  end if;
  return pg_catalog.jsonb_build_object('brand_id', p_brand_id, 'market', p_market);
end $fn$;

comment on function public.admin_add_client_brand(uuid, text, text, text) is
  'A16: gives a client a brand that no client has, for staff who may change clients at aal2.';

create or replace function public.admin_change_client_brand_market(p_org_id uuid, p_brand_id text, p_market text, p_expected_market text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_now text;
begin
  perform 1 from app_auth.require_staff('clients', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_brand_id is null then
    raise exception 'brand_id is required' using errcode = '22023';
  end if;
  perform app_auth.check_link_market(p_market);
  perform app_auth.client_locked(p_org_id, true);
  select b.market into v_now from accounts.organisation_brands b where b.org_id = p_org_id and b.brand_id = p_brand_id for update;
  if not found then
    raise exception 'this client doesn''t have this brand' using errcode = 'PT404';
  end if;
  if v_now is distinct from p_expected_market then
    raise exception 'somebody else changed this market first: look again' using errcode = 'PT409';
  end if;
  update accounts.organisation_brands b set market = p_market where b.org_id = p_org_id and b.brand_id = p_brand_id;
  return pg_catalog.jsonb_build_object('brand_id', p_brand_id, 'market', p_market, 'changed', v_now is distinct from p_market);
end $fn$;

comment on function public.admin_change_client_brand_market(uuid, text, text, text, text) is
  'A16: the market a client''s brand opens under in the AI Studio, for staff who may change clients at aal2. PT409 when somebody else changed it first.';

create or replace function public.admin_take_off_client_brand(p_org_id uuid, p_brand_id text, p_expected_market text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_now text;
begin
  perform 1 from app_auth.require_staff('clients', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_brand_id is null then
    raise exception 'brand_id is required' using errcode = '22023';
  end if;
  perform app_auth.client_locked(p_org_id, false);
  select b.market into v_now from accounts.organisation_brands b where b.org_id = p_org_id and b.brand_id = p_brand_id for update;
  if not found then
    raise exception 'this client doesn''t have this brand' using errcode = 'PT404';
  end if;
  if v_now is distinct from p_expected_market then
    raise exception 'somebody else changed this brand first: look again' using errcode = 'PT409';
  end if;
  delete from accounts.organisation_brands b where b.org_id = p_org_id and b.brand_id = p_brand_id;
  return pg_catalog.jsonb_build_object('brand_id', p_brand_id, 'taken_off', true);
end $fn$;

comment on function public.admin_take_off_client_brand(uuid, text, text, text) is
  'A16: takes a brand off a client, for staff who may change clients at aal2. The cars picked for the client one by one stay as they are.';

-- ops.clients: one row for a brand, made the first time. p_expected_updated_at is null when there was none.
create or replace function public.admin_set_brand_contact(p_org_id uuid, p_brand_id text, p_changes jsonb, p_expected_updated_at timestamptz, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v       jsonb;
  v_was   jsonb;
  v_row   ops.clients;
  v_named text[];
  v_who   text;
begin
  perform 1 from app_auth.require_staff('clients', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  v := app_auth.clean_fields(p_changes, '{"contact_name":160,"contact_email":200,"notes":2000}');
  if p_brand_id is null then
    raise exception 'brand_id is required' using errcode = '22023';
  end if;
  perform app_auth.client_locked(p_org_id, true);
  if not exists (select 1 from accounts.organisation_brands b where b.org_id = p_org_id and b.brand_id = p_brand_id) then
    raise exception 'this client doesn''t have this brand' using errcode = 'PT404';
  end if;
  select * into v_row from ops.clients k where k.brand_id = p_brand_id for update;
  if v_row.updated_at is distinct from p_expected_updated_at then
    raise exception 'somebody else changed this contact first: look again' using errcode = 'PT409';
  end if;
  if v ? 'notes' and v_row.notes is not null and app_auth.text_without_money(v_row.notes, app_auth.can_see_money()) is null then
    raise exception 'these notes hold an amount you can''t see, so you can''t change them' using errcode = 'PT409';
  end if;
  v_was := pg_catalog.to_jsonb(v_row);
  select pg_catalog.array_agg(k order by k) into v_named
    from pg_catalog.jsonb_object_keys(v) k where (v ->> k) is distinct from (v_was ->> k);
  if v_named is null then
    return pg_catalog.jsonb_build_object('brand_id', p_brand_id, 'updated_at', v_row.updated_at, 'changed', false);
  end if;
  -- The current admin shows who saved it last.
  select coalesce(p.display_name, 'the new admin') into v_who from public.profiles p where p.id = auth.uid();
  insert into ops.clients as k (brand_id, contact_name, contact_email, notes, updated_at, updated_by)
  values (p_brand_id, v ->> 'contact_name', v ->> 'contact_email', v ->> 'notes', pg_catalog.now(), v_who)
  on conflict (brand_id) do update
     set contact_name  = case when v ? 'contact_name' then excluded.contact_name else k.contact_name end,
         contact_email = case when v ? 'contact_email' then excluded.contact_email else k.contact_email end,
         notes         = case when v ? 'notes' then excluded.notes else k.notes end,
         updated_at = excluded.updated_at, updated_by = excluded.updated_by
  returning * into v_row;
  perform app_auth.client_history('client.contact_changed', p_brand_id, 'ops.clients', p_brand_id, null,
    pg_catalog.jsonb_build_object('_changed', v_named));
  return pg_catalog.jsonb_build_object('brand_id', p_brand_id, 'updated_at', v_row.updated_at, 'changed', true);
end $fn$;

comment on function public.admin_set_brand_contact(uuid, text, jsonb, timestamptz, text) is
  'A16: who to write to about a client''s brand, for staff who may change clients at aal2. PT409 when somebody else changed it first.';

-- =================================================================================================
-- 5. Its people. The rules are the AI Studio's own for a client's owner: an owner stays while others do.
-- =================================================================================================
-- The person, still on the client and as the screen showed them.
create or replace function app_auth.client_person_locked(p_org_id uuid, p_user_id uuid, p_expected_role text)
returns accounts.members language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v accounts.members;
begin
  if p_user_id is null then
    raise exception 'user_id is required' using errcode = '22023';
  end if;
  perform app_auth.client_team_lock(p_org_id);
  select * into v from accounts.members m where m.org_id = p_org_id and m.user_id = p_user_id and m.status <> 'removed' for update;
  if not found then
    raise exception 'this person isn''t on this client' using errcode = 'PT404';
  end if;
  if v.role is distinct from p_expected_role then
    raise exception 'somebody else changed this person first: look again' using errcode = 'PT409';
  end if;
  return v;
end $fn$;

create or replace function app_auth.last_client_owner(p_member accounts.members)
returns boolean language sql stable security definer set search_path = '' as $fn$
  select (p_member).role = 'owner' and (p_member).status = 'active'
     and not exists (select 1 from accounts.members m where m.org_id = (p_member).org_id and m.user_id <> (p_member).user_id
                      and m.role = 'owner' and m.status = 'active');
$fn$;

create or replace function public.admin_set_client_person_role(p_org_id uuid, p_user_id uuid, p_role text, p_expected_role text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_o accounts.organisations;
  v_m accounts.members;
begin
  perform 1 from app_auth.require_staff('clients', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_role is null or p_role not in ('owner', 'creator', 'viewer') then
    raise exception 'role must be owner, creator or viewer' using errcode = '22023';
  end if;
  v_o := app_auth.client_locked(p_org_id, true);
  v_m := app_auth.client_person_locked(p_org_id, p_user_id, p_expected_role);
  if v_m.role = p_role then
    return pg_catalog.jsonb_build_object('user_id', p_user_id, 'role', p_role, 'changed', false);
  end if;
  if app_auth.last_client_owner(v_m) then
    raise exception 'this is the client''s only owner: make somebody else an owner first' using errcode = 'PT409';
  end if;
  update accounts.members m set role = p_role where m.org_id = p_org_id and m.user_id = p_user_id;
  perform app_auth.client_history('client.person_role', v_o.name, 'accounts.members', p_org_id::text || ':' || p_user_id::text,
    pg_catalog.jsonb_build_object('role', v_m.role), pg_catalog.jsonb_build_object('role', p_role));
  return pg_catalog.jsonb_build_object('user_id', p_user_id, 'role', p_role, 'changed', true);
end $fn$;

comment on function public.admin_set_client_person_role(uuid, uuid, text, text, text) is
  'A16: what one of a client''s people may do in the AI Studio, for staff who may change clients at aal2.';

-- The row stays, as 'removed'. The person's account stays too: they may work for another client.
create or replace function public.admin_remove_client_person(p_org_id uuid, p_user_id uuid, p_expected_role text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_o accounts.organisations;
  v_m accounts.members;
begin
  perform 1 from app_auth.require_staff('clients', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  v_o := app_auth.client_locked(p_org_id, false);
  v_m := app_auth.client_person_locked(p_org_id, p_user_id, p_expected_role);
  if app_auth.last_client_owner(v_m)
     and exists (select 1 from accounts.members m where m.org_id = p_org_id and m.user_id <> p_user_id and m.status <> 'removed') then
    raise exception 'this is the client''s only owner: make somebody else an owner first' using errcode = 'PT409';
  end if;
  update accounts.members m set status = 'removed' where m.org_id = p_org_id and m.user_id = p_user_id;
  perform app_auth.client_history('client.person_removed', v_o.name, 'accounts.members', p_org_id::text || ':' || p_user_id::text,
    pg_catalog.jsonb_build_object('role', v_m.role, 'status', v_m.status), '{"status":"removed"}');
  return pg_catalog.jsonb_build_object('user_id', p_user_id, 'removed', true);
end $fn$;

comment on function public.admin_remove_client_person(uuid, uuid, text, text) is
  'A16: takes one of a client''s people off, which closes the AI Studio for them there, for staff who may change clients at aal2. The row stays.';

-- services/client-people calls this under the person's own token, and sends the email. By address, so what is saved is
-- always the account of the address that is written to. 'no_account': nothing is saved; the service has Auth make the
-- account (its invitation email) and calls again. arrived: they have an account that works, so they get a sign-in link.
create or replace function public.client_people_invite(p_org_id uuid, p_email text, p_role text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_o     accounts.organisations;
  v_email text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_email, '')));
  v_user  record;
  v_seats jsonb;
begin
  perform 1 from app_auth.require_staff('clients', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_role is null or p_role not in ('owner', 'creator', 'viewer') then
    raise exception 'role must be owner, creator or viewer' using errcode = '22023';
  end if;
  if pg_catalog.length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'email must be an email address' using errcode = '22023';
  end if;
  v_o := app_auth.client_locked(p_org_id, true);
  perform app_auth.client_team_lock(p_org_id);
  select u.id, u.email_confirmed_at is not null as arrived into v_user
    from auth.users u where pg_catalog.lower(u.email::text) = v_email order by u.created_at limit 1;
  if exists (select 1 from accounts.members m where m.org_id = p_org_id and m.user_id = v_user.id and m.status <> 'removed') then
    raise exception 'this person is on this client already' using errcode = 'PT409';
  end if;
  v_seats := accounts.seats(p_org_id);
  if pg_catalog.jsonb_typeof(v_seats -> 'allowed') = 'number' and (v_seats ->> 'used')::numeric >= (v_seats ->> 'allowed')::numeric then
    raise exception 'every seat of this client''s plan is taken (%): take somebody off first', v_seats ->> 'allowed' using errcode = 'PT409';
  end if;
  if v_user.id is null then
    return '{"result":"no_account"}';
  end if;
  insert into accounts.members (org_id, user_id, role, status, invited_by, invited_at, joined_at)
  values (p_org_id, v_user.id, p_role, 'invited', auth.uid()::text, pg_catalog.now(), null)
  on conflict (org_id, user_id) do update
     set role = excluded.role, status = 'invited', invited_by = excluded.invited_by, invited_at = excluded.invited_at, joined_at = null;
  perform app_auth.client_history('client.person_invited', v_o.name, 'accounts.members', p_org_id::text || ':' || v_user.id::text,
    null, pg_catalog.jsonb_build_object('role', p_role, 'status', 'invited'));
  return pg_catalog.jsonb_build_object('result', 'invited', 'user_id', v_user.id, 'role', p_role, 'arrived', v_user.arrived);
end $fn$;

comment on function public.client_people_invite(uuid, text, text, text) is
  'A16: puts a person on a client as invited, for services/client-people, which sends the email. Staff who may change clients at aal2.';

create or replace function public.client_people_resend(p_org_id uuid, p_user_id uuid, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_o accounts.organisations;
  v_m accounts.members;
  v_u record;
begin
  perform 1 from app_auth.require_staff('clients', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_user_id is null then
    raise exception 'user_id is required' using errcode = '22023';
  end if;
  v_o := app_auth.client_locked(p_org_id, true);
  select * into v_m from accounts.members m where m.org_id = p_org_id and m.user_id = p_user_id and m.status <> 'removed';
  if not found then
    raise exception 'this person isn''t on this client' using errcode = 'PT404';
  end if;
  if v_m.status <> 'invited' then
    raise exception 'this person has arrived already' using errcode = 'PT409';
  end if;
  select pg_catalog.lower(u.email::text) as email, u.email_confirmed_at is not null as arrived into v_u from auth.users u where u.id = p_user_id;
  if v_u.email is null then
    raise exception 'this person has no email address' using errcode = 'PT409';
  end if;
  perform app_auth.client_history('client.person_asked_again', v_o.name, 'accounts.members', p_org_id::text || ':' || p_user_id::text,
    null, pg_catalog.jsonb_build_object('role', v_m.role, 'status', 'invited'));
  return pg_catalog.jsonb_build_object('user_id', p_user_id, 'email', v_u.email, 'arrived', v_u.arrived);
end $fn$;

comment on function public.client_people_resend(uuid, uuid, text) is
  'A16: the address of a client''s invited person who hasn''t arrived, for services/client-people to write to again. Staff who may change clients at aal2.';

-- =================================================================================================
-- 6. Owners and EXECUTE, by name: the public ones for authenticated only, the helpers for their owner only.
-- =================================================================================================
alter function app_auth.client_history(text, text, text, text, jsonb, jsonb)               owner to postgres;
alter function app_auth.client_locked(uuid, boolean)                                       owner to postgres;
alter function app_auth.clean_fields(jsonb, jsonb)                                         owner to postgres;
alter function app_auth.client_team_lock(uuid)                                             owner to postgres;
alter function app_auth.check_link_market(text)                                            owner to postgres;
alter function app_auth.client_person_locked(uuid, uuid, text)                             owner to postgres;
alter function app_auth.last_client_owner(accounts.members)                                owner to postgres;
alter function public.admin_client_to_edit(uuid)                                           owner to postgres;
alter function public.admin_add_client(jsonb, text)                                        owner to postgres;
alter function public.admin_update_client(uuid, jsonb, timestamptz, text)                  owner to postgres;
alter function public.admin_archive_client(uuid, text, timestamptz, text)                  owner to postgres;
alter function public.admin_bring_back_client(uuid, timestamptz, text)                     owner to postgres;
alter function public.admin_add_client_brand(uuid, text, text, text)                       owner to postgres;
alter function public.admin_change_client_brand_market(uuid, text, text, text, text)       owner to postgres;
alter function public.admin_take_off_client_brand(uuid, text, text, text)                  owner to postgres;
alter function public.admin_set_brand_contact(uuid, text, jsonb, timestamptz, text)        owner to postgres;
alter function public.admin_set_client_person_role(uuid, uuid, text, text, text)           owner to postgres;
alter function public.admin_remove_client_person(uuid, uuid, text, text)                   owner to postgres;
alter function public.client_people_invite(uuid, text, text, text)                         owner to postgres;
alter function public.client_people_resend(uuid, uuid, text)                               owner to postgres;

revoke execute on function app_auth.client_history(text, text, text, text, jsonb, jsonb)   from public, anon, authenticated, service_role;
revoke execute on function app_auth.client_locked(uuid, boolean)                           from public, anon, authenticated, service_role;
revoke execute on function app_auth.clean_fields(jsonb, jsonb)                             from public, anon, authenticated, service_role;
revoke execute on function app_auth.client_team_lock(uuid)                                 from public, anon, authenticated, service_role;
revoke execute on function app_auth.check_link_market(text)                                from public, anon, authenticated, service_role;
revoke execute on function app_auth.client_person_locked(uuid, uuid, text)                 from public, anon, authenticated, service_role;
revoke execute on function app_auth.last_client_owner(accounts.members)                    from public, anon, authenticated, service_role;

revoke execute on function public.admin_client_to_edit(uuid)                                     from public, anon, service_role;
grant  execute on function public.admin_client_to_edit(uuid)                                     to authenticated;
revoke execute on function public.admin_add_client(jsonb, text)                                  from public, anon, service_role;
grant  execute on function public.admin_add_client(jsonb, text)                                  to authenticated;
revoke execute on function public.admin_update_client(uuid, jsonb, timestamptz, text)            from public, anon, service_role;
grant  execute on function public.admin_update_client(uuid, jsonb, timestamptz, text)            to authenticated;
revoke execute on function public.admin_archive_client(uuid, text, timestamptz, text)            from public, anon, service_role;
grant  execute on function public.admin_archive_client(uuid, text, timestamptz, text)            to authenticated;
revoke execute on function public.admin_bring_back_client(uuid, timestamptz, text)               from public, anon, service_role;
grant  execute on function public.admin_bring_back_client(uuid, timestamptz, text)               to authenticated;
revoke execute on function public.admin_add_client_brand(uuid, text, text, text)                 from public, anon, service_role;
grant  execute on function public.admin_add_client_brand(uuid, text, text, text)                 to authenticated;
revoke execute on function public.admin_change_client_brand_market(uuid, text, text, text, text) from public, anon, service_role;
grant  execute on function public.admin_change_client_brand_market(uuid, text, text, text, text) to authenticated;
revoke execute on function public.admin_take_off_client_brand(uuid, text, text, text)            from public, anon, service_role;
grant  execute on function public.admin_take_off_client_brand(uuid, text, text, text)            to authenticated;
revoke execute on function public.admin_set_brand_contact(uuid, text, jsonb, timestamptz, text)  from public, anon, service_role;
grant  execute on function public.admin_set_brand_contact(uuid, text, jsonb, timestamptz, text)  to authenticated;
revoke execute on function public.admin_set_client_person_role(uuid, uuid, text, text, text)     from public, anon, service_role;
grant  execute on function public.admin_set_client_person_role(uuid, uuid, text, text, text)     to authenticated;
revoke execute on function public.admin_remove_client_person(uuid, uuid, text, text)             from public, anon, service_role;
grant  execute on function public.admin_remove_client_person(uuid, uuid, text, text)             to authenticated;
revoke execute on function public.client_people_invite(uuid, text, text, text)                   from public, anon, service_role;
grant  execute on function public.client_people_invite(uuid, text, text, text)                   to authenticated;
revoke execute on function public.client_people_resend(uuid, uuid, text)                         from public, anon, service_role;
grant  execute on function public.client_people_resend(uuid, uuid, text)                         to authenticated;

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
  -- 7a. postgres reaches the tables past row-level security.
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  for t in
    select w.rel, w.priv, c.oid, c.relowner, c.relrowsecurity, c.relforcerowsecurity
      from (values ('accounts.organisations', 'SELECT'), ('accounts.organisations', 'INSERT'), ('accounts.organisations', 'UPDATE'),
                   ('accounts.organisation_brands', 'SELECT'), ('accounts.organisation_brands', 'INSERT'),
                   ('accounts.organisation_brands', 'UPDATE'), ('accounts.organisation_brands', 'DELETE'),
                   ('accounts.members', 'SELECT'), ('accounts.members', 'INSERT'), ('accounts.members', 'UPDATE'),
                   ('ops.clients', 'SELECT'), ('ops.clients', 'INSERT'), ('ops.clients', 'UPDATE'),
                   ('accounts.subscriptions', 'SELECT'), ('accounts.configurator_access', 'SELECT'), ('accounts.cars', 'SELECT'),
                   ('accounts.people', 'SELECT'), ('public.legacy_ids', 'SELECT'), ('auth.users', 'SELECT'),
                   ('ops.audit_log', 'INSERT')) w(rel, priv)
      left join pg_catalog.pg_class c on c.oid = pg_catalog.to_regclass(w.rel)
  loop
    if t.oid is null or not pg_catalog.has_table_privilege('postgres', t.oid, t.priv) then
      v_bad := v_bad || 'postgres lacks ' || t.priv || ' on ' || t.rel || '; ';
    elsif t.relrowsecurity and not v_bypass and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.rel || ' would hide rows from postgres; ';
    end if;
  end loop;
  -- 7b. Who may change clients, as the role table says.
  select v_bad || coalesce(string_agg(r.role::text || ' may change clients; ', ''), '') into v_bad
    from app_auth.role_area_access r where r.area = 'clients' and r.access = 'rw' and r.role not in ('superadmin', 'ops', 'sales');
  -- 7c. A change moves the client's updated_at, which is how "somebody else saved first" is seen; its brands have the history's trigger.
  if not exists (select 1 from pg_catalog.pg_trigger g where g.tgrelid = 'accounts.organisations'::pg_catalog.regclass
                  and g.tgname = 'organisations_set_updated_at' and g.tgenabled <> 'D') then
    v_bad := v_bad || 'accounts.organisations has no updated_at trigger; ';
  end if;
  if not exists (select 1 from pg_catalog.pg_trigger g where g.tgrelid = 'accounts.organisation_brands'::pg_catalog.regclass
                  and g.tgname = 'organisation_brands_audit' and g.tgenabled <> 'D') then
    v_bad := v_bad || 'accounts.organisation_brands has no history trigger; ';
  end if;
  -- 7d. Whose the functions are, their search_path, and who may run them.
  for f in
    select p.oid, n.nspname, p.oid::pg_catalog.regprocedure::text as sig, pg_catalog.pg_get_userbyid(p.proowner) as owner, p.prosecdef,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where (n.nspname = 'public' and p.proname in ('admin_client_to_edit', 'admin_add_client', 'admin_update_client', 'admin_archive_client',
              'admin_bring_back_client', 'admin_add_client_brand', 'admin_change_client_brand_market', 'admin_take_off_client_brand',
              'admin_set_brand_contact', 'admin_set_client_person_role', 'admin_remove_client_person', 'client_people_invite', 'client_people_resend'))
        or (n.nspname = 'app_auth' and p.proname in ('client_history', 'client_locked', 'clean_fields', 'client_team_lock',
              'check_link_market', 'client_person_locked', 'last_client_owner'))
  loop
    if f.owner <> 'postgres' or f.config <> 'search_path=""' or (f.nspname = 'public' and not f.prosecdef)
       or pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') <> (f.nspname = 'public') then
      v_bad := v_bad || f.sig || ' has another owner, search_path or EXECUTE; ';
    end if;
  end loop;
  -- 7e. DB-1's assert still holds.
  select v_bad || coalesce(string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; '), '')
    into v_bad from app_auth.adopted_exposure();
  if v_bad <> '' then
    raise exception 'clients edit: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 8. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('cle.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('cle.lock_timeout'), false);
