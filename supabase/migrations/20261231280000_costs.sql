-- 20261231280000_costs.sql
-- Step 2 of what the new admin can change, last part: typed costs and exchange rates (A15; ADR 0032, D7's table).
--
--   public.admin_save_cost      adds a cost for a month, or changes one somebody typed      finance w
--   public.admin_remove_cost    removes one somebody typed                                  finance w
--   public.admin_set_fx_rate    how many Egyptian pounds a dollar buys in a month           finance w
--
-- WHO. As in the current admin: owner and finance. Each checks app_auth.require_staff first (every refusal
-- 42501), then its arguments (22023), then the row (PT404).
--
-- A FIGURE THE DAILY RUN READS (source auto) is never typed over or removed: PT409. Nor is a cost of its three
-- categories typed at all.
--
-- A FIXED COST is one marked recurring. The configurator server copies last month's into a month that has none of
-- that category and client typed yet. So removing this month's alone brings it back that night: it has to stop
-- recurring in the month before too. The page says so; nothing here changes a second row by itself.
--
-- "SOMEBODY ELSE CHANGED THIS FIRST". A cost takes the time of last change the read gave, a rate takes the rate on
-- the screen, null for a month with none. If it is another by now, nothing is written: PT409.
--
-- THE HISTORY has the figures before and after, shown only to who may see money, as the change log does for every
-- table it doesn't know. A note is free text: only that it changed.
--
-- THE CONFIGURATOR SERVER keeps reading and writing both tables as before: no table, column, trigger, policy or
-- grant is changed. Its Overview keeps a copy of the costs for up to six hours.
-- Safe to run twice (supabase/tests/0068). To take it back: drop the three functions.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('cst.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('cst.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. A cost. p_id null adds one, and then p_expected_updated_at is null too. Its product, which this never
--    sets, stays as it is.
-- =================================================================================================
create or replace function public.admin_save_cost(
  p_id bigint, p_month date, p_category text, p_amount numeric, p_currency text, p_org_id uuid, p_note text,
  p_recurring boolean, p_expected_updated_at timestamptz, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_note text := nullif(pg_catalog.btrim(p_note, E' \t\r\n'), '');
  v_was  accounts.cost_entries%rowtype;
  v_new  accounts.cost_entries%rowtype;
begin
  perform 1 from app_auth.require_staff('finance', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_month is null or pg_catalog.date_part('day', p_month) <> 1 or p_month < date '2020-01-01'
     or p_month > (pg_catalog.now() at time zone 'Africa/Cairo')::date + interval '1 year' then
    raise exception 'month must be the first day of a month, from 2020 to a year from now' using errcode = '22023';
  end if;
  if p_category is null or p_category not in ('railway', 'supabase', 'vercel', 'domains', 'production', 'salaries', 'other') then
    raise exception 'category must be one a person types: railway, supabase, vercel, domains, production, salaries or other' using errcode = '22023';
  end if;
  if p_amount is null or p_amount < 0 or p_amount > 999999999999.99 or p_amount <> pg_catalog.round(p_amount, 2) then
    raise exception 'amount must be 0 or more, with at most 2 decimals' using errcode = '22023';
  end if;
  if p_currency is null or p_currency not in ('USD', 'EGP') then
    raise exception 'currency must be USD or EGP' using errcode = '22023';
  end if;
  if pg_catalog.length(v_note) > 2000 then
    raise exception 'note must be at most 2000 characters' using errcode = '22023';
  end if;
  if p_recurring is null then
    raise exception 'recurring is required' using errcode = '22023';
  end if;
  if (p_id is null) <> (p_expected_updated_at is null) then
    raise exception 'expected_updated_at must be the time the read gave, and null only for a new cost' using errcode = '22023';
  end if;
  if p_org_id is not null and not exists (select 1 from accounts.organisations o where o.id = p_org_id) then
    raise exception 'no such client' using errcode = 'PT404';
  end if;

  if p_id is null then
    insert into accounts.cost_entries as c (month, category, amount, currency, org_id, note, recurring, source, updated_by)
    values (p_month, p_category, p_amount, p_currency, p_org_id, v_note, p_recurring, 'manual', coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff'))
    returning c.* into v_new;
  else
    select c.* into v_was from accounts.cost_entries c where c.id = p_id for update;
    if not found then
      raise exception 'no such cost' using errcode = 'PT404';
    end if;
    if v_was.source <> 'manual' then
      raise exception 'this figure is read automatically: it can''t be typed over' using errcode = 'PT409';
    end if;
    if (v_was.month, v_was.category, v_was.amount, v_was.currency, v_was.org_id, v_was.note, v_was.recurring)
       is not distinct from (p_month, p_category, p_amount, p_currency, p_org_id, v_note, p_recurring) then
      return pg_catalog.jsonb_build_object('id', v_was.id, 'updated_at', v_was.updated_at, 'changed', false);
    end if;
    if v_was.updated_at <> p_expected_updated_at then
      raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
    end if;
    update accounts.cost_entries c
       set month = p_month, category = p_category, amount = p_amount, currency = p_currency, org_id = p_org_id, note = v_note,
           recurring = p_recurring, updated_at = pg_catalog.now(), updated_by = coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff')
     where c.id = p_id
    returning c.* into v_new;
  end if;

  insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, before, after, trace_id, area)
  values (auth.uid()::text, case when p_id is null then 'cost.added' else 'cost.changed' end,
          v_new.category || ' ' || pg_catalog.to_char(v_new.month, 'YYYY-MM'), auth.uid(), 'accounts.cost_entries', v_new.id::text,
          case when p_id is not null then
            pg_catalog.jsonb_build_object('month', pg_catalog.to_char(v_was.month, 'YYYY-MM'), 'category', v_was.category, 'amount', v_was.amount,
             'currency', v_was.currency, 'org_id', v_was.org_id, 'recurring', v_was.recurring) end,
          pg_catalog.jsonb_build_object('month', pg_catalog.to_char(v_new.month, 'YYYY-MM'), 'category', v_new.category, 'amount', v_new.amount,
             'currency', v_new.currency, 'org_id', v_new.org_id, 'recurring', v_new.recurring)
            || case when p_id is not null and v_was.note is distinct from v_new.note then '{"_changed":["note"]}'::jsonb else '{}'::jsonb end,
          nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'finance');
  return pg_catalog.jsonb_build_object('id', v_new.id, 'updated_at', v_new.updated_at, 'changed', true);
end $fn$;

comment on function public.admin_save_cost(bigint, date, text, numeric, text, uuid, text, boolean, timestamptz, text) is
  'A15: adds a cost for a month, or changes one somebody typed, for staff who may change the finance area at aal2. PT409 when somebody else changed it first or the daily run reads it.';

create or replace function public.admin_remove_cost(p_id bigint, p_expected_updated_at timestamptz, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_was accounts.cost_entries%rowtype;
begin
  perform 1 from app_auth.require_staff('finance', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_id is null or p_expected_updated_at is null then
    raise exception 'id and expected_updated_at are required' using errcode = '22023';
  end if;
  select c.* into v_was from accounts.cost_entries c where c.id = p_id for update;
  if not found then
    raise exception 'no such cost' using errcode = 'PT404';
  end if;
  if v_was.source <> 'manual' then
    raise exception 'this figure is read automatically: it can''t be removed' using errcode = 'PT409';
  end if;
  if v_was.updated_at <> p_expected_updated_at then
    raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
  end if;
  delete from accounts.cost_entries c where c.id = p_id;
  insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, before, trace_id, area)
  values (auth.uid()::text, 'cost.removed', v_was.category || ' ' || pg_catalog.to_char(v_was.month, 'YYYY-MM'), auth.uid(),
          'accounts.cost_entries', p_id::text,
          pg_catalog.jsonb_build_object('month', pg_catalog.to_char(v_was.month, 'YYYY-MM'), 'category', v_was.category, 'amount', v_was.amount,
             'currency', v_was.currency, 'org_id', v_was.org_id, 'recurring', v_was.recurring),
          nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'finance');
  return pg_catalog.jsonb_build_object('id', p_id, 'removed', true);
end $fn$;

comment on function public.admin_remove_cost(bigint, timestamptz, text) is
  'A15: removes a cost somebody typed and records its figures, for staff who may change the finance area at aal2. PT409 when somebody else changed it first or the daily run reads it.';

-- =================================================================================================
-- 2. An exchange rate. One a month; the page turns pounds into dollars with it. p_note replaces the note.
-- =================================================================================================
create or replace function public.admin_set_fx_rate(
  p_month date, p_usd_to_egp numeric, p_note text, p_expected_usd_to_egp numeric, p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_note text := nullif(pg_catalog.btrim(p_note, E' \t\r\n'), '');
  v_was  accounts.fx_rates%rowtype;
begin
  perform 1 from app_auth.require_staff('finance', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if p_month is null or pg_catalog.date_part('day', p_month) <> 1 or p_month < date '2020-01-01'
     or p_month > (pg_catalog.now() at time zone 'Africa/Cairo')::date + interval '1 year' then
    raise exception 'month must be the first day of a month, from 2020 to a year from now' using errcode = '22023';
  end if;
  if p_usd_to_egp is null or p_usd_to_egp <= 0 or p_usd_to_egp > 10000 or p_usd_to_egp <> pg_catalog.round(p_usd_to_egp, 6) then
    raise exception 'usd_to_egp must be more than 0 and at most 10000, with at most 6 decimals' using errcode = '22023';
  end if;
  if pg_catalog.length(v_note) > 2000 then
    raise exception 'note must be at most 2000 characters' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('accounts.fx_rates', 0));
  select r.* into v_was from accounts.fx_rates r where r.month = p_month for update;
  if v_was.usd_to_egp is not distinct from p_usd_to_egp and v_was.note is not distinct from v_note then
    return pg_catalog.jsonb_build_object('month', p_month, 'usd_to_egp', p_usd_to_egp, 'changed', false);
  end if;
  if v_was.usd_to_egp is distinct from p_expected_usd_to_egp then
    raise exception 'somebody else changed this first: look at it again' using errcode = 'PT409';
  end if;
  insert into accounts.fx_rates (month, usd_to_egp, note, updated_by)
  values (p_month, p_usd_to_egp, v_note, coalesce(app_auth.readable_person_name(auth.uid()), 'a member of staff'))
  on conflict (month) do update
     set usd_to_egp = excluded.usd_to_egp, note = excluded.note, updated_by = excluded.updated_by, updated_at = pg_catalog.now();
  insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, before, after, trace_id, area)
  values (auth.uid()::text, 'fx_rate.set', pg_catalog.to_char(p_month, 'YYYY-MM'), auth.uid(), 'accounts.fx_rates', p_month::text,
          case when v_was.month is not null then pg_catalog.jsonb_build_object('usd_to_egp', v_was.usd_to_egp) end,
          pg_catalog.jsonb_build_object('usd_to_egp', p_usd_to_egp)
            || case when v_was.month is not null and v_was.note is distinct from v_note then '{"_changed":["note"]}'::jsonb else '{}'::jsonb end,
          nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'finance');
  return pg_catalog.jsonb_build_object('month', p_month, 'usd_to_egp', p_usd_to_egp, 'changed', true);
end $fn$;

comment on function public.admin_set_fx_rate(date, numeric, text, numeric, text) is
  'A15: how many Egyptian pounds a dollar buys in a month, recorded, for staff who may change the finance area at aal2. PT409 when somebody else changed it first.';

-- =================================================================================================
-- 3. Owners and EXECUTE, by name: authenticated only.
-- =================================================================================================
alter function public.admin_save_cost(bigint, date, text, numeric, text, uuid, text, boolean, timestamptz, text) owner to postgres;
alter function public.admin_remove_cost(bigint, timestamptz, text)                                               owner to postgres;
alter function public.admin_set_fx_rate(date, numeric, text, numeric, text)                                      owner to postgres;

revoke execute on function public.admin_save_cost(bigint, date, text, numeric, text, uuid, text, boolean, timestamptz, text) from public, anon, service_role;
revoke execute on function public.admin_remove_cost(bigint, timestamptz, text)                                               from public, anon, service_role;
revoke execute on function public.admin_set_fx_rate(date, numeric, text, numeric, text)                                      from public, anon, service_role;
grant  execute on function public.admin_save_cost(bigint, date, text, numeric, text, uuid, text, boolean, timestamptz, text) to authenticated;
grant  execute on function public.admin_remove_cost(bigint, timestamptz, text)                                               to authenticated;
grant  execute on function public.admin_set_fx_rate(date, numeric, text, numeric, text)                                      to authenticated;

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
  -- 4a. postgres reaches the tables past row-level security, so no row is silently missing.
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  for t in
    select c.oid, w.rel, c.relowner, c.relrowsecurity, c.relforcerowsecurity, w.priv
      from (values ('accounts.cost_entries', 'SELECT'),
                   ('accounts.cost_entries', 'INSERT'),
                   ('accounts.cost_entries', 'UPDATE'),
                   ('accounts.cost_entries', 'DELETE'),
                   ('accounts.fx_rates', 'SELECT'),
                   ('accounts.fx_rates', 'INSERT'),
                   ('accounts.fx_rates', 'UPDATE'),
                   ('accounts.organisations', 'SELECT'),
                   ('ops.audit_log', 'INSERT')) w(rel, priv)
      join pg_catalog.pg_class c on c.oid = w.rel::pg_catalog.regclass
  loop
    if not pg_catalog.has_table_privilege('postgres', t.oid, t.priv) then
      v_bad := v_bad || 'postgres lacks ' || t.priv || ' on ' || t.rel || '; ';
    end if;
    if t.relrowsecurity and not v_bypass and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.rel || ' would hide rows from postgres; ';
    end if;
  end loop;
  -- 4b. A change sets nothing else off (each keeps its time of last change by a trigger).
  select v_bad || coalesce(string_agg(g.tgrelid::pg_catalog.regclass || ' has the trigger ' || g.tgname || '; ', ''), '') into v_bad
    from pg_catalog.pg_trigger g
   where g.tgrelid in ('accounts.cost_entries'::pg_catalog.regclass, 'accounts.fx_rates'::pg_catalog.regclass)
     and not g.tgisinternal and g.tgname not in ('cost_entries_set_updated_at', 'fx_rates_set_updated_at');
  -- 4c. Who may run them, whose they are, and their search_path.
  for f in
    select p.oid, p.oid::pg_catalog.regprocedure::text as sig, p.prosecdef, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from pg_catalog.pg_proc p
     where p.oid in ('public.admin_save_cost(bigint,date,text,numeric,text,uuid,text,boolean,timestamptz,text)'::pg_catalog.regprocedure,
                     'public.admin_remove_cost(bigint,timestamptz,text)'::pg_catalog.regprocedure,
                     'public.admin_set_fx_rate(date,numeric,text,numeric,text)'::pg_catalog.regprocedure)
  loop
    if f.owner <> 'postgres' or not f.prosecdef or f.config <> 'search_path=""'
       or pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE')
       or not pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') then
      v_bad := v_bad || f.sig || ' has another owner, search_path or EXECUTE; ';
    end if;
  end loop;
  -- 4d. DB-1's assert still holds.
  select v_bad || coalesce(string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; '), '')
    into v_bad from app_auth.adopted_exposure();
  if v_bad <> '' then
    raise exception 'costs: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 5. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('cst.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('cst.lock_timeout'), false);
