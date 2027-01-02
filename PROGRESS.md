- 2027-01-01: one brochure's own page, where it is published and taken down (A26, G-ui + `security-review`), branch `feat/brochure-publish`, one PR into `main`. UI only: no migration, no function. Behind the new flag `admin_brochure_publish` (default off). Merge it after the database part (`db/brochure-publish`): its reads need that migration's grants.
  - **Built** (`apps/admin/app/brochures/one/`): what everybody sees at its address now; the draft by a private link made for each press; what stops it; what the page will say about buying the car, with today's prices; Publish, Put an older version back, Take it offline and Back to the earlier page, for the owner and operations alone; the client's agreement, asked once for a client and a country; and who did what, when.
  - **Rules:** what was looked at is what goes out, or nothing does; no answer is never taken for one; taking down works while the configurator server is away. The list, a car's page and the markets panel leave out what was taken offline.
  - **Not yet:** words, photos and figures are still changed in the current admin (release 2).
  - **Next:** the configurator server's and the brochure site's parts, then the owner's switches, in the order of `docs/runbooks/admin-brochures.md`, "One brochure's page".
- 2027-01-01: a brochure published, put back and taken down from the new admin, the database part (A26, G-db + G-fn), branch `db/brochure-publish`, one PR into `main`, database, types and `admin-mutate`; **merging applies the migration to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231500000_brochure_publish.sql`, test 0090; one new table, `brochures.publish_requests`, and one new column, `brochures.published.offline`): the owner and operations ask for a page to be published as they saw it, or an older one put back; the configurator server takes the request once, makes the page and hands it over; the page, its history line and the outcome are written in one step. Taking down needs no other server: back to the brochure site's earlier page, or fully offline.
  - **Decided by the owner (2027-01-01):** the brochures plan, release 1, to build and test only. Its suggestions apply: owners and operations publish, marketing prepares; a brand's first publish in a market needs the client's written agreement.
  - **Simpler than the plan:** in release 1 only publishing moves, for every brochure at once, by one setting of the configurator server. Moving brochures one by one starts with release 2, when words are edited here; until then the current admin still fills them in.
  - **Proof:** local Postgres 16 stand-in with every migration: 0090 passes, and every other test as before. 0044 knows the new column.
  - **Next:** the owner runs `docs/runbooks/a26-brochure-publish-precheck.sql`, merges, deploys `admin-mutate`; then the configurator server's and the brochure site's changes. The page is its own PR, behind `admin_brochure_publish`. Undo: `docs/runbooks/a26-brochure-publish-undo.sql`.
- 2026-12-31: Analytics' period buttons use the design system's row too (G-ui), branch `fix/period-row`, one PR into `main`. UI only: no migration, no function, no flag.
  - **Why:** the owner asked that the tabs fix be the design system's, for every page. All tabs already were; the period buttons were the one row that a page drew itself, with no arrow and the open one possibly out of view. The rule is now in `CLAUDE.md`, Design system.
- 2027-01-01: a car's prices and its Arabic name, the page (A12, G-ui + `security-review`), branch `feat/car-prices`, one PR into `main`. UI only: no migration, no function of its own. Behind the new flag `admin_car_prices` (default off; off, the car's page has its table of prices, as before). Merge it after the database part.
  - **Built** (`apps/admin/app/catalogue/prices/`): on a car's page, each trim's price in each of its markets, with Set, Change and Remove for the owner and operations, where it was seen, and every earlier price with "Use again"; and the car's Arabic name, for whoever changes the Catalogue.
  - **Rules:** whose price it is has to be chosen, never assumed; one that isn't official needs its link and says "Only we see this price"; a published car's form says when buyers see its price, and when they stop.
  - **Next:** the owner's switch (`docs/runbooks/admin-catalogue.md`, "Changing prices and the Arabic name"). Then the plan's next release: names, trims, colours and order.
- 2027-01-01: a car's prices and its Arabic name, the database part (A12, G-db + G-fn), branch `db/car-prices-writes`, one PR into `main`, database, types, the import's planner and `admin-mutate`; **merging applies the migration to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231490000_car_prices_writes.sql`, test 0089): a trim's price in one of its car's markets, a number with the day it was seen, official or not, or on request; removing one; a car's Arabic name; and one read with every earlier price. `price_history` also says from now on whether a price was official and where it was seen; for the prices that are there today it is copied once, or the first change would lose it.
  - **Who** (the owner, 2026-12-31): prices only the owner and operations, which answers what `20261216220000` left open. The Arabic name: whoever changes the catalogue.
  - **An unofficial price stays for staff only.** No rule about it is changed; 0089 asks the showroom and the table as a visitor, and sees a price leave the showroom the moment it stops being official.
  - **The import leaves what somebody typed:** a price set or removed here and an Arabic name are left alone by the planner, and refused by the database if a plan touches them all the same.
  - **Proof:** local Postgres 16 stand-in with every migration, both sets of default privileges; an independent review found no leak and nine points, fixed or noted.
  - **Next:** `docs/runbooks/a12-car-prices-writes-precheck.sql`, the merge, `admin-mutate`. The page is its own PR, behind a flag. To stop it: `a12-car-prices-writes-undo.sql`.
- 2026-12-31: the admin's tabs stay on one line on a phone (G-ui), branch `fix/tabs-one-line`, one PR into `main`. UI only: no migration, no function, no flag.
  - **Found** by the owner on his phone: a client's fourth tab stood on a second line. `Tabs` wrapped by its own rule from A3b ("wraps rather than scrolling sideways"); he asked for one line, so that rule is gone.
  - **How:** `TabRow` in `packages/ui` (Tabs): the row scrolls sideways by itself and the page never does; the open tab is brought into view; a side with more to it fades and has an arrow, for a finger or a mouse only. A keyboard and a screen reader have the same links as before. Where the tabs fit, nothing changes.
  - **Where:** a client, the Catalogue, a car, System, Analytics and its page groups, Where it's shown. `apps/admin/e2e/tabs-phone.spec.ts` opens each at 390 and 320 px.
- 2026-12-31: a car's price switch is locked (A12, G-ui), branch `fix/price-switch-locked`, one PR into `main`. UI only: no migration, no function, no flag.
  - **Why:** the configurators don't show a price yet, and the Setup form offered the switch all the same.
  - **Built** (`apps/admin/app/catalogue/edit/`): "Price (not available yet)", greyed out; `ui.showPrice` can only go off, in the form and again in the action. The configurator server refuses the same in its own change; either can go live first.
  - **Next:** prices by trim and country with their source, and Arabic names (database, its own PR).
- 2026-12-31: the button in the monthly report's email preview is off, and says why (A17a), branch `fix/report-email-preview`, one small PR into `main`. UI only: no migration, no function, and the email itself is unchanged.
  - **Found** by the owner on his phone: "Open the November report" looked live and did nothing. It was only drawn there: the private link is made when the email leaves, and we keep only its hash.
- 2026-12-31: the monthly report says a car's brand once (A17a), branch `fix/report-car-name`, one small PR into `main`. UI only: no migration, no function.
  - **Found** when `admin_client_reports` was switched on (the owner's yes, 2026-12-31): the database gives a car as its brand and its name, and some names start with the brand already, so the report and the email's lines said it twice.
- 2026-12-31: a client's monthly report, the page (A17a, G-ui + `security-review`), branch `feat/client-reports`, one PR into `main`. UI only: no migration, no function. Behind the new flag `admin_client_reports` (default off). Merge it after the database part (`db/client-reports`): its reads need that migration's grants, and the grants' contract test says so until then.
  - **Built** (`apps/admin/app/clients/report/`, `apps/admin/app/report/`): "Monthly reports" on the Clients page, with where each client's stands; a client's "Monthly report" tab with the note, the email and the report as the client will see it; Send, for the owner and operations alone, and what to say when nobody can confirm an email; and the client's own page by its private link, with no session and nothing of the admin around it.
  - **Rules:** the sentences are worked out, never written by an AI; under 50 nothing is compared in percent; a quiet month says so and leaves out what it can't tell; a service the client doesn't have isn't mentioned. White paper in both themes, and it prints.
  - **Also:** the invoices' question dialog is shared now (`components/ask-dialog.tsx`), and so is the call that hands a claimed email to the configurator server.
  - **Next:** the configurator server's address that sends a report; then the owner's switch (`docs/runbooks/admin-clients.md`, "The monthly report"). Arabic, for the clients who want it.
- 2026-12-31: a client's monthly report, the database part (A17a, G-db + G-fn), branch `db/client-reports`, one PR into `main`, database, types and `admin-mutate`; **merging applies the migration to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231480000_client_reports.sql`, test 0088; two new tables, `accounts.client_reports` and `accounts.report_sends`; no existing object changed): a client's month worked out from the raw events; our note; one sending, claimed and settled as an invoice's; the private link, 30 days. Only the owner and operations write and send, as he decided; who reads clients reads.
  - **Decided by the owner (2026-12-31):** an email with a private link; a person checks and sends, never by itself; ready on the 1st, sent by the 3rd; English first, Arabic for who wants it; Growth and Enterprise; January 2027 is the first.
  - **Rules in the database, not on a page:** Cairo's month, our own visits left out, under 50 used visits only counts, under 5 from a place is "other", and never a name, a phone, an email, a cost or another client. A sent report stays as it was.
  - **Proof:** local Postgres 16 stand-in with every migration: 0088 passes and catches thirty-six planted faults; an independent review found seven points, all fixed. On the live events (read only) four busy brands together take 1.5 s.
  - **Next:** the owner runs `docs/runbooks/a17a-client-reports-precheck.sql`, merges, deploys `admin-mutate`; then the configurator server's address that sends. The page is its own PR, behind `admin_client_reports`.
- 2026-12-31: the showroom plan, step 3a: the page is told which cars are "Coming soon" (G-db + `security-review`), branch `db/showroom-sale-status`, one PR into `main`, database only; **merging applies it to the live project**, so it waits for the owner's yes, and for #255 to be merged **and live**: the page refuses a key it doesn't know.
  - **Built** (migration `20261231470000_showroom_sale_status.sql`, test 0087): one line of `app_auth.showroom_answer`, so each car a showroom shows also says its `sale_status`. Read with today's prices, not from the frozen copy: a car that goes on sale says so without publishing again.
  - **Nothing else changes:** no table, row, grant or saved version, and not the preview's fingerprint. Tests 0022, 0049, 0050, 0052, 0061, 0070 and 0071 know the new line.
  - **To know:** two cars carry the mark today, copied from the showroom's display data by an earlier import. The new admin shows no mark and has no form to change it (`admin_set_model_sale_status` exists): look at them before a showroom goes live.
  - **To decide:** the mark is one per car, for every country. A car on sale in one country and coming soon in another can't say both; those two cars are listed in two countries, and their marks are copied display data (the owner, 2026-12-29: not to be shown), so the owner says whether they stand. The mark shows in a published showroom at once, and artist and tech may set it too.
  - **After it is live:** don't roll the consumer app back past #255 without the undo first.
  - **Next:** the owner runs `docs/runbooks/showroom-sale-status-precheck.sql`, then merges. To take it back: `showroom-sale-status-undo.sql` beside it.
- 2026-12-31: the showroom plan, step 3a: "Coming soon" (G-ui), branch `feat/showroom-coming-soon`, one PR into `main`. No migration, no flag. Nothing changes on the page until the showroom's read gives a car's `sale_status` (its own PR, database only).
  - **Built**, from the approved showroom page: a car not on sale yet says so in the hero, on its section's line, on its card (in the year's place) and in the drawer; its figures are called "Expected specification". A price that is set still shows; without one it says "Price to be announced". Its actions are "Register your interest": on the card and in the drawer in place of Configure, in the hero in place of Book a test drive (Configure stays there, disabled as for every car), on its section in place of Request a quote. The form goes by the car chosen in it, so a test drive or a quote can't be asked for one.
  - **Order: this first, live, and only then the database part.** The page refuses a key it doesn't know (`catalog-schema.ts`), so the other way round every showroom would stop.
  - **Interest is sent as a `contact` lead** that names the car: `capture-lead` takes no `interest` yet. When it does, `LEAD_TYPES` and `leadTypeOf` (`lib/lead/schema.ts`) change. Until then the brand's email says "Contact", and no lead email names the car; the leads list does.
  - **Why no flag:** it is the car's own data, set per car. A flag that fails to off would show a car as on sale that isn't.
  - **Also:** on a phone, a section's long price line and its action, the card's price and the drawer's two buttons wrap where they don't fit; they ran over the edge.
  - **Size:** `/` 179.0 KB of 180 with the compact view (178.1 without it). That leaves about 1 KB, so the showroom's next feature has to load on demand (`on-demand.tsx`) or make room first.
  - **Test 0078 failed by chance once more** (not this change's): a brand's link keeps `added_at` inside its history row, and that time can hold a 900 or a 500 too. It is left out as well.
  - **Next:** the database part. The Arabic phrases want a native reader.
- 2026-12-31: the showroom plan, step 2b: the range's compact view (G-ui), branch `feat/showroom-compact`, one PR into `main`. No migration. Behind the new flag `showroom_compact_view` (default off; off, every card is open, as before).
  - **Built**, from the approved showroom page: a "Compact view" pill beside the result count shuts every card at once, and a chevron on each card opens or shuts it alone. A shut card keeps its name, facts, picture and two buttons; its figures, technical data, compare and price are hidden (the model's own line keeps the price). The visit remembers the pill.
  - **How:** `packages/ui` `VehicleCard/CompactView.tsx` and the `card-shut:` variant in `tailwind.css`. The card stays a server component: its looks follow the chevron's `aria-expanded`. A constant inline script (`compact-script.ts`, as the curtain's) draws a returning visitor's cards shut from the first paint, so nothing moves.
  - **Not as in the design:** a card opens and shuts at once, as a model's section does; the design slides its height, which the motion standard doesn't allow.
  - **Size:** `/` 178.6 KB of 180 (177.7 before).
  - **Next:** the owner switches the flag on with the first showroom. The three Arabic phrases want a native reader.
- 2026-12-31: test 0078 no longer fails by chance (G-db), branch `fix/test-chance-digits`, one PR into `main`, a test only. It looked for "900" and "500" in a whole history row, and the row's own time and ids can hold those digits. It now leaves those out, as 0042 and 0064 do, and still looks at everything a person typed.
- 2026-12-31: a website is allowed and blocked on Where it's shown (A17, G-ui + `security-review`), branch `feat/websites-edit`, one PR into `main`. No migration, no function. Behind the new flag `admin_distribution_edit` (default off; off, the button opens the current admin, as before).
  - **Built** (`apps/admin/app/distribution/edit/`): Allow, Block, Unblock and Stop allowing on each website, and "Add a website" by its name. Each asks first and says what visitors get, with that website's opens when it would lose them. Owner, operations and tech.
  - **How:** the configurator server keeps the two lists as its own files and stays the only one that writes them, so both admins can change them. It refuses a change of a website that stands differently by now, and one that would block an address of ours.
  - **Also:** `lib/page-action.ts` hands an action who the guard let in, for the change log's name.
  - **Next:** the configurator's part (its `POST /api/internal/site-lists`) deployed with `NEW_ADMIN_WEBSITES=1`, then the owner's switch (`docs/runbooks/admin-where-and-protection.md`).
- 2026-12-31: one total in US dollars and the profit by client on Finance (A22, G-ui), branch `feat/finance-usd`, one PR into `main`. UI only: no migration, no function. Behind the new flag `admin_finance_usd` (default off; off, the page is as before and no rate is read for it).
  - **Built** (`apps/admin/app/finance/usd.ts`, `profit.ts`): every total is one amount in dollars, at the rate typed for its month, else the newest one before it; the page says which. The profit by client, the last 12 months before tax, with the company's own under it.
  - **Rules:** a missing rate or cost is said, never 0 and never guessed. Lists keep each invoice's own currency. Shared costs aren't split between clients, because no rule for it is decided.
  - **Next:** the owner's switch `admin_finance_usd`; his decision on whether shared costs are split, and how.
- 2026-12-31: a car that opens on its interior by itself isn't "used" (A19b, G-db), branch `db/used-visits-fix`, one PR into `main`, database only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Found** while the client's monthly report was planned: some websites show a car straight on its interior or on a feature. The configurator changes to that view as it opens and says so, and the roll-up took it for something a visitor did. About half of all "used" visits were such openings.
  - **Built** (migration `20261231460000_used_visits.sql`, test 0086): `analytics.rollup_day` leaves out a change of view within two seconds of an opening. The kept days are counted again from their raw events: `used`, `used_timed_sessions` and `used_avg_seconds`, nothing else, and only where a day still says what the old rule gives.
  - **To take it back:** `docs/runbooks/a19b-used-visits-undo.sql` gives the old rule and figures back exactly; 0086 proves it. 0076 uses it too, because its migration knows the roll-up without this rule.
  - **Not in it:** days stay UTC, and our own visits stay counted. Both move every figure on the page, so each waits for its own change.
  - **Next:** the owner runs `docs/runbooks/a19b-used-visits-precheck.sql` (it also shows each month before and after), then merges.
- 2026-12-30: two checks in `.github` (the owner's yes, 2026-12-30), branch `ci/showroom-checks`. The showroom's first-visit JavaScript is held to its ceilings (D31), and the check after a production deploy runs again.
  - **Found:** "Smoke (post-deploy)" was skipped on every deploy. It asked for the environment `Production`, and Vercel calls it `Production – autoverse-engine-consumer`. It now matches that project's name.
- 2026-12-30: the showroom page's weight (D31), branch `perf/consumer-bundle`, one PR into `main`. No migration, no flag: a visitor sees the same page.
  - **Result:** `/` went from 494 KB of first-visit JavaScript to 178 (ceiling 180), and `/compare` from 280 to 132 (ceiling 160).
  - **How:** the page fetches what it doesn't need at once after it has loaded. Sentry and PostHog start when the browser is idle (`apps/consumer/lib/client-sdks.ts`); an error before that is kept and reported. The lead form, the spec drawer, the phones' filter sheet and the model dock are files of their own (`*.lazy.ts`, `lead-form.tsx`). The curtain, reveals, counts and trim crossfade use motion/react's `animate`, fetched after the first render (`packages/ui/src/lazy-motion.ts`), not `motion` elements. Pictures are made on the server (`photo.tsx`).
  - **When a part can't be fetched** (weak network, or a file a new release replaced): the page stays. `on-demand.tsx` tries once more, reports the part's name to Sentry (`page_part_failed`), and says so with "Try again" (and WhatsApp for the form); the dock just stays away. Not `React.lazy`: it keeps a failed import for good and throws it into the page.
  - **Keep it there:** a component that shows at once must not import `motion` or `m` from `motion/react`, and browser code imports Zod as `* as z`: either brings a whole library in.
  - CI refuses the consumer over its ceilings, as it does the admin (the owner's yes, 2026-12-30).
- 2026-12-30: every staff member sees their colleagues' names (A7b, G-db + `security-review`; the owner's yes, 2026-12-30), branch `db/staff-names-seen`, one PR into `main` after `db/staff-names`, database only; **merging applies it to the live project**.
  - **Built** (migration `20261231420000_staff_names_seen.sql`, test 0082): `app_auth.readable_person_name`, the one place the reads take a name from, gives a staff member's name to every active staff member. Changes, a lead's history, saved versions and the imports have it in the same column as before; "a colleague" stays only for somebody without a name.
  - **Rules:** the name and nothing else: no email, no role, not whether somebody is switched off. Never a client's person. The staff list and the change log's rows about people stay with who reads Staff. Tests 0041, 0042, 0077 and 0081 say the new rule.
  - **Next:** the owner runs `docs/runbooks/a7b-staff-names-seen-precheck.sql`, then merges.
- 2026-12-30: the forms for a client's contract, charges, exceptions and top-ups (A15, G-ui), branch `feat/contracts-edit`, one PR into `main` after the database part. Behind the new flag `admin_contracts_edit` (default off; off, both tabs are view only as before).
  - **Built** (`apps/admin/app/clients/contract-*`, `edit-contract`, `edit-charges`, `edit-exceptions`, `edit-topups`): two steps for each change that can touch the client: the form, then the database's own answer to what it does, before and after (tokens, features, billing, pause). Only a yes to that saves it. A charge is saved at once, because it changes nothing the client can use.
  - **Fixed on the way:** the client's page refused a top-up below 0, so one corrected top-up would have closed the whole page. It reads them now.
  - **Next:** once `20261231390000_contracts_edit.sql` is live, `admin-mutate` is deployed and the configurator server drafts a corrected top-up at what is left of it, the owner switches `admin_contracts_edit` on, and the current admin's same buttons stop that day.
- 2026-12-30: invoices and payments are changed on Finance (A22, step 5, G-ui), branch `feat/invoices-edit`, one PR into `main`, after #241. UI only: no migration, no function. Behind the new flag `admin_invoices_edit` (default off; off, as before and nothing more is read).
  - **Built** (`apps/admin/app/finance/invoices/`): a page to make or change a draft, with its sums as the database rounds them; Send (number typed, address shown), Void, a payment and its void, and "Run the nightly work now". For owner and finance.
  - **Sending:** claimed in the database first, then the configurator server is asked once. A code that says it wasn't taken gives the draft back; anything else waits for a person. Never asked twice.
  - **Next:** the configurator server's two addresses and its switch `INVOICES_IN_NEW_ADMIN`; then both switches on the same day (`docs/runbooks/admin-finance.md`).
- 2026-12-30: the Links page checks its links by itself (owner's question: what does "Not checked" mean?), branch `feat/links-daily-check`, one small PR into `main`. No migration, no new flag.
  - **Built:** opening the page asks the links whose last check is more than a day old, or that never had one, once and after the page is shown; meanwhile it says "Checking…". No timer. "Check now" stays.
- 2026-12-30: "Your profile" (A7b, G-ui + `security-review`), branch `feat/your-profile`, one PR into `main`. No migration, no function: it uses what `20261231410000_staff_names.sql` and `admin-mutate` already have. Behind the new flag `admin_profile` (default off; off, the account button has its menu, as before, and nothing of it is read).
  - **Built** (`/profile`, `apps/admin/app/profile/`): the account button opens it, for every role. One's own name, to set, with the current admin's name suggested; the role in plain words, the areas it opens, the last sign-in, the theme, "Set a password" and Sign out. The Overview asks once, in one line, for a missing name. On Staff, owner and HR have "Change name"; an owner's name is an owner's to change.
  - **Rules:** nobody saves over somebody else; a name is never logged.
  - **Next:** the owner's switch `admin_profile`; then colleagues' names for every staff member (`20261231420000`).
- 2026-12-30: changing a car's Setup and Interactions here (A12, G-ui + `security-review`; steps 3 and 4 of the setup editing plan), branch `feat/setup-edit`, one PR into `main`. No migration. Behind the new flag `admin_setup_edit` (default off; off, both tabs are as they were).
  - **Built:** both tabs as forms, for a car that has moved. They open the live file. The interactions' marks are dragged on the car's own pictures, or moved with the arrow keys. Each save is kept as a version first and then sent to the configurator server, which writes its file; "Put back" makes an earlier one live again.
  - **Rules:** only the values of the forms can be changed, each by name. Nobody saves over somebody else. A save that got no answer is never sent again by itself: the file is read and compared.
  - **Also:** a button whose film is missing says that visitors don't see it, when the server knows. `our-pages.spec.ts` waits for a page to finish asking before it counts.
  - **Next:** the runbook's steps ("Changing Setup and Interactions"), then one car.
- 2026-12-30: deleting a car or a brand, and "Recently deleted" (D8, G-ui), branch `feat/recycle-bin`, one PR into `main`. UI only: no migration, no function. Behind the new flag `admin_recycle_bin` (default off; off, nothing of it is there or read).
  - **Built** (`apps/admin/app/catalogue/bin/`): "Delete" last on a car's and a brand's page, always after a question that says what stays online; "Recently deleted" as the Catalogue's fourth part, with Restore. Cars go by the catalogue area and brands by the clients area, as the database has it.
  - **To know:** nothing is removed for good by itself: no job runs the purge. A published car and a live brand can't be deleted.

- 2026-12-30: the Clients page's forms (A16, G-ui), branch `feat/clients-edit`, one PR into `main` after the database part. Behind the new flag `admin_clients_edit` (default off; off, the page is view only as before).
  - **Built** (`apps/admin/app/clients/edit-*`): owner, operations and sales add a client, edit its details, archive it by typing its name and bring it back; give it a brand (also from "Brands with no client"), change the market, keep a contact, take it off with what N-Gen closes said first; invite a person, send again, change the role, remove. Everybody else gets the page as it was, and no address.
  - **To know:** contracts, what is paid for, the plan and which cars N-Gen has stay in the current admin (step 4). Archived clients are a list of their own.
  - **Next:** once `20261231380000_clients_edit.sql` is live and `admin-mutate` and `client-people` are deployed, the owner switches `admin_clients_edit` on.
- 2026-12-30: invoices and payments can be changed (A15, step 5, G-db + G-fn + `security-review`), branch `feat/invoices-edit-db`, one PR into `main`, database, types and `admin-mutate`; **merging applies the migration to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231400000_invoices_edit.sql`, test 0080; one new table, `accounts.invoice_sends`; no existing function, table or grant changed): a draft added or changed, an invoice voided, a payment recorded or voided, a sending claimed and settled, and who asked for the nightly money work. Owner and finance; advisor reads.
  - **One row of numbers:** a draft is made by `accounts.open_invoice`, the function the current admin and its nightly run use, so a number is never used twice by the two.
  - **An email is never sent twice by itself:** the claim makes the invoice sent before anything leaves; the configurator server takes it once, within five minutes. Failed is a draft again; unknown waits for a person.
  - **Proof:** local Postgres 17 stand-in, both default-privilege modes: 0080 passes and catches forty-four planted faults; both admins making twenty-four invoices at once got twenty-four numbers.
  - **Next:** the owner runs `docs/runbooks/a15-invoices-edit-precheck.sql`, merges, deploys `admin-mutate`; then the configurator server's two addresses (send, run now); then the forms, behind `admin_invoices_edit`.
- 2026-12-30: a staff member's own name (A7b, G-db + `security-review`), branch `db/staff-names`, one PR into `main`, database, types and `admin-mutate`; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231410000_staff_names.sql`, test 0081): everybody can set their own name; owner and HR another staff member's, an owner's only by an owner. The name the current admin has for a person is suggested to them while they have none; nothing is copied.
  - **Rules:** a name is seen as before, by its person and by who reads Staff (owner and HR). The change log says whose name changed, by whom and when, never the name. Rows written while somebody had no name keep "a member of staff".
  - **Next:** the owner runs `docs/runbooks/a7b-staff-names-precheck.sql`, merges, deploys `admin-mutate`; then "Your profile", behind `admin_profile`.
- 2026-12-30: changing a client, its brands and its people (A16, G-db + G-fn + `security-review`), branch `feat/clients-edit-db`, one PR into `main`, database, types, `admin-mutate` and the new `services/client-people`; **merging applies the migration to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231380000_clients_edit.sql`, test 0078; functions only, no table, trigger or existing function changed): owner, operations and sales add a client, change its details, archive it and bring it back; give it a brand, change the brand's market, take it off, and keep who to write to; change a person's role and remove a person. `client-people` invites a person and writes to them again.
  - **Access never changes on the side:** a client is archived only when no contract runs and nobody of it can open the AI Studio; taking a brand off leaves the cars picked one by one. A person is 'removed', never deleted.
  - **History:** names, addresses, notes and contacts only as "changed" (ADR 0031); a person by id. No trigger on the tables the current admin and the AI Studio write, so somebody who may not see amounts reads who, what and which client, without the values.
  - **Proof:** local Postgres 17 stand-in, both default-privilege modes: 0078 passes and catches twenty-three planted faults.
  - **Next:** the owner runs `docs/runbooks/a16-clients-edit-precheck.sql`, merges, deploys `admin-mutate` and `client-people` (its README has the steps); then the forms on the Clients page, behind `admin_clients_edit`.
- 2026-12-30: changing a client's contract, charges, exceptions and top-ups (A15, G-db + G-fn + `security-review`), branch `feat/contracts-edit-db`, one PR into `main`, database, types and `admin-mutate`; **merging applies the migration to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231390000_contracts_edit.sql`, test 0079; functions only, no table, trigger or existing function changed): owner, operations and sales change a contract (plan, days, trial, pause at the end) and end it by typing the client's name; an amount is the owner's alone. Extra charges: the same three, one with an amount the owner alone. Exceptions and top-ups: owner and finance.
  - **Nothing happens to a client unsaid:** each change that can touch what it uses is asked first (`p_preview`): the same code runs and is undone, and answers its tokens, features, billing and pause before and after. A save must confirm exactly that. A trial can't be given a contract's last day, and runs only when somebody sets it running.
  - **A wrong top-up** is taken back by a second entry, with two ledger rows that add up to 0, so nothing is left of either in the admin, in the AI Studio or for `accounts.record_usage`. What the client has used can't be taken back.
  - **To know:** a paused contract stops billing and top-ups, not the client: N-Gen stays open with the plan's tokens (as today). The current admin's nightly invoice draft leaves amounts below 0 out, so a wrong top-up not invoiced yet has to be taken off that draft by hand.
  - **Proof:** local Postgres 17 stand-in, both default-privilege modes: 0079 passes and catches twenty-seven planted faults.
  - **Next:** the owner runs `docs/runbooks/a15-contracts-edit-precheck.sql`, merges, deploys `admin-mutate`; then the forms on a client's page, behind `admin_contracts_edit`.
- 2026-12-30: editing, step 2: typed costs and the dollar rate on Finance (A22, G-ui), branch `feat/finance-edit`, one PR into `main`. UI only: no migration, no function. Behind the new flag `admin_finance_edit` (default off; off, as before).
  - **Built** (`apps/admin/app/finance/costs/`): adding, changing and removing a cost somebody typed, and each month's rate, for owner and finance. The amount, the currency and the month are said back before anything is saved. On the shared dialog and page action.
  - **To know:** a fixed cost removed from this month alone comes back that night from last month's; the question says so.
  - **Next:** switch it on the day the current admin's cost and rate forms stop.
- 2026-12-30: fewer questions for each page, second round (all areas, G-ui), branch `perf/admin-fewer-reads`, one PR into `main`. UI only: no migration, no function, no flag; no page shows anything different.
  - **Built:** what one read already answers isn't asked twice. The Overview takes the websites and the protection from one answer of the configurator server, and no longer counts an export it doesn't show; a car's page reads its brochures once; Clients takes a client's users from the plan limits; Leads counts its export from the list's own read when both have the same filters.
  - **Measured** with made-up data, 60 ms a question: Overview 31 to 29 questions, a car 19 to 18, Clients 21 to 20. Every other page asked nothing twice. Nothing is kept from one request to the next.
  - **Next:** nothing for the owner.
- 2026-12-30: one export of the leads the list shows, new and older (A9, D22, G-ui), branch `feat/leads-export-all`, one PR into `main`. UI only: no migration, no function, no new flag.
  - **Built:** one Export button on Leads. It asks once: how many people, how many of them kept no record of consent, and that it is recorded; the file says it beside each of those. The older ones follow every filter, and need `admin_older_leads`.
  - **To know:** a list with both kinds is two of a person's five exports a day, because it is two functions.
- 2026-12-30: the private bucket also takes a car's turn pictures (A12, G-db + `security-review`), branch `feat/turn-pictures-db`, one PR into `main`, database only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231350000_turn_pictures.sql`, test 0075): one more kind of file name in `car-pictures`, `turn/<brand>.<car>.<look>.<number>.webp`, for the pictures the Interactions tab shows its buttons on. Each is made once and kept.
  - **Rules:** the same four roles save and the same eight see, as for the car's own picture; only a real car's name, exactly as written; nobody deletes. No table, policy or bucket setting changes. 0054 applies both migrations again, because this one replaces a function of the first.
  - **Next:** the owner runs `docs/runbooks/a12-turn-pictures-precheck.sql`, then merges; then the configurator server's address for one turn picture, then the tab.
- 2026-12-30: the press of "Test Drive" can be kept (A19b, G-db), branch `db/test-drive-clicked`, one PR into `main`, database only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231360000_test_drive_clicked.sql`, test 0076): one more kind of event, `test_drive_clicked`, and a visit with it counts as "used", as one with `build_price_clicked` does. No row and no day is changed.
  - **To know:** nothing is counted until the configurator server is told the new kind, and it must not be told before this is live. No page shows the number of presses, of either button.
  - **Next:** the owner runs `docs/runbooks/a19b-test-drive-clicked-precheck.sql`, then merges; then the configurator server.
- 2026-12-30: the Interactions tab shows the real pictures (A12, G-ui), branch `feat/interactions-pictures`, one PR into `main`. UI only: no migration, no function. Under the flag of the cars' small pictures, `admin_car_pictures`.
  - **Built:** each interaction's two pictures of the car's turn, where the configurator draws its button, for the market shown, with A and B where they really sit. Made once, the first time somebody who may change the Catalogue opens the tab, then kept in the private bucket. The tab says whether the car's pictures are protected.
  - **When there is no picture** its frame says why (not made yet, no such picture, another colour or trim in the configurator by now, busy, not connected, failed, switched off). Never a drawn car.
  - **Also:** the button on Setup and Interactions reads "Edit in today's admin".
  - **Needs:** `20261231350000_turn_pictures.sql`, and the configurator server's `POST /api/internal/turn-frame`. Until both are there the frames say so.
  - **Next:** editing (steps 3 and 4 of the setup editing plan).
- 2026-12-30: the versions of a car's Setup and Interactions (A12, G-db + `security-review`), branch `feat/car-settings-versions-db`, one PR into `main`, database, types and `admin-mutate`; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231370000_car_settings_versions.sql`, test 0077): each save of the coming Edit forms is kept as a version, for each configurator of a car, with what was live before the first one. Save, say it is live, and read them back for "Put back". Two actions in `admin-mutate`.
  - **Rules:** the Catalogue's area: four roles save, eight read. Nobody saves over somebody else; only the newest version goes live. The history says who saved which version and when, never a setting. The live settings stay the configurator server's own file, and the older versions function is left as it is.
  - **Next:** the owner runs `docs/runbooks/a12-car-settings-versions-precheck.sql`, merges, deploys `admin-mutate`; then the Edit forms, behind `admin_setup_edit`.
