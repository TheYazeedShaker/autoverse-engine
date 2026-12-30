-- 20261231290000_staff_links.sql
-- The links we hand out, for the admin's Links page (owner, 2026-12-30; ADR 0032, D7's table).
--
--   public.staff_links                 NEW: one row for each link: what it is, for whom, and in which place
--   public.staff_link_checks           NEW: whether each answered the last time somebody asked
--   public.admin_staff_links           the links this person may see                      overview r
--   public.admin_save_staff_link       adds one, or changes one, and puts it in its place brochures w
--   public.admin_hide_staff_link       hides one, or shows it again                       brochures w
--   public.admin_staff_links_checked   keeps what a check found                           overview r
--
-- WHO. No new area: the overview is read by all ten roles, and the brochures area is changed by owner, ops and
-- marketing, which is who looks after the links. Each function checks app_auth.require_staff first (aal2, an
-- active staff profile; every refusal 42501), then its arguments (22023), then the row (PT404, PT409).
--
-- A LINK FOR SOME ROLES ONLY is seen by those and by the owner. Being able to change links doesn't show it: to
-- anybody else, in every function, it is a link that isn't there (PT404), also by its id. roles = superadmin
-- alone is "Only the owner". A hidden link is for who may change links, and of those only who may see it.
-- Nobody but the owner saves a link that they then couldn't see. One address is there once among the links a
-- person sees: if it is also a link they can't see, they may add their own, because a refusal would tell them.
--
-- THE ADDRESS is https, with a name and not a number for a host, no port, user or password. The admin's server
-- asks only addresses that are in this table. An address and the words are recorded in the audit log as
-- "changed", never by value: a link can be for some roles only, and the log is read by more.
--
-- NOBODY SAVES OVER SOMEBODY ELSE: a change names the row's updated_at as the person saw it.
--
-- NO ROW IS IN THIS FILE: the repository is public. The real list is a one-time file kept outside it.
-- Additive only. Safe to run twice (supabase/tests/0069). To take it back: drop the four functions, then the
-- two tables, then the row of app_auth.audited_tables.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('slk.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('slk.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The tables. Closed to every API role: read and written through the functions only.
-- =================================================================================================
create table if not exists public.staff_links (
  id         uuid primary key default pg_catalog.gen_random_uuid(),
  link_group text not null,
  place      numeric not null,
  name       text not null,
  purpose    text not null,
  audience   text not null,
  languages  text[] not null default '{}',
  url        text not null,
  access     text not null default 'open',
  offline    boolean not null default false,
  hidden     boolean not null default false,
  roles      public.platform_role[],
  counted_as text,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint staff_links_group_ck check (link_group in ('send', 'demos', 'products', 'team')),
  constraint staff_links_access_ck check (access in ('open', 'password', 'sign_in')),
  constraint staff_links_name_ck check (pg_catalog.length(name) between 1 and 80),
  constraint staff_links_purpose_ck check (pg_catalog.length(purpose) between 1 and 200),
  constraint staff_links_audience_ck check (pg_catalog.length(audience) between 1 and 80),
  constraint staff_links_languages_ck check (pg_catalog.cardinality(languages) <= 20 and pg_catalog.array_to_string(languages, ',', '?') ~ '^([a-z]{2}(,[a-z]{2})*)?$'),
  constraint staff_links_url_ck check (pg_catalog.length(url) <= 500 and url ~* '^https://([a-z0-9]([a-z0-9-]*[a-z0-9])?[.])+[a-z]{2,}([/?#][^[:space:]]*)?$'),
  constraint staff_links_roles_ck check (roles is null or (pg_catalog.cardinality(roles) between 1 and 10 and pg_catalog.array_position(roles, null) is null)),
  constraint staff_links_counted_ck check (counted_as ~ '^[a-z]+( [a-z]+)?$' and pg_catalog.length(counted_as) <= 40)
);
-- Not unique: see the header. The save checks it, one save at a time.
create index if not exists staff_links_url_idx on public.staff_links (url);
create index if not exists staff_links_place_idx on public.staff_links (link_group, place);

create table if not exists public.staff_link_checks (
  link_id uuid primary key references public.staff_links (id) on delete cascade,
  ok      boolean not null,
  at      timestamptz not null
);

alter table public.staff_links       enable row level security;
alter table public.staff_link_checks enable row level security;
alter table public.staff_links       owner to postgres;
alter table public.staff_link_checks owner to postgres;
revoke all on table public.staff_links       from public, anon, authenticated, service_role;
revoke all on table public.staff_link_checks from public, anon, authenticated, service_role;

comment on table public.staff_links is
  'The links the team hands out, for the admin''s Links page. Read and written through functions only.';
comment on column public.staff_links.roles is 'Who sees it, with the owner. Null: everybody who may open the admin.';
comment on column public.staff_links.place is 'Its order in the group. A link put between two others gets the middle of theirs.';
comment on column public.staff_links.counted_as is 'Which pages of Analytics'' "Our pages" count its visits: a group, or a group and one page. Null: nothing does.';
comment on table public.staff_link_checks is
  'Whether each link answered the last time somebody pressed "Check now". Not audited: it changes nothing.';

insert into app_auth.audited_tables (entity_type, area, key_columns, value_columns) values
  ('public.staff_links', 'brochures', array['id'],
     array['id', 'link_group', 'languages', 'access', 'offline', 'hidden', 'roles', 'counted_as'])
on conflict (entity_type) do nothing;
do $triggers$
begin
  if not exists (select 1 from pg_catalog.pg_trigger where tgrelid = 'public.staff_links'::pg_catalog.regclass and tgname = 'staff_links_audit') then
    create trigger staff_links_audit after insert or update or delete on public.staff_links
      for each row execute function app_auth.audit_row();
  end if;
end
$triggers$;

-- =================================================================================================
-- 2. The read: { can_change, links }, in order. Only somebody who may change links gets hidden and roles.
-- =================================================================================================
create or replace function public.admin_staff_links()
returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_role   public.platform_role;
  v_change boolean;
  v_links  jsonb;
begin
  select s.role into v_role from app_auth.require_staff('overview', 'r') s;
  v_change := app_auth.can_write('brochures');
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', l.id, 'group', l.link_group, 'name', l.name, 'purpose', l.purpose, 'audience', l.audience,
           'languages', l.languages, 'url', l.url, 'access', l.access, 'offline', l.offline,
           'hidden', l.hidden, 'roles', case when v_change then l.roles end, 'counted_as', l.counted_as,
           'updated_at', l.updated_at, 'check_ok', c.ok, 'checked_at', c.at)
           order by l.link_group, l.place, l.id), '[]'::jsonb)
    into v_links
    from public.staff_links l
    left join public.staff_link_checks c on c.link_id = l.id
   where (v_change or not l.hidden)
     and (v_role = 'superadmin' or l.roles is null or v_role = any (l.roles));
  return pg_catalog.jsonb_build_object('can_change', v_change, 'links', v_links);
