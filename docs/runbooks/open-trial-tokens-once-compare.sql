-- Run just before and just after 20261230110000_open_trial_tokens_once.sql is applied, and compare. Read
-- only, no names. Expected:
--   - a row per trial with no end date: period_to is a date before and empty after. "used" becomes
--     used_since_start and "tokens_left" becomes left_when_counted_once (the same, unless it had renewed);
--   - the row "all other contracts": exactly the same before and after, unless somebody used tokens or
--     changed a contract between the two runs.
begin transaction read only;
with b as (
  select s.org_id, s.billing_cycle, coalesce(s.starts_on, s.created_at::date) as first_day, accounts.credits_balance(s.org_id) as j,
         s.status = 'trial' and s.trial_ends_on is null as open_trial
    from accounts.subscriptions s where s.status not in ('ended', 'cancelled')
), u as (
  select b.*, (select greatest(coalesce(-sum(l.credits), 0), 0) from accounts.usage_ledger l
                where l.org_id = b.org_id and l.pack_id is null and l.at >= (b.first_day::timestamp at time zone 'Africa/Cairo')) as since
    from b where b.open_trial
)
select 'trial ' || row_number() over (order by first_day, org_id) as what, billing_cycle, j ->> 'period_from' as period_from, j ->> 'period_to' as period_to,
       j ->> 'monthly' as tokens_in_all, j ->> 'used' as used, j ->> 'total' as tokens_left, since::text as used_since_start,
       greatest((j ->> 'monthly')::numeric - since, 0)::text as left_when_counted_once
  from u
union all
select 'all other contracts: ' || count(*), null, null, null, null, null, null, null,
       coalesce(md5(string_agg(org_id::text || j::text, ',' order by org_id)), 'none')
  from b where not open_trial
order by 1;
rollback;
