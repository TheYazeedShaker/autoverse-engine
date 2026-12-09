-- 20261209120000_brochure_model_ids.sql
-- brochures.model_ids: one row per model in the brochure admin's own model list, naming the
-- brochure model and the catalogue model it is. The admin needs it during the merge and adds no
-- migrations of its own, so the table lands here: the brochures schema is the Engine's since A1
-- (ADR 0027). The SQL is the admin side's, unchanged but for this repo's conventions: this header,
-- one catalogue guard in place of drop-and-re-add, and the DB-1 assert at the end.
--
-- What this does, in order:
--   0. a 1 s lock timeout, restored at the end (as in DB-1 and DB-2);
--   1. only where brochures.model_ids does not exist: the table, its four checks, two indexes, the
--      updated_at trigger on ops.set_updated_at() (the function every brochures table already
--      uses; no new one), the comments, RLS on with no policy, everything revoked from anon and
--      authenticated, and select, insert, update and delete granted to service_role. Where the
--      table exists, nothing in this section runs and nothing changes;
--   2. asserts, which only read: the table is an ordinary table with no policy; and the DB-1
--      assert, nothing in the four adopted schemas is usable by anon or authenticated, and every
--      table there has RLS;
--   3. the setting from section 0 restored.
--
-- It seeds no rows (the rows are the admin side's, written once by the owner after this applies),
-- renames nothing, and reads or writes no other table.
--
-- Why the table exists. Three systems name the same car: the admin (one id per render folder), the
-- brochure, and the catalogue that sells it. Mostly the three agree. Two cases don't, shown with
-- placeholder ids:
--   - one car sold as two versions: the admin has suv-b-ev and suv-b-phev (two render folders),
--     the brochure and the catalogue have suv-b, with trims ev and phev;
--   - one car the catalogue calls something else: the admin and the brochure have saloon-c, the
--     catalogue saloon-c-long.
-- The brochure and catalogue ids are taken as given and the admin's is translated into them: the
-- admin's ids are in render paths, frame addresses and links already sent, so they are never
-- renamed. A row only says which three names are one car.
--
-- Why it is keyed by the admin's id: it is the one of the three that is unique for certain. A
-- brochure id is shared by two rows when a car is sold as two versions, the case this table is for.
--
-- Why a missing row is fine: the admin derives the plain row (every id equal to its own) for any
-- model the table says nothing about, so the table only ever holds the exceptions.

-- =================================================================================================
-- 0. Settings for this file. A lock not got within 1 s rolls the whole migration back.
-- =================================================================================================
select pg_catalog.set_config('model_ids.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);

-- =================================================================================================
-- 1. The table, only where it does not exist. Where it does (the live project, if the admin side's
--    script was run there first), every statement below is skipped: nothing is dropped, re-added,
--    re-granted or locked.
-- =================================================================================================
do $model_ids$
begin
  if to_regclass('brochures.model_ids') is not null then
    raise notice 'brochures.model_ids exists: left exactly as it is';
    return;
  end if;

  -- One row per model the admin knows. Every column but trim_of is not null and text, because
  -- every one of them is an id somebody has to be able to join on; trim_of is null for the
  -- ordinary case, a car that is a whole brochure on its own.
  create table brochures.model_ids (
    admin_model_id      text primary key,
    brand_id            text not null,
    brochure_model_id   text not null,
    brochure_brand_id   text not null,
    catalog_model_id    text not null,
    configurator_models jsonb not null default '[]'::jsonb,
    trim_of             jsonb,
    updated_at          timestamptz not null default now(),
    updated_by          text
  );

  comment on table brochures.model_ids is 'One row per model in the platform''s own model list: which brochure model and which catalogue model it is, and which of the platform''s render folders a brochure model draws on. A translation, never a rename — no id in this table is the authority for anything, and a model with no row here is read as agreeing with everybody.';
  comment on column brochures.model_ids.admin_model_id is 'The platform''s own id, one per render folder. The key, because it is the only one of the three that is unique for certain.';
  comment on column brochures.model_ids.brochure_model_id is 'The one id a brochure is known by: the showcase''s and the catalogue''s. Two of our models can share it — a car sold as an electric and as a hybrid is one brochure with two trims.';
  comment on column brochures.model_ids.brochure_brand_id is 'The showcase''s brand id. Derived as the brand and its market where nobody says otherwise, and stored rather than derived in code because a derived id is a guess the day a brand breaks the pattern.';
  comment on column brochures.model_ids.catalog_model_id is 'The catalogue''s id. The same as brochure_model_id for every row today, and its own column because the catalogue is not ours to rename.';
  comment on column brochures.model_ids.configurator_models is 'The admin model ids whose renders this brochure draws on, as an array of strings. Held on every row of a brochure rather than on one of them, so that reading any row answers the question. The platform takes the union over a brochure''s rows, so an incomplete answer is still a right one.';
  comment on column brochures.model_ids.trim_of is 'For one of our models that is one TRIM of another brochure: { "model": "<brochure model>", "trim": "<trim id>" }. Null for the ordinary case. The trim id is the one the brochure and the catalogue use, which is not always how the render folder spells it.';

  -- Ids, not words: the same shape the admin's server already refuses anything else at, checked
  -- here too so that a row written by hand in the SQL editor cannot be one the admin would not open.
  alter table brochures.model_ids add constraint model_ids_shape_ck
    check (
      admin_model_id    ~ '^[a-z0-9][a-z0-9-]{0,78}[a-z0-9]$'
      and brand_id          ~ '^[a-z0-9][a-z0-9-]{0,78}[a-z0-9]$'
      and brochure_model_id ~ '^[a-z0-9][a-z0-9-]{0,78}[a-z0-9]$'
      and brochure_brand_id ~ '^[a-z0-9][a-z0-9-]{0,78}[a-z0-9]$'
      and catalog_model_id  ~ '^[a-z0-9][a-z0-9-]{0,78}[a-z0-9]$'
    );

  -- Both jsonb columns are checked for their shape: a column whose type is "anything" is a column
  -- the next reader has to guess at.
  alter table brochures.model_ids add constraint model_ids_json_ck
    check (
      jsonb_typeof(configurator_models) = 'array'
      and (trim_of is null or jsonb_typeof(trim_of) = 'object')
    );

  -- A trim row has to say both halves: a trim with no model does not know what it is a trim of,
  -- and a model with no trim cannot be told from the brochure itself.
  alter table brochures.model_ids add constraint model_ids_trim_of_ck
    check (
      trim_of is null
      or (
        (trim_of ->> 'model') is not null
        and (trim_of ->> 'trim') is not null
        and trim_of ->> 'model' ~ '^[a-z0-9][a-z0-9-]{0,78}[a-z0-9]$'
        and length(trim_of ->> 'trim') between 1 and 40
      )
    );

  -- A trim of a brochure has to be a trim of THAT brochure, or a row could put a trim under a
  -- model it does not belong to.
  alter table brochures.model_ids add constraint model_ids_trim_of_self_ck
    check (trim_of is null or trim_of ->> 'model' = brochure_model_id);

  -- Read per brand (every brochure screen is one brand's) and grouped by brochure model (which is
  -- what turns two of the admin's cars into one line).
  create index model_ids_brand_idx
    on brochures.model_ids (brand_id);
  create index model_ids_brochure_idx
    on brochures.model_ids (brand_id, brochure_model_id);

  create trigger model_ids_set_updated_at
    before update on brochures.model_ids
    for each row execute function ops.set_updated_at();

  -- Who may use it: RLS on with no policy, the two roles a browser can hold revoked, and the four
  -- DML rights for service_role, which only servers hold. Stricter than the other brochures
  -- tables, which carry A1's inert staff-read policy: this one has none until a staff page needs
  -- to read it.
  alter table brochures.model_ids enable row level security;

  revoke all on brochures.model_ids from anon, authenticated;

  grant select, insert, update, delete on brochures.model_ids to service_role;
end
$model_ids$;

-- =================================================================================================
-- 2. Asserts, reading only. The table is an ordinary table with no policy (so a later grant on
--    brochures can't open it through one), whether this file made it or found it. Then DB-1's
--    assert: nothing in the four adopted schemas is usable by anon or authenticated, and every
--    table there has RLS.
-- =================================================================================================
do $$
declare bad text;
begin
  if (select c.relkind from pg_catalog.pg_class c where c.oid = 'brochures.model_ids'::regclass) <> 'r' then
    raise exception 'brochures.model_ids exists but is not an ordinary table';
  end if;
  if exists (select 1 from pg_catalog.pg_policy p where p.polrelid = 'brochures.model_ids'::regclass) then
    raise exception 'brochures.model_ids has a policy; it must have none';
  end if;

  select string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; ')
    into bad from app_auth.adopted_exposure();
  if bad is not null then
    raise exception 'DB-1 assert, run by the brochures.model_ids migration: the adopted schemas are exposed: %', bad;
  end if;
end $$;

-- =================================================================================================
-- 3. Restore the setting from section 0.
-- =================================================================================================
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('model_ids.lock_timeout'), false);
