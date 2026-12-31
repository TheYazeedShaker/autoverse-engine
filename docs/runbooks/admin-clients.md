# Runbook: the admin's Clients page (A16)

Every client with its brands and contract, and one client's record. It changes something only for who may change clients, and only with the second flag on ("Changing a client"). Read on each load, never on a timer.

## The flag

`admin_clients` in PostHog, evaluated on the server for the fixed distinct id `admin-portal`. Off, missing or unreachable: `/clients` shows the shell and "Clients arrives in A16.", and no client is read.

## The reads

| Part                                                     | Read                                                                           | Area      |
| -------------------------------------------------------- | ------------------------------------------------------------------------------ | --------- |
| The list                                                 | `admin_clients`                                                                | clients   |
| One client, every tab                                    | `admin_client`                                                                 | clients   |
| Plan & Billing: exceptions' names, the plan's list price | `admin_plans`                                                                  | plans     |
| A brand's market, name, page, and who has no client      | `admin_catalogue_links`, `admin_catalogue_cars`                                | catalogue |
| Used it, 30 days                                         | the Analytics period totals                                                    | analytics |
| Users in the list                                        | `admin_client`, once for each client, only while 12 clients or fewer are shown | clients   |

**Use against the plan** (Plan & Billing), the "Past its plan" badge and `/clients?show=over` are `admin_client_limits`. **Who let our support into their N-Gen**, and until when, is `admin_client_support_access`: above the list and on the client's AI Studio tab. Only the client can open or close it. Both come with `20261231210000_view_reads.sql`; without them nothing of it is shown.

The market chosen in the top bar is followed through the client's brands, as on Analytics. A client whose market isn't known is always listed and says so. A role without the catalogue area (finance) sees every client, with the reason. "Go to" and the brands link only to pages the role can open and that are switched on.

The first three come with `20261230100000_commercial_reads.sql`. Without them the page says clients aren't available yet. Amounts, and notes that mention money, are withheld by the database, not by the page: owner, finance and advisor get them. A trial's tokens are always "for the trial"; with no end date nothing is said about a next time, whether or not the database gives the period a last day.

## Changing a client

`admin_clients_edit`, a flag of its own, off as it ships. Off: no form, nothing more is read, and every change is refused. On: the owner, operations and sales get the forms (`clients`, w); every other role gets the page as it was.

Before it is switched on: `20261231380000_clients_edit.sql` is live, and `admin-mutate` and `client-people` are deployed (`services/client-people/README.md`). Without the migration the page stays view only; without a function its form says that it isn't switched on yet.

| Change                                            | Asked first                                      | Sent to         |
| ------------------------------------------------- | ------------------------------------------------ | --------------- |
| Add a client, edit its details, a brand's contact | no                                               | `admin-mutate`  |
| Archive (no contract running, nobody in N-Gen)    | yes, and the name is typed                       | `admin-mutate`  |
| Bring back                                        | yes                                              | `admin-mutate`  |
| Give a brand, change its market                   | the form says what it does in N-Gen              | `admin-mutate`  |
| Take a brand off                                  | yes, with how many cars N-Gen closes, or doesn't | `admin-mutate`  |
| Invite a person, send again                       | yes: it sends an email                           | `client-people` |
| Change a role; remove a person                    | the form; yes                                    | `admin-mutate`  |

Each form keeps what was on the screen when it opened: if somebody else saved meanwhile, the change is refused, also on a second press. Which cars N-Gen has is changed in the current admin; contracts, below.

Archived clients leave the list and are at `/clients?show=archived`.

## The monthly report

`admin_client_reports`, a flag of its own on top of `admin_clients`, off as it ships. Off: no link, no tab, nothing is read, every action is refused, and the client's page answers 404. How the figures are made and kept, and how to close a link, is in `admin-client-reports.md`, which comes with the database part.

| Part                                                | Address                                         | Read or written by                                                                                           |
| --------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Every client that gets one, and where each stands   | `/clients?view=reports&month=2027-01`           | `admin_client_reports`                                                                                       |
| One client's: the note, the email, the report       | `/clients?client=<id>&tab=report&month=2027-01` | `admin_client_report`; `save_client_report`, `send_client_report` and `settle_report_send` by `admin-mutate` |
| What the client opens, with no sign-in, for 30 days | `/report?key=<key>`                             | `client_report_by_link`, with the public key and no session                                                  |

