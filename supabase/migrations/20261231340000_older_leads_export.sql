-- 20261231340000_older_leads_export.sql
-- The export of the older test-drive requests (A9; ADR 0032, D7's table, D22).
--
--   public.admin_export_legacy_leads   the full contact details of the older requests named   leads w
--
-- D22. These requests kept no record of consent, so they had no export here: "interim, until the owner confirms
-- with legal". Merging this file is the owner's yes to exporting them, as the current admin's Leads page does
-- today. The rest of D22 stands: they stay where they are, nothing is moved into public.leads or deleted, and
-- the answer says consent_recorded = false, so the file can say it too.
--
-- WHO. As the new leads' export: app_auth.require_staff('leads', 'w') first (aal2, an active staff profile), which
-- today is owner and operations; every refusal 42501. Sales and marketing read and reveal, and export nothing.
--
-- WHICH. The ones named by their ids, 1 to 500: what the page's list shows after its filters, some of which
-- (the market, the brand and the car of the Catalogue) only the page can work out. One deleted meanwhile is left
-- out and not counted.
--
-- WHAT IS RECORDED. One row of ops.audit_log in the same transaction, so no row means no answer: who, how many
-- people and requests, and the requests' ids. Never a name, a phone, an email or an answer.
--
-- THE LIMIT is the new leads': at most 5 exports in 24 hours for each person, over both lists together.
--
-- THE CONFIGURATOR SERVER keeps ops.leads as before: no table, column, trigger, policy, grant or other function is
-- changed, and nothing is written but the audit row. Safe to run twice (supabase/tests/0074).
-- To take it back: drop public.admin_export_legacy_leads.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('ole.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('ole.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. The export. D12's words for type and status, as public.admin_legacy_lead gives them. answers: the
--    visitor's own remaining answers; staff notes are never in it, as in the new leads'.
-- =================================================================================================
create or replace function public.admin_export_legacy_leads(p_ids bigint[], p_trace_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_max constant integer := 500;
  v_leads  bigint;
  v_people bigint;
  v_ids    jsonb;
  v_rows   jsonb;
begin
  perform 1 from app_auth.require_staff('leads', 'w');
  perform app_auth.take_staff_write();
  perform app_auth.audit_context(p_trace_id);
  if coalesce(pg_catalog.cardinality(p_ids), 0) not between 1 and v_max or pg_catalog.array_position(p_ids, null) is not null then
    raise exception 'ids must be 1 to % requests: choose fewer with the filters or the dates', v_max using errcode = '22023';
  end if;
  perform app_auth.lock_lead_access();
  perform app_auth.check_lead_access(array['lead.export'], interval '24 hours', 5,
    'too many exports: at most 5 in 24 hours. Try again later');

  -- One statement, so the counts, the ids and the rows are of the same requests.
  select pg_catalog.count(*), pg_catalog.count(distinct pg_catalog.regexp_replace(l.phone, '[^0-9]', '', 'g')),
         pg_catalog.jsonb_agg(l.id order by l.at desc, l.id desc),
         pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', l.id, 'created_at', l.at, 'brand_id', l.brand_id, 'model_id', l.model_id, 'trim_name', l."trim", 'colour', l.colour,
           'type', case l.kind when 'test_drive' then 'test_drive' when 'build_price' then 'quote' end, 'legacy_kind', l.kind,
           'status', case l.status when 'booked' then 'scheduled' else l.status end,
           'full_name', l.name, 'phone', l.phone, 'email', nullif(pg_catalog.btrim(l.email), ''), 'city', l.city,
           'preferred_date', l.preferred_date, 'source_host', l.source_host, 'answers', nullif(pg_catalog.btrim(l.notes), ''))
           order by l.at desc, l.id desc)
    into v_leads, v_people, v_ids, v_rows
    from ops.leads l where l.id = any (p_ids);
  if v_leads = 0 then
    raise exception 'no requests match, so there is nothing to export' using errcode = 'PT404';
  end if;
  insert into ops.audit_log (actor, action, target, actor_id, entity_type, entity_id, after, trace_id, area)
  values (auth.uid()::text, 'lead.export', v_people || case v_people when 1 then ' person' else ' people' end, auth.uid(), 'ops.leads', null,
          pg_catalog.jsonb_build_object('people', v_people, 'leads', v_leads, 'older', true, 'ids', v_ids),
          nullif(pg_catalog.current_setting('app.trace_id', true), ''), 'leads');
  return pg_catalog.jsonb_build_object('leads', v_leads, 'people', v_people, 'consent_recorded', false, 'rows', v_rows);
end $fn$;

comment on function public.admin_export_legacy_leads(bigint[], text) is
  'A9, D22: the full contact details of the older requests named, at most 500, audited and capped with the new leads'' exports, for staff who may change leads at aal2.';

-- =================================================================================================
-- 2. Owner and EXECUTE, by name: authenticated only.
-- =================================================================================================
alter function public.admin_export_legacy_leads(bigint[], text) owner to postgres;
revoke execute on function public.admin_export_legacy_leads(bigint[], text) from public, anon, service_role;
grant  execute on function public.admin_export_legacy_leads(bigint[], text) to authenticated;

-- =================================================================================================
-- 3. Asserts (read only): a project that differs from the repo fails and rolls back.
-- =================================================================================================
do $$
declare
  v_bad    text := '';
  v_bypass boolean;
  t        record;
  f        record;
begin
  -- 3a. postgres reaches the tables past row-level security, so no row is silently missing.
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  for t in
    select c.oid, w.rel, c.relowner, c.relrowsecurity, c.relforcerowsecurity, w.priv
      from (values ('ops.leads', 'SELECT'),
                   ('ops.audit_log', 'INSERT')) w(rel, priv)
      join pg_catalog.pg_class c on c.oid = pg_catalog.to_regclass(w.rel)
  loop
    if not pg_catalog.has_table_privilege('postgres', t.oid, t.priv) then
      v_bad := v_bad || 'postgres lacks ' || t.priv || ' on ' || t.rel || '; ';
    end if;
    if t.relrowsecurity and not v_bypass and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.rel || ' would hide rows from postgres; ';
    end if;
  end loop;
  -- 3b. Exports are for owner and operations, as the role table says.
  select v_bad || coalesce(string_agg(r.role::text || ' may change leads; ', ''), '') into v_bad
    from app_auth.role_area_access r where r.area = 'leads' and r.access = 'rw' and r.role not in ('superadmin', 'ops');
  -- 3c. Who may run it, whose it is, and its search_path.
  for f in
    select p.oid, p.oid::pg_catalog.regprocedure::text as sig, p.prosecdef, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from pg_catalog.pg_proc p
     where p.oid = 'public.admin_export_legacy_leads(bigint[],text)'::pg_catalog.regprocedure
  loop
    if f.owner <> 'postgres' or not f.prosecdef or f.config <> 'search_path=""'
       or pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE')
       or not pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') then
      v_bad := v_bad || f.sig || ' has another owner, search_path or EXECUTE; ';
    end if;
  end loop;
  -- 3d. DB-1's assert still holds.
  select v_bad || coalesce(string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; '), '')
    into v_bad from app_auth.adopted_exposure();
  if v_bad <> '' then
    raise exception 'older leads export: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 4. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('ole.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('ole.lock_timeout'), false);
