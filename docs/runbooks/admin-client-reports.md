# Runbook: a client's monthly report (A17a)

What a client gets each month: how its cars did, what its team made in N-Gen, and a short note from us. Growth and Enterprise have it (`dashboard.email_report` in the plan, or an exception). The figures are ready on the 1st; somebody checks them, writes the note and sends by the 3rd. Nothing is ever sent by itself.

## Where the figures come from

`public.admin_client_report` works them out from the raw events each time, until the report is sent. Then they are kept, and the client sees what was sent, whatever changes later.

- **Days are Cairo's**, and a month is the calendar month there. (The daily figures on Analytics are UTC, so the two can differ by a few visits.)
- **Our own visits are left out**: our sites and previews, pages still being made, our computers (`app_auth.our_own_site`).
- **Used** means somebody did something: a car that opens on its interior by itself doesn't count (two seconds, as in `20261231460000_used_visits.sql`).
- **A visit** is one car, one day, one session. Two cars in one session are a visit to each, as on Analytics.
- **The month before** is compared only when all of it was recorded. Records began on 9 November 2026, so January is the first month with a full one before it.
- **Under 50 used visits** there are counts only: no days, colours, trims, places, websites or devices.
- **Fewer than 5 visits** from a city, country or website are "other", so nobody can be picked out.
- **A colour or trim** picked in fewer than 5 visits is "other" too: its name comes from the browser, so anybody can send one.
- **Test-drive requests** are every request, ours included. Delete a test request before the 1st, or it counts.
- **A brand that moves to another client** takes no old months with it: a report has only the brands the client had before the month was over.
- **Never in it:** what we pay or earn, another client, a visitor's name, phone or email, one of our people.

## Sending

The same as an invoice: the database claims the sending once and keeps the figures; the configurator server takes the claim, once and within five minutes, emails it, and says how it went. **Failed** is a draft again. **Unknown** waits for a person to say whether it arrived. A report that was sent can go to another address of the client's: it is the same report with a link of its own.

It goes only to an address we have for the client: who we write to about a brand, or the billing email. Both are on the Clients page.

## The private link

- It opens one report, without signing in, for 30 days from the email. Anyone who has it can read that report.
- Its key is made when the server takes the email. Only its SHA-256 is kept, so a lost link can't be looked up: send the report again.
- To close every link of one report at once (SQL editor, the owner):

```sql
update accounts.report_sends set key_ends_at = now() where org_id = '<client>' and month = '2027-01-01' and key_ends_at > now();
```

## Who may

| What                                   | Who                           |
| -------------------------------------- | ----------------------------- |
| Read reports and where each stands     | every role that reads Clients |
| Write the note, send, say what arrived | owner, operations             |
| Take a claimed email, say how it went  | the configurator server alone |
| Open a sent report by its link         | whoever has the key           |

The history (area clients) has who sent which client's report and when, never the note's words, an address or a figure.
