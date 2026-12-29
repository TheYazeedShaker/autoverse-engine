-- Before merging supabase/migrations/20261230110000_open_trial_tokens_once.sql: what it expects of the live
-- project. Read only: run it in the SQL editor. Every row must say ok = true. No names, only counts.
begin transaction read only;
select check_name, ok, found from (
  -- Line endings don't count: the live function was pasted with Windows ones.
  select 1 as n, 'credits_balance is the function the migration replaces' as check_name,
         coalesce(bool_and(md5(replace(p.prosrc, E'\r', '')) = '73717183af3e4176dd354b6f5cc825ce'), false) as ok,
         coalesce(max(md5(replace(p.prosrc, E'\r', ''))), 'missing') as found
    from pg_proc p where p.oid = to_regprocedure('accounts.credits_balance(uuid)')
  union all
  select 2, 'its owner is postgres, and only the service role and studio_app may run it',
         coalesce(bool_and(pg_get_userbyid(p.proowner) = 'postgres' and has_function_privilege('service_role', p.oid, 'EXECUTE')
           and has_function_privilege('studio_app', p.oid, 'EXECUTE') and not has_function_privilege('anon', p.oid, 'EXECUTE')
           and not has_function_privilege('authenticated', p.oid, 'EXECUTE')), false), coalesce(max(p.proacl::text), 'default')
    from pg_proc p where p.oid = to_regprocedure('accounts.credits_balance(uuid)')
  union all
  -- With a start and an end of contract the AI Studio counts a term of its own (the allowance times its
  -- months) and doesn't use this function's allowance.
  select 3, 'no trial without an end date has a contract end date', count(*) = 0, count(*) || ' have'
    from accounts.subscriptions s where s.status = 'trial' and s.trial_ends_on is null and s.ends_on is not null
  union all
  select 4, 'for information: trials this changes, and those on a yearly contract', true,
         count(*) || ', ' || count(*) filter (where s.billing_cycle = 'yearly')
    from accounts.subscriptions s where s.status = 'trial' and s.trial_ends_on is null
) x order by n;
rollback;
