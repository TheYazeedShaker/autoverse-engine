-- 20261228180000_overview_reads.sql
-- A6's two missing reads (docs/merge-map/order.md A6; ADR 0031, ADR 0032 and its amendment), in the
-- style of A5's wrappers (20261216120000). Read only, and additive only: two public functions the
-- admin calls as the signed-in person at /rest/v1/rpc/<name>, and two helpers nobody can call.
--
--   public.admin_ops_alerts   the newest rows of ops.alerts                     area system
--   public.admin_audit_log    the change log, over app_auth.read_audit_log()    area changes
--
-- Each checks app_auth.require_staff(area, 'r') first (aal2, an active staff profile, a role whose
-- area allows reading; every refusal 42501), then its arguments (22023, HTTP 400).
--
-- WHO READS WHICH ALERT. The system area is "Settings, alerts, monitoring" (owner, ops, tech). An
-- alert's own words can belong to a stricter area too, so a row needs both. Its kinds, from what the
-- Nmesis admin and the Studio write today:
--   pictures_down, pictures_up, unusual   a car's name, counts, times          system
--   budget_80, budget_100                 the body holds AWS amounts           system; body: money
--   contract_*, trial_*                   a client's name and dates            system + clients
--   invoice_*                             a client's name, invoice, amounts    system + finance
--   studio_error, studio_credit           the body quotes an error message     system; the fixed
--                                         and a client's id                    sentence, rest: owner
--   test                                  the body names who pressed it        system; body: staff
--   any other kind                        not known here                       owner only
-- On top, for a caller who can't see money or can't read staff: a body that holds an amount, an
-- email or a phone number is withheld, and a row whose title does is left out, whatever its kind says.
-- The raw detail, the dedupe key and the email state are never returned.
--
-- WHO READS WHICH CHANGE. app_auth.read_audit_log() decides, unchanged: rows of the areas the caller
-- reads, rows with no area (the Nmesis history) for the owner only, amounts blanked without
-- can_see_money(). This adds a period, an actor, a kind and paging on top, and two names looked up now
-- (never stored in the log): who did it, and what it was done to. A person's name follows
-- profiles_self_read: yourself, or staff for the staff area, or a brand's user for the clients area.
-- The free-form details of the Nmesis rows are not returned; only their kind is.
--
-- No table, column, policy, trigger, row or existing function is created, changed or dropped, and no
-- table is granted. Safe to run twice (supabase/tests/0041 applies it again and compares).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('a6.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('a6.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The helpers.
-- =================================================================================================
-- Whether a text holds an amount of money, an email address or an international phone number.
create or replace function app_auth.text_is_sensitive(p_text text)
returns boolean
language sql immutable set search_path = '' as $fn$
  select coalesce(
    p_text ~ '[$€£¥][[:space:]]*[0-9]'
    or p_text ~* '\m(USD|EUR|GBP|EGP|AED|SAR|QAR|KWD|BHD|OMR|JOD)[[:space:]]*-?[0-9]'
    or p_text ~* '[0-9][[:space:]]*(USD|EUR|GBP|EGP|AED|SAR|QAR|KWD|BHD|OMR|JOD)\M'
    or p_text ~ '[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+'
    or p_text ~ '[+][0-9][0-9 ()-]{7,}', false)
$fn$;

-- A person's display name, when the caller may read that profile (profiles_self_read's rule); else null.
create or replace function app_auth.readable_person_name(p_id uuid)
returns text
language sql stable set search_path = '' as $fn$
  select p.display_name
    from public.profiles p
   where p.id = p_id
     and (p.id = auth.uid()
          or case when p.brand_id is null and p.brand_role is null then app_auth.can_read('staff')
                  else app_auth.can_read('clients') end)
$fn$;

-- =================================================================================================
-- 2. The two reads.
-- =================================================================================================
-- The newest alerts, at most 50. body is null when there is none or when it is withheld.
create or replace function public.admin_ops_alerts(p_limit integer default 10)
returns table (id bigint, at timestamptz, kind text, level text, title text, body text, read boolean)
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_owner   boolean;
  v_money   boolean;
  v_people  boolean;
  v_clients boolean;
  v_finance boolean;
