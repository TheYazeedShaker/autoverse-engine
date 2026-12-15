-- 20261216180000_leads_expand.sql
-- A8 (DB-4 Leads). docs/merge-map/order.md (A8; consumed by A9 Leads and C4a capture-lead),
-- decisions D12 (one lead model), D22 (= B, interim: legacy leads stay frozen where they are,
-- staff-read only through a labelled legacy read, nothing migrated or deleted), D7 rule 3 (sales
-- and marketing read leads masked), ADR 0032 (aal2, areas), data.md §5.1 and §5.3 (the mappings).
--
-- What this does, in order:
--   0. a 1 s lock timeout and an empty search_path, restored at the end (as in DB-1 and since);
--   1. D12's enum values: lead_type gains reserve and interest; lead_status gains scheduled
--      (after contacted) and closed. ALTER TYPE ... ADD VALUE IF NOT EXISTS: no row changes, and a
--      second apply is a no-op. Nothing in this file uses the new values (Postgres refuses that
--      inside the transaction that adds them);
--   2. D12's new columns on public.leads: email, reference, configuration (jsonb, vocabulary ids
--      only, an object), source. All nullable with no default, so adding them rewrites nothing and
--      every existing row reads null. Each has a CHECK that only a non-null value can fail, added
--      only when missing (a second apply adds nothing). The preferred date stays in the existing
--      preferred_time (D12);
--   3. two masking helpers in app_auth, owner only: mask_phone and mask_email;
--   4. public.admin_legacy_leads: the staff-only legacy read (D22 = B) over ops.leads, rows
--      labelled source = 'legacy-configurator' and consent_recorded = false, PII masked, paged;
--   5. owners and EXECUTE, by name: the read to authenticated only, the helpers to nobody but
--      their owner;
--   6. asserts, which only read: postgres can read ops.leads past row-level security; the new
--      columns are nullable with no default; the enum values exist; every new function is as this
--      file says; DB-1's exposure assert;
--   7. the settings from section 0 restored.
--
-- The legacy read, public.admin_legacy_leads(p_from, p_to, p_brand, p_limit, p_offset):
--   - app_auth.require_staff('leads', 'r') first (aal2, an active staff profile, a role whose
--     leads area reads: owner, ops, sales, marketing in A2's table); every refusal 42501;
--   - then the arguments, each refused with 22023: dates both required, finite, from <= to,
--     within 2000-01-01..2100-12-31, at most 400 days (app_auth.check_read_range); local days in
--     Africa/Cairo, as the adopted functions count them; brand optional, 1 to 200 characters
--     (not checked against accounts.cars: a legacy row may name a brand the catalogue has since
--     dropped, and an unknown brand only returns no rows); limit 1 to 200 (default 50); offset
--     0 to 10000 (default 0);
--   - newest first (at, then id), with total_count, the rows matching before paging;
--   - masked by default for every role: phone as '+' (when it had one), seven '*' and the last
--     two digits; email as its first character, '***@***' and the top-level domain. The name,
--     city, car, trim, colour, preferred date and embedding host are returned as stored. Staff
--     notes are not returned (free text that may hold a number), only whether there are any.
--     No reveal here: the audited reveal and export are A9's (D7 rule 3);
--   - each row carries its D12 type and status beside the stored ones: kind test_drive ->
--     test_drive, build_price -> quote; status booked -> scheduled, the rest as they are.
-- ops.leads holds no amount, so no app_auth.can_see_money() test is needed.
--
-- Left out: catalog.bookings (the showcase's bookings). No Engine migration defines or adopts the
-- catalog schema (DB-1's closed list left it out), so its columns are not in this repository and
-- neither the local stack nor CI has the table. Its rows join this read, labelled
-- 'legacy-booking', in the PR that adopts the table, once the owner supplies its definition.
--
-- Live safety. Additive only: two enum values per type, four nullable columns without a default
-- (a catalogue change, no rewrite; each CHECK scans public.leads once under the 1 s lock timeout
-- and passes, since every existing row is null there), two helpers and one read function. No row
-- is inserted, changed, moved or deleted; ops.leads is only read, never altered. Today's writers
-- are unaffected: the configurator server's inserts into ops.leads touch nothing changed here,
-- and capture_lead names its columns, so it writes exactly what it wrote before (the new columns
-- stay null until C4a fills them). The capture-lead edge function's own schema still accepts only
-- test_drive, quote, contact and whatsapp, so no new type reaches public.leads through it until
-- C4a. Safe to run twice: supabase/tests/0035 applies it again and compares.

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('a8.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('a8.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. D12's enum values.
-- =================================================================================================
alter type public.lead_type   add value if not exists 'reserve';
alter type public.lead_type   add value if not exists 'interest';
alter type public.lead_status add value if not exists 'scheduled' after 'contacted';
alter type public.lead_status add value if not exists 'closed';

-- =================================================================================================
-- 2. D12's new columns on public.leads, nullable, no default, each with a CHECK added only when
--    missing.
-- =================================================================================================
alter table public.leads add column if not exists email         text;
alter table public.leads add column if not exists reference     text;
alter table public.leads add column if not exists configuration jsonb;
alter table public.leads add column if not exists source        text;

do $$
declare
  c record;
begin
  for c in
    select * from (values
      ('leads_email_format',
       $c$check (email is null or (pg_catalog.length(email) between 3 and 320 and email ~ '^[^@[:space:]]+@[^@[:space:]]+$'))$c$),
      ('leads_reference_format',
       $c$check (reference is null or reference ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$')$c$),
      ('leads_configuration_object',
       $c$check (configuration is null or (pg_catalog.jsonb_typeof(configuration) = 'object' and pg_catalog.pg_column_size(configuration) <= 16384))$c$),
      ('leads_source_format',
       $c$check (source is null or source ~ '^[a-z0-9][a-z0-9_.-]{0,62}$')$c$)
    ) v(name, def)
  loop
    if not exists (select 1 from pg_catalog.pg_constraint k
                    where k.conrelid = 'public.leads'::pg_catalog.regclass and k.conname = c.name) then
      execute pg_catalog.format('alter table public.leads add constraint %I %s', c.name, c.def);
    end if;
  end loop;
end $$;

comment on column public.leads.email is
  'D12. Optional contact email. PII: staff read it masked by default (D7 rule 3).';
comment on column public.leads.reference is
  'D12. A short reference shown to the person (a booking or reservation code). Letters, digits, _ and -.';
comment on column public.leads.configuration is
  'D12. The configuration the person chose, as vocabulary ids only (no labels, no prices): a JSON object.';
comment on column public.leads.source is
  'D12. Where the lead came from (for example consumer-form). Lowercase, digits, _ . -.';

-- =================================================================================================
-- 3. The masking helpers. Null in, null out.
-- =================================================================================================
-- A phone: '+' when it had one, seven '*' and its last two digits. Fewer than six digits: all '*'.
create or replace function app_auth.mask_phone(p_phone text)
returns text
language sql immutable set search_path = '' as $fn$
  select case
    when p_phone is null then null
    when pg_catalog.length(pg_catalog.regexp_replace(p_phone, '[^0-9]', '', 'g')) < 6 then '*********'
    else (case when pg_catalog.btrim(p_phone) like '+%' then '+' else '' end)
         || '*******' || pg_catalog.right(pg_catalog.regexp_replace(p_phone, '[^0-9]', '', 'g'), 2)
  end
$fn$;

-- An email: its first character, '***@***' and the top-level domain ('a***@***.com'). Anything
-- that isn't name@domain: '***'.
create or replace function app_auth.mask_email(p_email text)
returns text
language sql immutable set search_path = '' as $fn$
  select case
    when p_email is null then null
    when pg_catalog.btrim(p_email) !~ '^[^@[:space:]]+@[^@[:space:]]+$' then '***'
    else pg_catalog.left(pg_catalog.btrim(p_email), 1) || '***@***'
         || coalesce('.' || pg_catalog.substring(pg_catalog.btrim(p_email), '\.([A-Za-z]{2,24})$'), '')
  end
$fn$;

-- =================================================================================================
-- 4. The legacy read (D22 = B). The access check comes first, so a caller who may not read leads
--    learns nothing from the argument checks.
-- =================================================================================================
create or replace function public.admin_legacy_leads(
  p_from date, p_to date, p_brand text default null, p_limit integer default 50, p_offset integer default 0)
returns table (source text, legacy_id text, created_at timestamptz, brand_id text, model_id text,
               trim_name text, colour text, type text, status text, legacy_kind text, legacy_status text,
               full_name text, phone_masked text, email_masked text, city text, preferred_date text,
               source_host text, has_notes boolean, consent_recorded boolean, total_count bigint)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform 1 from app_auth.require_staff('leads', 'r');
  perform app_auth.check_read_range(p_from, p_to, 400);
  if p_brand is not null and pg_catalog.length(p_brand) not between 1 and 200 then
    raise exception 'brand must be 1 to 200 characters' using errcode = '22023';
  end if;
  if p_limit is null or p_limit not between 1 and 200 then
    raise exception 'limit must be 1 to 200' using errcode = '22023';
  end if;
  if p_offset is null or p_offset not between 0 and 10000 then
    raise exception 'offset must be 0 to 10000' using errcode = '22023';
  end if;
  return query
    select 'legacy-configurator'::text,
           l.id::text,
           l.at,
           l.brand_id,
           l.model_id,
           l."trim",
           l.colour,
           case l.kind when 'test_drive' then 'test_drive' when 'build_price' then 'quote' end,
           case l.status when 'new' then 'new' when 'contacted' then 'contacted'
                         when 'booked' then 'scheduled' when 'closed' then 'closed' end,
           l.kind,
           l.status,
           l.name,
           app_auth.mask_phone(l.phone),
           app_auth.mask_email(l.email),
           l.city,
           l.preferred_date,
           l.source_host,
           coalesce(pg_catalog.length(pg_catalog.btrim(l.notes)), 0) > 0,
           false,
           pg_catalog.count(*) over ()
      from ops.leads l
     where l.at >= (p_from::timestamp at time zone 'Africa/Cairo')
       and l.at <  ((p_to + 1)::timestamp at time zone 'Africa/Cairo')
       and (p_brand is null or l.brand_id = p_brand)
     order by l.at desc, l.id desc
     limit p_limit offset p_offset;
end $fn$;

comment on function public.admin_legacy_leads(date, date, text, integer, integer) is
  'A8, D22 = B: legacy leads with no consent record, read-only, masked. Staff in the leads area at aal2.';

-- =================================================================================================
-- 5. Owners and EXECUTE, by name. The read: authenticated only. The helpers: their owner only (the
--    read runs as it).
-- =================================================================================================
alter function app_auth.mask_phone(text)                                       owner to postgres;
alter function app_auth.mask_email(text)                                       owner to postgres;
alter function public.admin_legacy_leads(date, date, text, integer, integer)   owner to postgres;

revoke execute on function app_auth.mask_phone(text) from public, anon, authenticated, service_role;
revoke execute on function app_auth.mask_email(text) from public, anon, authenticated, service_role;

revoke execute on function public.admin_legacy_leads(date, date, text, integer, integer) from public, anon, service_role;
grant  execute on function public.admin_legacy_leads(date, date, text, integer, integer) to authenticated;

-- =================================================================================================
-- 6. Asserts (read only).
-- =================================================================================================
-- 6a. The read answers as postgres: it can read ops.leads, and row-level security can't hide rows
--     from it there (it is a superuser, bypasses RLS, or owns the table without FORCE).
do $$
declare
  v_bad    text := '';
  v_bypass boolean;
  t        record;
begin
  select r.rolsuper or r.rolbypassrls into v_bypass from pg_catalog.pg_roles r where r.rolname = 'postgres';
  for t in
    select c.oid, c.oid::pg_catalog.regclass::text as rel, c.relowner, c.relrowsecurity, c.relforcerowsecurity
      from pg_catalog.pg_class c
     where c.oid = 'ops.leads'::pg_catalog.regclass
  loop
    if not pg_catalog.has_table_privilege('postgres', t.oid, 'SELECT') then
      v_bad := v_bad || 'postgres can''t read ' || t.rel || '; ';
    end if;
    if t.relrowsecurity and not v_bypass
       and (t.relowner <> 'postgres'::pg_catalog.regrole or t.relforcerowsecurity) then
      v_bad := v_bad || 'row-level security on ' || t.rel || ' would hide rows from postgres; ';
    end if;
  end loop;
  if v_bad <> '' then
    raise exception 'A8: the legacy read can''t answer as postgres: %', v_bad;
  end if;
end $$;

-- 6b. The new columns are nullable with no default (so nothing was rewritten and no existing row
--     changed), and the enum values exist.
do $$
declare
  v_bad text := '';
  c     text;
  v     text;
begin
  foreach c in array array['email', 'reference', 'configuration', 'source'] loop
    if not exists (select 1 from pg_catalog.pg_attribute a
                    where a.attrelid = 'public.leads'::pg_catalog.regclass and a.attname = c
                      and not a.attisdropped and not a.attnotnull and not a.atthasdef) then
      v_bad := v_bad || 'public.leads.' || c || ' is missing, not null or has a default; ';
    end if;
  end loop;
  foreach v in array array['test_drive', 'quote', 'contact', 'whatsapp', 'reserve', 'interest'] loop
    if not exists (select 1 from pg_catalog.pg_enum e
                    where e.enumtypid = 'public.lead_type'::pg_catalog.regtype and e.enumlabel = v) then
      v_bad := v_bad || 'lead_type lacks ' || v || '; ';
    end if;
  end loop;
  foreach v in array array['new', 'contacted', 'scheduled', 'qualified', 'won', 'lost', 'closed'] loop
    if not exists (select 1 from pg_catalog.pg_enum e
                    where e.enumtypid = 'public.lead_status'::pg_catalog.regtype and e.enumlabel = v) then
      v_bad := v_bad || 'lead_status lacks ' || v || '; ';
    end if;
  end loop;
  if v_bad <> '' then
    raise exception 'A8: the lead model is not as D12 says: %', v_bad;
  end if;
end $$;

-- 6c. No new function is executable by anon or service_role (directly, through PUBLIC or through a
--     role membership); the read is executable by authenticated, the helpers are not; each is
--     owned by postgres and runs with an empty search_path.
do $$
declare
  v_bad text := '';
  f     record;
begin
  for f in
    select v.sig, v.want_auth, p.oid, pg_catalog.pg_get_userbyid(p.proowner) as owner,
           coalesce(pg_catalog.array_to_string(p.proconfig, ','), '') as config
      from (values
        ('app_auth.mask_phone(text)',                                     false),
        ('app_auth.mask_email(text)',                                     false),
        ('public.admin_legacy_leads(date,date,text,integer,integer)',     true)
      ) v(sig, want_auth)
      join pg_catalog.pg_proc p on p.oid = v.sig::pg_catalog.regprocedure
  loop
    if pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE') then
      v_bad := v_bad || 'anon can execute ' || f.sig || '; ';
    end if;
    if pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE') then
      v_bad := v_bad || 'service_role can execute ' || f.sig || '; ';
    end if;
    if pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') is distinct from f.want_auth then
      v_bad := v_bad || 'authenticated EXECUTE on ' || f.sig || ' is not ' || f.want_auth || '; ';
    end if;
    if f.owner <> 'postgres' then
      v_bad := v_bad || f.sig || ' is owned by ' || f.owner || '; ';
    end if;
    if f.config <> 'search_path=""' then
      v_bad := v_bad || f.sig || ' runs with ' || f.config || '; ';
    end if;
  end loop;
  if v_bad <> '' then
    raise exception 'A8: the new functions are not as this migration says: %', v_bad;
  end if;
  raise notice 'A8: the legacy read, EXECUTE to authenticated only; anon and service_role can execute no new function';
end $$;

-- 6d. DB-1's assert still holds: nothing in the four adopted schemas is usable by anon or
--     authenticated.
do $$
declare bad text;
begin
  select string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; ')
    into bad from app_auth.adopted_exposure();
  if bad is not null then
    raise exception 'A8: the adopted schemas are exposed: %', bad;
  end if;
end $$;

-- =================================================================================================
-- 7. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('a8.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('a8.lock_timeout'), false);