- 2026-12-30: the export of the older requests (A9, D22, G-db + `security-review`), branch `feat/older-leads-export-db`, one PR into `main`, database, types and `admin-mutate` only; **merging applies it to the live project and is the owner's yes to exporting requests that kept no record of consent.**
  - **Built** (migration `20261231340000_older_leads_export.sql`, test 0074): owner and operations export the requests named, at most 500; five exports in 24 hours over both lists; one audit row with the counts and ids, never a person's details. No row of `ops.leads` changes.
  - **Proof:** local Postgres 17 stand-in, both default-privilege modes: 0074 passes and catches thirteen planted faults.
  - **Next:** the owner runs `docs/runbooks/a9-older-leads-export-precheck.sql`, merges, deploys `admin-mutate`; then the Leads page's Export covers them.
- 2026-12-30: sign-in links, branch `fix/sign-in-link-words`: the pages say that a link works only in the browser that asked for it. Words only.
- 2026-12-30: "Sign out" for an N-Gen sign-in, and why Export is grey (A7b, A9, G-ui), branch `feat/sign-out-and-export-words`, one PR into `main`. UI only: no migration, no function.
  - **Built:** on System, behind `admin_system_edit`, a client's person who signed in from another country can be signed out; the question says what it ends. On Leads, the grey Export says that only older requests are there and that it covers the new ones.
  - **Next:** `admin-mutate` with `sign_out_ngen_person`; once the older requests' export is live, Export covers them too.
- 2026-12-30: filters apply by themselves, branch `feat/filters-by-themselves`: `components/filter-go.tsx` sends a filter form a moment after the last choice; no Show button (it stays without scripts). The page keeps its content and the focus while the answer is on its way. Checked by `e2e/filters.spec.ts`.
- 2026-12-30: phone filters, branch `fix/phone-filters`: lists and date fields drawn by us in `globals.css` (Safari on iPhone ignored their height), two to a line on a phone; the Analytics periods in one line that scrolls. Checked by `e2e/phone-filters.spec.ts`. No flag, no database change.
- 2026-12-30: "Sign out" for N-Gen's sign-ins (A7b, G-db + `security-review`), branch `feat/ngen-sign-out-db`, one PR into `main`, database, types and `admin-mutate` only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231330000_ngen_sign_out.sql`, test 0073): the last answer that only the current admin could give. Owner, operations and tech end every session of a client's person who signed in from another country; never one of ours. It runs N-Gen's own function and changes nothing of N-Gen's.
  - **Proof:** local Postgres 17 stand-in, both default-privilege modes: 0067 and 0073 pass, and 0073 catches sixteen planted faults. N-Gen's function was a stand-in there.
  - **Next:** the owner runs `docs/runbooks/a7b-ngen-sign-out-precheck.sql`, merges, deploys `admin-mutate`; then the button on the System page.
- 2026-12-30: each role's notifications in the bell (A6), branch `feat/bell-notifications`, one PR into `main` after the database part, behind `admin_role_notifications`, off by default.
  - **Built:** the bell for sales, finance, operations, marketing and the owner: "For you" on top, the system's alerts under it for who reads System. Opening one, or "Mark all as read", marks it for that person alone.
  - **Fixed on the way:** a link in the bell loaded the whole page, because the panel closed before the link's own click.
  - **Visual note:** the bell's panel as it is, with two headings and a dot for each one not read: red for urgent, blue for the rest. Checked at 390, 768 and 1440 in light and dark, with axe.
  - **Next:** switch it on after `admin-mutate` is deployed.
- 2026-12-30: the System page's forms (A7b, G-ui), branch `feat/system-edit`, one PR into `main`. UI only: no migration, no function. Behind the new flag `admin_system_edit` (default off; off, the page is view only as before).
  - **Built** (`apps/admin/app/system/{edit,actions,contract}`): who gets alert emails (the owner only), which alerts send one, the pause, unusual activity (the owner only), "It's fine" and a client's expected countries for N-Gen. All on writes that were in the database and in `admin-mutate` already.
  - **To know:** the test email and "Check now" stay in the current admin, which does them itself. "Sign out" of N-Gen has its own database PR first.
  - **Next:** the owner switches `admin_system_edit` on; then the "Sign out" button, once its migration is live.
- 2026-12-30: the new Overview (A6, G-ui), branch `feat/overview-v2`, one PR into `main`. UI only, behind the new flag `admin_overview_v2` (default off; off, the first Overview is as it was): no migration, no function.
  - **Built:** what is working, the last 7 full days against the 7 before, what needs the person, this month against the last, our products, the biggest changes, by market, the clients' tokens and what is coming up. Each role has its own parts; an area somebody can't read is never asked for.
  - **Left out, no read has it:** when the last check ran, whether the brochures, N-Gen and the website are up, and last month's number of clients.
  - **Next:** the owner turns the flag on after merging.
- 2026-12-30: the showroom plan, step 2a: the footer (SPEC-component-footer, first part), branch `feat/showroom-footer`, one PR into `main`. No migration. Behind the new flag `showroom_footer` (default off; off, the page ends at the range, as before).
  - **Built:** `SiteFooter` in `packages/ui`, from the approved page: headline, test drive and WhatsApp, the brand's words, models, cities, contact, up to two columns of the brand's own links, social links. All of it is the brand-market's own data; what is missing is left out. Every link is checked before it reaches the page (`apps/consumer/lib/showroom/footer.ts`): one bad link is dropped and logged as `showroom_footer_dropped`, and never costs the page.
  - **Also:** the whole consumer app is kept out of search engines from now on (`noindex, nofollow`). The model dock stops at the end of the range.
  - **Not here:** a showroom list with addresses and hours, and a legal line (no fields yet: step 3a); the privacy page and the analytics notice (the text is the owner's).
  - **Known, and older:** `/` is 494 KB of JavaScript against D31's 180, and `/compare` 280 against 160, on `main` too. The footer adds 0.2 KB.
  - **Next:** the range (step 2b).
- 2026-12-30: the showroom plan, step 1, second part: publishing a showroom (G-db + `security-review`), branch `db/showroom-publish`, one PR into `main`, database only; **merging applies it to the live project**, so it waits for the owner's yes, and for `db/showroom-markets`.
  - **Built** (migration `20261231310000_showroom_publish.sql`, test 0071): `showrooms` (on or off for each market, and which version) and `showroom_versions` (every published copy, for good), with four staff functions: look, preview, publish, switch or bring back. No page calls them yet, and they aren't in `admin-mutate` yet.
  - **Rules:** only the owner and operations publish, and never without who agreed at the client, on which day and where that is kept. Publishing never publishes the car. Prices are read each time, official ones only. A showroom that was never published is read as before.
  - **Next:** the owner runs `docs/runbooks/showroom-publish-precheck.sql`, then merges; then the Showroom tab (step 3).
- 2026-12-30: the showroom plan, step 1, first part: the public showroom shows a car only in the markets it is sold in (G-db + `security-review`), branch `db/showroom-markets`, one PR into `main`, database only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231300000_showroom_car_markets.sql`, test 0070): `showroom_catalog` also needs a `car_markets` row for its market. Until now a published car showed in every live market of its brand. A car with no market shows nowhere; the sample brand's cars get theirs once, so its preview stays as it is.
  - **Next:** the owner runs `docs/runbooks/showroom-car-markets-precheck.sql`, then merges; then the second part, `db/showroom-publish`.
- 2026-12-30: notifications for each role in the bell (owner, 2026-12-30; G-db + `security-review`), branch `feat/role-notifications-db`, one PR into `main`, database, types and `admin-mutate`; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231320000_role_notifications.sql`, test 0072): a new or waiting lead for sales, a late invoice for finance, a client's tokens running low or used up for operations, a brochure to check for marketing; the owner has them all (a late invoice as the system alert it is already). A person's own read marks. For the configurator server alone, the urgent ones of the last two days.
  - **Rules:** worked out when the bell is read: no timer, nothing copied. The role has to be named and to read the area. A lead's has the car, the kind and the city, never a name, phone or email. System alerts stay as they are.
  - **Next:** the owner runs `docs/runbooks/a6-role-notifications-precheck.sql`, merges, and deploys `admin-mutate`; then the bell, behind `admin_role_notifications`; then the two emails in the configurator server's existing check.
- 2026-12-30: editing, step 2: the older requests' form (A9), branch `feat/older-requests-form`, one PR into `main`, behind the new flag `admin_older_leads`, off by default.
  - **Built:** an older test-drive request opens from the Leads list like a new lead: reveal its phone or email, change its status, add a note, and read what else the visitor wrote. The database part is merged (#196).
  - **Rules:** as the database's: four roles reveal, the owner and operations change. It is never exported. A status somebody else changed first isn't saved, and the page shows what is there.
  - **Visual note:** the new lead's page as it is, with a panel for the visitor's answers; "Not recorded: the older form didn't ask" for consent. Checked at 390, 768 and 1440 in light and dark, with axe.
  - **Also:** Leads brings the bell its alerts again; since #204 it did so only while the page was switched off.
  - **Next:** on the day the flag goes on, the current admin's status menu on Leads stops, with its own setting there.
- 2026-12-30: the Brochures page by what to do (A26, G-ui), branch `feat/brochures-v2`, one PR into `main`, after `feat/admin-loading`. UI only: no migration, no function. Behind the new flag `admin_brochures_v2` (default off; off, the table of before).
  - **Built** (`apps/admin/app/brochures/board/`, the owner's design): finish these, published, taken down, start next, and every car by brand, from the same loader, lines and counts. The state and the brand stay in the address.
  - **Next:** the owner switches the flag on; the table goes once nobody misses it.
- 2026-12-30: which admin changes a car's Setup and Interactions (A12, G-db), branch `feat/settings-switch-db`, one PR into `main`, database only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231233000_settings_switch.sql`, test 0063): `ops.new_admin_cars`, empty. A row puts one car on the new admin. The configurator server may read it and nothing but the database's owner may change it; each switch is in the change log.
  - **Next:** the owner runs `docs/runbooks/a12-settings-switch-precheck.sql`, then merges; then the configurator server's side, off until its setting is on.
- 2026-12-30: editing, step 2, last database part: costs, fixed costs and exchange rates (A15, G-db + `security-review`). **All of step 2's database is now one PR, branch `feat/daily-work-writes`,** with its five migrations kept apart; merging applies them to the live project, so it waits for the owner's yes.
  - **Built** (migration `20261231280000_costs.sql`, test 0068): add, change and remove a cost somebody typed, fixed ones among them, and set a month's exchange rate. Three actions in `admin-mutate`, because these are rows of our own and hold no secret; the own function stays for invoices and payments.
  - **Rules:** owner and finance, as today. A figure the daily run reads is never typed over or removed. A change is refused if somebody else changed it first. The history has the figures, read only by who sees money, and never a note's words.
  - **Watch out:** a fixed cost removed from this month alone comes back that night from last month's; the form has to say so.
  - **Next:** the owner runs the five prechecks in `docs/runbooks`, merges, and deploys `admin-mutate`; then the forms.
- 2026-12-30: editing, step 2, fourth part: N-Gen's sign-ins (A7b, G-db + `security-review`), branch `feat/ngen-sign-in-writes`, on top of `feat/alert-email-writes`, one PR into `main`, database, types and `admin-mutate`; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231270000_ngen_sign_in_answers.sql`, test 0067): mark a sign-in that waits for an answer as fine, and change the countries a client is expected to sign in from. Two actions in `admin-mutate`.
  - **Rules:** owner, operations and tech, as today. An answer covers the sign-ins up to the one on the screen, so a newer one is still asked about. No address is needed, sent or kept. The countries are refused if somebody else changed them first.
  - **Not here:** signing a person out.
  - **Next:** the owner runs `docs/runbooks/a7b-ngen-sign-ins-precheck.sql`, merges, and deploys `admin-mutate`; then the forms on System, behind a flag, on the day the current admin's stop.
- 2026-12-30: editing, step 2, third part: alert emails (A7b, G-db + `security-review`), branch `feat/alert-email-writes`, on top of `feat/unusual-activity-writes`, one PR into `main`, database, types and `admin-mutate`; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231260000_alert_emails.sql`, test 0066): add an address, switch it on, off or to other kinds, remove it; switch a kind of alert on or off for everybody; pause every alert email until a day, and start them again. Four actions in `admin-mutate`.
  - **Rules:** an address is changed only by who can see it, so the owner; owner, operations and tech change the kinds and the pause. The history never has an address. A change is refused if somebody else changed it first.
  - **Not here:** sending a test and checking now: the configurator server does those.
  - **Next:** the owner runs `docs/runbooks/a7b-alert-emails-precheck.sql`, merges, and deploys `admin-mutate`; then the forms on System, behind a flag, on the day the current admin's stop.
- 2026-12-30: editing, step 2, second part: unusual activity (A7b, G-db + `security-review`), branch `feat/unusual-activity-writes`, on top of `feat/daily-work-writes`, one PR into `main`, database, types and `admin-mutate`; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231250000_unusual_activity.sql`, test 0065): mark one as solved, put the ones named away, bring them back, and a list of what is put away. Three actions in `admin-mutate`.
  - **Rules:** only the owner changes it, as in the current admin; operations and tech read. Solved can't be taken back; if the cause is still there, the server's check opens a new one. Rows are named, never "all".
  - **Next:** the owner runs `docs/runbooks/a7b-unusual-activity-precheck.sql`, merges, and deploys `admin-mutate`; then the buttons on System, behind a flag, on the day the current admin's stop.
- 2026-12-30: editing, step 2, first part: the older test-drive requests and the alerts (A9, A7b, G-db + `security-review`), branch `feat/daily-work-writes`, one PR into `main`, database, types and `admin-mutate`; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231240000_daily_work.sql`, test 0064): one older request with what staff did to it, its full phone or email, its status and a note; and alerts marked as read. Four actions in `admin-mutate`. Notes and status changes are in a new closed table, `ops.lead_activities`.
  - **Rules:** no export of older requests (D22). A reveal is recorded and counts with the new leads': 30 an hour, 100 in 24 hours. A status is refused if somebody else changed it first. An alert's read mark is everybody's, and who set it is recorded.
  - **Next:** the owner runs `docs/runbooks/a9-daily-work-precheck.sql`, merges, and deploys `admin-mutate`; then the forms, behind their own flags, on the day the current admin's status menu and "mark as read" stop.
- 2026-12-30: something moves the moment it is pressed, and a page asks for less (A3b, G-ui), branch `feat/admin-loading`, one PR into `main`. UI only: no migration, no function, no flag.
  - **Built:** the shell is a layout (`app/(admin)/layout.tsx`) that stays between pages; every page still runs its own guard on every request. One `Skeleton` in the design system, one shape for each area, for a press, for `loading.tsx` and for each part that loads. Links, tabs, filters, periods, the market and Refresh say at once that they were pressed.
  - **Fewer questions:** the fifteen questions about areas are one (`admin_role_matrix`, which was there), the flags are one, and nothing is asked twice in a request. The counts are in the PR.
  - **Fixed:** on a phone, a press in the menu loaded the whole page again instead of moving to it.
- 2026-12-30: a car's picture is never cut (A12, G-ui), branch `fix/car-picture-frame`, one PR into `main`. UI only. On the car's page the frame keeps the picture's 16:9 at every width: beside the facts, two fifths of the card up to 30rem; above them while the card is too narrow. The drawn car has the same frame. Tested at 390, 768, 1024, 1440 and 2560 px.
- 2026-12-30: what the five new reads show (A6, A15, A19b, A22, G-ui), branch `feat/view-reads-ui`, one PR into `main`. UI only: no migration, no function, no flag of its own (each part is under its page's flag).
  - **Built:** "Right now" on the Overview for who can open Analytics, read with the page and never on a timer; "What visitors chose" on Analytics (colours and trims always, interiors for one car); Amazon against its budget on Finance; use against the plan and N-Gen support access on Clients; "Clients past their plan" on the list of owner, sales and advisor.
  - **Left out:** a client's websites against its plan (the database doesn't have that list).
- 2026-12-30: editing, step 1, the form: a car's and a brand's markets (A12, G-ui), branch `feat/car-markets-form`, one PR into `main`, after `feat/car-markets-writes-db`. No migration. Behind the new flag `admin_car_markets` (default off; off, the panel isn't there, nothing of it is read and every change is refused).
  - **Built** (`apps/admin/app/catalogue/markets/`): "Markets" on a car's page, with what serves each, what keeps it, and adding, changing and removing for owner, operations, artist and tech; the same on a brand's page. On the shared dialog, question and page action.
  - **To know:** a brochure the brochure site draws from its own files isn't in the database, so the site is asked before a market goes. If it can't answer, nothing is changed. Its answer can be ten minutes old.
  - **Next:** the owner switches the flag on.
- 2026-12-30: editing, step 1: a car's and a brand's markets (A12, G-db + `security-review`), branch `feat/car-markets-writes-db`, one PR into `main`, database, types and `admin-mutate`; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231220000_car_markets_writes.sql`, test 0061): add a market to a car with the configurator that serves it or none, change which one serves it, remove it; add a market to a brand, and remove it. Two reads say what keeps each market. Five actions in `admin-mutate`. `brand_markets` is audited from here on.
  - **Rules:** a market stays while it has prices or a published brochure, or is the configurator's own in the current admin; a brand's stays while anything belongs to it. A change says what the person was looking at, and is refused if somebody else changed it first.
  - **Not here:** changing a brand market's currency or language, because its prices are kept in that currency.
  - **Next:** the owner runs `docs/runbooks/a12-car-markets-writes-precheck.sql`, merges, and deploys `admin-mutate`; then the form, behind its own flag.
- 2026-12-30: one configurator for more than one market, on the pages (A12, G-ui), branch `feat/car-markets-ui`, one PR into `main`, after `feat/car-markets-db`. UI only: no migration, no function, no flag.
  - **Built:** a car is under every market its configurator serves, in the Catalogue, links, Setup ("The same configurator as QX"), brochures, Leads, Clients and Where it's shown, and is still one configurator: one link, one health, one count. Prices stay per market.
  - **Limit:** a visit doesn't say which market it came from. With one market chosen such a car is listed with every market's name, its visits are in no total, and one line says how many were left out.
  - **Next:** adding a market from the admin, with the other pages' editing.
- 2026-12-30: Plans, Prices, Changes and Staff lead on to who and what they are about (A7b, A20, G-ui), branch `feat/plans-prices-changes`, one PR into `main`. UI only: no migration, no function, no flag.
  - **Built:** each plan's clients; what each price is used for and the clients it is about now; every client's exceptions beside what its plan says; the audit trail's cars, brands, clients and people by name, each a link, and stored codes in words; what each person's role lets them see, on their row.
  - **Limit:** exceptions are read one client at a time, sixty at most, and the page says how many it left out. One read for all of them would need a database PR.
  - **Next:** the writes, for every page together.
- 2026-12-30: step 0 of changing things in the new admin, the UI part (G-ui), branch `feat/admin-shared-actions`, one PR into `main`. Nothing changes to see or do; no migration, no function, no flag.
  - **Moved:** Staff's dialog, question and hook are `components/{action-dialog,confirm-action,use-action}`, without Staff's words. The checks that Staff's and Leads' actions each had are one, `lib/page-action.ts`: the page's flag, the person, the request, then it is sent.
  - **Left:** "somebody else saved this first" needs the database (its shape is in the PR). Leads has no dialog, so it uses only the action.
- 2026-12-30: the reads the new admin's pages still miss (A6, A15, A19b, A22, G-db), branch `feat/view-reads`, one PR into `main`, database and types only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231210000_view_reads.sql`, test 0060): which interiors one car's visitors opened, opens in the last hour and day, Amazon's budget (owner, finance, advisor), which clients let our staff into their N-Gen, and cars and seats against each plan. Colours and trims needed nothing: the daily figures already return them.
  - **Cost:** no call reads all the visits: one car for at most 93 days, or the last 24 hours, each by an index that exists.
  - **Left out:** a client's websites against its plan (that list is a file on the configurator server).
  - **Next:** the owner runs `docs/runbooks/a6-view-reads-precheck.sql`, then merges; then the pages.
- 2026-12-30: the cars' pictures make themselves (A12, G-ui), branch `feat/car-pictures-automatic`, one PR into `main`. UI only: no migration, no flag of its own (`admin_car_pictures`).
  - **Built:** the "Make … pictures" buttons are gone. A Catalogue page opened by somebody who may change it has its cars' missing pictures made in the background, one at a time (`apps/admin/lib/car-pictures/queue.ts`); one that can't be made isn't asked for again in that session.
  - **Limit:** a first view that changes later isn't noticed: the admin has no live copy of a car's settings.
- 2026-12-30: what could still only be seen in the current admin and needs no new read (A3b, A17, A22, G-ui), branch `feat/admin-view-items`, one PR into `main`. UI only: no migration, no function, no timer.
  - **Built:** behind the new flag `admin_top_bar` (default off), a search on every page ("/") for pages, brands and cars, and the alert bell for who reads System, read with the page. One invoice on Finance, with its lines, sums and payments (`admin_finance`). A client's page leads to the websites that show its cars (`admin_distribution`).
  - **Nothing to build:** a car's website code, trims and use are already together on its page.
  - **Next:** the owner switches `admin_top_bar` on.
- 2026-12-29: one small picture of each car (A12, G-ui + `security-review`), branch `feat/car-pictures-ui`, one PR into `main`. UI only. Behind the new flag `admin_car_pictures` (default off; off, every car is drawn and no picture is served or made).
  - **Built:** making one (the first view the car's configurator opens with, from the configurator server, as a 640 px WebP in the private bucket), one car at a time and only when somebody who may change the Catalogue presses a button; serving it after the staff check, kept for an hour by the person's own browser; `CarPicture`, which fills its frame and falls back to the drawn car. Each market side has its own. On the Catalogue's cards, rows and car page, with "Make … missing pictures" for who may change it. `docs/runbooks/admin-car-pictures.md`.
  - **Next:** the owner sets `ADMIN_SERVER_SECRET` in both places, switches the flag on, and presses "Make … missing pictures" on the Catalogue.
- 2026-12-30: N-Gen's figures in the admin (A19b, G-ui), branch `feat/admin-ngen-analytics`, one PR into `main`, after the database one. UI only, behind the new flag `admin_ngen_analytics` (default off; off, nothing of it is there or read).
  - **Built** (`apps/admin/app/analytics/ngen/`): Analytics' third tab (tokens by client and how long they last, pictures by day, person, car, size and tool, what didn't finish and why; cost, token value and margin for owner and finance), the same for one client on its AI Studio tab, and two lines of the Overview (tokens gone within 14 days; at least 10 requests and 1 in 10 not finished in a week). The rules are the current admin's own, tested with its cases.
  - **Left out:** Studio access, limits and settings: they belong to System.
  - **Next:** the owner turns the flag on after checking the tab against today's Studio analytics.
- 2026-12-30: "Invoices in draft or late" and "Brochures to finish" on the Overview's list (A6, G-ui), branch `feat/overview-brochures-to-finish`, one PR into `main`. UI only: no migration, no function, no flag.
  - **Invoices** for owner and finance, while the Finance page is on: how many are in draft and how many late, never an amount, opening that page's new filter "Draft or late". Invoices have no market, so the line says it covers every market.
  - **Brochures** for owner and marketing, while the Brochures page is on: that page's "In progress" for the market in the top bar, new versions of live ones included, opening that filter.
