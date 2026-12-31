-- To take supabase/migrations/20261231470000_showroom_sale_status.sql back. A live change: only on the owner's yes.
-- The showroom's read no longer says which cars are coming soon, and the page then shows every car as on sale: see
-- first that no car of a showroom that is on is marked coming soon. Run the whole file at once in the SQL editor.
-- A second run changes nothing. Proven by supabase/tests/0087.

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
  if pg_catalog.strpos(v_body, c_now) > 0 then
    execute pg_catalog.replace(pg_catalog.replace(pg_catalog.pg_get_functiondef(v_fn), E'\r', ''), c_now, c_was);
  end if;
end $$;

comment on function app_auth.showroom_answer(uuid, text, jsonb) is
  'A showroom''s content as a visitor gets it: without cars, trims and pictures that may no longer be shown, with today''s official prices.';
