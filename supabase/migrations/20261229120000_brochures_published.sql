-- 20261229120000_brochures_published.sql
-- brochures.published: one row per brochure and market, holding the page as it was when somebody
-- pressed Publish. The brochure admin writes it and the showcase draws the page from it, both from
-- their servers with the service role. Until now the admin's rows were working copies with no mark
-- that says "this may be shown", so the showcase had to read its own files.
--
-- What this does, in order:
--   0. a 1 s lock timeout, restored at the end (as in DB-1 and the brochures.model_ids migration);
--   1. only where brochures.published does not exist: the table, its key, its four checks, one
--      index, the updated_at trigger on ops.set_updated_at() (the function every brochures table
--      already uses; no new one), the comments, RLS on with no policy, everything revoked from anon,
--      authenticated and service_role, then select, insert and update granted to service_role.
--      Where the table exists, nothing in this section runs and nothing changes;
--   2. asserts, which only read: it is an ordinary table with RLS on and no policy, service_role
--      can't delete or truncate it; and the DB-1 assert, nothing in the four adopted schemas is
--      usable by anon or authenticated, and every table there has RLS;
--   3. the setting from section 0 restored.
--
-- It adds no row, so nothing is published by applying it: every page goes on being drawn from the
-- showcase's own files until somebody presses Publish. It reads, changes and drops nothing else.
-- To take it back while nothing has been published: drop table brochures.published.
--
-- Why no DELETE for the service role: taking a page down sets taken_down_at. The row stays, so
-- what was shown, and who published it, can still be read, and publishing again reuses the row and
-- so the link. Every publish is also a line in brochures.publish_history, which this leaves as it is.
--
-- Why payload is one jsonb value: it is a frozen document in the contract both servers validate
-- (the showcase refuses a row that does not fit and draws its file instead). The columns beside it
-- are only what a query filters or a list shows.

-- =================================================================================================
-- 0. Settings for this file. A lock not got within 1 s rolls the whole migration back.
-- =================================================================================================
select pg_catalog.set_config('published.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);

-- =================================================================================================
-- 1. The table, only where it does not exist.
-- =================================================================================================
do $published$
begin
  if to_regclass('brochures.published') is not null then
    raise notice 'brochures.published exists: left exactly as it is';
    return;
  end if;

  create table brochures.published (
    brand_id      text not null,
    market        text not null,
    model_id      text not null,
    design        text not null,
    payload       jsonb not null,
    at            timestamptz not null,
    by            text,
    taken_down_at timestamptz,
    taken_down_by text,
    updated_at    timestamptz not null default now(),
    constraint published_pkey primary key (brand_id, market, model_id)
  );

  comment on table brochures.published is 'One row per brochure and market: the page as it was when it was last published. The showcase draws the page from it while taken_down_at is null. Written by the brochure admin''s Publish and Take down, and by nothing else.';
  comment on column brochures.published.brand_id is 'The admin''s brand id. The showcase''s own brand id is inside the payload.';
  comment on column brochures.published.market is 'The two-letter country the page is for.';
  comment on column brochures.published.model_id is 'The brochure''s id, as in its public address. Not always the admin''s model id: see brochures.model_ids.';
  comment on column brochures.published.design is 'The design it went out in, the same as inside the payload.';
  comment on column brochures.published.payload is 'The frozen page: { contract, design, brand, model, page?, specs }. No price is frozen: the showcase joins prices from the catalogue on each read.';
  comment on column brochures.published.at is 'When it was last published. A date still to come is not published yet.';
  comment on column brochures.published.by is 'Who published it. For the admin only: the showcase never reads this column.';
  comment on column brochures.published.taken_down_at is 'Null while the page is live. Set by Take down; set back to null by publishing again.';

  -- Ids, not words: the shape both servers already refuse anything else at, checked here too so a
  -- row written by hand can't be one the showcase would not open.
  alter table brochures.published add constraint published_shape_ck
    check (
      brand_id ~ '^[a-z0-9][a-z0-9-]{0,79}$'
      and model_id ~ '^[a-z0-9][a-z0-9-]{0,79}$'
      and design ~ '^[a-z0-9][a-z0-9-]{0,39}$'
      and market ~ '^[A-Z]{2}$'
    );

  -- An object that says the same design as the column: two answers to one question is how a page
  -- loads a design that can't draw it.
  alter table brochures.published add constraint published_payload_ck
    check (jsonb_typeof(payload) = 'object' and payload ->> 'design' is not distinct from design);

  -- A page is words and settings, never pictures. A payload over this is a mistake, not a page.
  alter table brochures.published add constraint published_size_ck
    check (pg_catalog.octet_length(payload::text) <= 2097152);

  alter table brochures.published add constraint published_down_ck
    check (taken_down_at is null or taken_down_at >= at);

  -- The showcase asks by model and market, and does not know the admin's brand id.
  create index published_model_idx on brochures.published (model_id, market);

  create trigger published_set_updated_at
    before update on brochures.published
    for each row execute function ops.set_updated_at();

  -- Who may use it: RLS on with no policy, nothing for the two roles a browser can hold, and three
  -- rights for service_role, which only servers hold. Its default privileges are revoked first, so
  -- it has these three and no others whatever the project's defaults are.
  alter table brochures.published enable row level security;

  revoke all on brochures.published from public, anon, authenticated, service_role;

  grant select, insert, update on brochures.published to service_role;
end
$published$;

-- =================================================================================================
-- 2. Asserts, reading only.
-- =================================================================================================
do $$
declare bad text;
begin
  if (select c.relkind from pg_catalog.pg_class c where c.oid = 'brochures.published'::regclass) <> 'r' then
    raise exception 'brochures.published exists but is not an ordinary table';
  end if;
  if not (select c.relrowsecurity from pg_catalog.pg_class c where c.oid = 'brochures.published'::regclass) then
    raise exception 'brochures.published has row-level security off';
  end if;
  if exists (select 1 from pg_catalog.pg_policy p where p.polrelid = 'brochures.published'::regclass) then
    raise exception 'brochures.published has a policy; it must have none';
  end if;
  if pg_catalog.has_table_privilege('service_role', 'brochures.published', 'DELETE, TRUNCATE') then
    raise exception 'service_role can delete from brochures.published; a page taken down must keep its row';
  end if;

  select string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; ')
    into bad from app_auth.adopted_exposure();
  if bad is not null then
    raise exception 'DB-1 assert, run by the brochures.published migration: the adopted schemas are exposed: %', bad;
  end if;
end $$;

-- =================================================================================================
-- 3. Restore the setting from section 0.
-- =================================================================================================
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('published.lock_timeout'), false);
