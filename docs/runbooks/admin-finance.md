# Runbook: the admin's Finance page (A22)

What needs doing about money, the figures, then the invoices, the contracts and the exceptions, for the whole company ("All markets"). Read on each load, never on a timer. **Invoices, payments and contracts are still made and changed in the current admin** (D14), except behind the switches below; so are costs and exchange rates while `admin_finance_edit` is off: the buttons open it in a new tab and say so. Only owner, finance and advisor can open the page, and the database gives its amounts to nobody else; an advisor gets no button that changes something.

## Before switching it on

1. The reads are live: A15's (`20261230100000_commercial_reads.sql`) and `20261231180000_finance_exceptions.sql`, after `docs/runbooks/a22-finance-exceptions-precheck.sql`. Without the second, the page says exceptions can't be shown yet; the rest works.
2. `ADMIN_CONFIGURATOR_URL` is already set for the Cars pages. Without it there are no links into the current admin.
3. Switch `admin_finance` on in PostHog (distinct id `admin-portal`). Off, missing or unreachable: `/finance` shows "Finance arrives in A22." and nothing is read.
4. Compare the figures with the current admin's Finance page, set to this month and to the currency that has no conversion.

## Changing costs and exchange rates here

Behind `admin_finance_edit` (distinct id `admin-portal`), on top of `admin_finance`. Off, missing or unreachable: the page is as before, and a request sent anyway is refused. Only owner and finance; an advisor sees the figures without buttons.

**In this order:**

1. The migration `20261231280000_costs.sql` is live, and `admin-mutate` is deployed after it. Without the function, a button answers "This isn't switched on yet."
2. Switch `admin_finance_edit` on.
3. The same day, take these out of the current admin: adding, changing and removing a cost (`POST /api/admin/finance/costs`, `DELETE /api/admin/finance/costs/<id>`) and the exchange rate (`PUT /api/admin/finance/fx`). Its daily run stays: it reads Amazon's, Anthropic's and the providers' costs, and copies the fixed ones into the new month.

- **A fixed cost removed from this month alone comes back that night** from last month's. The dialog says so. To end one, first change last month's so it no longer repeats.
- **A figure the daily run reads** can't be typed over or removed.
- **A rate** changes the current admin's totals in one currency, also for that month. This page's own totals use it with `admin_finance_usd` on, and convert nothing with it off.
- **A change is refused if somebody else changed it first**, and the page then shows what is there now.

To go back, switch the flag off; what was changed stays, because both admins use the same rows.

## Changing invoices and payments here

Behind `admin_invoices_edit` (distinct id `admin-portal`), on top of `admin_finance`. Off, missing or unreachable: the buttons open the current admin as before, nothing more is read, and a request sent anyway is refused. Only owner and finance; an advisor sees the invoices without buttons.

**In this order:**

1. The migration `20261231400000_invoices_edit.sql` is live, and `admin-mutate` is deployed after it. Without the function, a button answers "This isn't switched on yet."
2. The configurator server has the two addresses for it (`invoice-send` and `money-run`, its `docs/new-admin.md`). `ADMIN_CONFIGURATOR_URL` and `ADMIN_SERVER_SECRET` are the ones the live facts use already.
3. **On the same day, both:** `INVOICES_IN_NEW_ADMIN=on` on the configurator server, then `admin_invoices_edit` here. The first stops the same buttons in the current admin and opens the two addresses. Its own Send emails before it marks the invoice sent, so with both on a client could get two emails.
4. Make a draft for a test client whose billing email is your own, send it, and void it. Void keeps its number.

- **Numbers** come from the same counter as the current admin's and the nightly run's. A draft that was made keeps its number for good, also when it is void.
- **Sending** needs the number typed, and says the address. The invoice stops being a draft before the email leaves. If the email surely didn't go, it is a draft again. If nobody can confirm it, the invoice asks a person: "It arrived", or "Make it a draft again". Look in the email service first: a second email is a second bill to the client. The same question comes when the server couldn't save how it went; the answer to whoever pressed Send says which of the two to choose.
- **Voiding** needs a reason, and the number typed once it was sent. The client's link then shows it as void with that reason. One with a payment on it can't be voided: void the payment first.
- **What a contract or a top-up put on an invoice** is billed again by the next automatic draft when the invoice is void or the line is taken off. An automatic draft voided on its own billing day comes back within the hour.
- **A payment** is in the invoice's currency and never more than is owed.
- **"Run the nightly work now"** asks the configurator server for the same work it does every night, and records who asked.

To go back: switch `admin_invoices_edit` off, then take `INVOICES_IN_NEW_ADMIN` away. What was changed stays, because both admins use the same rows. An invoice whose email nobody confirmed can only be settled here.

## One total in US dollars, and the profit by client

Behind `admin_finance_usd` (distinct id `admin-portal`), on top of `admin_finance`. Off, missing or unreachable: the two currencies stay beside each other, there is no profit, and no rate is read for it. No migration and no function: every read is live since A15. Owner, finance and advisor see it; the forms stay with owner and finance.

