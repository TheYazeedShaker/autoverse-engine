-- 20261231470000_showroom_sale_status.sql
-- The showroom page is told which cars are "Coming soon" (the showroom plan, step 3a; ADR 0018).
--
--   app_auth.showroom_answer(uuid, text, jsonb)   each car it gives also says its sale_status: on_sale or coming_soon
--
-- ONLY AFTER THE PAGE KNOWS IT. The showroom page refuses a key it doesn't know, so its own change (#255, the
-- consumer app) must be merged AND live first. The other way round, every showroom shows an error until it is.
--
-- WHERE IT IS READ. With today's prices, not in the frozen content: a car that goes on sale says so at once, in a
-- published showroom too, without publishing again. So app_auth.showroom_content, the saved versions and the
-- preview's fingerprint stay as they are.
--
-- WHO SETS IT. Whoever may change the catalogue (owner, operations, artist, tech), with
-- public.admin_set_model_sale_status (20261216220000), kept in the history; the car import writes the column too and
-- keeps what is there. Nothing here changes a car, or who may.
--
-- THE FUNCTION is not written out again: one line of the one that is there changes, and only if it is the one the
-- repository knows, by its fingerprint. Anything else stops the whole file. Its owner, grants and search_path stay.
--
-- Safe to run twice (supabase/tests/0087). To take it back: docs/runbooks/showroom-sale-status-undo.sql, and only
-- after that the page's change: for the same reason, never roll the page back past #255 while this is applied. The
-- page keeps an answer for up to 60 seconds (ADR 0017).

-- =================================================================================================
-- 0. Settings for this file.
-- =================================================================================================
select pg_catalog.set_config('ss.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('ss.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '5s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. Each car also says whether it is on sale.
-- =================================================================================================
do $$
declare
  c_known constant text := '59628f7b06b61912eb3374150fdb60c9';
  c_was   constant text := pg_catalog.replace($t$    select x.value as car, mo.id, x.n
$t$, E'\r', '');
  c_now   constant text := pg_catalog.replace($t$    select x.value || pg_catalog.jsonb_build_object('sale_status', mo.sale_status) as car, mo.id, x.n
$t$, E'\r', '');
  v_fn    pg_catalog.regprocedure := pg_catalog.to_regprocedure('app_auth.showroom_answer(uuid,text,jsonb)');
  v_body  text;
begin
  -- Line endings don't count: a function, or this file, pasted from Windows carries \r.
  select pg_catalog.replace(p.prosrc, E'\r', '') into v_body from pg_catalog.pg_proc p where p.oid = v_fn;
  if v_body is null then
    raise exception 'showroom sale status: there is no app_auth.showroom_answer(uuid, text, jsonb)';
  end if;
  if pg_catalog.md5(pg_catalog.replace(v_body, c_now, c_was)) <> c_known then
    raise exception 'showroom sale status: app_auth.showroom_answer isn''t the one the repository knows';
  end if;
  if pg_catalog.strpos(v_body, c_was) > 0 then
    execute pg_catalog.replace(pg_catalog.replace(pg_catalog.pg_get_functiondef(v_fn), E'\r', ''), c_was, c_now);
  end if;
end $$;

comment on function app_auth.showroom_answer(uuid, text, jsonb) is
  'A showroom''s content as a visitor gets it: without cars, trims and pictures that may no longer be shown, with today''s official prices and whether each car is on sale yet.';

-- =================================================================================================
-- 2. Check it is as this file says, or nothing of it is kept.
-- =================================================================================================
do $$
declare
  v_bad text := '';
  r text;
begin
  if not exists (select 1 from pg_catalog.pg_proc p
                  where p.oid = 'app_auth.showroom_answer(uuid,text,jsonb)'::pg_catalog.regprocedure
                    and pg_catalog.strpos(p.prosrc, '''sale_status'', mo.sale_status') > 0
                    and not p.prosecdef and p.provolatile = 's' and pg_catalog.pg_get_userbyid(p.proowner) = 'postgres'
                    and pg_catalog.array_to_string(p.proconfig, ',') = 'search_path=""') then
    v_bad := v_bad || 'showroom_answer doesn''t say it, or has other settings; ';
  end if;
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if pg_catalog.has_function_privilege(r, 'app_auth.showroom_answer(uuid,text,jsonb)', 'EXECUTE') then
      v_bad := v_bad || 'showroom_answer can be run by ' || r || '; ';
    end if;
  end loop;
  if v_bad <> '' then
    raise exception 'showroom sale status: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 3. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('ss.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('ss.lock_timeout'), false);
