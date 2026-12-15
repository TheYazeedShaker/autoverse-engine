-- 20261215120000_staff_write_pattern.sql
-- A4a: the staff write pattern. docs/merge-map/decisions.md D8 (pattern C) and D9, ADR 0032 items
-- 11, 12 and 16, ADR 0031. Builds on A2's objects (profiles, app_auth.role_area_access,
-- app_auth.staff_may, app_auth.audit_row and ops.audit_log) without changing them.
--
-- What this does, in order:
--   0. a 1 s lock timeout and an empty search_path, restored at the end (as in DB-1 and since);
--   1. the three helpers every staff write calls, in this order:
--      - app_auth.require_staff(area, action): the one place that decides access. It raises unless
--        the caller is signed in at aal2, has an active staff profile and a role whose area allows
--        the action, and returns the caller's id and role;
--      - app_auth.take_staff_write(): a per-user rate limit, app_auth.staff_write_limit() writes a
--        minute (one constant), counted in app_auth.staff_write_hits. No timer and no cron: each
--        call clears the windows that have closed;
--      - app_auth.audit_context(trace_id): sets the trace id A2's audit trigger records next to the
--        actor (auth.uid(), which the trigger reads itself);
--   2. no table DML for browsers: INSERT, UPDATE, DELETE and TRUNCATE are revoked from PUBLIC, anon
--      and authenticated on every relation in public, and app_auth.browser_table_dml() lists any
--      that anon or authenticated still holds in public, accounts, ops, analytics, brochures or
--      catalog. Section 9 fails the migration on any finding. 2b: no TRUNCATE on leads,
--      lead_activities or invoices for anyone but postgres (TRUNCATE skips their row triggers);
--   3. soft delete (D8): deleted_at, deleted_by and archived_at on public.brands and public.models,
--      the two tables the admin deletes from up to A16. Every read policy on them hides a
--      soft-deleted row; public.admin_recycle_bin() is the staff read that shows them;
--   4. the audit trigger on public.brands, public.models and accounts.organisation_brands, with
--      their allow-lists, so every write through the RPCs below lands in ops.audit_log with its
--      actor;
--   5. the first RPCs: admin_soft_delete, admin_restore and admin_set_brand_link_market. EXECUTE to
--      authenticated only, by name;
--   6. app_auth.purge_soft_deleted(older_than): hard-deletes what was soft-deleted longer ago than
--      that, archives instead anything that something else still points at (leads, invoices,
--      events, consent texts, billing, keys, users, assets, or any slug-keyed row in the adopted
--      schemas), and returns counts. It is not scheduled: no cron, no timer. Only its owner
--      (postgres) can run it until the owner decides how it runs;
--   7. every new function: owner postgres, EXECUTE revoked from PUBLIC, anon (and, but for the
--      RPCs, authenticated and service_role);
--   8. DB-1's assert, as every later migration runs it;
--   9. the no-DML assert; then the settings from section 0 are restored.
--
-- Grants: EXECUTE on the four public functions to authenticated, by name. Nothing else is granted
-- to anyone: no table privilege to anon, authenticated or service_role, and nothing on the new
-- table. The RPCs run as their owner (SECURITY DEFINER), so they need no table grant.
--
-- Safe to run twice: columns, constraints, indexes, triggers and rows are created only when
-- missing; functions are replaced by identical ones; the policies are dropped and created again
-- with the same definitions. supabase/tests/0033 applies it a second time and compares.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('a4a.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('a4a.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1a. require_staff: the one access decision for staff writes (ADR 0032 items 2 and 12).
--     Every refusal is SQLSTATE 42501 (insufficient_privilege), with a message that says which
--     check failed: it describes only the caller, never another row. An area or action that
--     doesn't exist is a programming error: 22023 (invalid_parameter_value).
-- =================================================================================================
create or replace function app_auth.require_staff(p_area text, p_action text)
returns table (user_id uuid, role public.platform_role)
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_claims  jsonb := auth.jwt();
  v_uid     uuid;
  v_profile record;
begin
  if p_action is null or p_action not in ('r', 'w') then
    raise exception 'require_staff: action must be r or w' using errcode = '22023';
  end if;
  if p_area is null or not exists (select 1 from app_auth.staff_areas a where a.area = p_area) then
    raise exception 'require_staff: unknown area %', coalesce(p_area, 'null') using errcode = '22023';
  end if;

  if v_claims is null or pg_catalog.jsonb_typeof(v_claims) <> 'object' or v_claims = '{}'::jsonb then
    raise exception 'not allowed: no signed-in user' using errcode = '42501';
  end if;
  if (v_claims ->> 'role') is distinct from 'authenticated' then
    raise exception 'not allowed: only a signed-in user can do this' using errcode = '42501';
  end if;
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'not allowed: no signed-in user' using errcode = '42501';
  end if;
  -- A missing aal is never aal2.
  if (v_claims ->> 'aal') is distinct from 'aal2' then
    raise exception 'not allowed: two-step sign-in (aal2) is required' using errcode = '42501';
  end if;

  select p.platform_role, p.active into v_profile from public.profiles p where p.id = v_uid;
  if not found then
    raise exception 'not allowed: no staff profile' using errcode = '42501';
  end if;
  if not v_profile.active then
    raise exception 'not allowed: this account is switched off' using errcode = '42501';
  end if;
  if v_profile.platform_role is null then
    raise exception 'not allowed: not a staff member' using errcode = '42501';
  end if;
  -- A2's table decides; staff_may checks aal2 and active again, as every helper does.
  if app_auth.staff_may(p_area, p_action) is not true then
    raise exception 'not allowed: the % role cannot % in the % area', v_profile.platform_role,
      case p_action when 'w' then 'change things' else 'read' end, p_area
      using errcode = '42501';
  end if;

  user_id := v_uid;
  role := v_profile.platform_role;
  return next;
end $fn$;

-- =================================================================================================
-- 1b. The per-user write rate limit. One constant: staff_write_limit() writes per minute, per user.
--     A fixed one-minute window, counted in app_auth.staff_write_hits by user and window start.
--     The same call clears every window that has closed, so the table holds at most one row per
--     user who wrote this minute: no timer, no cron. Over the limit raises SQLSTATE PT429, which
--     PostgREST answers with HTTP 429; the raise rolls the count back, so the next call trips too
--     until the window closes.
--     What it counts: the writes that succeed. A call that fails after it (a bad argument, a
--     missing row, a row in the wrong state) rolls its count back with everything else, so failed
--     calls are not limited here. The callers are signed-in staff at aal2, whose every refusal is
--     also in the API's logs; A4b's admin-mutate limits attempts before they reach the database.
--     Not ADR 0032 item 12's app_auth.take_rate_limit (the capture limiter: a bucket name its
--     caller builds, a limit and window per call, a shared table pruned at random): this one takes
--     the user from the verified JWT itself, so no caller can pick another user's bucket, has one
--     constant, and clears closed windows on every call, as the A4a spec asks.
-- =================================================================================================
create table if not exists app_auth.staff_write_hits (
  user_id      uuid        not null,
  window_start timestamptz not null,
  hits         integer     not null check (hits > 0),
  primary key (user_id, window_start)
);
create index if not exists staff_write_hits_window_idx on app_auth.staff_write_hits (window_start);
alter table app_auth.staff_write_hits enable row level security;
revoke all on app_auth.staff_write_hits from public, anon, authenticated, service_role;