begin
  select s.role = 'superadmin' into v_owner from app_auth.require_staff('system', 'r') s;
  if p_limit is null or p_limit not between 1 and 50 then
    raise exception 'limit must be 1 to 50' using errcode = '22023';
  end if;
  v_money   := app_auth.can_see_money();
  v_people  := app_auth.can_read('staff');
  v_clients := app_auth.can_read('clients');
  v_finance := app_auth.can_read('finance');
  return query
    select a.id, a.at, a.kind, a.level, a.title,
           case when not (v_money and v_people) and app_auth.text_is_sensitive(b.body) then null else b.body end,
           a.read_at is not null
      from ops.alerts a
      cross join lateral (select case
        when a.kind in ('budget_80', 'budget_100') and not v_money then null
        when a.kind = 'test' and not v_people then null
        when a.kind in ('studio_error', 'studio_credit') and not v_owner then
          -- The sentence before the error's own words, the client's id and the log reference.
          pg_catalog.regexp_replace(a.body, '(^|[[:space:]])(Error|Company|Group)[: ].*$', '')
        else a.body end as body) b
     where case
             when a.kind in ('pictures_down', 'pictures_up', 'unusual', 'budget_80', 'budget_100',
                             'studio_error', 'studio_credit', 'test') then true
             when a.kind in ('contract_soon', 'contract_ended', 'trial_soon', 'trial_ended') then v_clients
             when a.kind in ('invoice_overdue', 'invoice_past_due') then v_finance
             else v_owner
           end
       and ((v_money and v_people) or not app_auth.text_is_sensitive(a.title))
     order by a.at desc, a.id desc
     limit p_limit;
end $fn$;

comment on function public.admin_ops_alerts(integer) is
  'A6: the newest alerts for staff who read the system area at aal2; stricter kinds need their own area too, and amounts and personal details are withheld.';

-- The change log, newest first, at most 200 rows. For the next page pass the last row's id as
-- p_before_id. The period is Cairo days, both or neither, at most 400; an actor or a kind needs one, so
-- a rare value can't walk the whole log. p_actor is matched against actor exactly: a person's id, or the
-- name an Nmesis row was written with. kind is the row's area, or an Nmesis row's own kind.
create or replace function public.admin_audit_log(
  p_from date default null, p_to date default null, p_actor text default null, p_kind text default null,
  p_before_id bigint default null, p_limit integer default 50)
returns table (id bigint, at timestamptz, kind text, area text, actor text, actor_id uuid, actor_name text,
               action text, target text, entity_type text, entity_id text, entity_label text,
               before jsonb, after jsonb, trace_id text)
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_start  timestamptz;
  v_end    timestamptz;
  v_floor  bigint;
  v_top    bigint;
  v_before bigint := p_before_id;
  v_page   integer := 500;  -- read_audit_log's own cap
  v_got    integer;
  v_left   integer := p_limit;
  v_model  text;
  r        record;
begin
  perform 1 from app_auth.require_staff('changes', 'r');
  if p_limit is null or p_limit not between 1 and 200 then
    raise exception 'limit must be 1 to 200' using errcode = '22023';
  end if;
  if p_before_id is not null and p_before_id < 1 then
    raise exception 'before_id must be a row id' using errcode = '22023';
  end if;
  if pg_catalog.length(p_actor) not between 1 and 200 then
    raise exception 'actor must be 1 to 200 characters' using errcode = '22023';
  end if;
  if pg_catalog.length(p_kind) not between 1 and 60 then
    raise exception 'kind must be 1 to 60 characters' using errcode = '22023';
  end if;
  if p_from is not null or p_to is not null then
    perform app_auth.check_read_range(p_from, p_to, 400);
    v_start := p_from::timestamp at time zone 'Africa/Cairo';
    v_end   := (p_to + 1)::timestamp at time zone 'Africa/Cairo';
    -- The ids the period spans (the log is read by id, and a row can land a little after its time).
    select min(l.id), max(l.id) into v_floor, v_top
      from ops.audit_log l where l.at >= v_start and l.at < v_end;
    if v_floor is null then
      return;
    end if;
    v_before := least(p_before_id, v_top + 1);
  elsif p_actor is not null or p_kind is not null then
    raise exception 'an actor or a kind needs a period' using errcode = '22023';
  else
    v_page := p_limit;
  end if;

  loop
    v_got := 0;
    for r in select * from app_auth.read_audit_log(v_before, v_page) loop
      v_got := v_got + 1;
      v_before := r.id;
      if r.id < v_floor then
        return;
      end if;
      -- details is there for the owner, the only reader of a row with no area.
      kind := coalesce(r.area, r.details ->> 'kind', 'other');
      continue when (v_start is not null and (r.at < v_start or r.at >= v_end) is not false)  -- at can be null
        or kind <> p_kind
        or (p_actor is not null and r.actor is distinct from p_actor);

      id := r.id;                   at := r.at;                   area := r.area;
      actor := r.actor;             actor_id := r.actor_id;       action := r.action;
      target := r.target;           entity_type := r.entity_type; entity_id := r.entity_id;
      before := r.before;           after := r.after;             trace_id := r.trace_id;
      actor_name := app_auth.readable_person_name(r.actor_id);
      v_model := case
        when r.entity_type = 'public.models' then r.entity_id
        when r.entity_type in ('public.option_assignments', 'public.configurator_configs')
          then coalesce(r.after ->> 'model_id', r.before ->> 'model_id') end;
      entity_label := case
        when v_model is not null then
          (select b.name || ' · ' || m.name_en from public.models m join public.brands b on b.id = m.brand_id
            where m.id::text = v_model)
        when r.entity_type = 'public.brands' then
          (select b.name from public.brands b where b.id::text = r.entity_id)
        when r.entity_type in ('public.profiles', 'accounts.staff') then
          (select app_auth.readable_person_name(p.id) from public.profiles p where p.id::text = r.entity_id)
      end;
      return next;
      v_left := v_left - 1;
      if v_left = 0 then
        return;
      end if;
    end loop;
    exit when v_got < v_page;
  end loop;
