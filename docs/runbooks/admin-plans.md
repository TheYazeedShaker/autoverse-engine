# Runbook: the admin's Plans page and price book (A20, view only)

`/plans`: each plan's price, how many unfinished contracts are on it, and what it includes. `/prices`: the price book. They change nothing: until the writes come (A15 part 2), both are changed in the current admin. Read on each load, never on a timer.

## The flag

`admin_plans` in PostHog, evaluated on the server for the fixed distinct id `admin-portal`. One switch for both pages. Off, missing or unreachable: each shows the shell and its one line ("arrives in A20"), and nothing is read.

## The reads

| Page      | Read               | Area   | Withheld by the database                                                            |
| --------- | ------------------ | ------ | ----------------------------------------------------------------------------------- |
| `/plans`  | `admin_plans`      | plans  | prices, from everyone but owner, finance and advisor                                |
| `/prices` | `admin_price_book` | prices | our own details and the bank details, from the advisor (owner and finance get them) |

Both come with `20261230100000_commercial_reads.sql`. Without it each page says it isn't available yet. The invoice tax is shown as the invoices use it: above 1 a percentage, at or under 1 a fraction.

## Log events

`commercial_read_failed`, error or warn: `read` is the function, `reason` the database's code, `shape` or an error name such as `TimeoutError`. No line carries a price or a detail.

## Alerts to set

| Condition                               | Threshold   | Who                                             |
| --------------------------------------- | ----------- | ----------------------------------------------- |
| `commercial_read_failed` at error level | 5 in 10 min | the owner; turn the flag off if it doesn't stop |
