-- 20261231360000_test_drive_clicked.sql
-- The press of "Test Drive" on a configurator can be kept, as the press of "Build & Price" is (A19b).
--
--   analytics.events            one more kind is allowed: test_drive_clicked
--   analytics.rollup_day(date)  a visit with that press counts as "used", as one with build_price_clicked does
--
-- WHY BOTH. "Used" is a visit in which somebody did at least one thing on purpose. The kinds that count are
-- written out in rollup_day, so a kind that is only allowed would be kept and count nowhere.
--
-- NOTHING IS COUNTED YET. The configurator's page already says when the button is pressed; its server drops it
-- until it is told the new kind, and it must not be told before this is live: it writes up to 200 events at once,
-- and one refused kind refuses them all.
--
-- HISTORY. No row and no day is changed. A day is counted again only when the server's own hourly run does so.
-- The list is only made longer, so every row that is there fits it.
--
-- THE FUNCTION is not written out again: the one that is there gets one line more, and only if it is the one the
-- repository knows, by its fingerprint. Anything else stops the whole file. Its owner, grants and search_path stay.
--
-- Safe to run twice (supabase/tests/0076). To take it back: stop the server sending the kind, delete or keep its
-- rows, then put the list and the function back as in the baseline (20261202180000).

-- =================================================================================================
-- 0. Settings for this file. A visitor's event waits while the list is changed, so nothing here waits long.
-- =================================================================================================
select pg_catalog.set_config('tdc.lock_timeout', pg_catalog.current_setting('lock_timeout'), false);
select pg_catalog.set_config('tdc.search_path', pg_catalog.current_setting('search_path'), false);
select pg_catalog.set_config('lock_timeout', '1s', false);
select pg_catalog.set_config('search_path', '', false);

-- =================================================================================================
-- 1. "Used" counts it. First, so the table is locked only at the end.
-- =================================================================================================
do $$
declare
  c_known constant text := '5ea44709f75845d03c3cec5d7da5c1cb';
  c_line  constant text := '         ''build_price_clicked''';
  v_fn    pg_catalog.regprocedure := pg_catalog.to_regprocedure('analytics.rollup_day(date)');
  v_body  text;
  v_def   text;
begin
  -- Line endings don't count: a function pasted from Windows carries \r.
  select pg_catalog.replace(p.prosrc, E'\r', '') into v_body from pg_catalog.pg_proc p where p.oid = v_fn;
  if v_body is null then
    raise exception 'test drive clicked: there is no analytics.rollup_day(date)';
  end if;
  if pg_catalog.md5(pg_catalog.replace(v_body, c_line || E',\n         ''test_drive_clicked''', c_line)) <> c_known then
    raise exception 'test drive clicked: analytics.rollup_day(date) isn''t the one the repository knows';
  end if;
  if pg_catalog.strpos(v_body, '''test_drive_clicked''') = 0 then
    v_def := pg_catalog.replace(pg_catalog.pg_get_functiondef(v_fn), E'\r', '');
    execute pg_catalog.replace(v_def, c_line, c_line || E',\n         ''test_drive_clicked''');
  end if;
end $$;

-- =================================================================================================
-- 2. The kinds an event may have.
-- =================================================================================================
do $$
declare
  c_old constant text[] := array['opened', 'seen', 'rotated', 'colour_changed', 'trim_changed', 'interior_opened',
    'interaction_played', 'daynight_toggled', 'time_spent', 'build_price_clicked'];
  v_def   text;
  v_kinds text[];
begin
  select pg_catalog.pg_get_constraintdef(c.oid) into v_def
    from pg_catalog.pg_constraint c
   where c.conrelid = 'analytics.events'::pg_catalog.regclass and c.conname = 'events_kind_check';
  select pg_catalog.array_agg(m[1]) into v_kinds from pg_catalog.regexp_matches(v_def, '''([a-z_]+)''', 'g') m;
  if v_kinds @> array['test_drive_clicked'] and v_kinds <@ (c_old || array['test_drive_clicked']) and v_kinds @> c_old then
    return;   -- already so
  end if;
  if v_kinds is null or not (v_kinds @> c_old and v_kinds <@ c_old) then
    raise exception 'test drive clicked: events_kind_check isn''t the one the repository knows: %', coalesce(v_def, 'missing');
  end if;
  -- One statement, so no event is ever kept without a check.
  alter table analytics.events
    drop constraint events_kind_check,
    add constraint events_kind_check check (kind in (
      'opened',
      'seen',
      'rotated',
      'colour_changed',
      'trim_changed',
      'interior_opened',
      'interaction_played',
      'daynight_toggled',
      'time_spent',
      'build_price_clicked',
      'test_drive_clicked'
    ));
end $$;

-- =================================================================================================
-- 3. Check it is as this file says, or nothing of it is kept.
-- =================================================================================================
do $$
declare
  v_bad text := '';
begin
  if not exists (select 1 from pg_catalog.pg_proc p
                  where p.oid = 'analytics.rollup_day(date)'::pg_catalog.regprocedure
                    and pg_catalog.strpos(p.prosrc, '''test_drive_clicked''') > 0
                    and not p.prosecdef and pg_catalog.array_to_string(p.proconfig, ',') = 'search_path=""') then
    v_bad := v_bad || 'rollup_day doesn''t count it, or has other settings; ';
  end if;
  if pg_catalog.has_function_privilege('anon', 'analytics.rollup_day(date)', 'EXECUTE')
     or pg_catalog.has_function_privilege('authenticated', 'analytics.rollup_day(date)', 'EXECUTE')
     or not pg_catalog.has_function_privilege('service_role', 'analytics.rollup_day(date)', 'EXECUTE') then
    v_bad := v_bad || 'rollup_day has another EXECUTE; ';
  end if;
  if not exists (select 1 from pg_catalog.pg_constraint c
                  where c.conrelid = 'analytics.events'::pg_catalog.regclass and c.conname = 'events_kind_check'
                    and c.convalidated and pg_catalog.strpos(pg_catalog.pg_get_constraintdef(c.oid), '''test_drive_clicked''') > 0) then
    v_bad := v_bad || 'the kind isn''t allowed; ';
  end if;
  -- DB-1's assert still holds.
  select v_bad || coalesce(string_agg(finding || ' ' || object_schema || '.' || object_name || ' ' || grantee, '; '), '')
    into v_bad from app_auth.adopted_exposure();
  if v_bad <> '' then
    raise exception 'test drive clicked: not as this migration says: %', v_bad;
  end if;
end $$;

-- =================================================================================================
-- 4. Restore the settings from section 0.
-- =================================================================================================
select pg_catalog.set_config('search_path', pg_catalog.current_setting('tdc.search_path'), false);
select pg_catalog.set_config('lock_timeout', pg_catalog.current_setting('tdc.lock_timeout'), false);