end $fn$;

comment on function public.admin_audit_log(date, date, text, text, bigint, integer) is
  'A6, ADR 0031/0032: app_auth.read_audit_log() for the admin, with a period, an actor, a kind and paging. Its rules decide who reads which row.';

-- =================================================================================================
-- 3. Owners and EXECUTE, by name. The reads: authenticated only. The helpers: their owner only (the
--    reads run as it).
-- =================================================================================================
alter function app_auth.text_is_sensitive(text)                                 owner to postgres;
alter function app_auth.readable_person_name(uuid)                              owner to postgres;
alter function public.admin_ops_alerts(integer)                                 owner to postgres;
alter function public.admin_audit_log(date, date, text, text, bigint, integer)  owner to postgres;

revoke execute on function app_auth.text_is_sensitive(text)    from public, anon, authenticated, service_role;
revoke execute on function app_auth.readable_person_name(uuid) from public, anon, authenticated, service_role;

revoke execute on function public.admin_ops_alerts(integer)                                from public, anon, service_role;
revoke execute on function public.admin_audit_log(date, date, text, text, bigint, integer) from public, anon, service_role;
grant  execute on function public.admin_ops_alerts(integer)                                to authenticated;
grant  execute on function public.admin_audit_log(date, date, text, text, bigint, integer) to authenticated;

-- =================================================================================================
-- 4. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad    text := '';
  v_bypass boolean;
  t        record;
  f        record;
begin
  -- 4a. postgres reads both tables past row-level security, so no row is silently missing.
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  for t in
    select c.oid, c.oid::pg_catalog.regclass::text as rel, c.relowner, c.relrowsecurity, c.relforcerowsecurity
      from pg_catalog.pg_class c
     where c.oid in ('ops.alerts'::pg_catalog.regclass, 'ops.audit_log'::pg_catalog.regclass)
  loop
    if not pg_catalog.has_table_privilege('postgres', t.oid, 'SELECT') then
      v_bad := v_bad || 'postgres can''t read ' || t.rel || '; ';
    end if;
    if t.relrowsecurity and not v_bypass
       and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.rel || ' would hide rows from postgres; ';
    end if;
  end loop;
  -- 4b. Who may run the new functions, whose they are, and their search_path.
  for f in
    select v.sig, v.want_auth, p.oid, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from (values
        ('app_auth.text_is_sensitive(text)',                          false),
        ('app_auth.readable_person_name(uuid)',                       false),
        ('public.admin_ops_alerts(integer)',                          true),
        ('public.admin_audit_log(date,date,text,text,bigint,integer)', true)
      ) v(sig, want_auth)
      join pg_catalog.pg_proc p on p.oid = v.sig::pg_catalog.regprocedure
  loop
    if pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE') then
      v_bad := v_bad || 'anon or service_role can execute ' || f.sig || '; ';
    end if;
    if pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') is distinct from f.want_auth then
      v_bad := v_bad || 'authenticated EXECUTE on ' || f.sig || ' is not ' || f.want_auth || '; ';
    end if;
    if f.owner <> 'postgres' or f.config <> 'search_path=""' then
      v_bad := v_bad || f.sig || ' is owned by ' || f.owner || ' with ' || f.config || '; ';
    end if;
  end loop;
  -- 4c. DB-1's assert still holds.
  select v_bad || coalesce(string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; '), '')
    into v_bad from app_auth.adopted_exposure();
  if v_bad <> '' then
    raise exception 'A6: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 5. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('a6.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('a6.lock_timeout'), false);