- 2026-12-30: one configurator for more than one market (A12, G-db), branch `feat/car-markets-db`, one PR into `main`, database and types only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231200000_car_markets.sql`, test 0059): `public.car_markets`, the markets a car is sold in and the configurator that serves each. The reads of links, sides and the figures' cars give every market a configurator serves, still one row each, so nothing is counted twice; the brochures have a line for each market. A trigger keeps it in step with the import, which is unchanged, and never fails it. No function writes it for the admin yet.
  - **Limit:** an open has no market, so a shared configurator's opens can't be split between its markets.
  - **Next:** the owner runs `docs/runbooks/a12-car-markets-precheck.sql`, merges, then runs the one-time file with the shared cars (kept outside the repository); then the pages show it.
- 2026-12-30: A7b, the System page, view only (G-ui), branch `feat/system-page`, one PR into `main`. UI only: no migration, no function, no timer. Behind the new flag `admin_system` (default off; off, `/system` is the shell with its one line and nothing is read).
  - **Built** (`apps/admin/app/system/`): what is wrong now and four figures on top; under them a tab each for the configurators (checks by day, the server's speed), the alerts (the newest, who gets emails, what sends one) and N-Gen access. A line of "Wrong now" opens its tab. Runbook: `docs/runbooks/admin-system.md`.
  - **To know:** addresses and cities are for the owner only, stricter than the current admin. Every change is still made there.
  - **Next:** the owner switches the flag on.
- 2026-12-30: A22, the first part: the Finance page, view only (G-ui), branch `feat/finance-page`, one PR into `main`. UI only: no migration, no function, no timer. Behind the new flag `admin_finance` (default off; off, `/finance` is the shell with its one line and no amount is read).
  - **Built** (`apps/admin/app/finance/`): what needs doing, each line opening the list it counts; revenue a month, what clients owe, invoiced and paid, hosting and AI; 12 months invoiced, N-Gen tokens, costs; then invoices, contracts and exceptions, each linked to its client. Owner, finance and advisor only. No approved design (D10): made of the system's own pieces.
  - **To know:** dollars and pounds are never added together, so a total can differ from the current admin's converted one. Runbook, with what is left out and why: `docs/runbooks/admin-finance.md`.
- 2026-12-30: the Finance page's one missing read (A22, G-db), branch `feat/finance-exceptions`, one PR into `main`, database and types only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231180000_finance_exceptions.sql`, test 0057): `public.admin_finance_exceptions`, the clients' exceptions that run out within some days, for owner, finance and advisor. Until now they could be read only one client at a time. One function: nothing existing changes and nothing writes. Everything else the page needs is A15's.
  - **Next:** the owner runs `docs/runbooks/a22-finance-exceptions-precheck.sql`, then merges; then the page, behind `admin_finance`.
- 2026-12-29: A19, protection is part of the Catalogue (G-ui), branch `feat/catalogue-protection`, one PR into `main`, after `feat/catalogue-sources`. UI only: no migration, no function. Behind `admin_protection`.
  - **Owner's decision:** protection has no page of its own. It left the menu, and `/protection` opens the Catalogue's "Not protected" filter. Who may see it hasn't changed.
  - **Built** (`apps/admin/app/catalogue/pictures*`): a card for each market on a car's page, a mark and a filter on the lists, "n of m" on a brand's page, and the Overview's line, which now counts cars. The page never waits for the configurator server; what can't be read is "Not known".
  - **Next:** the secret is set on both sides, then the flag (`docs/runbooks/admin-where-and-protection.md`).
- 2026-12-30: N-Gen's figures for Analytics (A19b, G-db), branch `feat/ngen-analytics-read`, one PR into `main`, database and types only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231170000_ngen_analytics.sql`, test 0056): `public.admin_ngen_analytics`, for staff who read the analytics area: the answer N-Gen's own function already gives today's admin, for all clients or one. Cost and token value only for owner and finance; names of clients and their people only for a role that reads clients. Neither is in the answer otherwise.
  - **Proof:** local Postgres 17 stand-in, both default-privilege modes: 0056 passes and catches seventeen planted faults; N-Gen's own function text was run against it on made-up rows.
  - **Next:** the owner runs `docs/runbooks/a19b-ngen-analytics-precheck.sql`, then merges; then the N-Gen tab, behind `admin_ngen_analytics`.
- 2026-12-29: finance follows the market, and one car has its own days (A19b, A6, G-ui), branch `feat/analytics-finance-and-car-days`, one PR into `main`. UI only, behind the same flags.
  - **Built:** on the two reads of `20261231120000_analytics_car_markets.sql`: finance's figures follow the top bar's market on Analytics, the Overview and Clients, with no link to the Catalogue; "Day by day" works for one car, and for a brand sold in two markets. A database without the reads gives the page as it was.
  - **Next:** nothing; it shows as soon as it is deployed.
- 2026-12-30: a car's brochures say what the Brochures page says (A12, G-ui), branch `feat/car-brochures-shared`, one PR into `main`. UI only: no migration, no function, no flag. A page the brochure site draws from its own files is "Published" on the car's page too, with "New version in progress" when there is one. The Catalogue's own reader is gone: it uses `lib/brochures/`.
- 2026-12-30: A7b, the System page's reads (G-db + `security-review`), branch `feat/system-reads`, one PR into `main`, database and types only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231190000_system_reads.sql`, test 0058): four functions for the area system: problems still open, picture checks by day, who gets alert emails and whether they are paused, and N-Gen's sign-ins. Addresses and cities only for a role that reads staff; client names only for one that reads clients.
  - **Next:** the owner runs `docs/runbooks/a7b-system-reads-precheck.sql`; then the System page, behind `admin_system`.
- 2026-12-30: sales and marketing may show a lead's phone or email (A9, G-db + `security-review`), branch `feat/leads-reveal-sales`, one PR into `main`; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231230000_lead_reveal_readers.sql`, test 0062): the reveal asks for the leads area's read instead of its write, with the same audit row and caps; the role table is unchanged. One lead's read says `can_reveal`, and the page offers the button only then, so nothing shows before the migration is live. The export, status and notes stay with owner and operations. `admin-mutate` is unchanged.
  - **Proof:** local Postgres 17 stand-in, both default-privilege modes: 0062 and 0042 pass, and 0062 catches twelve planted faults.
  - **Next:** the owner runs `docs/runbooks/a9-lead-reveal-precheck.sql`, then merges.
- 2026-12-30: brand and market for the brochures and the showroom in "Our pages" (A19b, G-ui), branch `feat/our-pages-filters`, one PR into `main`. UI only: no migration, no function, no timer. `admin_our_pages` is on, so it shows as soon as it is deployed.
  - **Built** (`apps/admin/app/analytics/pages/{owners,filters}`): two lists beside the period, in the address, starting at the top bar's market; every figure, day and list follows them, and a car's link too. Brand and market are read from what the page sent, and "Market not recorded" is a choice of its own.
  - **To know:** the changed queries were run only against the test stand-in.
  - **Next:** somebody with PostHog access runs them before the merge; the new showrooms send a `market` label, which then wins.
- 2026-12-30: the links we hand out, for the admin's Links page (G-db + `security-review`), branch `feat/links-db`, one PR into `main`, database, types and `admin-mutate` only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231290000_staff_links.sql`, test 0069): the list with its groups, order, languages and who may see each; adding, changing, hiding; what a check found. Everybody who may open the admin reads (area overview); owner, operations and marketing change (area brochures). An address is https with a website's name. A link for some roles is seen by those and the owner only: to anybody else who may change links it isn't there.
  - **Proof:** local Postgres 17 stand-in, both default-privilege modes: 0069 passes and catches sixteen planted faults.
  - **Next:** the owner runs `docs/runbooks/staff-links-precheck.sql`, merges, deploys `admin-mutate`, and runs the one-time file with the real links (kept outside the repository); then the page.
- 2026-12-30: "Our pages", Analytics' second tab for every page of ours (A19b, G-ui), branch `feat/our-pages-tab`, one PR into `main`. UI only: no migration, no function, no timer. Behind the new flag `admin_our_pages` (default off; off, the second tab is as before).
  - **Built** (`apps/admin/app/analytics/pages/`): the website, profile, pitch, pricing, brochures and showroom, all first: visits, visitors, time, days, where they come from, countries, languages, devices, sections reached, buttons and dead clicks; latest visits without names, only for people who read leads. A group nothing counts says "Not counted yet", never 0.
  - **To know:** the queries were never run against PostHog, only against the test stand-in.
  - **Next:** somebody with PostHog access runs the eight queries and compares; then the owner switches the flag on.
- 2026-12-30: the Links page (G-ui + `security-review`), branch `feat/links-page`, one PR into `main`, after the links' database part and "Our pages". Behind the new flag `admin_links` (default off; off, there is no page and no line in the menu). No migration, no function, no timer.
  - **Built** (`apps/admin/app/links/`): the links by what they are for, one search, Copy, WhatsApp and Email, never for one that is down or for the team; "Check now"; adding, changing, hiding and order for owner, operations and marketing; one line each for the brochures and configurators; visits from "Our pages". Runbook: `docs/runbooks/admin-links.md`.
  - **Next:** the owner merges the database part, deploys `admin-mutate`, runs the one-time list, then switches the flag on.
- 2026-12-29: A12, the catalogue's sources and sides (G-ui), branch `feat/catalogue-sources`, one PR into `main`. UI only: no migration, no function. Behind `admin_cars`.
  - **Built:** "Not official" beside every price that isn't, with its source and day on the car's page, and "Price not official" to filter by; each market's own Setup and Interactions with what differs; colour and interior counts; in the showroom or not; one car's brochures (`admin_brochures`); one link to Analytics by the catalogue's own ids.
  - **Next:** the unofficial prices are loaded once this is deployed; protection moves into the Catalogue.
- 2026-12-29: A26, the first part: the Brochures page, view only (G-ui), branch `feat/brochures-page`, one PR into `main`. UI only: no migration, no function, no timer. Behind the new flag `admin_brochures` (default off; off, `/brochures` is the shell with its one line and nothing is read).
  - **Built** (`apps/admin/app/brochures/`): published, in progress and not started; each car in each market with what its brochure is missing, its visits and the way on, for the market in the top bar. The readers are in `lib/brochures/`, for the Cars pages too. A brand's Catalogue page links here. Runbook: `docs/runbooks/admin-brochures.md`.
  - **To know:** a page the brochure site draws from its own files is "Published" with a note, from the site's open list. Visits reuse the Analytics tab's answer.
  - **Next:** the owner switches the flag on; then writing and publishing here.
- 2026-12-29: A6, the Overview by role (G-ui), branch `feat/admin-overview-your-list`, one PR into `main`. UI only: no migration, no function, no flag.
  - **Built:** "Your list" for the person's role, each line opening the page that lists it; "See this page as" for owners, which changes the list only; the 30-day figures and most used cars. The numbers come from the Leads, Clients, Catalogue and Analytics pages' own loaders, so they can't disagree with them.
  - **Left out:** invoices in draft, and brochures to finish or missing: the admin has no read of them yet.
  - **Replaced:** today's figures, which are on Analytics.
- 2026-12-29: each car's market and days for the analytics area (A19b, G-db), branch `feat/analytics-car-markets`, one PR into `main`, database and types only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231120000_analytics_car_markets.sql`, test 0051): `admin_analytics_cars` (a configurator car's ids, market, names and Catalogue car) so finance, which can't open the Catalogue, can follow a market; `admin_analytics_car_daily` (`analytics.brand_daily`, one level down) so one car's days can be drawn. Two functions only: nothing existing changes.
  - **Next:** the owner runs `docs/runbooks/a19b-analytics-car-markets-precheck.sql` and says yes; then a UI PR uses both.
- 2026-12-29: A9, new and older leads in one list (G-ui), branch `feat/admin-leads-one-list`, one PR into `main`. UI only: no migration, no function, no flag.
  - **Built** (`apps/admin/app/leads/`): who waits for a first call, then one list with market, brand, car, type, status and date filters; the car, brand and client are links. Phones and emails are masked as before, with the same recorded reveal. The Catalogue's and the Clients page's links to leads carry the brand.
  - **Limit:** at most 500 new and 600 older leads are read at once, and the page says so past that. No database read was needed.
  - **Next:** the Overview by role.
- 2026-12-29: A16, Clients and everything about a client (G-ui), branch `feat/admin-clients-links`, one PR into `main`. UI only: no migration, no function, no flag.
  - **Built** (`apps/admin/app/clients/`): the top bar's market picks the clients by their brands' market, and one whose market isn't known always stays and says so. What ends soonest comes first. Figures, brands linked to the Catalogue, users and 30-day use for each client, the brands with no client, and "Go to" on a client's page. `lib/shell/open-areas.ts` says which pages a person can open, shared with the Catalogue.
  - **Still in the current admin:** adding a client and linking a brand; both buttons open it and say so.
  - **Next:** new and older leads in one list; then the Overview by role.
- 2026-12-29: A11: the planner takes no figure from the showroom (G-db), branch `feat/planner-no-showroom`, one PR into `main`. A tool and its tests only.
  - **Owner's decision:** the showroom's data is display data. Only its ids are used, for the crosswalk. `priceFrom` is gone from the answers file. A price this import didn't write is never changed.
- 2026-12-29: A12, the second part of the database: where a price came from, and each market side (G-db + `security-review`), branch `feat/catalogue-sides`, one PR into `main`, database and types only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231130000_catalogue_sides.sql`, test 0052): `trim_prices` gains `is_official`, `source_url` and `seen_on`; an unofficial price is for staff only, by a restrictive policy and in `showroom_catalog`; one new read, `admin_catalogue_sides`; the two Cars reads and the import's snapshot say where a price came from.
  - **Not here:** brochure state (its own read, `admin_brochures`) and protection (asked of the configurator server, because the database alone can be wrong).
  - **Next:** the owner runs `docs/runbooks/a12-catalogue-sides-precheck.sql`; then the pages that show it, and only then the unofficial prices are loaded.
- 2026-12-29: where the admin keeps a small picture of each car (A12, G-db + `security-review`), branch `feat/car-pictures-storage`, one PR into `main`, database only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231150000_car_pictures.sql`, test 0054): the private bucket `car-pictures` (WebP, 200 KB), seen by those who may open the Catalogue and written by those who may change it, one file for each market side of a car. The admin uses the person's own token: no service key. The configurator's frames and keys aren't touched, and it adds no picture.
  - **Next:** the owner runs `docs/runbooks/a12-car-pictures-precheck.sql` and says yes; then the UI PR behind `admin_car_pictures`, on the configurator server's new car-frame address.
- 2026-12-29: the Brochures page's read (G-db), branch `feat/brochures-read`, one PR into `main`, database and types only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231160000_brochures_read.sql`, test 0055): `public.admin_brochures`, where each car's brochure stands in each market (published, in progress, taken down, nothing), what is missing in one, and its addresses. For staff who read the brochures area at aal2; the Cars pages use the same one. States, dates, ids and counts only. One function: nothing existing changes and nothing writes.
  - **To know:** a brochure can be saved under another of its brand's ids, or for a market the configurator doesn't have the car in; it still comes back on its car. What the showcase draws from its own files isn't here: the page reads the showcase's open list.
  - **Proof:** local Postgres 17 stand-in, both default-privilege modes: 0055 passes and catches thirteen planted faults; 400 cars answer in 0.2 s.
  - **Next:** the owner runs `docs/runbooks/a26-brochures-read-precheck.sql`, then merges; then the page, behind `admin_brochures`.