- **The rate** is the one finance typed for the month (`admin_finance_fx_rates`), else the newest one before it, never a later one: the current admin's own rule. The top of the page says which rate this month uses and whose month it is, and a list of months names those that use an earlier one.
- **No rate at all** isn't guessed: the two currencies stay beside each other there, and a profit that needs it says "No rate". A read that failed says so.
- **Which month's rate:** what is owed, invoiced and paid this month, the contracts' worth and the last 30 days' tokens use this month's. Each month of the 12 month lists and of the profit uses its own.
- **Never converted:** an invoice, a payment, a contract or a typed cost in the lists. They keep the currency they were made in.

**Profit by client**, the last 12 months with this one so far:

| Line                 | What it counts                                                                                                                                                                                |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Invoiced             | the invoices' amounts before tax (`admin_invoices`), by the month they were issued, paid or not. No drafts, no voided ones. A yearly invoice counts whole in its month                        |
| Its own costs        | the cost rows with that client on them (`admin_finance_costs`): its N-Gen work, read every night, and what was typed for it. In both currencies                                               |
| Profit               | invoiced less its own costs. With no cost recorded: "Up to", because nobody recorded one, which isn't a cost of 0                                                                             |
| Shared costs         | the cost rows with no client: hosting, Anthropic, salaries. **Not split between clients**, because no rule for a split has been decided. They come off the company's profit alone             |
| Our own N-Gen use    | the cost rows of the internal organisation, which isn't a client                                                                                                                              |
| Left for the company | everything invoiced to clients less every cost, from the same rows as "What it costs to run". "Up to" when a client's costs are unknown. Each line is rounded by itself, so a cent can differ |

- **It says what is missing:** months before the first recorded cost, months without salaries, invoices and costs past the newest 1,000, months without a rate, and invoices to ourselves.
- **What it can't know:** a month in which nobody recorded a client's cost looks like a month without one. N-Gen work is recorded by itself; anything else has to be typed.
- **An invoice dated after today** counts from its day on.
- **It differs from the current admin's margin**, which counts tax as revenue and leaves out a client's costs typed in pounds. A client's N-Gen cost is the nightly figure there is for the month, so it can be some cents and up to a day from the current admin's.
- **Work done with a client's own AI key** costs us nothing, so it isn't in here.

## Where each figure comes from

| Part                                                        | Read                                                                   | What it counts                                                                                |
| ----------------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| One invoice (`?invoice=<id>`): its lines, sums and payments | `admin_invoice`, or `admin_invoice_to_edit` with `admin_invoices_edit` | only when it is opened. A voided payment is shown and not counted                             |
| Invoices, late, draft, unpaid                               | `admin_invoices`                                                       | the newest 1,000. Late: past its due day and not fully paid, marked by the nightly run or not |
| Revenue a month, contracts                                  | `admin_clients`                                                        | running and late-paying contracts; a yearly one is a twelfth. Trials and paused ones are 0    |
| Clients owe, invoiced, paid                                 | `admin_finance_invoice_totals`                                         | owed and late as they stand today; invoiced and paid this month                               |
| Invoiced, month by month                                    | `admin_finance_revenue_by_product`                                     | invoice lines before tax, 12 months; no drafts, no voided invoices                            |
| N-Gen tokens                                                | `admin_finance_credit_summary`                                         | the last 30 days                                                                              |
| Hosting and AI, what it costs                               | `admin_finance_costs`                                                  | whole months. Hosting: Amazon, Railway, Supabase, Vercel, domains. AI: Anthropic, providers   |
| Exceptions running out                                      | `admin_finance_exceptions(60)`                                         | from today to 60 days ahead, clients only                                                     |

**Amazon against its budget** is `admin_finance_aws_budget`: what the current admin last kept of Amazon's own answer, with that day beside it. It warns when Amazon expects the month to pass the budget, and in red once it has.

- **Two currencies are never added together** and nothing is converted while `admin_finance_usd` is off. The current admin converts with the rate finance types in, so its totals then differ when both currencies are in one.
- **The large figures are in whole units**; the lists have the exact amounts.
- **A part that couldn't be read says so.** It is never shown as 0.

## Left out, and why

| In the current admin                                                             | Why                                                                           |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Making, sending, editing and voiding an invoice; payments; "Draft and check now" | The current admin is the only writer until the switch-over (D14)              |
| The USD/EGP switch                                                               | One total is in US dollars (the owner's decision), behind `admin_finance_usd` |
| A client's share of the shared costs                                             | No rule for the split has been decided                                        |
| Revenue a month over the last 12 months                                          | It is drawn from today's contracts and prices, so it isn't what was true then |
| Choosing the period                                                              | The figures here are this month, the last 30 days and the last 12 months      |
| Cost for each 1,000 opens                                                        | A later step                                                                  |
| Export CSV                                                                       | An export has to be recorded, so it needs a database function                 |
| Our bank and tax details, and the printed invoice                                | "Print" opens it in the current admin                                         |

## Log events

`finance_action_refused`: a change stopped before it was sent; `reason` says at which check. Never an amount or a client.

`commercial_read_failed`: `read` is the function's name and `reason` a code. Level `warn` for a function that isn't there or a refusal, else `error`. Never a client, an invoice or an amount. **Alerts:** as for the Clients page.