create or replace function app_auth.staff_write_limit()
returns integer language sql immutable set search_path = '' as $fn$
  select 60
$fn$;

create or replace function app_auth.take_staff_write()
returns integer
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_uid    uuid := auth.uid();
  v_window timestamptz := pg_catalog.date_trunc('minute', pg_catalog.now());
  v_hits   integer;
begin
  if v_uid is null then
    raise exception 'not allowed: no signed-in user' using errcode = '42501';
  end if;
  -- Closed windows: the caller's own always, anyone else's unless another writer holds the row
  -- (skip locked: no wait, no deadlock; a later call clears it).
  delete from app_auth.staff_write_hits h where h.user_id = v_uid and h.window_start < v_window;
  delete from app_auth.staff_write_hits h
   where h.ctid in (select o.ctid from app_auth.staff_write_hits o
                     where o.window_start < v_window for update skip locked);
  insert into app_auth.staff_write_hits as h (user_id, window_start, hits)
  values (v_uid, v_window, 1)
  on conflict (user_id, window_start) do update set hits = h.hits + 1
  returning h.hits into v_hits;
  if v_hits > app_auth.staff_write_limit() then
    raise exception 'too many changes: at most % a minute. Try again in a minute', app_auth.staff_write_limit()
      using errcode = 'PT429';
  end if;
  return v_hits;
end $fn$;

-- =================================================================================================
-- 1c. The audit context. A2's audit trigger (app_auth.audit_row) records the actor from auth.uid()
--     and the trace id from app.trace_id. This sets app.trace_id for the rest of the transaction:
--     the argument, or else the request's X-Trace-Id header; either is kept only if it matches
--     ADR 0013's pattern, else dropped (ADR 0031). It also refuses a write with no actor, so no
--     staff write is ever recorded without one. Returns the trace id kept, or null.
-- =================================================================================================
create or replace function app_auth.audit_context(p_trace_id text)
returns text
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_trace   text := p_trace_id;
  v_headers text := pg_catalog.current_setting('request.headers', true);
begin
  if auth.uid() is null then
    raise exception 'not allowed: a staff write needs its actor' using errcode = '42501';
  end if;
  if v_trace is null and v_headers is not null and v_headers <> ''
     and v_headers ~ '^\s*\{' then
    v_trace := v_headers::jsonb ->> 'x-trace-id';
  end if;
  if v_trace is null or v_trace !~ '^[A-Za-z0-9-]{8,64}$' then
    v_trace := null;
  end if;
  perform pg_catalog.set_config('app.trace_id', coalesce(v_trace, ''), true);
  return v_trace;
end $fn$;