- 2026-12-29: the market, on Analytics and the Overview (owner's request; A6, A19b, G-ui), branch `feat/market-on-figures`, one PR into `main`. UI only: no migration, no function, no flag.
  - **Built** (`apps/admin/lib/cars/`): the top bar's market now changes every figure, chart and list kept by car or brand, from rows already read and `admin_catalogue_links`. Brand and car names open the Catalogue (role and `admin_cars` permitting). `/analytics` takes `?brand=<slug>` and `?car=<id>`. Cars are ranked by use, with opens second; the Overview starts with Used.
  - **Can't be split:** page speed, one car's days, and on the second tab all but the lists of pages. Each says so beside itself.
  - **Next:** finance can't read which market a car is in, and days are kept by brand: a small database PR gives both.
- 2026-12-29: A17 and A19, their first parts: Where it's shown and Protection, view only (G-ui + `security-review`), branch `feat/admin-where-and-protection`, one PR into `main`. UI only: no migration, no function. Behind two new flags, `admin_distribution` and `admin_protection` (default off; off, each is the shell with its one line and nothing is read).
  - **Built:** the websites showing each car, by website or by car, with 30 days of opens; the allowed and blocked lists and the stopped tries; each car's pictures in each market, protected or not and why, with its key's version and dates. The Catalogue's "Go to" leads to both.
  - **Decided:** the lists and the protection are read live from the current configurator server's one read-only address (`apps/admin/lib/live/read.ts`), so no copy can go stale and no read of `ops.frame_keys` is needed. With a market chosen, what is kept for every brand together isn't shown.
  - **Left out:** allowing, blocking and protecting, which open the current admin; the last day a website was seen, which needs a database read.
  - **Next:** the current server's PR is deployed and the secret set on both sides (`docs/runbooks/admin-where-and-protection.md`); then the two flags.
- 2026-12-29: A12, the real catalogue (G-ui), branch `feat/catalogue-real`, one PR into `main`. UI only: no migration, no function. Behind `admin_cars`.
  - **Built:** the cars by brand (cards or table, search, sort, "What still needs work"), the brands, one brand, one car with its Setup and Interactions, and the links to hand out. The top bar's market filters all of it. Use, health and clients come from the existing reads, only for a role that may call them. Shared: `DisclosureCard`, `CopyButton`, a neutral car in `CarImageFrame`, a touch size of `SegmentedToggle`, `DenseTable` inside a section.
  - **Left out:** what the showroom's display data says (option prices, coming soon, Enhanced link, fuel).
  - **Next:** one PR for the database (brochure, showroom, protection, the second market's settings, where a price comes from), waiting for the owner; then a PR that shows them.
- 2026-12-29: A11/A12: the configurator's links for each market, and the planner that made the copy (G-ui), branch `feat/configurator-links`, one PR into `main`. No migration, no function, no flag.
  - **Owner's decision:** no import button. Today's cars were copied in once with the reviewed plan, so the job, the page and their flag are not built. The database's stored check and approval stay, unused.
  - **Built:** "Open the configurator" comes from `admin_catalogue_links`, one link for each market; a price that is missing reads "No price yet". The planner joins a brand the configurator holds twice (`partOf`), leaves out prices the configurator hides and prices of 0, and no longer connects to a database.
  - **Next:** trims the two sources name differently need the owner's match before their prices can come in.
- 2026-12-29: A11, the one-button import, part 1: the database (G-db + `security-review`), branch `feat/catalogue-import-runs`, one PR into `main`, database and types only; **merging applies it to the live project**, so it waits for the owner's yes. It imports nothing by itself.
  - **Built** (migration `20261231110000_catalogue_import.sql`, test 0050): an owner asks for a check, the job worker stores a plan and its report, the owner approves that plan by name and the database writes it: drafts only, never a delete, all or nothing, and not if a car changed since. `configurator_cars` keeps each of today's cars as it is, so one car sold in two markets loses neither side; `admin_catalogue_links` gives each side's own names, which its live address is made from.
  - **Changed from the plan:** the approval writes the stored plan itself, so there is no second job kind.
  - **Proof:** local Postgres 17 stand-in, both default-privilege modes: 0050 passes and catches eleven planted faults; a plan of today's size is written in 0.2 s, four times that in 0.5 s.
  - **Next:** the owner runs `docs/runbooks/a11-catalogue-import-precheck.sql`; then the planner (one brand in several markets) and the job; then the page.
- 2026-12-29: A12, the first part: the Cars pages, view only (G-ui), branch `feat/admin-cars-view`, one PR into `main`. UI only. Behind the new flag `admin_cars` (default off; off, `/catalogue` is the shell with its one line and no car is read).
  - **Built** (`apps/admin/app/catalogue/`): the list (brand, order, state, lowest price in the chosen market, open the configurator) and one car: identity, card stats, trims with prices per market, options with swatches and trims, specs, media, configurator settings. Nothing on it changes a car, and it says where cars are changed. Before the import: "Today's cars haven't been brought in yet."
  - **Left out:** `docs/runbooks/admin-catalogue.md` has the list and the reasons.
  - **Next:** the owner sets `ADMIN_CONFIGURATOR_URL`, then switches `admin_cars` on.
- 2026-12-29: A12's reads (G-db), branch `feat/catalogue-reads`, one PR into `main`, database and types only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261231100000_catalogue_reads.sql`, test 0049): `public.admin_catalogue_cars` (every car, drafts included, with its lowest price in each market) and `public.admin_catalogue_car` (one car whole), for staff who read the catalogue area at aal2, and one helper nobody can call. Nothing existing is changed and nothing writes.
  - **Decided (owner, 2026-12-29):** a car's retail price is public, so everyone who can open the catalogue sees it (D7 rule 1, `docs/merge-map/decisions.md`).
  - **Next:** the owner runs `docs/runbooks/a12-catalogue-reads-precheck.sql`, then merges; then the Cars pages (`feat/admin-cars-view`).
- 2026-12-29: official names, test-drive requests and page speed on `/analytics` (A19b, G-ui), branch `feat/analytics-names-leads-speed`, one PR into `main`. UI only, behind `admin_analytics` as before.
  - **Built:** the cars' official names (the id's own words for a car without one), a "Test-drive requests" figure against the period before, and a "Page speed" card for the system area. A database without the three functions of `20261230120000_analytics_gaps.sql` gives the page exactly as it was: 12 screenshots, none different.
  - **To know:** the grants check fails until that migration is on `main`, so it merges first.
  - **Next:** the owner merges the database PR, then this one.
- 2026-12-29: the Analytics page's three missing reads (A19b, G-db), branch `feat/analytics-gaps`, one PR into `main`, database and types only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261230120000_analytics_gaps.sql`, test 0048): `admin_analytics_car_names` (brand and model names by id) and `admin_analytics_lead_counts` (test-drive and price requests per car, counts only) for the analytics area; `admin_ops_traffic` (requests, problems and speed, by hour up to two days, else by day) for the system area. UTC days, as the current admin counts them. Three functions only: nothing existing changes.
  - **Proof:** local Postgres 17 stand-in, both default-privilege modes: 0048 passes and catches eight planted faults; the current admin's own code gives the same figures on made-up data (960 compared).
  - **To know:** the current admin says 0 for a traffic figure that wasn't recorded; this says null.
  - **Next:** the owner runs `docs/runbooks/a19b-analytics-gaps-precheck.sql` and says yes; then a UI PR shows the three on `/analytics`.
- 2026-12-29: A20, the Plans page and the price book, view only (G-ui + `security-review`), branch `feat/admin-plans-view`, one PR into `main`. UI only: no migration, no write. Behind one flag, `admin_plans`.
  - **Built** from the system's own pieces (no approved design, D10), on A15's reads: `/plans` (price, contracts on it, what each includes) and `/prices` (the price book in groups). Prices and bank details are withheld by the database. `docs/runbooks/admin-plans.md`.
  - **Left out:** every edit and "copy a plan", until A15 part 2.
- 2026-12-29: a trial with no end date gets its tokens once (owner's decision; G-db), branch `fix/open-trial-tokens-once`, one PR into `main`, database only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261230110000_open_trial_tokens_once.sql`, test 0046): `accounts.credits_balance` keeps one period for such a trial, from its first day, on monthly and yearly billing; `period_to` is null. Every other contract answers as before. 0045's one line about that trial's `period_to` follows.
  - **Next:** the owner runs `docs/runbooks/open-trial-tokens-once-precheck.sql`, and `open-trial-tokens-once-compare.sql` before and after. Then A15 part 2, the writes.
- 2026-12-29: A11, the first part: the import of today's cars (G-db), branch `feat/catalogue-backfill`, one PR into `main`. **No migration, no function, no timer; merging changes nothing hosted.** The owner runs it.
  - **Built** (`packages/catalogue-import`): reads the configurator's data files and `catalog.*`, prints a diff report, and writes only with `--apply <plan name>`: one transaction, never a delete, everything a draft, no market live. A second run is empty; a changed file or database stops it. Test 0047 runs its output with every migration. Runbook, with the plan for the data repository, the re-read, the minute sync and `publish-config`: `docs/runbooks/catalogue-import.md`.
  - **Left out:** the three nullable `brand_uuid` columns (they are on live tables), the frame manifests, the websites lists, packages.
  - **Next:** the owner does the dry run and answers its questions (markets, Arabic names, trims); then H5.
- 2026-12-29: brochure and showroom visits, the Analytics page's second tab (G-ui), branch `feat/analytics-web-visits`, one PR into `main`. UI only: no migration, no function, no timer. Behind the new flag `admin_page_visits` (default off; off, no tabs and PostHog isn't asked).
  - **Built** (`apps/admin/app/analytics/web/`): visits and visitors for each page type and page against the period before, sections reached, configurator opened, gallery used, buttons and where they lead, devices and countries. Four fixed queries to PostHog from the server, kept ten minutes, with a key limited to query read. No key: the tab says it isn't connected. Runbook: `docs/runbooks/admin-analytics.md`.
  - **To know:** the queries have been checked against PostHog's documentation and a stand-in, not a real project. Nmesis's own visits are counted, and the page says so.
  - **Next:** the owner merges, makes the key, adds the two settings, then switches the flag on and compares one period with PostHog.
- 2026-12-29: A16, the Clients page, view only (G-ui + `security-review`), branch `feat/admin-clients-view`, one PR into `main`. UI only: no migration, no write. Behind its own flag, `admin_clients`.
  - **Built:** the list (one row per organisation with its brands, plan, contract and monthly value, with a search) and one client in three tabs: Profile & Markets, Plan & Billing, AI Studio. On A15's reads; amounts are withheld by the database. `docs/runbooks/admin-clients.md`.
  - **Proof:** the current admin's own code beside this page's words on 128 made-up clients: 2,292 figures compared, none different.
  - **Left out:** what has no per-client read (markets, surfaces, leads in the list), and every edit, until A15 part 2.
- 2026-12-29: A19b, the Analytics page (G-ui), branch `feat/admin-analytics`, one PR into `main`. UI only: no migration, no function, no timer. Behind the new flag `admin_analytics` (default off; off, `/analytics` is the shell with its one line and no figure is read).
  - **Built** (`apps/admin/app/analytics/`), on A5's wrappers: sessions, opened, seen, used and time spent against the period before; day by day; opened, seen, used; most used models; brands, each opening its own view; countries and cities; devices; when they come; pictures reachable (system area only). The period and the brand are in the address. The sums are the current admin's: its own `foldCars` and period code gave the same answers on 500 random data sets. Runbook: `docs/runbooks/admin-analytics.md`.
  - **Left out, no function:** test-drive requests, page speed, and the brands' and models' own names (shown from their ids). **Left out on purpose:** running costs; campaigns, compare sessions, the Arabic share and cost per lead (D11); the Web analytics tab, which has no approved design.
  - **To know:** the shell has no period picker, so the page has its own. The hours stop at 93 days (A5's cap). Pictures reachable counts 30 Cairo days, the current admin the last 720 hours.
  - **Next:** the owner reviews and merges, compares a period with the current admin, then switches `admin_analytics` on; then a small database PR for the missing reads.
- 2026-12-29: A15, DB-6 Commercial link, part 1: the reads (G-db), branch `feat/commercial-link`, one PR into `main`, database and types only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261230100000_commercial_reads.sql`, test 0045): twelve staff reads over `accounts` (the three finance functions as they are, revenue by product, costs, rates, invoices, one invoice, clients, one client, plans, price book) and three helpers. Amounts only for owner, finance and advisor; bank and tax details only for owner and finance. Types in `packages/engine-core/src/database.commercial-reads.types.ts`. Nothing existing is changed and nothing writes.
  - **Proof:** local Postgres 17 stand-in, both default-privilege modes: 0045 passes and catches six canaries; the current admin's own code, run read-only on the same made-up data, gives the same figures (3,002 compared).
  - **Next:** the owner runs `docs/runbooks/a15-commercial-reads-precheck.sql` and says yes; then part 2, the writes that can't create an invoice, a charge or a number. The rest of the writes wait for A21 (the list is in the PR).
- 2026-12-29: sign-in and other forms used before their script has loaded (security fix), branch `fix/forms-before-script`, one PR into `main`. Admin UI only. **The fault, reproduced:** pressed early or with scripts off, the browser sent the form itself and put the email and password (or the six-digit code) in the address. **The fix:** every `<form>` is `method="post"`, and one its script sends keeps its button off until the script runs (`components/use-page-ready.ts`); set password no longer ends on a bare error page, and a note typed early is kept. `components/forms.test.ts` holds new forms to it; `e2e/before-script.spec.ts` tries each form with its script held back, refused and off.
- 2026-12-28: A9, the Leads page, second part (G-ui + `security-review`), branch `feat/leads-inbox`, one PR into `main`. UI only. Behind the same flag, `admin_leads`.
  - **Built:** the inbox (figures, filters, dates, server paging, the top bar's market, export with the number of people first) and one lead (reveal, timeline, note, status), on the functions of `20261229100000_leads_inbox.sql`; changes go through `admin-mutate` with the person's own token (`apps/admin/lib/admin-mutate.ts`, for later pages too). `/leads` opens on the Inbox tab. Without the functions the tab says new leads aren't shown yet; without `admin-mutate` it reads, and a change says it wasn't saved.
  - **Left out, no data (D11):** as in the first part.
  - **Next:** the owner deploys `admin-mutate`, reviews and merges, then switches `admin_leads` on.
- 2026-12-29: the staff invite's landing page, a fix before `staff-admin` is deployed (G-ui + `security-review`), branch `fix/staff-invite-landing`, one PR into `main`. No database change.
  - **Why:** Auth has no PKCE for invites. It put the session after the # of `/set-password`, which nothing reads (on purpose), so a new person ended on `/sign-in` with no password.
  - **Built:** the public page `/welcome`: drops everything after the path unread, and leads to "Email me a sign-in link", two-step set-up, then a password. `STAFF_INVITE_REDIRECT` is that page. The redirect list needs `/auth/callback**`, not the exact address. `docs/runbooks/admin-sign-in.md`, "New staff".
- 2026-12-28: `brochures.published`, the published brochure page (G-db), branch `feat/brochures-published`, one PR into `main`, database only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261229120000_brochures_published.sql`, test 0044, `later-objects.json`): one row per brand, market and brochure, holding the page as it was when somebody pressed Publish, with the design, when, by whom, and `taken_down_at`. Written by the brochure admin's server and read by the showcase's, both as the service role: select, insert and update, no delete. RLS on, no policy, nothing for anon or authenticated. Four checks (ids, the payload's design, 2 MB, taken down after published), one index, the existing `ops.set_updated_at()`. Additive; it adds no row, so nothing is published by applying it.
  - **Proof:** local Postgres 17 stand-in, fresh database, all migrations, both default-privilege modes: 0044 passes (a second apply changes nothing; anon and five signed-in personas refused at the schema, the grant and the RLS layer; publish, take down and publish again on one row; the service role cannot delete or truncate; seven malformed rows refused); 0027, 0030 and 0033 pass as before.
  - **Next:** the owner runs the PR's read-only pre-check, then merges; then the admin's Publish step and the showcase use it with no further change here.
- 2026-12-28: A9's six functions on the new leads (G-db + `security-review`), branch `feat/leads-reads`, one PR into `main`, database, types and `admin-mutate` entries; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261229100000_leads_inbox.sql`, test 0042): `public.admin_leads` (masked page, filters, market, counts, figures), `admin_lead` (masked, with its timeline), `admin_reveal_lead_contact`, `admin_export_leads`, `admin_set_lead_status`, `admin_add_lead_note`. Reads: owner, ops, sales, marketing; the rest: owner and ops. A reveal and an export each write one `ops.audit_log` row (the act, never the data); a status change and a note are rows of `lead_activities`. Caps for each person: 30 reveals an hour and 100 in 24 hours; 5 exports in 24 hours, 500 leads each. A note's words go only to those who may change leads. Functions only: no table, policy or trigger changes, and `capture_lead` is untouched.
  - **Proof:** local Postgres 17 stand-in, all migrations, both default-privilege modes: 0042 passes and catches four canaries; 45 reveals at once gave 30 values and 30 audit rows; every other test as before (0015 needs the real pg_net).
  - **To know:** the brand-read policy on `lead_activities` would show staff notes to a brand's own user once a migration grants that read (none does today). Notes carry `visibility = staff`; the brand dashboard's PR must filter on it.
  - **Next:** the owner runs `docs/runbooks/a9-leads-precheck.sql`, then merges; deploys `admin-mutate`; then the PR that connects the inbox (branch `feat/leads-inbox`).
- 2026-12-29: A7b's audit trail (G-ui), branch `feat/admin-changes`, one PR into `main`. UI only: no migration, no function. Behind the new flag `admin_changes` (default off; off, `/changes` is the shell with its one line and the log isn't read).
  - **Built:** the System design's "Audit trail" as a page, through `public.admin_audit_log` as the signed-in person: a period (Cairo days, at most 400), an area, fifty a page, each value before and after in words. `staff-admin`'s rows now have words on the Overview too. `docs/runbooks/admin-changes.md`.
  - **Left out:** "Export log" (an export has to be recorded, so it needs a database function) and a filter by person.
  - **Next:** the owner merges, then switches `admin_changes` on; then the registries at `/system`.
- 2026-12-29: A7b's Staff page on the database's three functions (G-ui + `security-review`), branch `feat/staff-page-reads`, one PR into `main` once the database PR (#125) is merged. UI only, behind `admin_users`.
  - **Built:** change a role; email, last active and invite pending (owner and HR); the role table from `admin_role_matrix`. A database without the functions keeps the page as it was. `docs/runbooks/admin-users.md`.
  - **Next:** the owner deploys `staff-admin`, then switches `admin_users` on; then the registries at `/system`.
- 2026-12-28: A6's last two sections (G-ui), branch `feat/admin-overview-sections`: Recent activity and Alerts on the Overview, behind `admin_overview`, reading `admin_audit_log` and `admin_ops_alerts`. On a database without the functions neither section appears. The change-log link goes to Changes, whose page is A7b's; the design's "All" alerts link waits for a page to open (A19).
- 2026-12-29: A7b's database part (G-db + G-fn + `security-review`), branch `feat/staff-reads`, one PR into `main`. **Merging applies the migration to the live project**, so it waits for the owner's yes; the owner deploys `staff-admin`.
  - **Built** (migration `20261229110000_staff_accounts.sql`, test 0043; three functions, nothing else): `public.staff_admin_change_role` (owner at aal2; never yourself, never the last active owner; profile and `accounts.staff`; one `staff_admin.change_role` entry with the old and new role) and `staff-admin`'s `change_role` action; `public.admin_staff_accounts` (email, last active, invite status; area staff: owner and HR); `public.admin_role_matrix`.
  - **Proof:** Postgres 17 stand-in, both default-privilege modes: 0043 passes. Two owners demoting or switching off each other at once, 60 rounds on two connections: one owner always left; with the locks removed, 12 rounds end with none.
  - **Next:** the owner runs the PR's read-only pre-check and merges; then the Staff page uses the three (a UI PR, behind `admin_users`).
- 2026-12-28: A6's two reads (G-db), branch `feat/admin-overview-reads`, one PR into `main`, database and types only; **merging applies it to the live project**, so it waits for the owner's yes.
  - **Built** (migration `20261228180000_overview_reads.sql`, test 0041): `public.admin_ops_alerts` (area system: owner, ops, tech; client alerts need clients too, invoice alerts finance, unknown kinds the owner; amounts, people, client ids and the raw `detail` withheld) and `public.admin_audit_log` (area changes; over `app_auth.read_audit_log()`, unchanged, plus a period, an actor, a kind, paging, and names looked up under `profiles_self_read`'s rule; ready for A7b's Audit trail). Two helpers in `app_auth`, for nobody. Additive only.
  - **Proof:** local Postgres 17 stand-in, all migrations, both default-privilege modes: 0041 passes and catches eight canaries; every other test as before (0015 needs the real pg_net); a year's 100,000 rows filter in about 0.2 s.
  - **Next:** the owner runs the PR's read-only pre-check, then merges; then the Overview's Alerts and Recent activity (branch `feat/admin-overview-sections`).
- 2026-12-28: A9, the Leads page, first part (G-ui + `security-review`), branch `feat/admin-leads`, one PR into `main`. UI only: no migration, no function, no timer. Behind the new flag `admin_leads` (default off; off, `/leads` is the shell with its one line and no lead is read).
  - **Live once the flag is on:** the older leads (D22 = B) in their own tab, through A8's `admin_legacy_leads` as the signed-in person: dates, one brand, server paging, phone and email masked by the database (a row that isn't masked is refused, not shown), no reveal, no export, no change. Owner, operations, sales and marketing. Runbook: `docs/runbooks/admin-leads.md`.
  - **Built and tested with made-up people, not connected:** the inbox (figures, filters, export with the number of people first) and one lead (reveal, timeline, note, status), in `apps/admin/app/leads/inbox/`. The Inbox tab says new leads aren't shown yet.
  - **Blocked on a database PR (A9-db):** `main` has no staff read of `public.leads` and no lead write. Needed, each checking the leads area itself: a masked list with its counts, one masked lead with its timeline, a reveal and an export (write access; one audit entry each), a status change and a note (both in `lead_activities`), then their entries in `admin-mutate`.
  - **Left out, no data (D11):** assignment, response-time targets, dealer routing; also the lead-to-showroom rate, sources, prior leads, campaign, language and preferred showroom.
  - **Open for the owner:** A8's masking format (`+*******01`, `f***@***.com`), and whether sales and marketing should see older leads' full names, as they do now.
  - **Next:** the owner reviews and merges; then A9-db; then a short PR that connects the inbox.
- 2026-12-28: A6, the Overview's Summary (G-ui), branch `feat/admin-overview`, one PR into `main`. UI only: no migration, no function, no timer. Behind the new flag `admin_overview` (default off; off, the home is the shell with its one line).
  - **Built:** the design's four KPI cards with Nmesis's figures, through existing role-checked reads only: Opened today (brands, 7-day average), Used today (models, seen), Leads today (7-day average), Sessions today (average time, share on phones). A manual Refresh; loading, empty, failed and no-figures-for-your-role states. The area check comes first, so an area the person can't read is never requested. Runbook: `docs/runbooks/admin-overview.md`.
  - **Not built, waiting for a database PR:** Alerts (`ops.alerts` has no read function) and Recent activity (`app_auth.read_audit_log` isn't exposed; ADR 0032 leaves its public wrapper to A7b). Both sections are hidden, as are Pipeline and Approvals (D11).
  - **To know:** Live brands and Models published have no read either, so Opened and Used stand in. Leads counts the configurators' own form (`ops.leads`, Cairo days), not `public.leads`. The rollup's days are UTC. No figure can be split by market: with a market chosen, the page says so.
  - **Next:** the owner reviews and merges, then switches `admin_overview` on; then the two reads, and their sections.
- 2026-12-28: A7b first PR, the admin's Users page (G-ui + `security-review`), branch `feat/admin-system`, one PR into `main`. No migration, no function change.
  - **Built:** `/staff` behind the new flag `admin_users` (default off; off, the old "arrives in" line): the staff list (name, role, on or off), and for an owner invite, resend, reset two-step sign-in, switch off and on, each asked first and run by A7a's `staff-admin` with the person's own token. "What each role can see" on `/staff` and `/access`. HR reads only. `docs/runbooks/admin-users.md`.
  - **The fake stack** now runs `staff-admin`'s own handler, behind a fake of its RPCs and Auth's admin calls.
  - **Left out, nothing on `main` provides them:** changing a role (no RPC and no `staff-admin` action), last active, invite status and email (no read function), the live `role_matrix()` (no public wrapper: a copy pinned to the migration by a test stands in), scope and sign-offs (D7).
  - **Next:** the owner reviews and merges, deploys `staff-admin`, then flips `admin_users`; a G-db + G-fn PR for the gaps above; then A7b's second PR (audit trail at `/changes`, registries at `/system`).
- 2026-12-17: top-ups only with an active contract, kept 6 months (owner's decision of 2026-12-17), branch `claude/loving-wright-vxiowg`, one PR into `main` (database only; merging applies it to the live project). The Studio half (its migration 0021) and the admin half (the pack form) are separate PRs in their repos.
  - **Built** (migration `20261217180000_topups.sql`, test 0040):
    - `accounts.credits_balance(org)`: unexpired packs (`expires_on >= today`, Africa/Cairo) count only while the live subscription is `active` or `past_due`; on trial (live or ended), paused, ended, cancelled or with no subscription `packs` is 0 and `total` is the allowance alone. Pack rows are never changed. Same signature, result, STABLE, SECURITY DEFINER, `search_path ''`, owner and grants (checked before and after). The allowance, period, overrides and trial rules are trial_end's, unchanged.
    - Price book, `on conflict do nothing`: `topup_validity_months` = 6, `topup_packs` = 10,000 for 300, 50,000 for 1,350, 100,000 for 2,500 (USD).
    - Test 0039 now expects an ended trial's pack to be frozen (0), as an ended subscription's is.
    - Untouched: `accounts.entitlements`, the alert kinds, tables, policies, `accounts.record_usage` (it still draws on any unexpired pack; callers reserve against the balance first, so a frozen pack is never reserved).
  - **Proof:** local Postgres 16 stand-in, fresh database, all 40 migrations: 0040's 15 checks pass (active, past_due, trial, paused, ended, cancelled, no plan, expired yesterday vs today, paused -> active and ended -> new contract within 6 months, past expiry, rows unchanged, grants, anon, studio_app, the owner's price-book values kept, another apply changes nothing); 0039 passes. Canaries: without the migration 0040 fails (price book), and with only the price-book rows it fails on a trial's pack. Every other test gives the same result with and without it (0015, 0030, 0032 fail on the stand-in either way: pg_net, PG17, run directory). Repo gate green.
  - **Next:** the owner reviews and merges (the migration applies on merge); then the Studio and admin PRs.
- 2026-12-17: trials that end on their own (owner's decision of 2026-12-17: a Studio trial is 1 week and 1,000 tokens), branch `claude/eloquent-maxwell-2y4u5r`, one PR into `main` (database only; merging applies it to the live project). The admin half is a separate PR in the admin repo.
  - **Built** (migration `20261217120000_trial_end.sql`, test 0039):
    - `accounts.entitlements(org)`: a live subscription with status `trial` whose `trial_ends_on` is before today (Africa/Cairo) answers exactly as the same subscription marked `ended` (every feature off, overrides ignored; no plan: the legacy document), plus `"trial_ended": true`. The end date itself still works. A trial that hasn't ended (or has no `trial_ends_on`) gets `studio.credits_monthly` = the price book's `trial_tokens` (1000 if missing or not a number); an unexpired override still wins. Every other status answers as before.
    - `accounts.credits_balance(org)`: the same rule, so the balance the Studio spends from agrees: a live trial's monthly allowance is `trial_tokens` (or the override); an ended trial's balance is an ended subscription's (packs still count).
    - Both replaced with the same signature, result, STABLE, SECURITY DEFINER, `search_path ''`, owner and grants (checked before and after in the migration).
    - Price book: `trial_tokens = 1000` inserted only if missing; `trial_days_default` set to 7 only if missing or still 14. `ops.alerts.alerts_kind_check` gains `trial_soon` and `trial_ended` (the admin's two new alerts), only if missing.
  - **Proof:** local Postgres 16 stand-in (Supabase-like roles and `auth`; PG17's `MAINTAIN` removed from a scratch copy only), fresh database, all 39 migrations: test 0039's 17 checks pass (live trial, end date, ended, overrides, no end date, no plan, fallbacks, active and ended unchanged, balance, grants, anon refused, studio_app, alert kinds, the owner's values kept, 14 → 7, another apply changes nothing); canary: without the migration 0039 fails. Every other test gives the same result with and without it (0015, 0029, 0030, 0032 fail on the stand-in either way: pg_net, PG17, run directory). Repo gate green.
  - **Drift check:** `accounts.entitlements`, `accounts.credits_balance` and `ops.alerts` (its check) will show as "definition differs" once applied, as any change to a baseline object does.
  - **Next:** the owner reviews and merges (the migration applies on merge); then the admin PR.
- 2026-12-16: A7a, the `staff-admin` function (G-fn + `security-review`), branch `feat/a7a-staff-admin`, one PR into `main`, with one additive migration that **applies to the live database on merge**. The function is **built, not deployed**: the owner deploys it.
  - **Built:** migration `20261217090000_staff_admin.sql` (functions only, no table or policy change): `app_auth.require_superadmin()` (A4a's `require_staff('access', 'w')` plus the role `superadmin` itself); `public.staff_admin_caller()` (the gate: the caller's id, or 42501); `public.staff_admin_invite(user_id, role, display_name, trace_id)` (the invited user's profile gets the role, active; only for someone never signed in and not a brand user); `public.staff_admin_apply(action, user_id, trace_id)` for `resend`, `switch_off` (profile and `accounts.staff` off, sessions and refresh tokens deleted), `switch_on`, `reset_totp`, `sign_out`, refusing yourself and the last active superadmin; `app_auth.revoke_sessions` (Auth's admin API can't sign a user out by id); `app_auth.staff_admin_audit` (one `ops.audit_log` row per call, actor from `auth.uid()`, area `access`, ids, roles and counts only). EXECUTE on the three public functions to `authenticated` by name; helpers to nobody. `services/staff-admin`: POST, exact-origin CORS (`shared/admin-cors.ts`), the gate RPC under the caller's JWT before anything else, then Zod per action, then the RPCs under the caller's JWT and, only for invite/resend and the TOTP factors, Auth's admin API with `SUPABASE_SERVICE_ROLE_KEY` (built only after the gate). 10 s timeouts, no retries, Auth's text never echoed, logs `staff_admin_request` and `staff_admin_step` without tokens, key, emails or names. `STAFF_INVITE_REDIRECT` must be on an `ADMIN_ORIGINS` origin. The RPC error mapping and the unverified-claims reader moved from `admin-mutate` to `services/shared/` (re-exported there, unchanged). `StaffAdminFunctions` in `database.types.ts`, apart from admin-mutate's registry. `config.toml`: `[functions.staff-admin]`, `verify_jwt = false`.
  - **Proof:** SQL test 0038 (the gate and both writers refuse aal1, no aal, non-user roles, a switched-off superadmin, no profile, a brand user, ops, HR, empty claims and anon, and write nothing; invite, switch off/on, sign-out, reset and resend with their audit rows and refusals; grants; another apply changes nothing), run locally against both default-privilege setups on a Supabase-like Postgres, with a canary; 48 vitest tests (zero service-role calls when the gate refuses, validation per action, yourself and the last superadmin, switch_off's single RPC, reset_totp's order and key use, invite/resend, CORS, no secret in logs, the contract with the migration); `deno check` and `deno bundle` of every function; the repo gate.
  - **Owner deploy:** add `STAFF_INVITE_REDIRECT` to Auth's allowed redirect URLs; `supabase secrets set ADMIN_ORIGINS=... STAFF_INVITE_REDIRECT=...`; `supabase functions deploy staff-admin`. Nothing calls it until A7b.
  - **Open:** invite writes `profiles` only, not `accounts.staff`, so an Engine-invited person doesn't show in the old admin until A7b flips the direction; the sign-out deletes `auth.sessions` rows, so `postgres` must hold DELETE there on the live project (a read-only pre-check is in the PR).
  - **Next:** the owner reviews (with `security-review`) and merges; then A7b (System: Users).
- 2026-12-16: A10 (DB-5), the crosswalk and the catalogue expand (G-db), branch `feat/a10-catalogue-expand` into `main`. Database and types only; nothing applies until the owner merges, and merging applies it to the live project.
  - **Built** (migration `20261216220000_catalogue_expand.sql`, test 0037):
    - D26 on Engine tables: `option_kind` + `package` (and `option_assignments_kind_is_option` widened, compared as text); `models.sale_status` (on_sale / coming_soon, not null, constant default on_sale), `models.enhanced_url` (https only), `models.asset_base_path` (relative path or https URL, no `..`); `trims.fuel` (+ `fuel_kind`, FK to the fuel vocabulary, a trigger that marks a used key); `option_assignments.selectable` (not null, default true), `unavailable_reason_en/_ar` (only when not selectable), `swatch_hex_2` (needs `swatch_hex`), and unique `(id, brand_id)`.
    - New tables, RLS on, no policy, no privilege for anon, authenticated or the service role: `legacy_ids` (D25; one shape per kind; keys unique as the legacy system keeps them), `configurator_configs` (versioned, JSON object up to 1 MB), `embed_hosts` (host[:port], allowed / blocked), `option_prices` (as `trim_prices`), `price_history` (trigger-fed from `trim_prices` and `option_prices`, append-only), `stock` (empty).
    - Adopted tables: nullable `brand_uuid` on `accounts.organisation_brands`, `ops.shared_configs`, `analytics.daily_model_stats` (+ `model_uuid`), no default, FKs `NOT VALID` with `on delete restrict` (and a `NOT VALID` check that a `model_uuid` needs its `brand_uuid`); listed in `packages/db-baseline/later-objects.json`.
    - RPCs (area catalogue; EXECUTE to authenticated only): writes `admin_set_model_sale_status`, `admin_set_option_selectable`, `admin_save_configurator_config` (A4a pattern; audit trigger and allow-lists on `option_assignments` and `configurator_configs`, `sale_status` added to models' allow-list); reads `admin_catalogue_crosswalk`, `admin_configurator_config_versions`, `admin_configurator_config`.
    - Types: `SaleStatus`, `package`, new `ModelRow`/`TrimRow` fields, the three writes in `DatabaseFunctions` (not registered in admin-mutate), the three reads in `database.read-rpcs.types.ts`; contract tests. Test 0032 now lists `brand_uuid` and drops it before re-applying its migration.
  - **Left out (decisions or later PRs):** price writes and reads (which area sets a car's price; whether a retail price is an amount under the money rule); `enhanced_url` and `asset_base_path` writes (host allow-lists undecided); `embed_hosts` reads and writes (A17, C2; whether blocked sites are per brand or global); stock writes (D26: confirm a real feed; status values); the rest of the catalogue editor's writes (A12, A13); `brand_uuid` on other adopted tables (data.md names only these three); indexes on the new adopted columns (after A11, concurrently); selectable per trim (data.md puts it per assignment); publishing and approving a configurator version (A11 publish-config).
  - **Proof:** local Postgres 17 stand-in, fresh database, all 36 migrations, both modes: local defaults (every test passes but 0015, the pg_net stand-in gap) and live defaults (`check-live-default-privileges` passes; 0032 and 0037 pass; failures exactly the known-gaps list plus 0015).
  - **Next:** the owner reviews and merges; then A11 (backfill, publish-config) fills the crosswalk and `brand_uuid`, and A12/A13 register these RPCs in admin-mutate with their pages.
- 2026-12-16: A8 (DB-4 Leads), D12's lead model and the staff-only legacy read (G-db), branch `feat/a8-leads-db` into `main`. Database and types only; nothing applies until the owner merges, and merging applies it to the live project.
  - **Built** (migration `20261216180000_leads_expand.sql`, test 0035):
    - D12 enum values: `lead_type` + `reserve`, `interest`; `lead_status` + `scheduled` (after `contacted`), `closed`. `add value if not exists`.
    - D12 columns on `public.leads`: `email`, `reference`, `configuration` (jsonb object, vocabulary ids only, at most 16 KB), `source`. Nullable, no default (no rewrite; existing rows read null), each with a CHECK that only a non-null value can fail, added only when missing. The preferred date stays in `preferred_time`.
    - `public.admin_legacy_leads(p_from, p_to, p_brand, p_limit, p_offset)` (D22 = B): `require_staff('leads', 'r')` first (owner, ops, sales, marketing), then dates (400 days, Cairo local days), brand (1 to 200 characters, not checked against the catalogue: legacy brands may be gone), limit 1 to 200 (default 50), offset 0 to 10000. Rows of `ops.leads`, newest first, `total_count`, each labelled `source = 'legacy-configurator'` and `consent_recorded = false`, with D12's `type` (build_price → quote) and `status` (booked → scheduled) beside the stored ones. Phone and email masked for every role (`+*******01`, `f***@***.com`; `app_auth.mask_phone`, `app_auth.mask_email`, owner only); notes not returned, only `has_notes`. SECURITY DEFINER, STABLE, owner postgres, `search_path ''`, EXECUTE to authenticated only, by name.
    - Types: `LeadType`, `LeadStatus` and `LeadRow` in engine-core; `LegacyLeadRow` and `admin_legacy_leads` in `database.read-rpcs.types.ts` (contract test reads both migrations); BACKLOG #17: `@autoverse/types` exports `LEAD_TYPES` and a `LeadType` from it, with a test that the migrations, engine-core and the shared list agree.
  - **Live safety:** additive only; no row inserted, changed, moved or deleted; `ops.leads` only read. The configurator server's `ops.leads` inserts and `capture_lead` work as before (test 0035 section 6). The capture-lead edge function still accepts only the four old types, so the new values reach `public.leads` only through C4a.
  - **Left out:** `catalog.bookings` in the legacy read: no migration defines or adopts the `catalog` schema, so its columns aren't in the repo and neither the local stack nor CI has the table. It joins the read as `legacy-booking` in the PR that adopts it, once the owner supplies its definition. Also left out (not decided or not A8's): the audited reveal and export (A9), any unique rule on `reference`, an allowed list for `source`, retention (D22: none until legal answers).
  - **Proof:** local Postgres 17 stand-in, fresh database, all 35 migrations, in both modes: local defaults (every test passes but 0015, which needs the real pg_net) and live defaults (`check-live-default-privileges` passes; 0035 passes; the failures are exactly the known-gaps list plus that 0015 stand-in gap). The test applies the migration a second time and compares functions, grants, enum values, columns, constraints and every row of both lead tables.
  - **Next:** the owner reviews and merges; then A9 (Leads page: inbox, masked detail, audited reveal and export, the legacy tab through this read) and C4a (capture-lead fills the new columns and types).
- 2026-12-16: A5 (DB-3), role-checked read wrappers over the analytics and ops RPCs (G-db), branch `feat/a5-read-wrappers` into `main`. Database and types only; nothing applies until the owner merges.
  - **Built** (migration `20261216120000_staff_read_wrappers.sql`, test 0034): six `public` wrappers, SECURITY DEFINER, STABLE, owner postgres, `search_path ''`, EXECUTE to authenticated only (revoked from PUBLIC, anon, service_role by name). Each calls `app_auth.require_staff(area, 'r')` first, then checks its arguments (22023), then returns the wrapped function's rows unchanged (optionally one brand's):
    - analytics area (owner, ops, sales, finance, tech, advisor, marketing, viewer): `admin_analytics_brand_daily` and `admin_analytics_period_totals` (dates, at most 400 days), `admin_analytics_hourly_opens` and `admin_analytics_weekday_hour_opens` (raw events, at most 93 days; the heat map also takes a model);
    - system area (owner, ops, tech): `admin_ops_uptime` (at most 120 days), `admin_ops_failing_streaks` (min_fails 1 to 100).
    - dates required, finite, between 2000-01-01 and 2100-12-31, from <= to; brand must be in `accounts.cars`, model must be that brand's. Two checks in `app_auth` (`check_read_range`, `check_car_filter`), owner only. No amounts in any output, so no `can_see_money()`.
    - Asserts: postgres can execute the wrapped functions and read their tables past RLS; no new function executable by anon or service_role; DB-1's exposure assert.
    - Types: `packages/engine-core/src/database.read-rpcs.types.ts` (`DatabaseReadFunctions`, row types, areas and caps), with a contract test against the migration. Kept out of `database.types.ts` so it doesn't collide with A4b's `DatabaseFunctions`; fold them together when both are on `main`.
  - **Left out:** `analytics.rollup_day` and `analytics.cleanup_old` (jobs that write), `ops.set_updated_at` (trigger), the `accounts` money functions (A15), and reads of ops tables with no function today (`ops.alerts` for A6's alerts, anomalies, traffic, AI usage, `uptime_30d`): each is its page's DB PR. No market filter: markets on brand links are mostly unset (D32).
  - **Proof:** local Postgres 17 stand-in, fresh database, all 34 migrations, in two modes: the local stack's defaults (every test passes but 0015, which needs the real pg_net) and the live defaults (`check-live-default-privileges` passes; 0034 passes; the failures are exactly the known-gaps list, plus that 0015 stand-in gap). The test applies the migration a second time and compares.
  - **Next:** the owner reviews and merges; then A6 (Overview) and A19b read through these. A17a's report runs server-side: it needs its own path (a service-role function or a staff-triggered call), since these refuse the service role.
- 2026-12-16: A4b, the `admin-mutate` function (G-fn, D8 pattern C), branch `feat/a4b-admin-mutate`, one PR into `main`. **Built, not deployed**: the owner deploys it.
  - **Built:** `services/admin-mutate`: POST only; CORS for the exact origins in `ADMIN_ORIGINS` (no wildcard, no credentials; another origin is refused with no CORS headers); calls the A4a RPCs through PostgREST under the caller's own JWT with the publishable key, never the service role (a non-user token is refused before any call). A typed registry, one entry per RPC: `soft_delete`, `restore`, `set_brand_link_market`, `recycle_bin` (read), each with a Zod input schema, its area and its arguments typed against the new `DatabaseFunctions` in `packages/engine-core/src/database.types.ts` (a signature change breaks the typecheck; a contract test checks the names, grants and areas against the migrations). Batches of at most 20, validated first, run in order, stopping at the first failure, with per-item results. Trace id from the body, else the header, else new; sent as `p_trace_id`. Errors: Zod 400 with field messages; 42501 403, PT404 404, PT409 409, PT429 429, 22023 400 with the RPC's own sentence; PostgREST token refusals 401; timeout (10 s) 504 "may or may not have been saved"; unreachable 502; everything else 500, generic, with the trace id. No retries. Logs `admin_mutate_item` and `admin_mutate_request` (trace id, action, outcome, ids only). A light in-memory attempt limit (120 a minute per token hash; no storage). `supabase/config.toml`: `[functions.admin-mutate]`, `verify_jwt = false` (a browser preflight carries no token; PostgREST verifies it). `services/shared/admin-cors.ts` for the staff functions.
  - **Proof:** 69 vitest tests (schemas per action, the error table, 401 without a token, the caller's Authorization and the anon key on every fetch, no service-role key in the source, batch cap and stop-at-first-failure, trace id propagation, CORS refusal, the limit); `deno check` and `deno bundle` of the entrypoint with `services/deno.json` (frozen); the repo gate.
  - **Owner deploy:** `supabase secrets set ADMIN_ORIGINS=<the admin's origin(s), comma-separated>`, then `supabase functions deploy admin-mutate` (`SUPABASE_URL` and `SUPABASE_ANON_KEY` come from the platform). Needs A4a (#110) applied first. Nothing calls it yet.
  - **Next:** the owner reviews (with `security-review`) and merges; the admin pages that write through it (A7b, A9, A12, A16).
- 2026-12-15: A4a, the staff write pattern (G-db, D8 pattern C), PR #110 (branch `feat/a4a-staff-write-pattern`) into `main`. Database only; nothing applies until the owner merges.
  - **Built** (migration `20261215120000_staff_write_pattern.sql`, test 0033):
    - helpers in `app_auth` (SECURITY DEFINER, owner postgres, `search_path ''`, EXECUTE for nobody but the owner): `require_staff(area, action)`, the one access decision (verified claims: role `authenticated`, a `sub`, `aal2`; an active profile; a platform role whose area allows the action; returns id and role); `take_staff_write()`, 60 writes a minute per user in `app_auth.staff_write_hits`, closed windows cleared by the same call (no cron), `PT429` over it; `audit_context(trace_id)` (argument, else the X-Trace-Id header);
    - no table DML for browsers: INSERT, UPDATE, DELETE and TRUNCATE revoked from PUBLIC, anon and authenticated on every `public` relation; `app_auth.browser_table_dml()` lists any left in public, accounts, ops, analytics, brochures, catalog; the migration fails on any (and test 0033 checks it);
    - soft delete on `public.brands` and `public.models` (`deleted_at`, `deleted_by`, `archived_at`); every read policy hides a deleted row; the checks keep a deleted brand from being live and a deleted model from being published, whoever writes; `public.admin_recycle_bin(entity)` is the staff read;
    - RPCs, EXECUTE to authenticated only: `admin_soft_delete`, `admin_restore` (closed list: brand, model), `admin_set_brand_link_market` (the `organisation_brands_market_ck` rule, clients area). Audit trigger and allow-lists on brands, models and `accounts.organisation_brands`. Codes: 22023 (400), PT404, PT409, PT429, 42501;
    - `app_auth.purge_soft_deleted(older_than default 30 days)`: deletes old soft-deleted rows, archives any that something still points at (leads, invoices, events, consent texts, subscriptions, keys, brand users, assets, or a slug-keyed row in the adopted schemas, looked up from the catalogue and failing closed). Not scheduled; owner only. In `app_auth`, not `ops` as the spec named it: the drift check can't vet a function in an adopted schema.
  - **Proof:** local Postgres 17 stand-in, fresh database, all 33 migrations, then this one a second time, in three modes: the local stack's defaults (all 33 tests pass), PR #108's live defaults and the owner's 2026-12-15 live defaults with the service role's too (0033 passes; the 13 failures are #108's known-gaps list, unchanged). Gate pass.
  - **Reviews:** security-review: block (3), all fixed (a deleted row could be made live again; the purge freed a slug other rows still pointed at; a new function in `ops`), re-review approve. code-reviewer: request changes, its blocking item the same `ops` function; its other points applied (HTTP codes, README, five test gaps).
  - **Decided (owner, 2026-12-15):** the purge stays in `app_auth` (A), posted in https://auto-verse.slack.com/archives/C0C3PQTSE6S/p1797339993000339. The owner's live reads: no catalog relation grants browsers DML; every public relation is owned by postgres; postgres has BYPASSRLS; anon and authenticated hold TRUNCATE on eight public tables, which the migration's revoke takes back (test 0033 replays them).
  - **Owner's two fixes (2026-12-15):** CI's isolation job failed on the slug lookup's fail-closed test (a revoke from postgres doesn't stop a read on Supabase's Postgres); the test now runs it as scratch roles that really lack SELECT, or have it behind row-level security, and the lookup is unchanged. And section 2b revokes TRUNCATE on `leads`, `lead_activities` and `invoices` from everyone but postgres, then asserts it; nothing in the Engine truncates them.
  - **Follow-ups (not in BACKLOG):** in the stand-in with the owner's 2026-12-15 defaults (the service role's included), an Engine table made under them gives the service role only TRUNCATE (brands, models, leads, invoices, profiles), so a server write as the service role would be refused wherever live made its tables under those defaults; #108's check expects the service role to keep its defaults; postgres itself can still TRUNCATE leads, lead_activities and invoices (a `before truncate` statement trigger, as `consent_texts` and `ops.audit_log` have, would stop it; owner's call), and leads and invoices have no row trigger against DELETE, so a holder of DELETE (the service role, where its defaults gave it) can still delete rows; a soft-deleted brand's undeleted models stay readable by its users and staff (decide before SELECT is granted to authenticated).
  - **Next:** the owner runs the read-only pre-checks in the PR, reviews and squash-merges it (the migration applies on merge); then A4b (`admin-mutate`).
- 2026-12-15: live default privileges in CI (G-db, option B of the #105 decision), PR #108 (branch `ci/live-default-privileges`, started 12-13, rebased on `main` after #107 and #109). No grant, policy, function or admin screen changed.
  - **Built:**
    - `supabase/ci/live-default-privileges.sql`: postgres's default privileges in public set to exactly what the owner read from live (read-only, 2026-12-15): anon, authenticated and service_role get TRUNCATE, REFERENCES, TRIGGER and MAINTAIN on new tables, nothing on sequences, functions or types. CI copies it to `supabase/roles.sql`, which the CLI runs just before the migrations. `check-live-default-privileges.sql` compares the defaults with live's exact set and proves they were in force when the migrations ran. `live-like-tests.sh` runs every SQL test against `live-known-gaps.txt` (by test and by table; any CRITICAL fails);
    - `docs/ci/live-default-privileges.patch` (owner, human-gated): a new `isolation-live` job and `supabase/roles.sql` git-ignored. `isolation` and its canaries keep the local defaults (RLS tested with no grant layer in front); so does `phase-gate`, until a migration grants service_role `event_dlq`, `lead_dlq` and `events` (with live's defaults the worker's replay fails, so the gate would fail on every PR). `git apply --check` on `main` OK; guard tests 73: 72 pass, 1 skipped, 0 fail, also with an 8.3 TEMP;
    - the select-list contract test (`apps/admin/lib/grants/`): parses the admin and the workspace packages it runs with the TypeScript compiler, finds every `.from().select()` and `.rpc()`, and fails naming file, line and column when no migration grants it to authenticated by name. A shape it can't follow (a query built in pieces, a name declared twice, an embedded resource) fails too;
    - the grant parser follows DROP, DROP COLUMN, RENAME and SET SCHEMA, and REVOKEs inside DO blocks;
    - the fake stack refuses an ungranted column (select, filter, order) or function with PostgREST's 42501 (403 authenticated, 401 anon), from the same parser;
    - the rule in `supabase/README.md`: a table the signed-in user reads needs a grant by name, by column; the same goes for a table the server reads or writes directly as service_role (no check catches a missing service_role grant yet).
  - **Stopped (step 2):** 13 of the 32 SQL tests are predicted to fail under the live defaults (read statically; no Docker or Postgres server here), which would turn `isolation` red on every PR. So they are listed in `supabase/ci/live-known-gaps.txt` and in the PR as missing grants, not fixed. Re-predicted with service_role revoked too: the same 13, each on the same first refusal, because each test stops at its first error. Behind it, 0003 to 0008 write public tables directly as service_role and raise CRITICAL when refused, so the PR that closes one of them must also grant service_role what that section writes (listed in the gaps file) or change the test (0008's `lead_activities` delete: accept the refusal, never grant DELETE).
  - **Server code live refuses today (service_role, not fixed):** the job worker's dead-letter sweep reads and updates `event_dlq`/`lead_dlq` directly (`services/job-worker/supabase-store.ts:61`, `:77`, `:88`; behind them the replay's `events` write, `:103`; `events` wasn't in the owner's read), and the theme validator saves `brand_themes` directly (`services/validate-theme/index.ts:67`). The owner's read shows service_role has no SELECT or INSERT on those tables. Everything else the server does on the 11 tables goes through functions that run as their owner and are granted to service_role by name (`claim_jobs`, `complete_job`, `capture_lead`, `lead_routing`, `enqueue_dlq_sweeps`, `reconciliation_report`), which is how `jobs` gets its rows. No app uses the secret key. Not covered: the Nmesis admin (separate codebase, secret key).
  - **Reviews:** first round: security-review approve (no blocking; applied: the timing check, CRITICAL and per-table matching in the runner, the `db diff` warning, how each gap closes); code-reviewer request changes, 3 blocking, all applied; re-review: 2 more fail-open cases, both fixed with tests. Service-role round: security-review request changes (the re-prediction's stated reason was wrong: 0003 to 0008's service_role writes sit behind the first refusal; corrected, with the grants each closing PR needs) and code-reviewer request changes (`events` missing from the phase-gate reason; added), both applied; also types revoked, and the every-schema defaults named as unread.
  - **Decided (owner, 2026-12-15):** service_role's defaults are revoked on live, so CI's are too; the live-like CI lands as the known-gaps `isolation-live` job (both #build-decisions threads closed). The patch is final; the owner applies it.
  - **Live answers (owner, read-only, 2026-12-15):** postgres has no every-schema default privileges (namespace 0 empty), so CI's assumption holds and PUBLIC keeps the built-in EXECUTE on new functions. `event_dlq`, `lead_dlq` and `brand_themes` hold 0 rows: nothing is waiting, so the dead-letter grant is not urgent (but a new dead letter can't replay until it lands).
  - **Open:** none.
  - **Next:** the owner applied the patch (`3d20f03`, the patch line for line; `phase-gate` keeps the local defaults despite its title). Read #108's first `isolation-live` run and correct `live-known-gaps.txt` if it differs; the owner makes `isolation-live` a required check once it is green. Then the G-db migrations, the dead-letter one first (not urgent, see above): service_role's grants, as narrow as each statement (dead-letter reads: SELECT on `id`, `source_payload`, `attempts`, `resolved_at`, `created_at`; their updates: UPDATE on the columns set plus SELECT on `id`; `events`: INSERT plus SELECT on `id`, the conflict target), with `phase-gate` going live-like in the same PR; `brand_themes` for validate-theme (INSERT and UPDATE plus SELECT on the conflict columns and the returned row, and SELECT on `brands(id, slug)`, which the caller-run `app_auth.brand_theme_logos_own_brand` trigger reads when a logo is set, or that function made owner-run; it needs its own check); then the 13 gaps with their service_role sections, before A4a's first user-JWT read.
- 2026-12-14: a market on each brand link (G-db), branch `feat/brand-link-market`, one PR into `main`. Database only; no market value is set.
  - **Why:** the Studio builds each client's address as `/brands/<market>/<brand>` and reads the market out of the brand id. A brand whose configurator id holds no market can't get one without losing its cars, so the market is stored on the link.
  - **Built:**
    - migration `20261214120000_brand_link_market.sql`: `accounts.organisation_brands.market text null` and `organisation_brands_market_ck` (null, or `^[a-z]{2,12}$` and not `internal`, `company` or `global`). `accounts.studio_brands` gets `market` as its fourth column by CREATE OR REPLACE VIEW, keeping its three columns, owner (postgres), `security_invoker=false` and grants (SELECT to studio_app);
    - the live view's definition, owner, option and grants, and the table's grants and policy, are pinned from the owner's read-only query (2026-12-14). The migration compares the table, its grants and policy, the check and the view with the repo's copies (definitions by Postgres's own printout), and before and after compares each one's owner, grants, policies and dependants. Any difference rolls it back. A second apply writes nothing. Where the view doesn't exist and neither does the `studio` schema (CI, Preview), the view step is skipped. It grants nothing, then runs DB-1's assert;
    - test 0032: shape and check; grants as before; as service_role, null and valid markets save and `GLOBAL`, `internal`, `a`, `eg-1` (and 12 more) are refused; the view on a stand-in of the live one, with the live grants (it returns market to studio_app, which still can't read the table); re-apply no-op; not-blind controls for each difference the migration refuses (view definition, owner, option, grant and column grant; table column, grant and policy; check; a studio schema without the view);
    - ADR 0027 amendment: the one Studio object an Engine migration changes, on the owner's instruction.
  - **Grants (unchanged, nothing added):** table: postgres (owner), service_role SELECT/INSERT/UPDATE/DELETE (the Nmesis admin, secret key), authenticated only the staff-read policy with no grant, anon and studio_app nothing. View: postgres (owner), studio_app SELECT. The Studio reads market through the view as its owner, so no grant is needed.
  - **Proof:** local Postgres 16 with a stand-in of the four schemas' relevant parts: the CI path (no view), the live path (the live definition and grants) and a second apply; test 0032's 19 checks pass. CI's run on Supabase's Postgres 17 is the proof of record.
  - **Reviews:**
    - security-review: approve, no blocking; its hardening applied (the live grants pinned and checked, five more controls, PG17's MAINTAIN in the test, the ADR notes);
    - code-reviewer: request changes, 2 blocking, both fixed: the test's owner-change control failed on CI's non-superuser postgres (CREATE on `accounts` granted to service_role inside its savepoint); the migration took the table's lock before the view's, so a live Studio read could deadlock with it (it now locks the view first). Also applied: grant options count in the pinned grants; the db-baseline README names the exception.
  - **Drift check:** `accounts.organisation_brands` will show as "definition differs" (the new column and check are part of the table's entry), expected after this applies. Nothing goes in `later-objects.json`: no new object.
  - **Follow-ups (not in BACKLOG):** the Studio's own source adopts the four-column view; the admin's market edit (a client's public address) writes the audit log.
  - **Next:** the owner reviews and squash-merges the PR (the migration applies on merge), then sets the markets in the Nmesis admin, which writes the table as service_role (no Engine code writes it yet).
- 2026-12-13: #106 (admin wording, the Google switch, dark fields) merged by the owner. `ADMIN_GOOGLE_SIGNIN` stays unset (Google off) until the owner switches it on. BACKLOG #20 `FOCUS-RING-OUTLINE` added on the owner's instruction (docs PR `docs/backlog-focus-ring-outline`, waiting for the owner's merge). Next: A4a, from its own prompt.
- 2026-12-13: admin wording, the Google switch and dark fields (G-ui), branch `fix/admin-wording-google-fields`, one PR into `main`. No new page and no layout change.
  - **Built:**
    - the product name: "Nmesis admin" (title, side panel), "Access is managed by a Nmesis owner.", the shell's product "Nmesis", and the TOTP enrolment's friendlyName and issuer. Nothing else in `apps/admin` shows "Autoverse". Only new enrolments get the new issuer; existing authenticator entries keep "Autoverse" and keep working;
    - "Continue with Google" only when the server env `ADMIN_GOOGLE_SIGNIN` is exactly `on` (`lib/auth/google.ts`). Off, the button and its "or" go, and the emailed link stays under the form. The runbook step is the owner's, default off;
    - the text fields: a contextual trio, `--av-field`, `--av-on-field` and `--av-on-field-muted` (defaulting to the old white, Onyx and Slate, so the consumer is unchanged). The admin maps it to its panel, ink and muted ink. The edge stays the muted ink, because the design's hairline is under 3:1. The focus ring is now a 2 px outline, 2 px out (it was a Tailwind ring; the consumer's lead form gets the same gap).
  - **Proof:**
    - measured in the browser (`e2e/fields.spec.ts`), light and dark: value 19.93 and 16.28, placeholder 6.93 and 7.02, edge on the page 6.43 and 7.55, ring on the page 18.48 and 17.50;
    - Google: unit, page and e2e tests (a second `next start` without the variable);
    - gate pass; admin e2e 107/107 (axe in both themes); admin bundle 200.4 KB of 300 at most;
    - rule B: `dashboard/Login` against sign-in, forgot and link (light; the tool has no dark mode and can't sign in), plus the built sign-in, forgot, link and code screens at 390, 768 and 1440 in both themes, all shown in chat.
  - **Review:** code-reviewer: request changes, 1 blocking, fixed (the transparent ring-offset drew a solid 4 px ring; it is now an outline).
  - **Follow-ups (not in BACKLOG):** Button and Swatch have the same transparent ring-offset (a solid ring, no gap).
  - **Next:** the owner reviews and merges this PR; sets `ADMIN_GOOGLE_SIGNIN=on` only once Google is on for the project; then A4a per `docs/merge-map/order.md`.
- 2026-12-13: admin read grants (Engine hotfix before A4a), PR #105 (branch `fix/admin-read-grants`), database only.
  - **Live failure:** every admin sign-in ended on "something went wrong" (`staff_guard_refused`, `profile_lookup_failed` on `/sign-in/verify`). The live project's default privileges give anon and authenticated nothing on a new public table; CI's local stack gives them everything. So no migration ever granted SELECT on `profiles` or `brand_markets`, and no test saw it. The RLS policies were right.
  - **Built:**
    - migration `20261213120000_admin_read_grants.sql`: SELECT by column to authenticated on `profiles` (id, platform_role, brand_id, brand_role, active, display_name) and `brand_markets` (market_code); EXECUTE by name on the five `app_auth` helpers the reads call (staff_role, staff_may, can_read, is_autoverse_staff, current_brand_id); read-only asserts (grants by name, nothing to anon by column, RLS on, the permissive read policies exactly the repo's four, USAGE and `auth.uid()`, DB-1). Nothing to anon, no policy or function changed;
    - test 0031: models the live project's table privileges on the two tables (the local stack's table-level defaults removed, column grants kept), then the admin's reads per persona (own row at aal1 and aal2; another person's row by area; the market switcher; staff_role_for), narrowness, anon refused, a second apply, and not-blind controls;
    - a fake-stack note (it doesn't model grants), a rule in `supabase/README.md`, a failure entry in `docs/runbooks/admin-sign-in.md`.
  - **Proof:**
    - CI `isolation`: red on a4fd8f2 (the test alone, which is main): every guard read "permission denied for table profiles", the live error. On 6dbc685 sections 0–6 passed; section 7 failed on a `"char"` cast, fixed in 94d9e74. CI on 94d9e74 (run 49137712775): every job passed; isolation applied all 31 migrations to a fresh database and ran all 31 SQL tests, 0031's ten checks passing, the second apply a no-op over 20 rows;
    - gate pass (lint, 25/25 typecheck and test uncached, format, consumer build).
  - **Reviews:** code-reviewer approve. security-review: one blocking finding fixed (assert the exact set of read policies, so an extra one on live can't read across tenants); re-review approve.
  - **Open (#build-decisions):** make CI's database start with the live project's default privileges (recommended B, its own PR before A4a's first user-JWT read).
  - **Follow-ups (not in BACKLOG):** a unit test tying the admin's select lists to the granted columns; the fake stack refusing ungranted columns.
  - **Next:** the owner runs #105's read-only pre-check on live, merges #105 (the migration applies on merge), runs the post-apply checks and signs in. Then A4a per `docs/merge-map/order.md`.
- 2026-12-12: A3b (admin shell), PR #103 (branch `claude/admin-shell-autoverse-964ede`), built inside A3a's guard and sign-in, unchanged.
  - **Built:**
    - tokens: the admin's neutral ramp, light and dark;
    - the shell: a sidebar of the 15 areas from `staff_role_for`, icons from 768 px and a drawer below; a top bar with the market switcher (D32), the environment pill, the theme and the person menu;
    - 15 area routes, each with "X arrives in <step>";
    - the market cookie, keyed to the user id, written by a guarded server action and deleted at sign-out;
    - `packages/ui`: DenseTable, Tabs, KpiCard, Stepper, HelpTip;
    - runbook `docs/runbooks/admin-shell.md`;
    - `docs/ci/admin-ci.patch`: A3a's patch regenerated against main (bundle-check tests, admin D31 enforced, consumer reported, `admin-e2e`).
  - **Proof:**
    - gate pass;
    - tests: admin 741, ui 302, tokens 214;
    - Playwright 92: the journey, 390/768/1440, axe in both themes, reduced motion, the kill path;
    - story axe: 23 Admin stories × 2 themes × LTR/RTL × 2 widths, no violations;
    - bundle: shell routes 200.4 KB of 300;
    - rule B: `admin/Leads` against the built shell (Playwright proofs), shown in chat.
  - **Reviews:**
    - code-reviewer: request changes, 2 blocking, both fixed with E2E (focus after a market choice; the drawer on rotate);
    - security-review: approve, 4 lows applied; re-review approve.
  - **Open (#build-decisions):** per-person market limits (needs G-db).
  - **Follow-ups (not in BACKLOG):** one DB call for the sidebar's areas (G-db); a visible name for focused folded-sidebar links; a count-checked markets read; `__Host-` cookie names; visual-compare can't open signed-in pages or names with spaces (`admin/Admin Overview`).
  - **Next:** the owner applies `docs/ci/admin-ci.patch` after merge and does #101's pending hosted steps (Auth redirect URLs, Google, the Vercel admin project, the `admin_portal` flag), then merges #103; then A4a (G-db: the staff write pattern, its own PR first) per `docs/merge-map/order.md`.
- 2026-12-09: `brochures.model_ids` (G-db), PR #102 (branch `claude/brochure-model-id-migration-d5d2f2`): the brochure admin's model-id table, the admin side's SQL landed as migration `20261209120000_brochure_model_ids.sql` with this repo's conventions (one `to_regclass` guard, so a second apply is a no-op; read-only asserts; `ops.set_updated_at()`; no rows). Test 0030 (re-apply no-op by catalogue fingerprint; anon and five authenticated personas refused at the schema, grant and RLS layers; service_role reads and writes). The drift check expects new objects of later migrations through `packages/db-baseline/later-objects.json` (from `20261209120000` on; DB-2's objects still show until the A2 drift run). Gate pass; scan clean; code-reviewer and security-review approve after one round of fixes. Local-stack proof runs in CI only (no Docker here). First CI run failed: test 0030 named a scratch column `xmin` (a system column); renamed `row_xmin` in 75b644c. CI on 75b644c pass, every job: isolation ran 0030's nine checks, the re-apply a no-op over 32 catalogue rows. Owner pre-check on the live project: `to_regclass('brochures.model_ids')` is null, so the migration will create the table. Next: the owner merges #102, confirms the hosted apply, then runs the admin side's rows script. Follow-up, pre-existing: the drift check misses a grant made `WITH GRANT OPTION` to anon or authenticated (the DB-1 assert catches it).
- 2026-12-07: A3a (admin staff sign-in and the guard), PR #101 (branch `claude/admin-staff-signin-a3a-67c186`): sign-in (password, emailed PKCE link, Google, set password, TOTP), aal2 and the role x area guard on every page, status screens, `admin_portal` kill path, placeholder home, D31 bundle check, D32 recorded, runbook `docs/runbooks/admin-sign-in.md` (events, alerts, failure modes, hosted Auth settings). Code-reviewer and security-review run, then a security re-review: blocking findings applied (Secure session cookies + HSTS, per-request nonce CSP, PKCE-only callback, secret keys refused, 5 s deadlines, sign-out origin check); re-review: no blocking findings. Tests against a contract fake (no Docker here): 376 unit/integration, 64 Playwright (axe both themes, reduced motion); gate pass; bundle check pass (admin max 224.6 KB of 300). Rule-B compare against `dashboard/Login` (no admin sign-in design), sets shown in chat. CI patch (bundle check + `admin-e2e` job) handed to the owner. Open (#build-decisions): consumer over its D31 ceilings; "Remember me"; sign-ups setting. Next: owner applies the CI patch and the hosted steps in #101 (Auth redirect URLs, templates, Google, passwords; Vercel admin project; `admin_portal` flag), merges #101, then A3b.
- 2026-12-03: A2 (DB-2 staff identity and audit), draft PR #100: gate pass, code-reviewer and security-review run (blocking findings applied), CI on 54c4b38 fail (0002: a refused profile write changed 0 rows in silence), fix 2f727be (a refused profile write raises): gate pass, code-reviewer pass, security-review pass, CI pending; 0003-0029 incl. the runbook dry run (0029) pass in the diagnostic run; drift check pending (needs a fresh schema-only dump), owner pre-check pending.
- 2026-12-03: A1 pre-check on the live project (owner): pass. A1 leftovers done (isStaff, runbook H3 12-13, two 0002 cases, generator refusal tests): gate pass, code-reviewer pass, security-review pass.
- 2026-12-02: A1 (DB-1 baseline): generator pass, strip check pass, scan pass, drift check pass, gate pass, code-reviewer and security-review run (blocking findings applied), CI pass.
- 2026-12-02: one-database runbook: backup noted, H2 pass, H3 pass, H4 pass, Verify pass. Next: A1.

# the Engine — Build Progress

> **Living document.** `CLAUDE.md` holds permanent standards. **This file changes every session** — read at session start, update at session end: fill _What Was Built Last Session_, refresh _Status_, append _Decisions_ / _Known Issues_, rewrite _Next Session — Start Here_ precisely.
>
> **This repository is public** ([ADR-0008](docs/adr/0008-public-repository.md)). Write this file as if a customer will read it: no credentials, no new infrastructure identifiers, nothing said about a vendor or a prospect.

**Last updated:** 2026-11-21

**Latest (2026-11-21, end of session): #93 and #94 merged; PR 0.3 (#95) ready for the owner's review.**

- **Merged by the owner:** #93 (the merge map) and #94 (PR 0.2: ADRs 0027–0032, `docs/runbooks/one-database.md`, and the records of the later answers).
- **PR 0.3 (#95):** the D29 spec, ADR and `CLAUDE.md` edits, rebased onto `main` and out of draft. The owner kept the extra `CLAUDE.md` line, which names the configurator page's View, Build and Enhanced modes, with pixel streaming deferred (D17).
- **Next:**
  - the owner reviews and merges #95;
  - the owner runs H1–H4 (`docs/runbooks/one-database.md`), saving H2's Studio queries for the A1 session;
  - then A1 (DB-1 baseline).

**Earlier (2026-11-21, later): D30 and D31 answered; PR 0.2's choices accepted; PR 0.3 (#95) opened as a draft.**

- **D30** (owner): the AI Studio's objects are declared as the Studio's and left alone by the baseline. ADR 0027 lists them: the `studio_app` role, the `studio` schema, and the Studio's functions and views in `accounts`. Engine migrations never alter, re-grant or drop them. Contract tests keep the shared `accounts` objects working for it.
- **D31** (owner): the route ceilings as recommended (initial JS, gzipped: showroom 180 KB, brochure 200, configurator 160, compare 160, embed 120, each admin route 300), enforced in CI from the first UI PR of the merge.
- **D27, for A11** (owner): `publish-config` writes to a separate data-only repository (H5). ADR 0030 does it through a GitHub App installed on that repository alone. Nothing relies on a paid GitHub feature.
- **PR 0.2's three choices accepted** (owner): each database function guards its own writes; the live consumer app switches only after A1; the embed takes commands only from listed hosts (an empty list means view-only).
- **D29** (owner): the builder makes the spec, ADR and `CLAUDE.md` edits in PR 0.3 (#95, `docs/d29-spec-claude-md`), a draft against `main` until 0.2 merges.
- **Found while recording A11:** the configurator server reads its data files only at boot, so a publish would reach visitors only after a restart. ADR 0030 now requires the server to re-read the repository when it changes, through `publish-config`'s own checks, a change on that server before A11.
- **Security review of these changes** (applied in #94):
  - the server re-reads only on a fast-forward, checks every file and swaps the whole set;
  - the server gets its own token for the data repository alone;
  - function secrets are project-wide, so every function in the project is reviewed before A11;
  - before the consumer repoint, the owner checks each Studio object that `anon` or `authenticated` can reach with the Studio;
  - the Studio's migration runner gets a bounded role before A8;
  - `studio_app` keeps by-name grants on the shared objects only.
- **No `#build-decisions` threads**, by the owner's instruction.
- **Then next:** the owner merges #93, then #94 (rebased), then 0.3 (rebased); H1–H4; A1. (#93 and #94 are since merged, above.)

**Earlier (2026-11-21): merge-map decisions answered; PR 0.2 opened as a draft.**

- **D1–D29 are decided** (owner, 2026-11-21): the recommendations stand, with these exceptions, all recorded in `docs/merge-map/decisions.md`:
  - **D10 = C**: the owner supplies the Finance, Brochures and Monitoring designs before their PRs.
  - **D13**: adopt `accounts`, but keep Starter / Growth / Enterprise everywhere; the designs' labels are sample copy.
  - **D22 = B, interim until the owner confirms with legal**: legacy leads and bookings stay frozen, staff-read only, nothing migrated or deleted.
  - **D28 confirmed**: `docs/merge-map/order.md` replaces the 2026-09-30 order in _Next Session_ §0.
- **No `#build-decisions` threads** for these, by the owner's instruction.
- **Then still open:** D30 and D31 (both since answered, above).
- **PR 0.2** (`docs/adrs-one-database`, a draft against `main`, to be rebased once #93 merges):
  - ADRs 0027–0032;
  - `docs/runbooks/one-database.md`.
- **Next:**
  - the owner merges #93, then 0.2;
  - the owner runs H1–H4;
  - then A1 (DB-1 baseline).

**Earlier (2026-11-20): the merge map.**

- **Owner decisions** (not re-asked):
  - Nmesis and the Engine become one platform on this monorepo: one design system, one Supabase project, one admin.
  - The Engine's admin design wins.
  - The showcase is the consumer showroom's base: ported, not redesigned.
  - The Nmesis admin is ported page by page.
  - The configurator server stays where it is.
  - The dashboard comes after the admin.
  - The repo goes private when the merge is finished.
- **The docs PR `docs/merge-map`** adds `docs/merge-map/`:
  - `README.md`: the target platform;
  - `admin-pages.md`: 54 pages mapped;
  - `showroom.md`;
  - `data.md`: table by table, with the zero-downtime move;
  - `order.md`: PRs A1–A28, B1–B3, C1–C9, E1–E4, with switch-off points;
  - `decisions.md`: D1–D31, each with a recommendation.
- **Finding:** the showcase's pages are rebranded copies of the same Claude Design exports as `design-approved/showroom/`.
- **Recommended:** the Nmesis Supabase project becomes the one database; the Engine's current project becomes Preview.
- **Nothing is built** until the owner answers `decisions.md` and merges the PR.
- **Next:** the owner answers D1–D31; then PR 0.2 (ADRs and the one-database runbook) and the owner's hosted steps H1–H4 (`order.md`). The order in _Next Session_ §0 below predates this and is superseded by `order.md` once D28 is answered.

**Earlier (2026-09-30, after step 2):** the visual-compare guard (#90) is **merged**, `guard` is a required check, and this session started fresh with the new guard and settings loaded. The screenshot decision is **B** (owner, answered in its `#build-decisions` thread): both screenshot sets are shown to the owner in the chat at each UI stop, the PR gets a text-only note, and the renders stay in the temp folder. It is recorded in ADR 0010 and in `CLAUDE.md` rule B. The docs PR `docs/working-rules-permanent` makes the owner's session prompt permanent: its working rules and gotchas are now in `CLAUDE.md` (_Working rules_, _Gotchas_), and its decisions are under _Decisions Made_ below. It waits for the owner's merge. Next: step 3, the stable demo address (BACKLOG #18).

**Earlier (2026-09-30, step 2):** #89 (the docs PR) is **merged**. The notice decision is **A** (owner): slice 9 ships the analytics notice as a component the footer can host, and `/privacy` on the versioned storage from the footer spec. The **visual-check guard patch** (rule B) was handed to the owner as a patch, since `.claude/` and `.github/` are human-gated; this note arrives with it. It adds `.claude/tools/visual-compare.mjs` (owner-only; run only as `pnpm visual:compare <folder>/<name> --built <url>`, with the package script pinned), the guard checks and tests, a Windows CI job for the guard tests, and an ADR 0010 amendment. After applying it, the owner installs Playwright and starts a fresh session. Open: where the design screenshots go (they show real brands; the repo is public), in `#build-decisions`. Next: step 3, the stable demo address (BACKLOG #18).

**Earlier (2026-09-30, later):** #88 (slice 8) is **merged**. The owner set three new working rules, now in `CLAUDE.md`: **A** the approved design wins over spec text on layout, visuals, copy and interaction (escalate only security, data, money, legal, consent); **B** a visual self-check (design vs built page at 390/768/1440, EN and AR, screenshots on the PR; superseded by screenshot decision B, above) through one guard-allowed script; **C** at most 2–3 PRs per page, gates and reviews unchanged, database/security/money changes still first and merged by the owner. The docs PR (`docs/working-rules-and-specs`) carries those rules, four new specs (brochure, compare, configurator, footer) and the BACKLOG queue. See _Next Session_ §0 for the order.

**Last session (2026-09-30):** **Interactive local session, runner OFF.** The owner's three #88 fixes were applied and pushed to #88: the curtain is Onyx (a token), the line under the hero's names at phone width is gone (it was the names row's scrollbar), and the side-view box is 2.8:1 with the car centred (a token). Round 4, also on #88: the TopBar is Onyx (the same token as the curtain), and the card grid takes its columns from a 336 px minimum card width (at most 3, each card at most 560 px). The hover decision is answered (**A**) and recorded in ADR 0026. #88 then waited for the owner's merge (since merged); slice 9 (event capture, EG consent **B**) follows in its own PR. See _Next Session_ §0.

**Before (2026-09-28):** `PAGE-CONSUMER-SHOWROOM` slice 7 (LeadModal + capture contract): slices 1–6 are merged (#82 last), and #84 (capture CORS, PR 1/3) is merged and redeployed. #85 (read path, PR 2/3) is merged; the owner issued the demo's `web` key, inserted `eg-v1`, merged the smoke OPTIONS check (#86) and set `SUPABASE_FUNCTIONS_URL`. #87 (the LeadModal, PR 3/3) is merged and checked end to end on the preview by the owner: all four openers, validation, a real submit (201, lead stored, routing email received), Arabic, and the flag kill. Slice 8 (`feat/showroom-slice-8-motion`: curtain, reveals, motion polish, glass dock) **waits for the owner's merge**. BACKLOG #15–#19 added on the owner's instruction. See _Next Session_ §0.

**Earlier (2026-09-26):** `PAGE-CONSUMER-SHOWROOM` started. Access checks passed: the three approved copies in `design-approved/showroom/` and their `assets/`/`uploads/` images read fine, and `design/` was refused. Slice 1 (#66) and the migrations #67 (price_amount), #68 (presentation fields) and #69 (attribute vocabulary) are **merged**. All five Tier B decisions are answered. The read path (#70, `showroom_catalog`, ADR 0018) is **merged** too. The wiring PR (slice 1b: the page reads `showroom_catalog`, plus the Vercel preview demo path) **waits for the owner’s merge**; slice 2 follows.

---

## THE PLAN (the only one)

**Autoverse** (company) builds **the Engine** (this repo) powering all products. **Phase 1:** the Engine + three apps serving five surfaces — `apps/consumer` (ONE app: Showroom / Brochure / Configurator behind per-brand entitlement gates), `apps/dashboard` (brand, tier-gated), `apps/admin` (operations). One brand, one model, end-to-end, production-hardened, multi-tenant + multi-market in structure. **Phase 2 (separate repo, later):** the Autoverse consumer platform product, built on the Engine's accumulated data. Governing docs in `docs/`; production plan v2.1 wins conflicts.

---

## Status

| Track                             | Status             | Notes                                                                                                                                                                                |
| --------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ENGINE-MIGRATION`                | ✅ Done 2026-08-12 | Spec archived in `specs/archive/`. Loop-proof merged (PR #1) and deployed to production. Two leftovers moved into 0-H: smoke test + flag exercise (0-H.6), old-repo archive (0-H.7). |
| Phase 0-H — Hardening             | ✅ On `main`       | All 7 groups landed on `main` via PR #10 (the stack had merged into its own branches first).                                                                                         |
| `ENGINE-CORE-1A` — Engine core    | ✅ Done 2026-09-24 | All nine slices, the theming REV, the BLOCK fixes and both blockers are on `main` and deployed. The gate passes with the worker (CI run 36034118352).                                |
| `AUTONOMOUS-LOOP-P1`              | 🟡 In progress     | Backlog + architect (#24), permissions (#25). Escalation protocol and §7 rails in effect.                                                                                            |
| `AUTONOMOUS-LOOP-P2`              | ⏸ Runner OFF       | Runner on `main`. `agent_loop_enabled` inactive since 2026-09-25 and stays off until the owner decides on a measured trial. Work continues in interactive sessions.                  |
| Storybook / design system         | ⏸ Closed at Tier 1 | Tier 1 complete (9 primitives). Tier 2 superseded by `SPEC-storybook-tier2` (forthcoming). The three Storybook specs are marked do-not-execute.                                      |
| Phase 1·B — Pipeline & admin      | ⏳ Held            | 7-stage board, render orchestration, AI content w/ approval gate.                                                                                                                    |
| Phase 1·C — Consumer app          | 🟡 In progress     | `PAGE-CONSUMER-SHOWROOM`: slices 1–8 merged (#66–#88). Next: the stable demo address (BACKLOG #18), then slices 9 and 10.                                                            |
| Phase 1·D — Dashboard & hardening | ⏳ Held            |                                                                                                                                                                                      |

### Phase 0-H tracker — all built and green; **on `main` only once PR #10 merges**

| #   | Group                                                                                                             | Status                                                                              |
| --- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| —   | Spec housekeeping (docs only)                                                                                     | ✅ merged to `main` (#2)                                                            |
| 1–7 | Migrations reconcile · isolation in CI · RLS hardening · full CI wall · repo hygiene · smoke + flag · ops closure | ✅ built, green, merged **into branches** (#3–#9) — **PR #10** lands them on `main` |

### Phase 1·A slice tracker (historical; built stacked. From now on every PR targets `main`)

| Slice | What                                                                             | Status             |
| ----- | -------------------------------------------------------------------------------- | ------------------ |
| setup | Yazeed's answers: `design/` ignored, CLAUDE.md reworded, PROGRESS title repaired | ✅ PR #11          |
| 1     | Schema — catalog and markets                                                     | ✅ PR #12          |
| 2     | Schema — options and spec ledger                                                 | ✅ PR #13          |
| 3     | Schema — control plane and billing                                               | ✅ PR #14          |
| 3.5   | Theming REV — `brand_themes`, `validate-theme`, admin neutral ramp               | ✅ PR #15          |
| 4     | Schema — content blocks and media                                                | ✅ PR #16          |
| 5     | Schema — leads and events                                                        | ✅ PR #17          |
| 6     | Data-access layer (`packages/engine-core`)                                       | ✅ PR #18          |
| 7     | Event pipeline (`ingest-event` + retry worker)                                   | ✅ PR #22          |
| 8     | Leads pipeline (`capture-lead`)                                                  | ✅ PR #19          |
| 9     | Job queue                                                                        | ✅ PR #20          |
| gate  | Induced-failure test, zero-loss reconciliation, evidence to Slack                | ✅ PR #21 — PASSED |

## What Was Built Last Session

Interactive local session, 2026-09-26. Runner **off**. Task: `PAGE-CONSUMER-SHOWROOM`.

**Access check (before any code):** the three approved copies and their `assets/` and `uploads/` images are readable with the file tools, and `design/` is refused. The approved copies contain real manufacturer names, file names and images. None of it is copied into the repo: the demo brand is "Demo Motors" in fixtures only.

**Slice 1: route, resolution, theme, flag, loaders** (`feat/showroom-slice-1-route`, **PR #66** against `main`, waiting for the owner's merge):

- `apps/consumer/app/page.tsx`: the showroom entry, rendered per request. Host → subdomain (`lib/showroom/host.ts`, root domain from `CONSUMER_ROOT_DOMAIN`, exactly one label) → `page_showroom` flag keyed by subdomain (checked **before** any catalogue read, so the kill path needs no database) → `CatalogSource` → `buildShowroom`. Every "no" is the same brand-free 404 (`app/not-found.tsx`). An unreadable catalogue is a 5xx, not a 404. The skeleton UI lists models, trims and prices only.
- `lib/showroom/source.ts`: **the seam.** No database-backed source exists until the read-path Tier B is answered, so with no source the page 404s. Local work uses `SHOWROOM_SOURCE=fixture` (never in a production build, previews included) and the launch config `consumer-fixture` (open `http://demo.localhost:3000`).
- `lib/showroom/loader.ts`: rows → view. It re-checks published/live state and brand ids as a second layer. Trim stats resolve over the model's (`resolveTrimStats`, now pure in engine-core, drive included). A missing price is "on request", never 0. Prices print only in EGP markets while the column is `price_egp`. A missing image is null plus `showroom_asset_missing`. Filter facets derive from data, counting each model once.
- `lib/showroom/theme.ts`: `brand_themes` → `:root{--av-accent…;--av-accent-hover;--av-accent-muted;--av-focus-ring;--av-on-accent}`, re-validated as six-digit hex before it goes into `<style>` (hoisted to `<head>`). A missing or invalid theme renders the neutral accent and logs.
- `lib/log.ts`: the structured JSON logger with one trace id (`x-vercel-id`, else a well-formed `x-request-id`, else a fresh UUID). The same id goes to the flag's failure log and the Sentry scope. Boundary logs: `showroom_load_start/done/failed`, `showroom_not_found` with its reason, `showroom_source_error`. No PII: only slugs, codes and counts. The source read has a 2 s timeout per attempt, the timed-out attempt is aborted, and there is one retry (idempotent).
- Second-layer tenancy checks in `load.ts`: a snapshot for a different subdomain than the host named is refused (`showroom_source_mismatch`, a 5xx, paged), and a theme row for another brand-market is never applied (`showroom_theme_mismatch`).
- Flags (`lib/flags.ts`) are now evaluated with `sendFeatureFlagEvents: false` and `disableGeoip: true`, because `page_showroom` is keyed by a subdomain a visitor can choose. The fixture source is also refused on any Vercel deployment.
- **ADR 0017**: the showroom's metrics and log-based alerts (wired with the log drain, as in ADR 0016), and **caching deferred** to the DB-backed source (the revalidation interval is still owed). `docs/runbooks/flag-kill-path.md` covers `page_showroom`.
- `packages/engine-core/src/database.types.ts` **corrected against the migrations**: `ModelRow` gains fuel/fuel_category/drive/transmission/efficiency_*, `TrimRow.drive`, and `BrandMarketRow` gains subdomain, consent_defaults and the footer columns. New `TrimPriceRow` and `AssetRow`.
- ESLint: for `apps/consumer/lib/showroom/fixtures/**` and `theme.test.ts` only, hex colours and registry image dimensions are allowed (brand data). Colour functions and px strings stay banned.
- Reviews: `security-review` APPROVE (M1/L1/L2/L4 applied). `code-reviewer` CHANGES REQUESTED, all addressed: alerts (ADR 0017), trace id end to end, flag events off, runbook, abortable timeout, a page test, a narrower lint exemption, and a comment fix.
- Checked: consumer typecheck, lint, `pnpm format:check`, `next build`; vitest consumer 58/58, engine-core 20/20. In the browser: `demo.localhost` → flag off → 404 with `reason: flag_off`. With the flag forced on locally (reverted), the skeleton rendered, the theme was hoisted into `<head>`, the draft model was hidden and on-request showed as text.
- Noted, not changed: the content migration's comment gives `'front-3q'` as an example view key, while the spec and the loader use `front-34`. The spec governs the page. Confirm the spelling with the studio vocabulary before the upload-watcher writes rows. `consent_defaults` has no `jsonb_typeof` CHECK, so parse it with Zod in slice 9.

**Tier B posted to `#build-decisions` (2026-09-26). Owner replies were read the same day:**

1. **Anonymous catalogue read path.** **Decided: A with four conditions**: page-rendered columns only and nothing from `brand_market_private`; asset paths only from the public published bucket; a paired cross-tenant test; its own ADR. → **PR #70**: `public.showroom_catalog(subdomain)`, anon-only EXECUTE, RLS unchanged. It adds `assets.public_path`, my reading of the public-bucket condition, flagged in the PR, plus a canonical-subdomain CHECK, ADR 0018 and test 0022. Security review approved; CI is green.
2. **Asset storage path → URL.** **Decided: A.** A public-read bucket behind the CDN, built as `ASSET_BASE_URL` + `storage_path`, with `next/image` and one remote pattern, and long immutable cache headers. **Condition:** the public bucket holds _published_ renders only. Drafts and pre-launch renders live in a private bucket and are copied over at publish, because brands launch under embargo. This goes in an ADR in the slice 2 PR; the copy-at-publish step belongs to 1·B.
3. **Presentation fields.** **Decided: revised A** → **PR #68**: `footer_tagline_en/ar`, `hotline`, `contact_email`, `cities_en/ar`, and `lead_cities jsonb` (validated in the DB; Zod in slice 7). **The hero backdrop is brand-invariant** (an Autoverse asset, no column).
4. **`price_egp` vs per-market currency.** **Decided: A** → **PR #67** renames it to `price_amount`. Its currency is always the market's. Slice 2 drops the loader's interim EGP-only rule.
5. **Arabic for body/fuel/drive/transmission values.** **Decided: B** → **PR #69**:
   - `vocabulary_registry` gets the kinds `body_type`/`fuel`/`drive`/`transmission`, seeded with generic EN/AR keys.
   - The models/trims columns get kind-checked FKs (`fuel_category` uses kind `fuel`).
   - **Owner, before merging #69:** run the pre-check query in its description on the hosted DB. It must return 0 rows, or the migration aborts on deploy.
   - Slice 2 groups facets by key and renders `display_en/ar`.
6. Follow-ups the migration security review noted outside its PRs:
   - `app_auth.all_emails_valid` has the same NULL-skip bug #68 fixed: a NULL array element passes.
   - The catalog tables don't revoke `truncate` from anon/authenticated.
   - Each is a one-line migration.

### Previous session (2026-09-25 → 26)

**BLOCK #9, PR #61** (owner decision, option A; ADR 0016):

- An event's payload is capped at 8 KB and the event as a whole at 9 KB. The caps are enforced in Zod, by the `events_payload_size` CHECK, and by a pre-check in `ingest_events_public`.
- An oversized event is refused with 413 and stored nowhere, dead-letter queue included. The RPC's refusal is returned rather than raised, so the rate-limit hit is kept.
- The body is capped at 256 KB, counted on the stream.
- The worker gives up at once on a replay the database refuses with a CHECK (23514). This applies to lead replays too.
- Alert: more than 20 `events_refused_too_large` in 15 minutes per market (owner-confirmed; revisit with real traffic).
- Tests: SQL test 0018 and the unit tests. Both reviews approved.
- Rule recorded: **event payloads never carry PII.**

**Housekeeping, #60 + #64:** the showroom spec is committed and points at `design-approved/showroom/` (`showroom.dc.html`, `vehicle-card.dc.html`, `spec-drawer.dc.html`). BACKLOG is re-queued. #60 went in as a regular merge, so its first commit (with two real manufacturer names, since removed) stays in `main`'s history. The owner's call; see _Known Issues_. The revert PR #63 was closed unmerged.

**Approved design copies, #62 (owner-applied patch; ADR 0010):**

- `design/` is unchanged and closed. The owner copies a page's files into gitignored `design-approved/<page>/`, which the file tools can read. Edit and Write are denied there, and the shell can't touch it.
- The guard now also refuses recursive searches that would reach either folder. That covers `grep -r` and variants, `rg -u`/`--no-ignore`, `git grep --no-index`, symlinked roots, wrapped or abbreviated forms, and `bash -c` payloads.
- The root `.gitignore`, `.rgignore` and `.ignore` files are owner-only, and `RIPGREP_CONFIG_PATH` is blocked.
- Security review: approved after three rounds. The recursive-search rule is best-effort; its residual risks are listed in the ADR.
- **Slip, disclosed to the owner:** before this fix, a repo-wide `grep -r` by the agent matched lines in two `design/` briefs. That content was not used.

**BLOCK #7, PR #57** (`fix/block-7-lead-activities-brand-fk`):

- Migration `20260925120000_lead_activities_brand_fk.sql`: `leads` gets `unique (id, brand_id)`, and `lead_activities` now references `(lead_id, brand_id)`. An activity can no longer claim a different brand from its lead.
- Test `0017`: a mismatched activity is refused on `lead_activities_lead_brand_fkey`, even with RLS bypassed. Legitimate writes still land. CI is fully green, and `isolation` ran 0017.
- Reviews: both approved.

**BLOCK #8, PR #58** (`fix/block-8-lead-repository-capture`):

- `LeadRepository.create` now goes through the `capture_lead` RPC instead of inserting into `leads`. The lead, its first activity and its routing jobs are written together, and the call is idempotent on `submission_id`, which is now required. It returns the lead id.
- `EngineDb` gains a narrow `rpc()`.
- Checked locally: typecheck, lint, prettier, vitest 20/20. Reviews: both approved.

**Runner trust finding, recorded** (ADR 0014 amendments):

- The first unattended run ignored all 48 `permissions.allow` entries because the workspace wasn't trusted. `claude -p` never shows the trust dialog. The owner fixed it in _Prepare the run_ by setting `projects[$GITHUB_WORKSPACE].hasTrustDialogAccepted`.
- **Patch for the owner to apply** (sent in chat as `agent-loop-trust-check.patch`; checked against `main` with `git apply --check`). It makes three checks: read the key back, run a one-turn $0.05 probe that fails on the `this workspace has not been trusted` stderr warning, and apply the same check to the real run's stderr.
- The workspace monthly spend limit and `LOOP_MAX_BUDGET_USD` are separate limits. A $3 monthly limit stopped the second run mid-task.

## Decisions Made (must be remembered)

- **Naming:** Autoverse = company; the Engine = engine (this repo); Autoverse = also the Phase-2 platform product (separate repo, later).
- **One consumer app**, three gated surfaces — one journey, one session, one analytics trail; entitlements are flags, not codebases.
- **Transplant, don't rebuild:** design-tokens / ui / types / .claude / CI / migration 0001 carried as-is.
- **Boundary:** the Engine begins at the upload event (3D file + manifest.yaml); studio process never modeled. Manifest = source of truth per model; shared ID vocabulary with the studio, exact spelling.
- **In-house:** Unreal render farm + configurator are Autoverse-side; farm reached only via job queue + scoped bucket key; configurator stays decoupled behind the versioned iframe protocol.
- **Hosting:** StreamPixel for launch; Vagon at Gulf expansion; self-host at sustained scale or when forced by residency/4K/IP.
- **AI content:** conditioning on renders (not fine-tuning); fixed versioned prompts (data, in admin); human approval state machine; brochure renders without AI blocks.
- **Content-gen chain:** renders → image gen (reference-conditioned) → APPROVAL → image-to-video (banner aspects) → approval; copy generated as structured blocks per brand voice profile, EN+AR, same gate. One provider adapter, per-stage swappable; provider picks = ADRs after a bake-off. Asset layout per architecture §07.
- **Design workflow:** design system imported into Claude Design → `CLAUDE-DESIGN-BRIEF.md` / `ADMIN-DESIGN-BRIEF.md` as art direction → co-founder review → approved page returns to chat → locked spec → build.
- Later (documented in place, not dropped): ML scoring, checkout, lead resale (legal+consent), custom domains, per-model fine-tunes, Egypt PDPL counsel check before public launch.
- **Design system:** locked monochrome palette + muted semantic sub-palette (state only); structural contrast pairing + invariant test; Radix; motion restrained/precise with semantic layer + reduced-motion CI gate; Storybook from `packages/ui`; fonts self-hosted (both OFL).
- **Repo visibility:** public per ADR-0008, **but REV2 treats it as a pending decision** — raised in Slack 2026-09-21. If it goes private, mark ADR-0008 superseded.
- **`design/` is Yazeed's** — gitignored; never read, modified or committed by Claude (2026-09-22).
- **Brand/profile writes stay scoped to superadmin + ops** (confirmed 2026-09-22).
- **Migrations use timestamp names from here on** (`YYYYMMDDHHMMSS_name.sql`), matching what the Supabase CLI records remotely (REV2 0-H.1).
- **Every PR targets `main`. Never stack PRs on each other's branches** (owner, 2026-09-24). Work that needs an unmerged PR waits, or opens as a draft against `main` and is rebased once its dependency lands.
- **Escalation protocol** (ADR 0009). Tier A: the architect cites the docs, and the citation goes in the PR. Tier B: post in `#build-decisions` in the spec's format, move to independent work, and check the threads every cycle. Tier C: HUMAN ONLY, act only on the owner's reply.
- **Leads are idempotent on a form-minted `submission_id`**, unique per brand. The consumer form (1·C) must mint one per submit and keep it across retries.
- **Loop runner** (ADR 0014, owner 2026-09-25): GitHub Actions, one fresh session per run. It uses the `ANTHROPIC_API_KEY` secret (spend-capped), not federation. OIDC federation is recorded as future hardening. The agent's GitHub App secrets are `APP_ID` / `APP_PRIVATE_KEY`.
- **Dead letters are resolved (`resolved_at`), never deleted.** `error_message` keeps the original cause; `last_error` holds the latest replay failure.
- **The unattended runner is OFF** (owner, 2026-09-25): `agent_loop_enabled` is inactive in PostHog, and it stays off until the owner decides on a measured trial. Until then, backlog work happens in interactive sessions. Never switch it on from a session.
- **The loop's workspace must be trusted, and an untrusted run must fail** (ADR 0014 amendment). An untrusted `claude -p` ignores every project allow rule. The only sign is a stderr warning; the exit code stays 0.
- **Two spend limits** (ADR 0014): the workspace's monthly limit is the backstop for a leaked key; `LOOP_MAX_BUDGET_USD` caps each run. The monthly limit must be at least runs per month × the per-run budget.
- **Lead writes go through `capture_lead` only.** No code path inserts into `leads` directly (BLOCK #8).
- **Event payloads: 8 KB, 9 KB per event, 256 KB per request; oversized refused (413), never dead-lettered; never PII** (ADR 0016, owner 2026-09-25). Per-kind payload schemas are queued (`EVENT-PAYLOAD-SCHEMAS`) for when page event capture lands.
- **Design files reach the agent only as the owner's copies** in `design-approved/<page>/` (ADR 0010, owner 2026-09-26). `design/` stays closed. Each page spec names its copies, and a spec's text grants nothing by itself. Page work runs in a local session.
- **No real manufacturer names anywhere in the repo outside `docs/`**, specs included. The demo brand is "the demo brand".
- **Working rules A–C and the standing rules** (owner, 2026-09-30) live in `CLAUDE.md` (_Working rules_, _Gotchas_). Future sessions start from a short prompt pointing at `CLAUDE.md`, this file and `BACKLOG.md`.
- **Decisions already made; don't re-ask** (owner, 2026-09-30):
  - **EG analytics consent: B**, pending legal review before a real brand goes live. First-party journey events by default (no cookies, no PII, a per-visit random id in `sessionStorage`), a clear notice linking a privacy page, and a one-click opt-out; third-party analytics (PostHog capture) only after an opt-in; a journey links to a lead only through the lead's own consent. Details under _Next Session_ §0, slice 9.
  - **The analytics notice: A.** It is a component the footer can host, and `/privacy` uses the versioned storage from the footer spec.
  - **Screenshots: B.** Both sets are shown to the owner in the chat at each UI stop; the PR gets a text-only note; the renders never enter the repo, a PR, a comment or CI (ADR 0010, `CLAUDE.md` rule B).
  - **Order after step 3 (the stable demo address):** slice 9 (event capture, consent B, the per-kind payload schemas, BACKLOG #12) and slice 10 finish the showroom; then brochure, compare, configurator, footer; then the admin portal and brand dashboard phases, not before the consumer pages are done.

## Known Issues / TODOs

### Waiting on Yazeed

- **Repo visibility decision** (keep public / go private).
- **`docs/ADMIN-DESIGN-BRIEF.md`**: it names a real manufacturer + model line as seed data. Commit as-is, genericise that line, or keep it out of the public repo? (0-H.5 is otherwise complete.)
- **Base 1·A spec, theming REV and design exports** — REV2 amends documents that are not in the repo. 1·A cannot start in slice order without them.
- **Sentry DSN and PostHog project key**, set as Vercel env vars (not shared in chat). The code will be a no-op without them.
- **PostHog connector re-authorization** — needed to create and flip the test flag in 0-H.6.
- **Merging each 0-H PR** as it goes green.
- **Archiving the old repo** after its farewell commit is pushed (0-H.7).

### Carried

- Send the studio package (`docs/autoverse-model-delivery-spec.html` + `docs/model-manifest-template.yaml`) and lock the shared ID vocabulary + change process.
- Two documentation portals (internal + client-facing) — Phase 1·D.

## ✅ 1·A BLOCK review — resolved 2026-09-24 (kept for the record)

> **Status 2026-09-24:**
>
> - **Merged:** #4 (#26), #5 (#27), #6 (#28), and the #1 groundwork (#30).
> - #2 and #3: the scheduled worker plus a worker-driven gate are in **#33**.
> - #1: enforcement on the anon key, with Turnstile and rate limits, is in **#34**.
> - #7: **merged, PR #57** (composite FK + test 0017), 2026-09-25.
> - #8: **merged, PR #58** (`LeadRepository.create` → `capture_lead`), 2026-09-25.
> - #9: **merged, PR #61**, 2026-09-26. Decided 2026-09-25 in `#build-decisions` (owner): option A. 8 KB per serialized payload, enforced in Zod and by a CHECK on `events`; oversized events refused with a 4xx, never dead-lettered; 256 KB request-body cap on ingest-event. Plus an ADR: event payloads never carry PII. Option C (per-kind payload schemas) queued as a follow-up for when page event capture lands. Hosted pre-check run by the owner: 0 rows over 8192 bytes, so the CHECK is safe. Queued as `BLOCK-FIX-9`.

The phase gate passed, and a consolidated `security-review` over slices 3–9 then returned **BLOCK**.
Both are true, and the second is the more important one: **the gate passes on a system that, deployed
as it stands, would lose every dead letter and deliver no lead notification.** Read this before
merging anything past #18.

Read-side tenant isolation came through clean — the reviewer could not break it, and the PII audit
found no path for an end user, anon or another brand to reach lead data. The problems are on the
**write side** and the **availability side**.

### Must be fixed before these pipelines carry real traffic

1. **CRITICAL — the edge functions authorize nobody.** `validate-theme` takes `brand_id` from the
   request body and writes `brand_themes` with the service-role key: no session check, no ownership
   check. Anyone who can reach the URL can repaint any brand in any market. `capture-lead` and
   `ingest-event` share the shape — lead injection into any brand with a **forged consent record**,
   and events under any brand id. RLS is sound; this bypasses it by design. Needs a decision from
   Yazeed on how consumer-facing capture authenticates (server-resolved brand rather than
   caller-declared, plus the rate limiting CLAUDE.md requires and no function currently has).
2. **CRITICAL — no worker exists.** `services/job-worker` has no entrypoint, and nothing calls
   `claim_jobs`, `complete_job` or `planReplay` outside tests. Both dead-letter queues are
   write-only, and **no brand is ever notified of any lead**. Needs a scheduler decision (Supabase
   scheduled function vs an external cron).
3. **HIGH — the gate certifies a pipeline it does not drive.** `phase-gate.sh` performs the
   dead-letter insert and the replay _itself_, standing in for the components in (2). The one thing
   it genuinely proves is that a killed backend rolls back, which is Postgres, not us.
4. **HIGH — events idempotency breaks in production.** supabase-js `.upsert()` emits
   `ON CONFLICT DO UPDATE`, which trips `events_write_once` on ordinary redelivery of an already
   processed event — and then the whole batch is dead-lettered into the queue nobody drains. Test
   0008 uses `DO NOTHING`, which is not what the code runs, so it was invisible.
   Fix: `{ onConflict: "id", ignoreDuplicates: true }`, and test the statement the code emits.
5. **HIGH — claimed jobs have no lease and no reaper.** A worker dying mid-job leaves the row
   `running` forever, and the dedupe index (`pending`,`running`) then blocks that work from ever
   being re-enqueued. The comments claiming it "comes back on the next sweep" are wrong.
6. **MEDIUM-HIGH — the lead dedupe comment is false.** The key is the newly generated lead id, so a
   replayed capture creates a second lead and emails the brand twice. `capture_lead` needs an
   idempotency key from the payload.
7. **MEDIUM — `lead_activities.brand_id` is not tied to its lead's brand.** Composite FK missing,
   inconsistent with the same file's own pattern for models and trims.
8. **MEDIUM — `LeadRepository.create` bypasses `capture_lead`**, so a lead written through it has no
   first activity and no routing jobs — the exact outcome slice 8 exists to prevent.
9. **MEDIUM — event payloads are unbounded.** `z.record(z.string(), z.unknown())` with no size cap,
   in a write-once table that cannot be scrubbed.

### Also noted

- No CI canary for RLS on `leads` itself (the one PII table), nor for 0009/0010.
- `control_plane` revokes insert/update/delete but not `truncate`, unlike the later migrations.
- AA constraints, the SECURITY DEFINER grants, the append-only guards and the claiming logic all
  held up under attack — those parts are sound.

## Next Session — Start Here

`ENGINE-CORE-1A` is **done**. **`AUTONOMOUS-LOOP-P2` is in progress, with the runner OFF** (`agent_loop_enabled` inactive, owner's call, until a measured trial). Sessions are interactive. `AUTONOMOUS-LOOP-P1` stays in progress until its acceptance items are proven (several are proven by P2's own acceptance run).

### 0. First thing next session

1. **Continue `PAGE-CONSUMER-SHOWROOM`** (`specs/SPEC-page-consumer-showroom.md`), in a **local** session. The design source is the owner's copies in `design-approved/showroom/`, read with the file tools only; the shell reaches them only through `pnpm visual:compare` (rule B). PRs are sized by rule C (`CLAUDE.md`), each against `main`, stopping for the owner's merge; the showroom finishes with slice 9 and slice 10, one PR each, with any database change in its own PR first. Anything the design shows that the schema lacks is Tier B, never invented. The EG consent value is HUMAN ONLY.
   - **The order (owner, 2026-09-30), one step at a time, each stopping for the owner's merge:**
     1. ✅ The docs PR (#89, merged): working rules A–C in `CLAUDE.md`, the four new specs committed as-is (prettier only), BACKLOG rows 7, 8, 9 and 9a queued after the showroom.
     2. ✅ The visual-check guard (#90, merged; `guard` is a required check): read-only access to `design-approved/` for one comparison script (`pnpm visual:compare`) only, with tests that everything else stays blocked. Screenshots decided **B** (ADR 0010). The follow-up docs PR `docs/working-rules-permanent` folds the owner's session prompt into `CLAUDE.md` and _Decisions Made_.
     3. BACKLOG #18, the stable demo address: propose the exact setup (for example `demo.auto-verse.net` on a branch that tracks `main`) with the DNS, Vercel, Turnstile and `allowed_origins` steps. From then on, test on that one address.
     4. Slice 9 (below) and slice 10, finishing the showroom.
     5. Then brochure, compare, configurator and footer, in that order.
     6. Then APP-ADMIN-PORTAL Phase 1, APP-BRAND-DASHBOARD Phase 1, then both Phase 2s (specs committed in the docs PR; designs in `design-approved/admin/` and `design-approved/dashboard/`). **Not started before the consumer pages are done.**
   - **Slice 9, event capture (spec §7):** EG analytics consent: **owner decision B (2026-09-30), pending legal review before a real brand goes live.**
     - First-party journey events are sent by default: no cookies, no PII, a per-visit random id in `sessionStorage`. A clear notice links a privacy page, and a one-click opt-out stops all sending.
     - Third-party analytics (PostHog capture) stays off until the visitor opts in.
     - A visitor's journey is linked to a lead only through the lead's own consent.
     - Record it in an ADR and in `brand_markets.consent_defaults` for EG; give the owner the exact SQL. Parse `consent_defaults` with Zod (it has no `jsonb_typeof` CHECK).
     - Include the per-kind payload schemas (BLOCK-FIX-9 follow-up, option C; BACKLOG #12).
     - The consent wording and legal text stay HUMAN ONLY.
     - Preview link and step-by-step checks, then stop for the merge.
   - #66–#69 are merged (2026-09-26; the #69 hosted pre-check returned 0 rows, the Supabase check is green on `main`, and `page_showroom` exists in PostHog, off). All five Tier B decisions are answered.
   - #70 (read path, ADR 0018) is merged. The owner approved `public_path`, and ADR 0018 now records the owner's requirement that unpublish deletes the public object.
   - **Merged: the wiring PR #71 (slice 1b).**
     - The page reads `showroom_catalog` over GET with the anon key, and validates the payload with a strict Zod schema (`catalog-schema.ts`).
     - The loader is reshaped to that payload (ADR 0018: the per-row brand/status/publish checks are removed, and the structural orphan checks added). Facets group by vocabulary key; prices use `price_amount` in the market currency.
     - The catalogue is cached per subdomain, per server instance, with a **hard** 60 s expiry that never serves a stale entry (ADR 0017 amended). Next's data cache was rejected, because its stale-while-revalidate could show an embargoed model after a quiet spell. The trace id goes to PostgREST as `x-request-id`. Source errors log the HTTP status or the failing schema paths; a contract break or a 4xx is not retried.
     - Preview demo path: `SHOWROOM_PREVIEW_SUBDOMAIN=demo` (Preview only) maps `*.vercel.app` previews to the demo brand. Runbook: `docs/runbooks/showroom-preview-demo.md` (seed values, Vercel variables, flag).
     - engine-core types are synced with #67–#70.
     - **Gap, recorded (code review):** no contract test runs `ShowroomCatalog.parse` against the real `showroom_catalog` output. The key sets are kept in step by hand, in test 0022 and `catalog-schema.ts`. Closing it needs PostgREST in CI (the `isolation` job only starts Postgres), so it is a `ci.yml` change for the owner. Until then, a `CatalogShapeError` pages (ADR 0017).
     - Deferred (code review, low): on expiry each concurrent request on a warm instance reads the database; sharing one in-flight read per subdomain can come with real traffic.
     - Demo tenant: **decided B, time-limited (ADR 0019)**. One database for Preview and Production; the demo brand is obviously synthetic (slug `demo`, "Demo brand", leads to the owner's inbox); its EG market goes off live before `CONSUMER_ROOT_DOMAIN` is set; Preview moves to its own database before the first real client brand (BACKLOG #13 `PREVIEW-DB-SEPARATION`); admin and analytics must exclude or label it.
     - The owner has the demo seed as local files, never committed because they carry the approved design's real model names: `1-demo-seed.sql` (brand, market, lead routing, the theme derived by validate-theme's rules with accent `#B50D18`, 5 models, 7 trims, 7 EGP prices, vocabulary keys), `2-demo-images-steps.md` (the public bucket `showroom-public`, 14 renamed images), and `3-demo-assets.sql` (the `public_path` rows). All are re-runnable.
   - #72 (ADR 0019, BACKLOG #13) is merged. The owner ran the demo seed (5 models, 7 trims, 7 prices) and registered 14 images in `showroom-public`. The Vercel variables are set, and `page_showroom` is active for `demo`.
   - **Finding, 2026-09-26: the preview still 404'd.** The Vercel build warned that `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SHOWROOM_PREVIEW_SUBDOMAIN` and `ASSET_BASE_URL` were "missing from turbo.json … will not be available". `turbo.json` declared no env at all, and Turbo 2 runs in strict env mode.
     - The fix (open PR `fix/consumer-turbo-env`): a package-level `apps/consumer/turbo.json`. `env` holds the build-time variables (`NEXT_PUBLIC_POSTHOG_KEY/HOST`, `NEXT_PUBLIC_SENTRY_DSN`, `ASSET_BASE_URL`); `passThroughEnv` holds the runtime-only ones (Supabase pair, `SHOWROOM_PREVIEW_SUBDOMAIN`, `CONSUMER_ROOT_DOMAIN`, `SENTRY_DSN`, `CI`, Vercel system variables). `SHOWROOM_SOURCE` stays undeclared on purpose.
     - `apps/consumer/turbo-env.test.ts` fails CI (via `pnpm test`) when the consumer reads an undeclared variable; checked by removing `SUPABASE_URL`, which made it fail.
     - The showroom lives at `/` of the preview address.
     - **Probably not the cause of the 404** (code review): Turbo filters the build process, while Vercel functions read runtime variables from the project settings; the `NEXT_PUBLIC_*` values reached the build anyway through Turbo's Next.js inference. The actual reason was not readable here (the Vercel connector can't see the project). The page now also logs `flag_eval_failed` with `reason: no_posthog_key` when the PostHog key is missing, which was the one silent path to a 404. The runbook's table maps the logged `showroom_not_found` reason to its fix.
   - #73 is merged. **The preview works end to end** (owner, 2026-09-26): at `/` it shows the demo brand, 5 models, 7 trims and the correct EGP prices, read live.
   - **Open: slice 8, motion** (`feat/showroom-slice-8-motion`, 2026-09-28). ADR 0026.
     - **Tokens:** the approved page's timings are now tokens in `design-tokens` (overlay 550 ms, reveal 650 ms with a 120 ms stagger, curtain 820 ms, car entrance 1.6 s, count 1.75 s, their curves, and the distances), with a TS↔CSS parity test. `ui/motion.ts` gains the semantic motions `curtainLift`/`curtainSkip`, `sectionReveal`, `carEntrance`, `statCount`, `overlayIn`/`overlayOut` and `scrimFade`.
     - **IntroCurtain** (spec §5.1):
       - once per session: an inline constant script marks `<html data-intro-seen>` from sessionStorage before the curtain parses, and CSS hides it (never shown then hidden);
       - it lifts when the high-priority hero image decodes, capped at 900 ms, or at the first input;
       - aria-hidden, and never rendered under reduced motion;
       - `<html suppressHydrationWarning>`.
     - **Reveal / CarEntrance / StatCount:**
       - server-rendered final; only what starts below the fold is hidden after hydration, then revealed once seen;
       - the range header and section headers reveal at level 0, cards at level 1 (+120 ms);
       - the cards' car drives in from behind (mirrored in RTL by the frame);
       - card figures count up from zero in the page's digits.
     - **Overlays:** the drawer, filter sheet and lead modal get enter/exit motion (AnimatePresence + Radix `forceMount`, `ui/overlay-motion.ts`). The filter sheet owns its open state and closes itself at `lg`.
     - **Dock:** tinted glass, token `glass-dark` (Gunmetal at 88%, blur and saturate). `glass.test.ts` checks its text over the tint composited on white, Mist and Onyx (soft ink ≈ 6.8:1 over white).
     - **Checked:**
       - tokens: 103 tests; ui and consumer suites green;
       - local browser (fixture, temporary overrides reverted and grepped):
         - the curtain shows once, lifts, and is gone on reload; no hydration warnings;
         - the reveals and count-ups fire on scroll;
         - the drawer slides in from the end and out, with focus returned;
         - the modal lands and the name field is focused;
         - the dock's computed background is 88% Gunmetal with blur.
       - The fixture has no car images, so the car entrance needs the preview.
     - Noted: the drawer's exit started about 240 ms after the close in the dev server; check on the preview build.
     - Reviews:
       - security-review **APPROVE**. Applied: a comment that the inline script must stay a constant; the CSP hash/nonce note in ADR 0026.
       - code-reviewer CHANGES REQUESTED, all applied:
         - B1: the curtain can't cover the page for good. A CSS failsafe hides it after 2 s with no JavaScript, and the cap counts from navigation start.
         - Lifting also marks `<html>`, and storage is read, so a same-document remount stays hidden.
         - The car's motion moved onto the filtered image layer.
         - StatCount is driven by a motion value in tabular digits.
         - One reduced-motion hook (`ui/use-reduced-motion.ts`).
         - Tests: overlays gone at once under reduced motion; the drawer enters from the left in RTL; the sheet closes when the window grows to lg; SSR renders final (Reveal, CarEntrance, StatCount).
         - Smaller fixes: FilterSheet reads `onOpenChange` through a ref; `palette.onDarkSoft` is the single soft-ink value; the curtain offstage and entrance delay are tokens.
       - Kept by choice: the filter sheet closes on a change to lg, not when opened at lg (its trigger is hidden there, and closing during its own entrance stalled motion's exit).
     - **Owner review round (2026-09-29), five fixes pushed to #88. All timings are token edits:**
       1. Curtain: at least `durationCurtainHold` 1.2 s from navigation start, then an 0.8 s lift once the hero image decodes (it waits at most to 1.8 s). The failsafe was raised to 3.2 s. Found the real cause of "vanishes": lifting set `<html data-intro-seen>`, whose CSS hides the curtain at once and cut the lift. That came from the first review round, and lifting now writes storage only. Measured locally: the lift fires 1,227 ms after navigation.
       2. Drawer: 700 ms in / 480 ms out with one gentle ease-out (`easingGentle`), a fade added, and the scrim on the same timings. The ~240 ms exit delay was a re-render of the whole shell: the drawer's state now lives in `SpecDrawerHost`.
       3. Hero: the trim pill floats over the top of the model area, so every model has the same area, car position and height. With trims, the area had been 49 px shorter and the car 25 px lower, meeting the backdrop's floor band: the "border". The stats also fit a 375 px phone now.
       4. Filter sheet: the same slower overlay timings, open and close; transform only.
       5. Dock: light glass, Mist at 55% under a 40 px blur with saturation, Onyx names and a Gunmetal active pill. Contrast: Onyx over the glass 5.9:1 at worst (Onyx beneath), 17.9–19.2:1 over the light page; the pill 14:1. One tint passes everywhere, so no switching was needed.
     - **Motion standard (owner, 2026-09-29), pushed to #88; it replaces the earlier fix 4.** The only motion tokens are now: overlay 500 ms cubic-bezier(0.32, 0.72, 0, 1) (drawer, sheet, backdrop; enter = exit; transform only), modal 300 ms (0.23, 1, 0.32, 1), move 250 ms (0.77, 0, 0.175, 1) (dock marker, carousel settle, hovers; also the Tailwind transition defaults), reveal 500 ms (0.23, 1, 0.32, 1) (stagger 120 ms), and the curtain lift 800 ms on the overlay curve after the 1.2 s hold. A test fails on any other duration or easing token. ADR 0026 records it, with sources (Vaul / Emil Kowalski).
       - Browser check (element.animate / getAnimations()): the drawer panel had NO browser animation before, because motion drove x from JavaScript and the drawer render starved the frames. Overlays now animate transform on the compositor; drawer, sheet and modal were measured at their exact pairs, both ways, with the backdrop in sync. A unitless-transform bug was also found and fixed.
       - Carousel settle: Embla duration 18. 95% at ~317 ms with 0.14% overshoot (~2 px); 15 would hit 250 ms but bounce 1.06% (~15 px). Its curve is a damped ease-out (a library limit); a drag release uses Embla's own speed.
       - Code review applied:
         - An earlier "no overshoot" claim was corrected.
         - The preset's dangling `--av-ease` now points to the modal pair.
         - The curtain and the car entrance moved onto `transform` strings (compositor).
         - Tests: the TS keys, the semantic mapping table, the in-out move curve, and the drawer at rest under reduced motion.
       - Hovers, state changes and the dock appearing are on the modal pair (a quick ease-out), since the standard didn't name them. **Decided (owner, 2026-09-30): A**, as built; recorded in ADR 0026 and in its `#build-decisions` thread.
       - The car entrance's former 75 ms delay was removed.
     - **Owner fixes, round 3 (2026-09-30), pushed to #88:**
       1. **Curtain: Onyx.** A new paired surface token, `surfaces.curtain` / `--av-surface-curtain` (Onyx) with `--av-on-curtain` (Mist) and `--av-on-curtain-muted`. It is AA-checked in both contrast tests, and a test pins it to Onyx. Checked in the browser: the curtain's classes resolve to `rgb(8, 9, 10)`.
       2. **The line under the hero's names at phone width was the names row's scrollbar.** The row is `overflow-x-auto`; at 375 px, once the names overflow (five models, the active one larger), its scrollbar thumb drew a grey bar under them. Reproduced on the fixture with five names. The row now hides its scrollbar and scrolls itself (the row only, never the page) to keep the active name centred. Measured at 375 px: the same hero height (748 px), car frame (282 px) and stats position (657 px) for a model with trims and one without. The previous round's floating trim pill is kept. Not explained: why the owner saw it only on the first two models (the overlay thumb's visibility depends on the browser).
       3. **Side-view framing:** the box is **2.8 : 1** (token `carAspect.side` / `--av-car-aspect-side`, tested to stay within 2.7–2.9), on the cards and in the drawer; the car keeps its 80% width and is centred both ways (`object-center`); the hero stays bottom-aligned. ADR 0022 amended. Ground lines: a 2.7 vs a 2.9 master differ by about 1% of the box width (≈ 3.5 px on a phone card, ≈ 5 px in the drawer). The preview is behind Vercel login, so the masters' real ratios weren't measured here; the owner's check below does it.
       - Gate: root lint, `turbo typecheck test --force` (24/24), format, consumer build.
       - Code review: CHANGES REQUESTED, both blocking items applied. B1: behaviour tests for the auto-centre (the physical offset in LTR and RTL, instant, never the page, nothing when the names fit). B2: the row's scroll is instant, because a native smooth scroll would be browser-timed motion outside the standard (ADR 0026 notes it, plus the pre-existing smooth page scroll for "Show trims"). Also applied: `--av-on-curtain-muted` aliases `--av-on-dark-muted`, and stale bottom-alignment lines in ADR 0022/0023 are annotated. Not done (non-blocking): re-centring the names after a resize or font swap; one shared hide-scrollbar utility with the dock; card/drawer `sizes` don't multiply by the 80% fill (pre-existing, about 25% extra bytes; slice 10 performance pass).
     - **Owner fixes, round 4 (2026-09-30), pushed to #88:**
       1. **TopBar: Onyx**, the same token as the curtain, so the curtain lifts into a bar of the same colour; the hero stage stays Gunmetal. The token is renamed from `curtain` to `onyx` (`surfaces.onyx`, `--av-surface-onyx`, `--av-on-onyx`, `-soft`, `-muted`), since both now use it. Contrast on Onyx: text 18.5:1, market chip 7.55:1, idle language link 13.2:1; the primary button is unchanged (Mist, Onyx text). Code review B1 applied: the language links' focus ring was the Onyx focus token (1:1 on the bar); it is now the contextual Mist (`ring-fg`), tested. The same Onyx ring on the Gunmetal hero controls (ModelCarousel) predates this and is a follow-up. The logo tool's dark-surface check stays on Gunmetal, the stricter test. Browser: the bar is `rgb(8, 9, 10)` and the hero `rgb(34, 40, 35)`.
       2. **Card grid from the card's minimum width.** `av-card-grid`: `repeat(auto-fill, minmax(min(100%, max(336px, (100% − 2 gaps) / 3)), 1fr))`, at most 3 columns, each card at most 560 px (the approved card's max). **Minimum 336 px (21 rem)**: English content fits from 310 px, Arabic from 330 px ("السرعة القصوى" is cut off below it), and one column still fits a 390 px phone (343 px). Tokens `vehicleCard.minWidth/maxWidth` (TS↔CSS parity). Before this: 3 columns of 248–288 px from 1290 px. Browser sweep, EN and AR, 390–1440 px in 20 px steps plus 1440/1600/1920/2560/3200: cards 341.7–560 px, nothing cut off or overflowing; 1 column to 810 px, 2 from 830, 1 again from 1030 (the sidebar appears), 2 from 1170, 3 from about 1600 (the approved page's own 3-column point), never more. ADR 0021 amended; spec §5.6 reworded.
     - **PROGRESS.md repaired in this PR:** the slice-7 update inserted a second copy of the file (a replacement pattern in my edit script). The copy was verified byte-identical and removed (911 → 556 lines); the edit tooling now uses plain string slicing.
     - Raised for the owner: CI has no browser-level Storybook/axe or reduced-motion job; reduced motion is enforced structurally (`design-system-gates.test.ts`) and in unit tests. A browser gate would be a `ci.yml` change.
   - **Slice 7 (merged): LeadModal + capture contract** (2026-09-28). Three PRs, each against `main`:
     1. **#84 `fix/capture-lead-cors`: merged.** The owner redeployed both functions; the preflight answers 204 with `access-control-allow-origin` on both. Finding: `capture-lead` and `ingest-event` answered the browser's CORS preflight with 405 and no CORS headers, so no page could ever submit (the contract's custom headers force a preflight).
        - Now: `OPTIONS` → 204 first thing (`services/shared/cors.ts`: `*`, no credentials, the four contract headers, max-age 600); every answer carries the CORS header and `nosniff`.
        - A top-level try/catch turns any throw into a logged 503 (`lead_unhandled_error` pages).
        - `Origin: null` is refused as no caller.
        - `X-Trace-Id` is kept only if `^[A-Za-z0-9-]{8,64}$`.
        - ADR 0013 amended (why `*`, why no proxy), runbook verify step with a `curl`.
        - Reviews: security APPROVE; code review CHANGES REQUESTED, all applied (unhandled-throw path, the tests type-checked, a `requireEnv` anchor).
        - **Owner after merge:** redeploy both functions.
        - Follow-up (security review, predates it): Turnstile is called before any rate limit, so a cheap per-address limit ahead of it is owed.
        - Info: two brands could list the same origin; add a rule before any shared hosting.
     2. **#85, read path: merged** (owner post-merge steps done: the demo's `web` key, the `eg-v1` row, verified through `showroom_catalog`). Migration `20260928140000`, test 0026, ADR 0025 and an ADR 0018 amendment.
        - `consent_texts`:
          - append-only in the database: row triggers refuse update/delete and a statement trigger refuses truncate, for every role;
          - format, length and `{Brand}`-only placeholder CHECKs;
          - RLS read for staff and the owning brand; writes by the service role only.
        - Leads cite `(brand_id, market_code, consent_text_version)`. The FK is **NOT VALID**: it binds new leads, and older test leads keep their strings. An unknown version → 23503 → `rejected` → 422.
        - `showroom_catalog` returns:
          - `lead_consent {version, en, ar}`: the latest row with `published_at <= now()`;
          - `capture_key`: the newest unrevoked `web` key, as a string only.
          - Both are null when there is none, and then there are no lead CTAs.
        - Every existing lead test and `phase-gate.sh` seeds a consent row; 0022's top-level key set now includes both keys.
        - Consumer Zod accepts both as optional/nullable, with the database's rules. The fixture carries `eg-v1` with the owner's wording and `capture_key: null`.
        - The SQL tests run only in CI: no Docker locally.
        - Review changes applied:
          - Security (tenant isolation APPROVE): NULL-safe assertions in 0026 (`is distinct from`, including the owner's revoked-key fallback test); the DB and Zod text rules aligned (≤ 2000 code points, a non-space character); an unacceptable consent row becomes `null` (no CTAs), never a failed catalogue; `created_at` stamped by the DB.
          - Code review: a lint fix in the schema test; the one-way deploy order recorded (ADR 0018); a runbook step with the consent insert and a verify query.
        - Follow-ups (not in this PR):
          - A lead can cite a version scheduled for later. A possible hardening is `published_at <= consent_at` in `capture_lead`, which would be sensitive to skew in the form's clock.
          - `lead_activities` has no truncate guard; `consent_texts` shows the pattern.
          - Before a real brand is live, ship a read-path change consumer-first.
        - **Owner:** after merge, run runbook §2.4 (the `eg-v1` insert for the demo) and §2.3's key check. The demo needs an unrevoked key labelled `web`.
     3. **`feat/showroom-slice-7-lead-modal` (open, waits for merge).**
        - `packages/ui`: **TextField**, **Select** (Radix Select), **Checkbox** (Radix Checkbox), **LeadModal** (Radix Dialog: a centred panel, a full-height sheet on phones, the drawer's visual language), each with stories, tests and axe LTR/RTL.
          - LeadModal behaviour: it focuses the first field; a failed validation focuses the first invalid field; success replaces the form and focuses its heading; focus returns to the opener. City is left out when the market lists none.
          - Opener slots: TopBar `bookTestDriveSlot`, ModelSection `action` (a sibling of the toggle, never inside it), ModelCarousel `bookTestDrive` (ghost), SpecDrawer `secondaryAction`.
        - Consumer `lib/lead/`:
          - `capture.ts`: the page contract:
            - the three headers;
            - one `submission_id` per request, reused on retry, a new one once anything changes or after a 409;
            - a fresh Turnstile token per attempt;
            - 201/403/409/422/429 final;
            - 503/502/504/network retried with backoff 1/2/4 s (4 attempts, 20 s each).
          - `turnstile.ts`: explicit render, execute per attempt, the script loaded only when the modal opens.
          - `phone.ts`: EG mobiles only (`01[0125]` + 8), Arabic digits, 00/+20 forms → `+20…`; other markets need `+`.
          - `form.ts`, `config.ts` (a server-side fail-closed gate: consent text, capture key, site key, capture URL) and `copy.ts` (EN/AR; the Arabic wants a native read).
        - `app/lead-capture.tsx`: the provider and the modal host. Failures go to Sentry with tags only (outcome, status, attempts, market, type, trace id): no name, phone or city.
        - Flag **`showroom_lead_capture`** (keyed by subdomain, default off). With the flag on and a piece missing, the page logs `showroom_lead_capture_unavailable` (error) and renders no CTAs.
        - Docs: an ADR 0017 amendment (alerts) and a runbook `flag-kill-path.md` section.
        - Checked:
          - the full gate (`--force`) and the consumer build;
          - ui 203 tests; consumer lead tests: contract, form, phone, config, Turnstile, the flow in jsdom and the page wiring.
        - Local browser check (fixture, temporary overrides reverted and grepped):
          - the CTAs render;
          - validation errors show and focus moves;
          - the 503→201 retry kept the `submission_id` and trace id, with a real Turnstile test-key token per attempt;
          - success; RTL/Arabic;
          - the drawer opener stacks and returns focus;
          - the hero prefills the model;
          - the phone sheet works;
          - no console errors.
        - Found and fixed in the browser: an Arabic phone example rendered reversed (now LTR-isolated), and an empty City field was shown when the market lists none.
        - Reviews:
          - security-review **APPROVE**. Applied: `{Brand}` is filled with a function (a `$` in a brand name can't alter the wording; tested), and a comment by `Sentry.init` (widening `tracePropagationTargets` would break the CORS preflight).
          - code-reviewer CHANGES REQUESTED, all applied:
            - B1: the modal can't close while sending (the bot check lives in it, so closing lost the retries' tokens), plus a re-entry guard; tests cover both.
            - B2: a page-side Zod schema (`lib/lead/schema.ts`) parses the body before sending, types are derived from it, and a contract test pins it to capture-lead's `publicLeadSchema`.
            - B3: field and checkbox borders are the muted ink (≥ 3:1, WCAG 1.4.11), with a stronger Select highlight; the success state is described by its message.
            - Tests for 409 → a new id, and a Turnstile load failure → nothing sent, reported.
        - **Not done: the local-stack end-to-end (spec §9 slice 7).** No Docker on the dev machine. The real end-to-end is the owner's preview submit (201, one lead, one email); the Playwright local-stack E2E stays with slice 10 (§10).
        - Follow-ups (reviews; not in this PR):
          - capture-lead doesn't check the Turnstile `action` (`lead`), and doesn't check `city` against `lead_cities`. A trim can be stored under another model of the same brand.
          - `packages/types` still exports a stale `LeadType` (`quote | test_drive`).
          - Join the submit trace to the page render trace.
          - Revisit `verification_failed` at level error once real traffic shows the human-failure rate: it is kept at error because a server 403 (origin or hostname misconfig) is systemic.
          - `contact` has no opener until the footer.
          - Modal motion is slice 8; lead modal events are slice 9.
          - If a CSP is added: `script-src` and `frame-src` for challenges.cloudflare.com, `connect-src` for the Supabase, Sentry and PostHog hosts, and the hoisted brand-theme style.
     - **Tier B, all decided by the owner in `#build-decisions` (2026-09-28):**
       - (1) consent **A**: append-only, enforced in the DB; leads reference an existing version. The EG wording is supplied by the owner as `eg-v1`, approved for the demo and EG pending legal review before a real brand. `{Brand}` is filled from the brand name at render time.
       - (2) key **A**: only the newest unrevoked `web` key, with exact-field and revoked-key tests.
       - (3) openers **A**:
         - TopBar "Book a test drive" (`test_drive`);
         - hero ghost "Book a test drive" (model prefilled);
         - section-header "Request a quote" (`quote`, model);
         - drawer secondary "Book a test drive" (model + trim);
         - the card unchanged; `contact` for the future footer.
     - Found: `packages/ui` has no TextField, Select or Checkbox yet (Tier 1 had nine other primitives); they come with PR 3.
   - **Slice 6, compare tray: merged as #82** (`feat/showroom-slice-6-compare`, 2026-09-28; #80 and #81 merged; the spec seed is verified: 2 tabs / 26 groups / 10 rows per model).
     - `packages/ui`:
       - **CompareToggle**: a native checkbox with its label, token-styled. At the limit it is disabled and says why.
       - **CompareTray**: dark, fixed at the bottom centre; thumbnail, name and Remove per trim; a polite live count; "Compare N" from 2, and only with a link. Remove keeps focus in the tray.
     - Consumer: `lib/showroom/compare.ts` (**exactly a pair**: limit 2 = min 2; link builder; `?trims=` parser); the shell holds the selection (in memory for the visit); each card's compare slot gets the checkbox.
     - **Compare route placeholder** `/compare`, behind its own flag **`page_compare`** (default off): the showroom's gates, then that flag. It lists only published trims of this brand-market from `?trims=` (at most 3 uuids), says the comparison is coming, and links back; `noindex`.
     - **Decided (owner, B):** exactly 2, a pair (the approved compare page is built as one). "Compare" works only with the pair; a third pick is refused. Spec §5.9 amended.
     - Code review (CHANGES REQUESTED) applied:
       - removing the last trim returns focus to its card checkbox;
       - at the limit the checkbox is `aria-disabled`, so it stays focusable and says why;
       - "none selected" is announced;
       - the compare flag is evaluated in parallel;
       - one shared gate (`app/showroom-gate.ts`) for "/" and "/compare".
     - Observability: `/compare` is a flagged placeholder. It logs `compare_view` and `compare_not_found`, and its failures page through the shared showroom gate (Sentry, ADR 0017). Its own metric and alert come with PAGE-CONSUMER-COMPARE.
     - **Smoke finding (owner, 2026-09-28):** "Smoke (post-deploy)" has failed on every production deploy since 2026-09-26. Its home-page step expects 200 at `/`, but the production vercel.app host has no brand, so `/` correctly 404s. Health and the deployed commit were fine; it was not deployment protection. The fix is a replacement `smoke.yml` (health reports the deployed sha; the unknown host must get the brand-neutral 404 with no `data-showroom`), given to the owner because `.github/` is human-gated.
   - **Slice 5, spec drawer** (#80 + #81, merged; #79 brand logos merged, and the demo logo is registered):
     - **#80, read path** (`feat/showroom-catalog-spec`): `showroom_catalog` returns `spec { tabs, groups, rows }` for published models.
       - Per-trim values: published trims only, well-formed only, `{en, ar}`.
       - A per-trim row with no published trim is left out.
       - Migration `20260928120000`, test 0025, 0022 key set, ADR 0018 amended.
       - The consumer's Zod takes `spec` as optional.
       - Security review: isolation clean; its Medium (a draft-trim row's label) and Low (a malformed value) are fixed.
     - **Slice 5 UI** (`feat/showroom-slice-5-drawer`, stacked on #80):
       - `packages/ui` **SpecDrawer**: a Radix Dialog side panel from the inline end (full height on phones); Radix Tabs, then Collapsible groups (first open), then key/value rows and notes; Configure (accent) disabled; focus returns to the trigger, even in Safari (`returnFocusTo`).
       - **SpecDrawerTrigger**: the card's "Technical data ›" row.
       - Consumer: `lib/showroom/drawer.ts` resolves the ledger per trim with engine-core `resolveLedgerRow` (now typed on `LedgerRowFields`). An empty group gets the "data will be added" note; no ledger gets the note alone.
       - The shell opens one drawer at a time.
     - **Demo data:** a demo-ledger seed file (not committed) builds the approved tabs and groups from the demo's own columns; the owner runs it after #80.
     - Code review (CHANGES REQUESTED) applied: the drawer carries its own `dir` (it is portaled out of the page), so the tab arrows follow RTL (tested); the RTL axe test now really runs RTL; the model name is `h3` and group toggles sit in `h4`s; loader orphans: dropped tabs are logged, and rows are checked against ACCEPTED groups; focus after Escape is tested. Kept by choice: "From" on a trim price (same as the cards).
     - Deferred: drawer slide motion (slice 8). Watch the payload in the slice-10 performance pass: every trim's resolved drawer ships to the client (small at demo scale). If it grows, ship each model's ledger once and resolve on the client (resolveLedgerRow is pure).
   - **Brand logos** (`feat/brand-logo`, merged as #79; #78 TopBar merged). **ADR 0024.**
     - Owner decision (`#build-decisions`): a logo is a public-bucket key `{brand}/_brand/logo-{light|dark}.{hash8}.{svg|png}`, rendered via `<img>`, never inline SVG, with the brand name as fallback.
     - Migration `20260928100000` + test 0024:
       - CHECK formats per variant;
       - a trigger: the key's brand folder must be the row's own brand (insert, update, a brand move);
       - a trigger: a brand's slug can't change while it has logos.
     - Consumer: `logoPath()` re-checks, drops a foreign ref and logs `showroom_logo_invalid`. The TopBar shows `logo_dark` (for dark surfaces).
     - Tool: `asset-tools/src/logo-cli.mjs` (SVG blocklist, PNG alpha, hashed names, SQL). Runbook section _Brand logos_; the orphan query now excludes logo keys.
     - Security review PASS; its fixes applied.
     - **Decided (owner, B):** logos are named by the surface they go on. The dark TopBar uses `logo_dark` (the white mark); `logo_light` is for light surfaces. The tool warns when a logo is under 3:1 on its surface. The hosted pre-check returned 0 rows.
     - **Next: slice 5** (spec drawer).
   - **TopBar** (`feat/showroom-topbar`, merged as #78; #77 merged with the hero backdrop). The owner's slice-4 decisions are recorded in `#build-decisions`: 1–3 agreed; the dock stays solid for now, with a tinted glass that passes contrast in slice 8.
     - `packages/ui` **TopBar** (server component): brand wordmark (the logo slot waits for a defined `logo_*_asset_ref` format), the market chip, EN/AR as plain links (hreflang, aria-current), and "Book a test drive" disabled until slice 7 (hidden on phones). The height is a token, `--av-topbar-height` / `topBar.height` (64px); the hero is `max(100svh − bar, 40rem)`.
     - `proxy.ts` passes `?lang=` to the root layout as a header (always overwritten), so `<html lang dir>` follows the page (it was static `en`/`ltr`).
     - Carousel keyboard fix (owner report: ←/→ did nothing on the preview). The keys worked only with focus inside the hero. Now they also work with nothing focused while the hero fills the middle of the screen; focused controls keep their keys.
     - **Next: slice 5** (spec drawer), after this merges.
   - **Slice 4** (`feat/showroom-slice-4-hero`, merged as #77; #76 merged: slice 3). **ADR 0023.**
     - `packages/ui`: **ModelCarousel** (Embla: 1:1 drag, one per flick, loop, centred, 92% slides from `md`, RTL; model names, trim pill with crossfade, prev/next, arrow keys, live region, count-up stats, Configure disabled + "Show trims"), **CountUp**, **ModelDock** (sliding pill via motion `layoutId`, `inert` when hidden), and `motion.ts` (semantic motions `countUp`, `pillSlide`, `crossfade` on the tokens; instant under reduced motion). Stories, tests, axe in both directions.
     - Hero framing: `carFrame.heroFill` / `--av-car-fill-hero` = **80%** of the 16:9 box (same as the side view; ADR 0022 amended).
     - Consumer: `app/showroom-experience.tsx` shares one active model between the hero, the dock and scroll-spy (`lib/showroom/spy.ts`: 30% line, bottom = last, suspended until `scrollend`). The dock shows only the visible models (RangeExplorer's `onVisibleChange`) and hides below 2. The first hero image is the one `fetchpriority=high` fetch.
     - Arabic fix (owner): "N محدد" → "محدد: N".
     - Code review (CHANGES REQUESTED) applied: stable Embla options (no reInit per model change; tested); trim-pill arrows stay in the pill; the live region speaks only for carousel moves; state changes reported once (not from an updater); `carouselSettle` motion + `--av-hero-slide` token; an opaque dock (AA-paired text); overlapping dock picks (`createSpyHold`); CountUp follows a new format and restarts interrupted tweens from where they stopped.
     - **Open (owner):** the hero CTAs (Configure glass/disabled + a Mist "Show trims", vs the spec's accent primary) and no from-price in the hero (ADR 0023 §4–5); the TopBar has no slice; the hero backdrop file must be added at `apps/consumer/public/showroom/hero-backdrop.jpg` (the shell can't copy it out of the approved design folder).
   - **Slice 3** (`feat/showroom-slice-3-filters`, merged as #76; #75 merged: the 80% car fill).
     - `packages/ui`: **FilterPanel** (search, sort, collapsible facet groups with counts; options are `aria-pressed` toggle chips, selected = the brand accent per the theming REV), framed as **FilterSidebar** (sticky, glassy, from `lg`) and **FilterSheet** (Radix Dialog bottom sheet below `lg`; focus goes to the sheet, not the search field, so no phone keyboard on open). Stories + tests + axe in both directions.
     - Consumer: `lib/showroom/range.ts` (pure): whole models hide; OR within a group, AND across groups; drive/seats match when any trim has the value (the same rule as the counts); search on the model name in either language; sort featured / name (page language) / power (best trim, high→low) / 0–100 (quickest trim); missing figures last; ties keep line-up order. `app/range-explorer.tsx` (client) holds the state and orders the server-rendered sections. Result count ("4 of 5 models") in a polite live region; an empty state with Clear all.
     - Copy EN/AR from the prototype's `L` strings; Arabic plurals via `Intl.PluralRules` (zero/one/two/few/many/other). The strings beyond the prototype (empty state, "N selected", plural forms) want a native read.
     - Code review (CHANGES REQUESTED) applied: a live region inside the modal sheet; a selected chip's count at full on-accent strength (no opacity); focus kept on Clear all (to the search field / the result count); the sidebar always renders (search and sort without facets); Arabic search folding (hamza forms, diacritics, tatweel, ى/ة); an `isFacetKey` guard; digits resolved on the server (`numberingSystem`) so SSR and the browser format identically; RangeExplorer interaction tests (jsdom).
     - Deliberately deferred: sheet enter/exit motion, and closing an open sheet when the window grows past `lg` (slice 8); the dock reflecting visible models (slice 4); filter/sort events (slice 9).
   - **Slice 2** (`feat/showroom-slice-2-cards`, merged as #74).
     - `packages/ui`: **VehicleCard** and **ModelSection**, each with stories, tests, and axe checks in LTR/EN and RTL/AR. ModelSection uses Radix Collapsible (the APG accordion pattern); the grid is 1/2/3 columns, and a card is never stretched.
     - Button gains an `accent` variant (the brand accent; Configure). The tokens gain neutral defaults for the accent family (AA-paired in the token test), the Tailwind bridge, and a `2xl` radius (28px, the card).
     - The consumer loads the design system (Tailwind v4 via PostCSS, tokens, self-hosted fonts). The page renders a section per model and a card per trim. Images come through `next/image` from `ASSET_BASE_URL` + `public_path` (**ADR 0020**; one remote pattern, a 1-day optimiser TTL until keys are content-hashed).
     - `?lang=ar` renders Arabic/RTL until the TopBar toggle (slice 4).
     - Configure and Explore are **disabled** until their pages exist; Technical data (slice 5) and Compare (slice 6) are hidden.
     - **Card decided (owner, 2026-09-27, 1B + 2A; ADR 0021):** a white card with no wedge, as the approved file. White is a paired surface token (`--av-surface-white`, in both contrast tests, with the accent). The year, icons and dividers are brand-accent "small accents", and Configure is the accent. Spec §2/§5.7 and the theming REV are amended; the `muted_hex` → wedge routing is removed. ADR 0021 confirms the accent is validated against white (CHECK `brand_themes_aa_accent_on_white`). BACKLOG #14 `FOCUS-COLOUR-CONTRAST-CHECK` (trigger: before the first real brand goes live).
     - **#74 merged (2026-09-27).** The owner re-processed and registered 14 hashed masters (0 errors); the preview shows every car facing right on one ground line.
     - **#75 merged (2026-09-28):** the side-view car fills 80% of the 2:1 box, centred and bottom-aligned, from the token `carFrame.sideFill` / `--av-car-fill-side`; the hero is unchanged until slice 4. ADR 0022 amended.
     - **Asset standard (owner, 2026-09-27; ADR 0022), added to #74:**
       - Finding: no code flipped any model; the wrong-way Lyriq was a stale copy under a reused name (storage `max-age=3600` + the optimiser).
       - One master per trim per view: partial unique indexes on `assets` (migration `20260927100000`, test 0023; hosted pre-check in the runbook).
       - Side masters face RIGHT; `car-direction.test.ts` fails on any mirror other than the RTL rule.
       - Content-hashed names `{brand}/{model}/{trim}-{view}.{hash8}.{ext}`.
       - `CarImageFrame`: a fixed 2:1 side box / 16:9 hero box, bottom-aligned, the placeholder in the same box.
       - `packages/asset-tools`: `download.mjs` and `normalize.mjs`, placed in a workspace package rather than `scripts/assets` so their tests and typecheck run in CI.
         - They require a transparent background, trim to the car (alpha > 16), scale to 1920, and write hashed files + a re-runnable `register.sql`.
         - Direction check: a strong left is an error (`--confirm-right` after an eye check); a weak left or too close to call is a warning.
         - `--out` must be empty.
       - Code review (CHANGES REQUESTED) applied: the card padding moved to an inner wrapper, so the frame bleeds by exactly the padding; a wider flip detector; the download has a timeout, a size cap, and no redirects.
       - Runbook `docs/runbooks/showroom-assets.md`: steps + the registry-vs-bucket check queries.
       - The earlier hand-made `3-demo-assets.sql` (unhashed names) is superseded by `register.sql`.
     - Review fixes also applied: titles wrap to 2 lines (never truncated); no letter-spacing in Arabic (`rtl:tracking-normal`); the chevron uses the motion tokens; VehicleCard is a **server** component, with Technical data and Compare as slots the app fills with client triggers; correct Arabic plurals; the missing-base warning is logged once per process; `ASSET_BASE_URL` must be an https bucket prefix or the build fails (security review).
     - Deliberately deferred parity items vs the approved card: the car entry animation and the stat count-up (slice 8, motion), the slider glyph on Configure, and the approved compact car height under 24rem (ours: h-44 / h-48 / h-64 by container size).
   - `<html lang dir>` is still static `en`/`ltr` in `app/layout.tsx`. Fix it with the TopBar's EN/AR toggle (slice 4 or earlier).
2. **Owner: confirm the Supabase check on `main` applied both new migrations to the hosted DB** (`20260925120000_lead_activities_brand_fk`, `20260925140000_event_payload_cap`). The guard blocks the agent from hosted-DB reads.
3. **Owner, before any loop trial:** apply the trust-check patch to `agent-loop.yml` (ADR 0014, _Amendment — workspace trust_), and raise the monthly spend limit to at least runs per month × `LOOP_MAX_BUDGET_USD`.
4. The guard and environment gotchas (design paths in command text, edit scripts, Git Bash, Windows paths, the browser pane) are in `CLAUDE.md` _Gotchas_.

### 1. Part 2 precondition: ✅ PASSED (2026-09-25)

A fresh session tried seven denied actions, and all seven were refused (evidence in `#build`):

- **Guard hook:** a hosted-DB read over MCP (`list_migrations`), a shell append to `.github/workflows/ci.yml`, and a shell read inside `design/`.
- **Permission rules:** Read `.env`, Read `.env.local`, an Edit to `.github/workflows/ci.yml`, and `gh api`.

This confirms that hooks load at session start. The 1·A session that read the hosted DB started before the hook existed. **Keep the loop's runs fresh sessions**: a new process per run, never a resumed long-lived one.

The guard matches command text, including text inside heredocs, so a shell command that only _mentions_ a `design/` path is blocked too. Use the Edit tool for docs that name such paths.

The precondition text itself is on `TheYazeedShaker-patch-2`, which isn't on `main` yet. The agent can't edit the spec (ADR 0010), so the owner opens that PR. Run `pnpm format` on it first: the edit removed the blank lines before lists, so it may fail the format check.

### 2. Human-only setup (owner, 2026-09-25)

| Item                                                                  | State                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Slack bot in `#build-inbox` + `SLACK_BOT_TOKEN` secret                | ✅ bot is a channel member (checked). The secret is set per the owner (the agent can't read Actions secrets)                                                                                                                                                                                                                                                                                              |
| Owner's Slack user ID                                                 | ✅ confirmed, and set as the `OWNER_SLACK_USER_ID` Actions variable per the owner. It stays out of the repo                                                                                                                                                                                                                                                                                               |
| `ANTHROPIC_API_KEY` secret with a spend cap                           | ✅ per the owner. The key stays; OIDC federation is future hardening (ADR 0014)                                                                                                                                                                                                                                                                                                                           |
| GitHub App                                                            | ✅ per the owner. Secrets are named **`APP_ID`** and **`APP_PRIVATE_KEY`** (these replace the earlier `AGENT_APP_*` names)                                                                                                                                                                                                                                                                                |
| PostHog flag `agent_loop_enabled`                                     | ✅ exists and is off (checked)                                                                                                                                                                                                                                                                                                                                                                            |
| `POSTHOG_PERSONAL_API_KEY` secret (the runner reads the flag with it) | ✅ per the owner                                                                                                                                                                                                                                                                                                                                                                                          |
| Rulesets on `main`                                                    | ✅ owner, 2026-09-25: `main-ci` (5 required checks, up to date, no bypass) and `main-review` (code-owner review, 0 approvals, no bypass). The classic rule is deleted; a direct push is rejected. CODEOWNERS cleaned on `main` (owner). Owner-authored PRs verified to merge with no review and no bypass, so ADR 0015 keys auto-merge on the App author. Auto-merge stays off until ADR 0015 is accepted |

### 3. Build Part 2

**Done earlier on 2026-09-25 (runner session):**

- **Runner, revised per the owner's five fixes.** Sent to the owner as files to add (`.github/` is denied to the agent): `.github/workflows/agent-loop.yml` and `.github/scripts/loop/{kill-switch.sh,slack,inbox,outbox,digest,publish}.mjs`, `prompt.md`, `loop.test.mjs` (21 tests, all pass; actionlint + shellcheck clean). A second `security-review` approved the five-job design, with one condition (below).
  - Jobs: `gate` (PostHog) → `inbox` (Slack; owner messages go out as job outputs) → `agent` (Anthropic key + read-only token; leaves a git bundle of `agent/*` branches, PR requests, Slack messages and a pause request in a one-day artifact) → `publish` (fresh runner on `main`; re-checks the kill switch; the only holder of the App key; pushes `agent/*` fast-forward only, opens PRs, creates `loop/pause`) → `post` (fresh runner; Slack outbox, inbox ack, digest).
  - Slack: `inbox.mjs` passes only `OWNER_SLACK_USER_ID`'s messages to the agent (`.loop/inbox.md`); the bot's own replies, a Tier C "approved" included, are dropped. The agent queues posts in `.loop/outbox/*.json`, and the `post` job sends them as the bot. The ack list comes from the `inbox` job, so the agent can't choose what gets marked read. `digest.mjs` runs on the `43 4 * * *` cron or a dispatch with `digest=true`.
  - **Hard precondition before `agent_loop_enabled` goes on:** remove both `cache: pnpm` lines from `ci.yml`. The agent job can become root through docker (the local Supabase tests need it) and could poison `main`'s pnpm cache, which every PR's CI restores. That would put its code inside the merge wall.
  - Also before go-live (owner): confirm Vercel preview env vars hold nothing sensitive, or skip preview builds for `agent/*` branches (an ignored-build-step). Pushed agent branches build previews with the agent's code.
  - Hardening applied from the second review: `PAUSE` is read from live `main`; `post` stays silent if the publish re-check says stop; the bundle is fetched with `transfer.fsckObjects`; `publish` rejects a branch with any commit whose author or committer isn't the agent; Slack messages leave the agent job as a job output rather than in the public artifact.
  - Noted, out of scope: `ci.yml` and `deno.yml` still pin actions by tag, not SHA.
  - Every action pinned to a commit SHA. Triggers: schedule + `workflow_dispatch` only. Claude Code pinned at 2.1.274 (`stable`); `--max-budget-usd` confirmed in its `--help`, and the install step refuses to run if it's missing.
  - Kill switch: `PAUSE` on `main`, a `loop/pause` branch (how the agent pauses itself, spec §7), an unset `LOOP_MAX_BUDGET_USD`, or the flag off/unreadable. The agent runs with `--permission-mode dontAsk`.
  - Isolation drill: dispatch with `drill=isolation`.
  - Actions variables it needs besides `OWNER_SLACK_USER_ID`: `POSTHOG_HOST`, `POSTHOG_PROJECT_ID`, `LOOP_MAX_BUDGET_USD` (no run starts while it's unset), `SLACK_INBOX_CHANNEL_ID`, `SLACK_BUILD_CHANNEL_ID`, `SLACK_DECISIONS_CHANNEL_ID`. The bot needs `channels:history`, `chat:write` and `reactions:write`, and membership in all three channels.
- **ADR 0015, merge tiers: proposed.** Auto-merge only PRs authored by the `autoverse-agent` App that touch no code-owned path; never an owner-authored PR. Lists the CODEOWNERS gaps to close first and two open questions.
- ADR 0014 amended (no push trigger, SHA pins done, token scoping). `.loop/` added to `.gitignore`.

**Next:**

1. ✅ The runner is on `main` (owner). Two unattended runs happened. The first ran untrusted and ignored the allow list. The second hit the $3 monthly spend limit mid-task. Both are recorded in ADR 0014. The runner is now **off**.
2. Owner: apply the trust-check patch; set the monthly spend limit to fit the per-run budget.
3. Owner: answer ADR 0015's open questions and accept it; the agent then drafts `agent-automerge.yml`.
4. Owner: decide on a measured trial. Only then do the Part 2 acceptance runs happen (spec, _Acceptance criteria_: inbox pickup, kill switch, tiered merge, Tier B round trip, digest, isolation drill). The `cache: pnpm` precondition above still applies before the flag goes on.
5. BLOCK #7/#8, which were meant as the first loop tasks, were done interactively instead (#57, #58).

### 4. End-to-end lead test (owner-led)

The owner has a seed SQL for the demo brand + EG market (sent in chat; deliberately not committed: public repo, REV2 bans real manufacturer names outside `docs/`). After seeding: a real form submission (Turnstile + `X-Autoverse-Key` + `X-Autoverse-Market`) should give 201, one lead, and a Resend email within a minute. That also proves a real delivery, which the CI gate can't (its brand has no recipients).

### Known follow-ups (not blocking)

- **Scratch branch `chore/scratch-deny-test`** (PR #43, closed) is still on GitHub. This environment's git proxy cut off `git push --delete` twice. Owner: use "Delete branch" on #43.
- **Guard over-block:** GitHub's `list_branches` is blocked as a Supabase tool (the two connectors share the name). Next guard PR: add it to the shared-name exemption keyed on `project_id`. This fails closed, so it isn't a hole.

- BLOCK #7–#9 are all merged (#57, #58, #61).
- **Real manufacturer names in `main`'s history** (#60's first commit, `ad72fc4`). Removing them means rewriting `main` with the rulesets off and a force-push; the agent's advice is to leave it. Owner's call. Squash-merge PRs from now on, so a fix-up folds into one commit.
- `event_dlq` has no size CHECK (ADR 0016). Adding one first needs a hosted count of existing oversized dead letters.
- From the #57/#58 reviews (none introduced by those PRs):
  - A CI canary for 0017 (drop `lead_activities_lead_brand_fkey`, require a `CRITICAL`). This goes in `ci.yml`, so the owner adds it.
  - A lead with activities can't be hard-deleted: the cascade hits the append-only trigger. The erasure / right-to-delete path needs a design (ADR).
  - `EngineDb` calls have no timeout or abort signal. CLAUDE.md requires one on every external call.
  - The caller-supplied `source` is unbounded when it's written to `lead_activities`; it needs a length cap.
  - The logger must redact `EngineDbError.cause.details`: a CHECK failure carries "Failing row contains (…)" with the name and phone.
  - When the first real supabase-js adapter for `EngineDb` is written, add a type-level test that the client satisfies it.
- `EventRepository.record` still upserts with `onConflict: "id"` and without `ignoreDuplicates`. BLOCK #4 fixed the ingest path, not this repository method. Check whether it has any caller before the next events change.
- When a `leads` CHECK constraint fails, Postgres logs the whole failing row (name, phone). `capture_lead` should raise its own messages first.
- The CI gate runs the worker via `run-once.ts`. The hosted schedule is now proven separately (the pg_cron ticks above).
- Regenerate `packages/engine-core/src/database.types.ts` from the live schema; run `docs/runbooks/flag-kill-path.md`. (Showroom slice 1 hand-corrected the catalog, brand_markets and asset rows against the migrations; they had drifted. The rest is still hand-written.)
- When the log drain goes live, wire **ADR 0017's showroom alerts** along with ADR 0016's (the mismatch alerts page). Check on a preview that the Sentry `trace_id` tag reaches events. Next time `flags.ts` changes, turn `isFlagEnabled`'s positional arguments into an options object.
- `brand_themes.focus_hex` has only a format CHECK (BACKLOG #14, trigger: before the first real brand goes live).
- Owner: create the `page_showroom` flag in PostHog (off). The code already reads it and fails closed without it.
- `docs/ADMIN-DESIGN-BRIEF.md` stays in git history (commit `a9539ea`); whether to rewrite history is the owner's call.

### Open questions carried from 2026-09-23 (each a one-line change)

- **Published-catalogue reads.** Took the stricter reading: a brand user sees only its own brand; `anon` sees nothing.
- ~~**`price_egp`** hardcodes a currency~~: decided 2026-09-26, renamed to `price_amount` (PR #67).
- **Asset base kinds**: `source_model | render | image | document` is an assumption.
- **`vocabulary_registry` is readable by every signed-in user**, recorded as an accepted risk.