end $fn$;

comment on function public.admin_staff_links() is
  'The links this person may see, for every active staff member at aal2.';

-- =================================================================================================
-- 3. The changes.
-- =================================================================================================
-- p_id null: a new link. p_after: its place in the group: "first", another link's id, or null to leave it where it
-- is (a new one, or one that changes group, goes last). A new address forgets the last check.
create or replace function public.admin_save_staff_link(
  p_id uuid, p_group text, p_name text, p_purpose text, p_audience text, p_languages text[], p_url text, p_access text,
  p_offline boolean, p_roles text[], p_counted_as text, p_after text, p_expected_updated_at timestamptz, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_role  public.platform_role;
  v_old   public.staff_links%rowtype;
  v_low   numeric;
  v_high  numeric;
  v_place numeric;
  v_roles public.platform_role[];
  v_new   record;
begin
  select s.role into v_role from app_auth.require_staff('brochures', 'w') s;
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_group is null or p_group not in ('send', 'demos', 'products', 'team') then
    raise exception 'group must be send, demos, products or team' using errcode = '22023';
  end if;
  if p_name is null or pg_catalog.length(pg_catalog.btrim(p_name)) not between 1 and 80 then
    raise exception 'the name must be 1 to 80 characters' using errcode = '22023';
  end if;
  if p_purpose is null or pg_catalog.length(pg_catalog.btrim(p_purpose)) not between 1 and 200 then
    raise exception 'what it is for must be 1 to 200 characters' using errcode = '22023';
  end if;
  if p_audience is null or pg_catalog.length(pg_catalog.btrim(p_audience)) not between 1 and 80 then
    raise exception 'who it is for must be 1 to 80 characters' using errcode = '22023';
  end if;
  if p_languages is null or pg_catalog.cardinality(p_languages) > 20
     or pg_catalog.array_to_string(p_languages, ',', '?') !~ '^([a-z]{2}(,[a-z]{2})*)?$' then
    raise exception 'languages must be two-letter codes, at most 20' using errcode = '22023';
  end if;
  if p_url is null or pg_catalog.length(p_url) > 500
     or p_url !~* '^https://([a-z0-9]([a-z0-9-]*[a-z0-9])?[.])+[a-z]{2,}([/?#][^[:space:]]*)?$' then
    raise exception 'the address must start with https:// and a website''s name' using errcode = '22023';
  end if;
  if p_access is null or p_access not in ('open', 'password', 'sign_in') then
    raise exception 'access must be open, password or sign_in' using errcode = '22023';
  end if;
  if p_offline is null then
    raise exception 'offline is required' using errcode = '22023';
  end if;
  if p_roles is not null then
    if pg_catalog.cardinality(p_roles) not between 1 and 10 or exists (
         select 1 from pg_catalog.unnest(p_roles) r where r is null or r <> all (pg_catalog.enum_range(null::public.platform_role)::text[])) then
      raise exception 'roles must be staff roles, or null for everybody' using errcode = '22023';
    end if;
    v_roles := p_roles::public.platform_role[];
    if v_role <> 'superadmin' and v_role <> all (v_roles) then
      raise exception 'choose your own role too, or you wouldn''t see this link again' using errcode = '22023';
    end if;
  end if;
  if p_counted_as !~ '^[a-z]+( [a-z]+)?$' or pg_catalog.length(p_counted_as) > 40 then
    raise exception 'counted_as must be a group of pages, or null' using errcode = '22023';
  end if;
  if p_after <> 'first' and p_after !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    raise exception 'after must be first, a link or null' using errcode = '22023';
  end if;
  if (p_id is null) <> (p_expected_updated_at is null) then
    raise exception 'a change needs the time the read gave, and a new link has none' using errcode = '22023';
  end if;

  -- One change of the order at a time, so two links never get the same place.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('staff_links', 0));
  if p_id is not null then
    select * into v_old from public.staff_links l
     where l.id = p_id and (v_role = 'superadmin' or l.roles is null or v_role = any (l.roles)) for update;
    if not found then
      raise exception 'no such link' using errcode = 'PT404';
    end if;
    if v_old.updated_at <> p_expected_updated_at then
      raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
    end if;
  end if;
  if v_old.url is distinct from p_url and exists (
       select 1 from public.staff_links l where l.url = p_url and l.id is distinct from p_id
          and (v_role = 'superadmin' or l.roles is null or v_role = any (l.roles))) then
    raise exception 'this address is already in the list' using errcode = 'PT409';
  end if;

  if p_after is null and v_old.link_group = p_group then
    v_place := v_old.place;
  elsif p_after is null then
    select coalesce(max(l.place), 0) + 1 into v_place from public.staff_links l where l.link_group = p_group and l.id is distinct from p_id;
  else
    if p_after <> 'first' then
      select l.place into v_low from public.staff_links l
       where l.id = p_after::uuid and l.link_group = p_group and l.id is distinct from p_id
         and (v_role = 'superadmin' or l.roles is null or v_role = any (l.roles));
      if not found then
        raise exception 'the link to put it after isn''t in this group' using errcode = 'PT404';
      end if;
    end if;
    select min(l.place) into v_high from public.staff_links l
     where l.link_group = p_group and l.id is distinct from p_id and (v_low is null or l.place > v_low);
    v_place := case when v_low is null and v_high is null then 1
                    when v_low is null then v_high - 1
                    when v_high is null then v_low + 1
                    else (v_low + v_high) / 2 end;
  end if;

  if p_id is null then
    insert into public.staff_links as l (link_group, place, name, purpose, audience, languages, url, access, offline, roles, counted_as)
    values (p_group, v_place, pg_catalog.btrim(p_name), pg_catalog.btrim(p_purpose), pg_catalog.btrim(p_audience), p_languages, p_url, p_access, p_offline, v_roles, p_counted_as)
    returning l.id, l.updated_at into v_new;
  else
    update public.staff_links l
       set link_group = p_group, place = v_place, name = pg_catalog.btrim(p_name), purpose = pg_catalog.btrim(p_purpose),
           audience = pg_catalog.btrim(p_audience), languages = p_languages, url = p_url, access = p_access, offline = p_offline,
           roles = v_roles, counted_as = p_counted_as, updated_at = pg_catalog.clock_timestamp()
     where l.id = p_id
    returning l.id, l.updated_at into v_new;
    if v_old.url <> p_url then
      delete from public.staff_link_checks c where c.link_id = p_id;
    end if;
  end if;
  return pg_catalog.jsonb_build_object('id', v_new.id, 'updated_at', v_new.updated_at);