-- =================================================================================================
-- 2. No table DML for browsers (ADR 0032 item 11). On the live project a new public table gives
--    anon and authenticated TRUNCATE (and REFERENCES, TRIGGER and MAINTAIN) by default, and CI's
--    local stack gives them everything; neither is wanted. So INSERT, UPDATE, DELETE and TRUNCATE
--    go from PUBLIC, anon and authenticated on every relation in public (a table-level revoke
--    takes the column-level grants with it). Reads are untouched. The four adopted schemas are
--    already closed to both roles by DB-1 (app_auth.adopted_exposure), and catalog is checked,
--    never changed here: a finding there fails the migration for the owner to look at.
-- =================================================================================================
do $revoke$
declare r record;
begin
  for r in
    select n.nspname, c.relname
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind in ('r', 'p', 'v', 'm', 'f')
       and exists (
         select 1 from (values ('anon'), ('authenticated')) x(r)
          where pg_catalog.has_table_privilege(x.r, c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE')
             or pg_catalog.has_any_column_privilege(x.r, c.oid, 'INSERT, UPDATE'))
     order by c.relname
  loop
    execute pg_catalog.format('revoke insert, update, delete, truncate on table %I.%I from public, anon, authenticated',
                              r.nspname, r.relname);
  end loop;
end
$revoke$;

-- =================================================================================================
-- 2b. No TRUNCATE on leads, lead_activities or invoices for anyone but their owner, postgres
--     (owner's instruction, 2026-12-15). TRUNCATE skips row triggers, so whoever holds it could
--     empty lead_activities past its append-only trigger, and empty leads and invoices, which are
--     never to be deleted, in one statement. The default privileges give it to the service role
--     (and to anon and authenticated, revoked above); nothing in the Engine truncates these
--     tables. Every grant of it is revoked, by grantee (with any it passed on), then asserted: no
--     role but postgres, a superuser or a role that acts as postgres holds it. A grant this
--     migration can't revoke (made by another grantor) fails it.
-- =================================================================================================
do $no_truncate$
declare
  r     record;
  v_bad text;
begin
  select pg_catalog.string_agg(c.oid::pg_catalog.regclass::text, ', ') into v_bad
    from pg_catalog.pg_class c
   where c.oid in ('public.leads'::pg_catalog.regclass, 'public.lead_activities'::pg_catalog.regclass,
                   'public.invoices'::pg_catalog.regclass)
     and c.relowner <> 'postgres'::pg_catalog.regrole;
  if v_bad is not null then
    raise exception 'A4a: % not owned by postgres', v_bad;
  end if;

  for r in
    select distinct c.oid::pg_catalog.regclass::text as rel, a.grantee
      from pg_catalog.pg_class c,
           lateral pg_catalog.aclexplode(coalesce(c.relacl, pg_catalog.acldefault('r', c.relowner))) a
     where c.oid in ('public.leads'::pg_catalog.regclass, 'public.lead_activities'::pg_catalog.regclass,
                     'public.invoices'::pg_catalog.regclass)
       and a.privilege_type = 'TRUNCATE'
       and a.grantee <> c.relowner
     order by 1, 2
  loop
    if r.grantee = 0 then
      execute pg_catalog.format('revoke truncate on table %s from public', r.rel);
    else
      -- cascade: also takes back any TRUNCATE this grantee passed on with a grant option.
      execute pg_catalog.format('revoke truncate on table %s from %I cascade', r.rel, pg_catalog.pg_get_userbyid(r.grantee));
    end if;
  end loop;

  select pg_catalog.string_agg(pg_catalog.format('%s on %s', ro.rolname, c.oid::pg_catalog.regclass), '; ')
    into v_bad
    from pg_catalog.pg_class c
    cross join pg_catalog.pg_roles ro
   where c.oid in ('public.leads'::pg_catalog.regclass, 'public.lead_activities'::pg_catalog.regclass,
                   'public.invoices'::pg_catalog.regclass)
     and ro.rolname <> 'postgres'
     and not ro.rolsuper
     and not pg_catalog.pg_has_role(ro.oid, 'postgres'::pg_catalog.regrole, 'USAGE')
     and pg_catalog.has_table_privilege(ro.oid, c.oid, 'TRUNCATE');
  if v_bad is not null then
    raise exception 'A4a: TRUNCATE is still held: %', v_bad;
  end if;
  raise notice 'A4a: no role but postgres can TRUNCATE public.leads, public.lead_activities or public.invoices';
end
$no_truncate$;

-- Every INSERT, UPDATE, DELETE or TRUNCATE that anon or authenticated can use, by effective
-- privilege (has_*_privilege: grants to PUBLIC and role memberships count, and so do column
-- grants), on a table, view, materialized view or foreign table in public, catalog, accounts, ops,
-- analytics or brochures. The AI Studio's own objects are skipped as DB-1 skips them: in the four
-- adopted schemas only what app_auth.adopted_exposure() reports is looked at, so the closed list
-- stays in one place (packages/db-baseline/studio-objects.json). A schema that doesn't exist (catalog
-- in CI) is skipped. Expected empty; the migration and test 0033 fail on any row.
create or replace function app_auth.browser_table_dml()
returns table (object_schema text, object_name text, grantee text, privilege text)
language sql stable set search_path = '' as $fn$
  with
  roles (r) as (values ('anon'::name), ('authenticated'::name)),
  privs (p, by_column) as (values ('INSERT', true), ('UPDATE', true), ('DELETE', false), ('TRUNCATE', false)),
  exposed_adopted as (
    select distinct e.object_schema, e.object_name
      from app_auth.adopted_exposure() e
     where e.finding = 'relation privilege'
  ),
  rels as (
    select c.oid, n.nspname::text as nsp, c.relname::text as rel
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where c.relkind in ('r', 'p', 'v', 'm', 'f')
       and (n.nspname in ('public', 'catalog')
            or exists (select 1 from exposed_adopted e
                        where e.object_schema = n.nspname and e.object_name = c.relname))
  )
  select x.nsp, x.rel, r.r::text, p.p
    from rels x cross join roles r cross join privs p
   where pg_catalog.has_table_privilege(r.r, x.oid, p.p)
      or (p.by_column and pg_catalog.has_any_column_privilege(r.r, x.oid, p.p))
   order by 1, 2, 3, 4
$fn$;

-- =================================================================================================
-- 3. Soft delete (D8; ADR 0032 item 16) on the two tables the admin deletes from up to A16: brands
--    (Configuration · All brands, then Brands I) and models (Configuration · Brand view, then
--    Catalog I). Trims, options, specs and media are edited inside a model and go with it; D26's
--    catalogue tables arrive with A10, which adds their own columns if their pages delete.
--    - deleted_at / deleted_by: set by admin_soft_delete, cleared by admin_restore;
--    - archived_at: set by app_auth.purge_soft_deleted instead of deleting a row that something else
--      still points at (section 6).
--      An archived row stays soft-deleted (hidden, in the recycle bin) and is never purged; it can
--      still be restored.
-- =================================================================================================
alter table public.brands
  add column if not exists deleted_at  timestamptz,
  add column if not exists deleted_by  uuid,
  add column if not exists archived_at timestamptz;
alter table public.models
  add column if not exists deleted_at  timestamptz,
  add column if not exists deleted_by  uuid,
  add column if not exists archived_at timestamptz;

-- The checks also hold the rule that keeps a deleted row off every public path: a deleted brand is
-- never live and a deleted model never published, whoever writes it (an RPC, the service role, the
-- SQL editor). public.showroom_catalog() and app_auth.resolve_public_caller() serve only a live
-- brand's published models, so they need no deleted_at test of their own.
do $constraints$
begin
  if not exists (select 1 from pg_catalog.pg_constraint
                  where conrelid = 'public.brands'::regclass and conname = 'brands_soft_delete_ck') then
    alter table public.brands add constraint brands_soft_delete_ck check (
      (deleted_by is null or deleted_at is not null) and (archived_at is null or deleted_at is not null)
      and (deleted_at is null or status <> 'live'));
  end if;
  if not exists (select 1 from pg_catalog.pg_constraint
                  where conrelid = 'public.models'::regclass and conname = 'models_soft_delete_ck') then
    alter table public.models add constraint models_soft_delete_ck check (
      (deleted_by is null or deleted_at is not null) and (archived_at is null or deleted_at is not null)
      and (deleted_at is null or publish_state <> 'published'));
  end if;
end
$constraints$;

create index if not exists brands_deleted_idx on public.brands (deleted_at) where deleted_at is not null;
create index if not exists models_deleted_idx on public.models (deleted_at) where deleted_at is not null;

-- Every read policy on the two tables hides a soft-deleted row: staff, the owning brand and
-- signed-in visitors alike. Otherwise the same as before. The recycle bin below is the only read
-- that shows them. (Anonymous visitors read through public.showroom_catalog(), which shows only a
-- live brand's published models; the checks above keep a deleted row from being either.)
drop policy if exists brands_staff_read on public.brands;
create policy brands_staff_read on public.brands
  for select using ((select app_auth.is_autoverse_staff()) and deleted_at is null);
drop policy if exists brands_own_read on public.brands;
create policy brands_own_read on public.brands
  for select using (id = (select app_auth.current_brand_id()) and deleted_at is null);

drop policy if exists models_staff_read on public.models;
create policy models_staff_read on public.models
  for select using ((select app_auth.is_autoverse_staff()) and deleted_at is null);
drop policy if exists models_brand_read on public.models;
create policy models_brand_read on public.models
  for select using (brand_id = (select app_auth.current_brand_id()) and deleted_at is null);
drop policy if exists models_public_read on public.models;
create policy models_public_read on public.models
  for select to authenticated using (
    publish_state = 'published' and (select app_auth.current_brand_id()) is null and deleted_at is null);

-- The entities a staff write may soft-delete or restore: a closed list, never a table name from
-- input. Each entity's area is the one its page belongs to (D7's table): brands are the clients
-- area ("Brands"), models the catalogue area ("Catalog I/II").
create or replace function app_auth.soft_delete_area(p_entity text)
returns text language sql immutable set search_path = '' as $fn$
  select case p_entity when 'brand' then 'clients' when 'model' then 'catalogue' end
$fn$;

-- The recycle bin: what is soft-deleted, for staff who can read the entity's area. Newest first.
-- purge_after is when app_auth.purge_soft_deleted's default (30 days) would take it, null once archived.
create or replace function public.admin_recycle_bin(p_entity text)
returns table (entity text, id uuid, brand_id uuid, slug text, label text, deleted_at timestamptz,
               deleted_by uuid, archived_at timestamptz, purge_after timestamptz)
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_area text := app_auth.soft_delete_area(p_entity);
begin
  if v_area is null then
    raise exception 'unknown entity: must be brand or model' using errcode = '22023';
  end if;
  perform 1 from app_auth.require_staff(v_area, 'r');

  if p_entity = 'brand' then
    return query
      select 'brand'::text, b.id, b.id, b.slug, b.name, b.deleted_at, b.deleted_by, b.archived_at,
             case when b.archived_at is null then b.deleted_at + interval '30 days' end
        from public.brands b
       where b.deleted_at is not null
       order by b.deleted_at desc, b.id;
  else
    return query
      select 'model'::text, m.id, m.brand_id, m.slug, m.name_en, m.deleted_at, m.deleted_by, m.archived_at,
             case when m.archived_at is null then m.deleted_at + interval '30 days' end
        from public.models m
       where m.deleted_at is not null
       order by m.deleted_at desc, m.id;
  end if;
end $fn$;

-- =================================================================================================
-- 4. The audit trigger (A2's app_auth.audit_row) on the tables these RPCs write, with their
--    allow-lists (ADR 0031 decision 5): names, people and free text are recorded by name only,
--    under "_changed" (brands.name, models.name_*, organisation_brands.added_by). None of these
--    columns is an amount.
-- =================================================================================================
insert into app_auth.audited_tables (entity_type, area, key_columns, value_columns) values
  ('public.brands', 'clients', array['id'],
     array['id', 'slug', 'status', 'tier', 'free_period_start', 'free_period_end', 'billing_state',
           'created_at', 'deleted_at', 'deleted_by', 'archived_at']),
  ('public.models', 'catalogue', array['id'],
     array['id', 'brand_id', 'slug', 'publish_state', 'order_index', 'created_at', 'updated_at',
           'deleted_at', 'deleted_by', 'archived_at']),
  ('accounts.organisation_brands', 'clients', array['org_id', 'brand_id'],
     array['org_id', 'brand_id', 'market', 'added_at'])
on conflict (entity_type) do nothing;

do $triggers$
begin
  if not exists (select 1 from pg_catalog.pg_trigger
                  where tgrelid = 'public.brands'::regclass and tgname = 'brands_audit') then
    create trigger brands_audit after insert or update or delete on public.brands
      for each row execute function app_auth.audit_row();
  end if;
  if not exists (select 1 from pg_catalog.pg_trigger
                  where tgrelid = 'public.models'::regclass and tgname = 'models_audit') then
    create trigger models_audit after insert or update or delete on public.models
      for each row execute function app_auth.audit_row();
  end if;
  if not exists (select 1 from pg_catalog.pg_trigger
                  where tgrelid = 'accounts.organisation_brands'::regclass and tgname = 'organisation_brands_audit') then
    create trigger organisation_brands_audit after insert or update or delete on accounts.organisation_brands
      for each row execute function app_auth.audit_row();
  end if;
end
$triggers$;

-- =================================================================================================
-- 5. The first RPCs (D8 pattern C). Each one, in this order: knows its entity from a closed list;
--    app_auth.require_staff(area, 'w'); app_auth.take_staff_write(); app_auth.audit_context();
--    validates its arguments; writes an allow-list of columns with no dynamic SQL; returns the
--    changed row. The audit trigger records the change with the caller as actor. Each takes an
--    optional trace id (else the X-Trace-Id header).
-- =================================================================================================

-- Soft-delete a brand or a model. Doing it again is a no-op that returns the row as it is. A live
-- brand or a published model is refused: unpublish it first (publishing has its own function).
create or replace function public.admin_soft_delete(p_entity text, p_id uuid, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_area  text := app_auth.soft_delete_area(p_entity);
  v_actor uuid;
  v_row   jsonb;
begin
  if v_area is null then
    raise exception 'unknown entity: must be brand or model' using errcode = '22023';
  end if;
  select s.user_id into v_actor from app_auth.require_staff(v_area, 'w') s;
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_id is null then
    raise exception 'id is required' using errcode = '22023';
  end if;

  if p_entity = 'brand' then
    declare b public.brands%rowtype;
    begin
      select * into b from public.brands x where x.id = p_id for update;
      if not found then
        raise exception 'no such brand' using errcode = 'PT404';
      end if;
      if b.deleted_at is null then
        if b.status = 'live' then
          raise exception 'this brand is live: pause it before deleting it' using errcode = 'PT409';
        end if;
        update public.brands x set deleted_at = pg_catalog.now(), deleted_by = v_actor
         where x.id = p_id returning pg_catalog.to_jsonb(x.*) into v_row;
      else
        v_row := pg_catalog.to_jsonb(b);
      end if;
    end;
  else
    declare m public.models%rowtype;
    begin
      select * into m from public.models x where x.id = p_id for update;
      if not found then
        raise exception 'no such model' using errcode = 'PT404';
      end if;
      if m.deleted_at is null then
        if m.publish_state = 'published' then
          raise exception 'this model is published: unpublish it before deleting it' using errcode = 'PT409';
        end if;
        update public.models x set deleted_at = pg_catalog.now(), deleted_by = v_actor
         where x.id = p_id returning pg_catalog.to_jsonb(x.*) into v_row;
      else
        v_row := pg_catalog.to_jsonb(m);
      end if;
    end;
  end if;
  return v_row;
end $fn$;

-- Bring a brand or a model back from the recycle bin, archived or not. Doing it again is a no-op
-- that returns the row as it is. A model whose brand is in the bin is refused: restore the brand
-- first.
create or replace function public.admin_restore(p_entity text, p_id uuid, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_area text := app_auth.soft_delete_area(p_entity);
  v_row  jsonb;
begin
  if v_area is null then
    raise exception 'unknown entity: must be brand or model' using errcode = '22023';
  end if;
  perform 1 from app_auth.require_staff(v_area, 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_id is null then
    raise exception 'id is required' using errcode = '22023';
  end if;

  if p_entity = 'brand' then
    declare b public.brands%rowtype;
    begin
      select * into b from public.brands x where x.id = p_id for update;
      if not found then
        raise exception 'no such brand' using errcode = 'PT404';
      end if;
      if b.deleted_at is not null then
        update public.brands x set deleted_at = null, deleted_by = null, archived_at = null
         where x.id = p_id returning pg_catalog.to_jsonb(x.*) into v_row;
      else
        v_row := pg_catalog.to_jsonb(b);
      end if;
    end;
  else
    declare m public.models%rowtype;
    begin
      select * into m from public.models x where x.id = p_id for update;
      if not found then
        raise exception 'no such model' using errcode = 'PT404';
      end if;
      if m.deleted_at is not null then
        -- The brand row is locked so it can't be soft-deleted between this test and the update.
        if (select b.deleted_at from public.brands b where b.id = m.brand_id for share) is not null then
          raise exception 'this model''s brand is deleted: restore the brand first' using errcode = 'PT409';
        end if;
        update public.models x set deleted_at = null, deleted_by = null, archived_at = null
         where x.id = p_id returning pg_catalog.to_jsonb(x.*) into v_row;
      else
        v_row := pg_catalog.to_jsonb(m);
      end if;
    end;
  end if;
  return v_row;
end $fn$;

-- Set (or clear, with null) the market on a client company's brand link
-- (accounts.organisation_brands.market, from 20261214120000_brand_link_market.sql). The rule is
-- its check constraint's: null, or 2 to 12 lowercase ASCII letters that are not internal, company
-- or global. Checked here first, for a clear message. Needs the clients area ("Brands").
create or replace function public.admin_set_brand_link_market(
  p_organisation_id uuid, p_brand_id text, p_market text, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_row jsonb;
begin
  perform 1 from app_auth.require_staff('clients', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_organisation_id is null then
    raise exception 'organisation_id is required' using errcode = '22023';
  end if;
  if p_brand_id is null or pg_catalog.length(p_brand_id) not between 1 and 200 then
    raise exception 'brand_id is required (1 to 200 characters)' using errcode = '22023';
  end if;
  if p_market is not null
     and (p_market !~ '^[a-z]{2,12}$' or p_market in ('internal', 'company', 'global')) then
    raise exception 'market must be 2 to 12 lowercase letters (a-z), and not internal, company or global'
      using errcode = '22023';
  end if;

  perform 1 from accounts.organisation_brands ob
   where ob.org_id = p_organisation_id and ob.brand_id = p_brand_id
   for update;
  if not found then
    raise exception 'no such brand link' using errcode = 'PT404';
  end if;
  update accounts.organisation_brands ob set market = p_market
   where ob.org_id = p_organisation_id and ob.brand_id = p_brand_id
  returning pg_catalog.to_jsonb(ob.*) into v_row;
  return v_row;
end $fn$;

-- =================================================================================================
-- 6. The purge rule (D8; ADR 0032 item 16). Hard-deletes every brand and model soft-deleted longer
--    ago than older_than (default 30 days), except one that must be kept, which it archives
--    instead (archived_at), so it is never looked at again. A row is kept when anything that
--    outlives it points at it:
--    - leads (public.leads; for a model, on it or one of its trims) and invoices (public.invoices;
--      a model has none of its own). Leads and invoices are never deleted;
--    - captured events and consent texts, which are never deleted (a delete of either raises);
--    - for a brand: subscriptions (billing history), publishable keys (kept so a leaked key's
--      history stays visible), brand users (profiles.brand_id) and assets (whose files are in
--      storage, which a row delete would leave behind); for a model: its assets;
--    - any row in the adopted schemas (accounts, analytics, brochures, ops) keyed by the brand's
--      slug, and for a model by brand and model slug: legacy leads, client-company links (and so
--      their invoices), brochures, analytics, health checks. Those have no foreign key, so a
--      delete would leave them behind and free the slug, and a new brand given the same slug would
--      inherit another client's links. app_auth.slug_rows_elsewhere() looks them up from the
--      catalogue, so a table added later is covered too. Archived, the row keeps its slug, and
--      the unique constraint keeps it from being reused.
--    Models go first, then brands (whose delete takes their remaining models with it; a brand is
--    kept when any of its models would be). Returns one row per entity with what it deleted and
--    archived.
--    In app_auth, not ops: the drift check can't vet a function in an adopted schema yet
--    (packages/db-baseline/src/later-objects.mjs), and app_auth is never exposed.
--    Not scheduled: no cron, no timer. Only its owner (postgres) can run it, from the SQL editor,
--    until the owner decides when and how it runs. Its deletes are audited with the server as
--    actor.
-- =================================================================================================
-- True when a base table in accounts, analytics, brochures or ops has a row whose brand_id (text or
-- varchar) is p_brand_slug (and, when p_model_slug is given, whose model_id is p_model_slug). The
-- table and column names come from the catalogue, quoted with %I; the slugs are bound parameters.
-- Fails closed: it raises, rather than answer false, for a table whose rows it can't all see (no
-- SELECT, or row-level security that applies to the caller), so a purge never deletes a brand or
-- model because a pointer to it was hidden.
create or replace function app_auth.slug_rows_elsewhere(p_brand_slug text, p_model_slug text default null)
returns boolean
language plpgsql stable set search_path = '' as $fn$
declare
  t      record;
  found  boolean;
  v_me   oid := (select r.oid from pg_catalog.pg_roles r where r.rolname = current_user);
  v_bypass boolean := (select r.rolbypassrls or r.rolsuper from pg_catalog.pg_roles r where r.rolname = current_user);
begin
  if p_brand_slug is null then
    raise exception 'a brand slug is required' using errcode = '22023';
  end if;
  for t in
    select c.oid, n.nspname, c.relname, c.relowner, c.relrowsecurity, c.relforcerowsecurity
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('accounts', 'analytics', 'brochures', 'ops')
       and c.relkind in ('r', 'p')
       and exists (select 1 from pg_catalog.pg_attribute a
                    where a.attrelid = c.oid and a.attname = 'brand_id' and a.attnum > 0 and not a.attisdropped
                      and a.atttypid in ('text'::pg_catalog.regtype, 'character varying'::pg_catalog.regtype))
       and (p_model_slug is null
            or exists (select 1 from pg_catalog.pg_attribute a
                       where a.attrelid = c.oid and a.attname = 'model_id' and a.attnum > 0 and not a.attisdropped
                         and a.atttypid in ('text'::pg_catalog.regtype, 'character varying'::pg_catalog.regtype)))
     order by n.nspname, c.relname
  loop
    if not pg_catalog.has_table_privilege(t.oid, 'SELECT') then
      raise exception 'the purge can''t read %.% to check for rows keyed by a slug', t.nspname, t.relname
        using errcode = '42501';
    end if;
    if t.relrowsecurity and not v_bypass and (t.relowner <> v_me or t.relforcerowsecurity) then
      raise exception 'row-level security on %.% would hide rows keyed by a slug from the purge', t.nspname, t.relname
        using errcode = '42501';
    end if;
    if p_model_slug is null then
      execute pg_catalog.format('select exists (select 1 from %I.%I where brand_id::text = $1)', t.nspname, t.relname)
         into found using p_brand_slug;
    else
      execute pg_catalog.format('select exists (select 1 from %I.%I where brand_id::text = $1 and model_id::text = $2)',
                                t.nspname, t.relname)
         into found using p_brand_slug, p_model_slug;
    end if;
    if found then
      return true;
    end if;
  end loop;
  return false;
end $fn$;

create or replace function app_auth.purge_soft_deleted(older_than interval default '30 days')
returns table (entity text, deleted bigint, archived bigint)
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_cutoff     timestamptz;
  v_m_deleted  bigint := 0;
  v_m_archived bigint := 0;
  v_b_deleted  bigint := 0;
  v_b_archived bigint := 0;
  r            record;
begin
  if older_than is null or older_than < interval '1 day' then
    raise exception 'older_than must be at least 1 day' using errcode = '22023';
  end if;
  v_cutoff := pg_catalog.now() - older_than;

  for r in
    select m.id,
           (exists (select 1 from public.leads l where l.model_id = m.id)
            or exists (select 1 from public.leads l join public.trims t on t.id = l.trim_id where t.model_id = m.id)
            or exists (select 1 from public.events e where e.model_id = m.id)
            or exists (select 1 from public.events e join public.trims t on t.id = e.trim_id where t.model_id = m.id)
            or exists (select 1 from public.assets a where a.model_id = m.id)
            or app_auth.slug_rows_elsewhere(b.slug, m.slug)) as keep
      from public.models m
      join public.brands b on b.id = m.brand_id
     where m.deleted_at < v_cutoff and m.archived_at is null
     order by m.deleted_at, m.id
       for update of m
  loop
    if r.keep then
      update public.models x set archived_at = pg_catalog.now() where x.id = r.id;
      v_m_archived := v_m_archived + 1;
    else
      delete from public.models x where x.id = r.id;
      v_m_deleted := v_m_deleted + 1;
    end if;
  end loop;

  for r in
    select b.id,
           (exists (select 1 from public.leads l where l.brand_id = b.id)
            or exists (select 1 from public.invoices i where i.brand_id = b.id)
            or exists (select 1 from public.events e where e.brand_id = b.id)
            or exists (select 1 from public.consent_texts c where c.brand_id = b.id)
            or exists (select 1 from public.subscriptions s where s.brand_id = b.id)
            or exists (select 1 from public.brand_publishable_keys k where k.brand_id = b.id)
            or exists (select 1 from public.profiles p where p.brand_id = b.id)
            or exists (select 1 from public.assets a where a.brand_id = b.id)
            or exists (select 1 from public.models m where m.brand_id = b.id and m.archived_at is not null)
            or app_auth.slug_rows_elsewhere(b.slug)) as keep
      from public.brands b
     where b.deleted_at < v_cutoff and b.archived_at is null
     order by b.deleted_at, b.id
       for update of b
  loop
    if r.keep then
      update public.brands x set archived_at = pg_catalog.now() where x.id = r.id;
      v_b_archived := v_b_archived + 1;
    else
      delete from public.brands x where x.id = r.id;
      v_b_deleted := v_b_deleted + 1;
    end if;
  end loop;

  entity := 'model'; deleted := v_m_deleted; archived := v_m_archived; return next;
  entity := 'brand'; deleted := v_b_deleted; archived := v_b_archived; return next;
end $fn$;

-- =================================================================================================
-- 7. Owners and EXECUTE. Every function above is owned by postgres. The four public RPCs: EXECUTE
--    to authenticated only, by name. Everything else: nobody but the owner (the RPCs run as it).
-- =================================================================================================
alter function app_auth.require_staff(text, text)                          owner to postgres;
alter function app_auth.staff_write_limit()                                owner to postgres;
alter function app_auth.take_staff_write()                                 owner to postgres;
alter function app_auth.audit_context(text)                                owner to postgres;
alter function app_auth.browser_table_dml()                                owner to postgres;
alter function app_auth.soft_delete_area(text)                             owner to postgres;
alter function public.admin_recycle_bin(text)                              owner to postgres;
alter function public.admin_soft_delete(text, uuid, text)                  owner to postgres;
alter function public.admin_restore(text, uuid, text)                      owner to postgres;
alter function public.admin_set_brand_link_market(uuid, text, text, text)  owner to postgres;
alter function app_auth.slug_rows_elsewhere(text, text)                    owner to postgres;
alter function app_auth.purge_soft_deleted(interval)                       owner to postgres;
alter table app_auth.staff_write_hits                                      owner to postgres;

revoke execute on function app_auth.require_staff(text, text)      from public, anon, authenticated, service_role;
revoke execute on function app_auth.staff_write_limit()            from public, anon, authenticated, service_role;
revoke execute on function app_auth.take_staff_write()             from public, anon, authenticated, service_role;
revoke execute on function app_auth.audit_context(text)            from public, anon, authenticated, service_role;
revoke execute on function app_auth.browser_table_dml()            from public, anon, authenticated, service_role;
revoke execute on function app_auth.soft_delete_area(text)         from public, anon, authenticated, service_role;
revoke execute on function app_auth.slug_rows_elsewhere(text, text) from public, anon, authenticated, service_role;
revoke execute on function app_auth.purge_soft_deleted(interval)   from public, anon, authenticated, service_role;

revoke execute on function public.admin_recycle_bin(text)                             from public, anon, service_role;
revoke execute on function public.admin_soft_delete(text, uuid, text)                 from public, anon, service_role;
revoke execute on function public.admin_restore(text, uuid, text)                     from public, anon, service_role;
revoke execute on function public.admin_set_brand_link_market(uuid, text, text, text) from public, anon, service_role;
grant  execute on function public.admin_recycle_bin(text)                             to authenticated;
grant  execute on function public.admin_soft_delete(text, uuid, text)                 to authenticated;
grant  execute on function public.admin_restore(text, uuid, text)                     to authenticated;
grant  execute on function public.admin_set_brand_link_market(uuid, text, text, text) to authenticated;

-- =================================================================================================
-- 8. DB-1's assert still holds: nothing in the four adopted schemas is usable by anon or
--    authenticated (the new function in ops and trigger on accounts included).
-- =================================================================================================
do $$
declare bad text;
begin
  select string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; ')
    into bad from app_auth.adopted_exposure();
  if bad is not null then
    raise exception 'A4a: the adopted schemas are exposed: %', bad;
  end if;
end $$;

-- =================================================================================================
-- 9. The no-DML assert: anon and authenticated hold no INSERT, UPDATE, DELETE or TRUNCATE on any
--    table in public, accounts, ops, analytics, brochures or catalog. Then restore the settings.
-- =================================================================================================
do $$
declare
  v record;
  n integer := 0;
begin
  for v in select * from app_auth.browser_table_dml() loop
    raise warning 'A4a no-DML assert: % holds % on %.%', v.grantee, v.privilege, v.object_schema, v.object_name;
    n := n + 1;
  end loop;
  if n > 0 then
    raise exception 'A4a no-DML assert: % table privilege(s) let a browser write (anon or authenticated)', n;
  end if;
  raise notice 'A4a no-DML assert: anon and authenticated hold no INSERT, UPDATE, DELETE or TRUNCATE on any table in public, accounts, ops, analytics, brochures or catalog';
end $$;

select pg_catalog.set_config('search_path', pg_catalog.current_setting('a4a.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('a4a.lock_timeout'), false);