Without a month, the last one that is over. One that is still running can be looked at, compared with nothing, and can't be sent.

**What it says** is worked out by fixed rules (`app/clients/report/story.ts`), never by an AI: the first sentence, the lines under it and the email. Two numbers are compared in percent only when both are 50 or more. Months of different lengths are compared per day. The client's words are all in `words-en.ts`; Arabic is a second file like it, and isn't there yet. The report we check and the one the client opens are the same component. The email's other words are the configurator server's: when they change there, change the preview (`copy.ts`, `email`).

**Who:** every role that reads Clients reads a report; only the owner and operations write the note and send it.

**The link** opens at the admin's own address, with no session and no Vercel account: Vercel's protection covers the preview addresses, not `nmesis-admin.vercel.app` (looked at signed out on 2026-12-31). If that protection is ever set to every address, clients' links stop opening.

**Sending** is the invoices' way: the database claims it, the configurator server emails it once. Before the flag goes on: the migration `20261231480000_client_reports.sql` is live, `admin-mutate` is deployed, and the configurator server has its address that sends a report. Without the migration the page says that reports aren't here yet; without the server's address nothing is sent and the report stays a draft.

**Not in it yet:** the client's logo (we keep none for a client), the car's own picture (they are private to staff), and visits to the brochures.

## Changing a client's contract

`admin_contracts_edit`, a flag of its own, off as it ships; it doesn't need `admin_clients_edit`. Off: Plan & Billing and the top-ups are view only, nothing more is read, and every change is refused.

Before it is switched on: `20261231390000_contracts_edit.sql` is live, `admin-mutate` is deployed, and the configurator server has the change that drafts a corrected top-up at what is left of it. Without that last one, the nightly draft bills a top-up that was taken back in full.

| Change                              | Who                                         | Asked first                                           |
| ----------------------------------- | ------------------------------------------- | ----------------------------------------------------- |
| Add or change a contract            | owner, operations, sales; its amount: owner | yes, with what it does to the client                  |
| End it                              | owner, operations, sales                    | yes, and the name is typed                            |
| Add or change a charge              | the same; one with an amount: owner         | no: it changes nothing the client can use             |
| Remove a charge                     | the same                                    | yes. Not once it is on an invoice: give it a last day |
| Give, change or end an exception    | owner, finance                              | yes, with what it does to the client                  |
| Add a top-up, take a wrong one back | owner, finance                              | yes: the client, the tokens and the amount            |

The question is the database's own answer: it makes the change, looks at what the client can use, its billing and its pause, and undoes it. A save sends that yes back, and is refused if it would do anything else by then. One "somebody else saved first" check covers all four, whichever admin they used.

To know:

- **Paused** stops billing and top-ups, not the client: N-Gen stays open with the plan's tokens. End the contract to stop its work.
- A trial has no contract's last day here and is never billed until somebody sets it to Running.
- A top-up on an invoice already can be taken back, but that invoice doesn't change: settle it with the client.

## Log events

| Event                      | Level         | Meaning                                                                                                                                                                 |
| -------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `commercial_read_failed`   | error or warn | one read failed: `read` is the function, `reason` the database's code, `shape` or an error name such as `TimeoutError`. Warn: not there yet, refused, or no such client |
| `clients_action_refused`   | warn          | nothing was sent: `reason` is `flag_off`, `invalid` or `no_token`                                                                                                       |
| `contracts_action_refused` | warn          | the same for a contract, a charge, an exception or a top-up                                                                                                             |
| `admin_mutate_call`        | info to error | one change; `function` is `client-people` for the two that send an email                                                                                                |

No line carries a client's name, an address, a note or an amount.

## Alerts to set

| Condition                               | Threshold   | Who                                             |
| --------------------------------------- | ----------- | ----------------------------------------------- |
| `commercial_read_failed` at error level | 5 in 10 min | the owner; turn the flag off if it doesn't stop |
