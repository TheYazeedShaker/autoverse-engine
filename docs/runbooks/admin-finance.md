# Runbook: the admin's Finance page, view only (A22, first part)

What needs doing about money, the figures, then the invoices, the contracts and the exceptions, for the whole company ("All markets"). Read on each load, never on a timer. **Invoices, payments, costs and contracts are still made and changed in the current admin** (D14): the buttons open it in a new tab and say so. Only owner, finance and advisor can open the page, and the database gives its amounts to nobody else; an advisor gets no button that changes something.

## Before switching it on

1. The reads are live: A15's (`20261230100000_commercial_reads.sql`) and `20261231180000_finance_exceptions.sql`, after `docs/runbooks/a22-finance-exceptions-precheck.sql`. Without the second, the page says exceptions can't be shown yet; the rest works.
2. `ADMIN_CONFIGURATOR_URL` is already set for the Cars pages. Without it there are no links into the current admin.
3. Switch `admin_finance` on in PostHog (distinct id `admin-portal`). Off, missing or unreachable: `/finance` shows "Finance arrives in A22." and nothing is read.
4. Compare the figures with the current admin's Finance page, set to this month and to the currency that has no conversion.

## Where each figure comes from

| Part                                                        | Read                               | What it counts                                                                                |
| ----------------------------------------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------- |
| One invoice (`?invoice=<id>`): its lines, sums and payments | `admin_invoice`                    | only when it is opened. A voided payment is shown and not counted                             |
| Invoices, late, draft, unpaid                               | `admin_invoices`                   | the newest 1,000. Late: past its due day and not fully paid, marked by the nightly run or not |
| Revenue a month, contracts                                  | `admin_clients`                    | running and late-paying contracts; a yearly one is a twelfth. Trials and paused ones are 0    |
| Clients owe, invoiced, paid                                 | `admin_finance_invoice_totals`     | owed and late as they stand today; invoiced and paid this month                               |
| Invoiced, month by month                                    | `admin_finance_revenue_by_product` | invoice lines before tax, 12 months; no drafts, no voided invoices                            |
| N-Gen tokens                                                | `admin_finance_credit_summary`     | the last 30 days                                                                              |
| Hosting and AI, what it costs                               | `admin_finance_costs`              | whole months. Hosting: Amazon, Railway, Supabase, Vercel, domains. AI: Anthropic, providers   |
| Exceptions running out                                      | `admin_finance_exceptions(60)`     | from today to 60 days ahead, clients only                                                     |

**Amazon against its budget** is `admin_finance_aws_budget`: what the current admin last kept of Amazon's own answer, with that day beside it. It warns when Amazon expects the month to pass the budget, and in red once it has.

- **Two currencies are never added together** and nothing is converted. The current admin converts with the rate finance types in, so its totals differ when both currencies are in one.
- **The large figures are in whole units**; the lists have the exact amounts.
- **A part that couldn't be read says so.** It is never shown as 0.

## Left out, and why

| In the current admin                                                                              | Why                                                                                   |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Making, sending, editing and voiding an invoice; payments; costs; the rate; "Draft and check now" | The current admin is the only writer until the switch-over (D14)                      |
| The USD/EGP switch and one total in one currency                                                  | Kept apart on purpose (above)                                                         |
| Margin, for the company and each client; each client's own costs                                  | It needs one currency, and part of a month's costs for a shorter period: a later step |
| Revenue a month over the last 12 months                                                           | It is drawn from today's contracts and prices, so it isn't what was true then         |
| Choosing the period                                                                               | The figures here are this month, the last 30 days and the last 12 months              |
| Cost for each 1,000 opens and each client                                                         | They follow from costs once one currency is decided                                   |
| Export CSV                                                                                        | An export has to be recorded, so it needs a database function                         |
| Our bank and tax details, and the printed invoice                                                 | "Print" opens it in the current admin                                                 |

## Log events

`commercial_read_failed`: `read` is the function's name and `reason` a code. Level `warn` for a function that isn't there or a refusal, else `error`. Never a client, an invoice or an amount. **Alerts:** as for the Clients page.
