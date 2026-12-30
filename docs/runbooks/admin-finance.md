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
- **A rate** changes the current admin's totals in one currency, also for that month. This page still converts nothing.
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

- **Two currencies are never added together** and nothing is converted. The current admin converts with the rate finance types in, so its totals differ when both currencies are in one.
- **The large figures are in whole units**; the lists have the exact amounts.
- **A part that couldn't be read says so.** It is never shown as 0.

## Left out, and why

| In the current admin                                                             | Why                                                                                   |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Making, sending, editing and voiding an invoice; payments; "Draft and check now" | The current admin is the only writer until the switch-over (D14)                      |
| The USD/EGP switch and one total in one currency                                 | Kept apart on purpose (above)                                                         |
| Margin, for the company and each client; each client's own costs                 | It needs one currency, and part of a month's costs for a shorter period: a later step |
| Revenue a month over the last 12 months                                          | It is drawn from today's contracts and prices, so it isn't what was true then         |
| Choosing the period                                                              | The figures here are this month, the last 30 days and the last 12 months              |
| Cost for each 1,000 opens and each client                                        | They follow from costs once one currency is decided                                   |
| Export CSV                                                                       | An export has to be recorded, so it needs a database function                         |
| Our bank and tax details, and the printed invoice                                | "Print" opens it in the current admin                                                 |

## Log events

`finance_action_refused`: a change stopped before it was sent; `reason` says at which check. Never an amount or a client.

`commercial_read_failed`: `read` is the function's name and `reason` a code. Level `warn` for a function that isn't there or a refusal, else `error`. Never a client, an invoice or an amount. **Alerts:** as for the Clients page.