end $fn$;

comment on function public.admin_save_staff_link(uuid, text, text, text, text, text[], text, text, boolean, text[], text, text, timestamptz, text) is
  'Adds a link or changes one, for staff who may change the brochures area at aal2. PT409 when somebody else changed it first, or the address is already in a link they see.';

create or replace function public.admin_hide_staff_link(p_id uuid, p_hidden boolean, p_expected_updated_at timestamptz, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_role public.platform_role;
  v_seen timestamptz;
begin
  select s.role into v_role from app_auth.require_staff('brochures', 'w') s;
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_id is null or p_hidden is null or p_expected_updated_at is null then
    raise exception 'id, hidden and expected_updated_at are required' using errcode = '22023';
  end if;
  select l.updated_at into v_seen from public.staff_links l
   where l.id = p_id and (v_role = 'superadmin' or l.roles is null or v_role = any (l.roles)) for update;
  if not found then
    raise exception 'no such link' using errcode = 'PT404';
  end if;
  if v_seen <> p_expected_updated_at then
    raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
  end if;
  update public.staff_links l set hidden = p_hidden, updated_at = pg_catalog.clock_timestamp()
   where l.id = p_id returning l.updated_at into v_seen;
  return pg_catalog.jsonb_build_object('id', p_id, 'updated_at', v_seen);
end $fn$;

comment on function public.admin_hide_staff_link(uuid, boolean, timestamptz, text) is
  'Hides a link or shows it again, for staff who may change the brochures area at aal2.';

-- =================================================================================================
-- 4. What a check found: [{ id, url, ok }]. Kept only for a link the person sees, at the address that was asked.
-- =================================================================================================
create or replace function public.admin_staff_links_checked(p_results jsonb, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_role   public.platform_role;
  v_change boolean;
  v_n      integer;
begin
  select s.role into v_role from app_auth.require_staff('overview', 'r') s;
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_results is null or pg_catalog.jsonb_typeof(p_results) <> 'array' or pg_catalog.jsonb_array_length(p_results) not between 1 and 100 then
    raise exception 'results must be a list of 1 to 100' using errcode = '22023';
  end if;
  if exists (select 1 from pg_catalog.jsonb_array_elements(p_results) r
              where pg_catalog.jsonb_typeof(r) <> 'object' or pg_catalog.jsonb_typeof(r -> 'ok') is distinct from 'boolean'
                 or pg_catalog.jsonb_typeof(r -> 'url') is distinct from 'string'
                 or coalesce(r ->> 'id', '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') then
    raise exception 'each result needs id, url and ok' using errcode = '22023';
  end if;
  v_change := app_auth.can_write('brochures');
  insert into public.staff_link_checks as c (link_id, ok, at)
    select l.id, pg_catalog.bool_and((r ->> 'ok')::boolean), pg_catalog.now()
      from pg_catalog.jsonb_array_elements(p_results) r
      join public.staff_links l on l.id = (r ->> 'id')::uuid and l.url = r ->> 'url'
     where (v_change or not l.hidden)
     and (v_role = 'superadmin' or l.roles is null or v_role = any (l.roles))
     group by l.id
  on conflict (link_id) do update set ok = excluded.ok, at = excluded.at;
  get diagnostics v_n = row_count;
  return pg_catalog.jsonb_build_object('kept', v_n);
end $fn$;

comment on function public.admin_staff_links_checked(jsonb, text) is
  'Keeps whether each link answered, for every active staff member at aal2, on the links they see.';

-- =================================================================================================
-- 5. Owners and EXECUTE, by name: authenticated only.
-- =================================================================================================
alter function public.admin_staff_links() owner to postgres;
alter function public.admin_save_staff_link(uuid, text, text, text, text, text[], text, text, boolean, text[], text, text, timestamptz, text) owner to postgres;
alter function public.admin_hide_staff_link(uuid, boolean, timestamptz, text) owner to postgres;
alter function public.admin_staff_links_checked(jsonb, text) owner to postgres;

revoke execute on function public.admin_staff_links() from public, anon, service_role;
revoke execute on function public.admin_save_staff_link(uuid, text, text, text, text, text[], text, text, boolean, text[], text, text, timestamptz, text) from public, anon, service_role;
revoke execute on function public.admin_hide_staff_link(uuid, boolean, timestamptz, text) from public, anon, service_role;
revoke execute on function public.admin_staff_links_checked(jsonb, text) from public, anon, service_role;
grant  execute on function public.admin_staff_links() to authenticated;
grant  execute on function public.admin_save_staff_link(uuid, text, text, text, text, text[], text, text, boolean, text[], text, text, timestamptz, text) to authenticated;
grant  execute on function public.admin_hide_staff_link(uuid, boolean, timestamptz, text) to authenticated;
grant  execute on function public.admin_staff_links_checked(jsonb, text) to authenticated;

-- =================================================================================================
-- 6. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad text := '';
  v_who text;
  f     record;
begin
  -- 6a. The areas are the owner's: everybody reads the overview; owner, ops and marketing change the brochures.
  select string_agg(a.role::text, ',' order by a.role::text) into v_who
    from app_auth.role_area_access a where a.area = 'brochures' and a.access = 'rw';
  if v_who is distinct from 'marketing,ops,superadmin' then
    v_bad := v_bad || 'the brochures area is changed by ' || coalesce(v_who, 'nobody') || '; ';
  end if;
  if (select count(*) from app_auth.role_area_access a where a.area = 'overview' and a.access in ('r', 'rw')) <> 10 then
    v_bad := v_bad || 'the overview isn''t read by all ten roles; ';
  end if;
  -- 6b. The tables are closed to every API role.
  select v_bad || coalesce(string_agg(r.r || ' holds a privilege on ' || t.t || '; ', ''), '') into v_bad
    from pg_catalog.unnest(array['anon', 'authenticated', 'service_role']) r(r)
   cross join pg_catalog.unnest(array['public.staff_links', 'public.staff_link_checks']) t(t)
   where pg_catalog.has_table_privilege(r.r, t.t, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER');
  -- 6c. Who may run the four, whose they are, and their search_path.
  for f in
    select p.oid, p.oid::pg_catalog.regprocedure::text as sig, p.prosecdef, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from pg_catalog.pg_proc p
     where p.pronamespace = 'public'::pg_catalog.regnamespace
       and p.proname in ('admin_staff_links', 'admin_save_staff_link', 'admin_hide_staff_link', 'admin_staff_links_checked')
  loop
    if f.owner <> 'postgres' or not f.prosecdef or f.config <> 'search_path=""'
       or pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE')
       or not pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') then
      v_bad := v_bad || f.sig || ' has another owner, search_path or EXECUTE; ';
    end if;
  end loop;
  if v_bad <> '' then
    raise exception 'staff links: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 7. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('slk.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('slk.lock_timeout'), false);
