# Runbook: the admin's Plans page and price book (A20, view only)

`/plans`: each plan's price, how many unfinished contracts are on it, which clients they are, and what it includes. `/prices`: the price book, where each figure is used, and the clients with an exception. They change nothing: until the writes come (A15 part 2), both are changed in the current admin. Read on each load, never on a timer.

## The flag

`admin_plans` in PostHog, evaluated on the server for the fixed distinct id `admin-portal`. One switch for both pages. Off, missing or unreachable: each shows the shell and its one line ("arrives in A20"), and nothing is read.

## The reads

| Page      | Read               | Area    | Withheld by the database                                                            |
| --------- | ------------------ | ------- | ----------------------------------------------------------------------------------- |
| `/plans`  | `admin_plans`      | plans   | prices, from everyone but owner, finance and advisor                                |
| `/prices` | `admin_price_book` | prices  | our own details and the bank details, from the advisor (owner and finance get them) |
| both      | `admin_clients`    | clients | amounts, from everyone but owner, finance and advisor                               |
| `/prices` | `admin_client`     | clients | the same; one read for each client, ten at a time, sixty at most                    |

- **The clients on a plan** are the ones with an unfinished contract, which is what the plan's own number counts. **The market in the top bar** picks the clients; the plans and prices are the same everywhere. A client whose market nobody knows is always shown.
- **An exception** is what a client gets that its plan doesn't say: every one that still counts, with or without a last day, and a contract price that isn't the plan's list price (same currency and period only). Finance's `admin_finance_exceptions` can't be used here: it leaves out the ones with no last day.
- **"Used for"** is what the current admin, its invoices and the AI Studio do with a figure (`apps/admin/app/prices/uses.ts`). A figure nobody has traced says nothing: add its line there. **"Now"** names clients only where their record proves it.
- A client that couldn't be read, or is past the sixtieth, is counted in a line under the table. The prices never wait for the clients.
- Clients are links only while `admin_clients` is on.

Both come with `20261230100000_commercial_reads.sql`. Without it each page says it isn't available yet. The invoice tax is shown as the invoices use it: above 1 a percentage, at or under 1 a fraction.

## Log events

`commercial_read_failed`, error or warn: `read` is the function, `reason` the database's code, `shape` or an error name such as `TimeoutError`. No line carries a price or a detail.

## Alerts to set

| Condition                               | Threshold   | Who                                             |
| --------------------------------------- | ----------- | ----------------------------------------------- |
| `commercial_read_failed` at error level | 5 in 10 min | the owner; turn the flag off if it doesn't stop |
