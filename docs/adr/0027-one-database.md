# 0027 — one database: the Nmesis project, with its schemas adopted in place

**Status:** accepted — 2026-11-21 (owner; `docs/merge-map/decisions.md` D1, D2 and D30). The owner also accepted decision 4 (the consumer app is pointed at the project only after A1) the same day. It supersedes ADR 0019 once the runbook's _After A1_ step is done: from then on, Production and Preview use different projects.

## Context

Nmesis and the Engine become one platform with one Supabase project (owner decision). Today there are two:

- **The Nmesis project.** It holds the live data:
  - the configurator server's visitor events;
  - leads and bookings with PII;
  - invoices and payments (gapless, never deleted);
  - every staff account, with mandatory TOTP;
  - the AI Studio's members.

  It uses schemas `accounts`, `ops`, `analytics`, `brochures` and the showcase's `catalog`. Access is server-side.

- **The Engine project.** It holds `public` and `app_auth` from 27 migrations, and a demo tenant (ADR 0019).

The full table-by-table map is in `docs/merge-map/data.md`.

## Decision

1. **The Nmesis project is the one production database.**
   - The Engine's migrations apply to it unchanged.
   - `public` and `app_auth` stay the Engine's.
   - **The Engine's current project becomes Preview**, keeping the demo tenant (ADR 0019 condition 3, BACKLOG #13).
2. **Adopt in place.**
   - `accounts`, `ops`, `analytics` and `brochures` come under `supabase/migrations/` through **one baseline migration**, generated from a schema-only dump of the live project, not from the Nmesis repo's migration files.
   - Every statement is guarded:
     - tables and indexes use `if not exists`;
     - policies and types go in `do` blocks that check the catalogue first;
     - no `create or replace` touches a live function or view unless its body is identical.
   - **The dump is cleaned before it becomes the baseline:**
     - its `GRANT`, `REVOKE`, `ALTER DEFAULT PRIVILEGES` and `OWNER` lines are stripped, so live ACLs are not re-applied;
     - it is scanned for secrets, identifiers and real names (ADR 0008).
   - **Key-handling functions are not committed.** They are left as they are on the live project, while the grant rules below still apply to them.
   - **The AI Studio's objects are not in the baseline at all** (decision 10). The generator strips them from the dump by their list, and a check fails if one is left.
   - **A drift check** compares definitions, policy expressions, ACLs, `prosecdef` and `proconfig`.
     - The A1 session runs it locally against the dump.
     - Later it runs against production as a scheduled server-side job, with a read-only catalogue role, from the consumer repoint (_After A1_) on. It is then the ongoing control on the Studio's exposure (point 4). The owner can also run it by hand.
     - It prints only object names and hashes, and it **never runs in CI**, since Actions logs on a public repo are public.
   - It skips the AI Studio's listed objects, and reports any object in the adopted schemas that is on neither the baseline nor that list.
   - From then on, this repo is the only place those schemas change, except for the AI Studio's own objects (decision 10). Any other migration pipeline aimed at that project is disconnected at H4, except the Studio's own, which decision 10 bounds.
   - `catalog` is retired into `public`.
3. **The grant rules live in the same migration as the baseline**, so no database (CI, Preview, production) ever holds the adopted schemas without them:
   - **Staff means aal2** (ADR 0032).
   - **Function grants.** EXECUTE on every SECURITY DEFINER function is revoked `from public, anon, authenticated`, then granted only where needed.
     - Postgres grants EXECUTE to PUBLIC on every new function, so each future function carries its own revoke.
     - Before revoking, each function's callers are listed (function statistics, API logs), so the configurator server and the AI Studio don't break.
   - **Views.** Every adopted view is `security_invoker = true` or service-role only. Materialized views, and anything that reads `auth.users`, are service-role only. The two shared objects that read `auth.users` (`accounts.people`, `accounts.user_for_email`) are service role and `studio_app` only (decision 10), and never on the `anon`/`authenticated` allow-list.
   - **Explicit grants per table** replace schema-wide default privileges.
   - **Default privileges are revoked, not just left out.** Stripping the dump's `ALTER DEFAULT PRIVILEGES` lines keeps them out of CI, but production keeps its live defaults. So the baseline runs `alter default privileges for role <owner> in schema <each> revoke all on tables, sequences, functions from anon, authenticated` for every owner role found in H2.
   - **The migration ends with an asserting `do` block.** It raises if anything in the four schemas is usable by `anon` or `authenticated` outside an allow-list: schema usage, table or sequence privilege, function EXECUTE, a table without RLS, or a `pg_default_acl` entry for those roles. The same assertion is a CI test, because a REVOKE that does nothing only warns.
   - **None of these rules touches the AI Studio's own objects** (decision 10). They skip them by the closed list, never by a name pattern, so no Engine object escapes the rules by its name.
     - Functions match on schema, name and identity arguments; relations on schema, name and kind. An overload that isn't listed is not skipped.
     - The list lives in one place in this repo, and any change to it goes through `security-review`.
     - A CI test proves schema `studio` doesn't exist in CI, so no Engine migration can create anything there unseen.
4. **The live project's current exposure is measured, then closed by A1, before the Engine uses its anon key.**
   - H2 lists what `anon` and `authenticated` can reach today, and each function's callers.
   - A1's migration closes it: the grant rules and the asserting block, tested in CI.
   - The production consumer app is pointed at the Nmesis project **only after A1 merges** (runbook, _After A1_).
   - Before that, the exposure queries run again. Anything `anon` or `authenticated` can still reach must be on A1's allow-list or one of the AI Studio's objects.
   - **The owner checks each such Studio object with the Studio**, since the Engine leaves them alone. Engine brand and staff users are `authenticated` too, and the Studio never planned for them. So:
     - a table has RLS on, and no policy is true for a signed-in user in none of its organisations;
     - a view is `security_invoker`, or filters to the caller's organisations;
     - a SECURITY DEFINER function checks the caller itself.
   - The confirmed list is saved privately. The drift check then lists every Studio object `anon` or `authenticated` can reach, and any change from that list alerts. It reads; it never alters.
   - H4 itself changes no permission on the live project.
5. **One exception, on purpose.** Adopted brand-scoped tables have no Engine brand column from A1 until A10 (DB-5). From DB-5 they carry a **nullable** `brand_uuid` (FK to `public.brands`, `on delete restrict`), until the backfill (A11) fills it. In both phases, until it becomes `not null`:
   - adopted tables get **staff policies only**: no brand-read policy, and never the "no brand" public-read pattern;
   - no policy on them uses `is not distinct from`, `coalesce` or a slug join;
   - the isolation tests cover a user with no profile, a bare profile, an aal1 staff token and a brand user;
   - a CI test lists every policy on the adopted tables;
   - the backfill is verified before any brand-read policy lands.
6. **The data moves by expand → backfill → dual-read → switch writes → freeze → contract.**
   - Each step is its own migration.
   - No step takes a long lock.
   - No public URL changes host.
7. **What never moves:** `analytics.events`, `ops.shared_configs`, `ops.frame_keys` and `ops.model_state`. The configurator server owns their writes, and it stays where it is.
8. **More people become `authenticated`** on a database that holds PII and money: AI Studio members, and any self-sign-up. The runbook checks that Auth sign-ups are off, or intended. Policies that say `to authenticated using (true)` are re-checked in DB-1. On the AI Studio's objects, the owner checks them with the Studio (point 4).
9. **Other credentials.** The configurator server, the AI Studio and the Nmesis backend hold service credentials that will reach Engine tables. Each moves to its own least-privilege credential before Engine leads land there (A8); the steps are with the owner. Function secrets are project-wide too: every function deployed to the project can read every secret, the Engine's included. Before A8, the owner confirms that each function deployed there (H3 lists them) is one this repo reviews, or one trusted with those secrets.
10. **The AI Studio's objects are the Studio's, and the Engine leaves them alone** (owner, D30). The list is below.
    - **Engine migrations never alter, re-grant or drop them.** They are not in the baseline, and the grant rules, the asserting block and the drift check skip them by the closed list. One exception, on the owner's instruction: `accounts.studio_brands` (see _Amendment (2026-12-14)_ below).
    - **The Studio's own migrations** (`studio.__studio_migrations`) stay the only place they change. A new Studio object in `accounts` joins the list through an Engine PR; until then, the drift check reports it.
    - **The Studio's migration runner is one of point 9's credentials.** Before A8 it runs as its own role, which owns only the Studio's objects. That role has no ownership of, or privilege on, `public`, `app_auth` or the adopted objects beyond the shared contract; no `BYPASSRLS`; and no membership of `postgres`. H2 records the role it uses today.
    - **The whole `studio` schema is the Studio's.** No Engine migration creates, alters or drops anything in it.
    - **The role `studio_app` is never altered.** The baseline creates it as a `nologin` role only where it doesn't exist (CI, Preview), so the grants and the contract tests below work everywhere.
    - **The shared objects keep their contract.** On the shared `accounts` objects only, `studio_app` keeps exactly the access H2 measures today, and on schema `accounts` its usage. The baseline grants each of those privileges to `studio_app` by name, before any revoke, so none is lost through PUBLIC or another role. On every other adopted object, `studio_app`'s access through PUBLIC ends.
    - **A1 never grants a shared object to `anon` or `authenticated`** to keep the Studio working.
    - **The shared set is checked against dependencies,** not only the owner's list. H2 lists what the Studio's views and functions read, and any Studio policy or trigger on an adopted table. Anything found there that isn't on the list goes to the owner, and joins the list through an Engine PR. For example, if a Studio function reads `accounts.staff`, A7b's change of `accounts.staff` into a view changes who the Studio treats as staff.
    - **Contract tests**, run as `studio_app` in CI, keep each shared function's result shape and each shared table's and view's columns, and prove `studio_app` can still reach them.
    - **A1 stops for the owner** if H2 shows any of these, since the grant rules and D30 would then conflict:
      - the Studio reaching an `accounts` object as `anon` or `authenticated` rather than as `studio_app`, directly or indirectly (a Studio function that runs as the caller, or a `security_invoker` Studio view over a shared table, used by `authenticated`);
      - `anon` or `authenticated` being a member of `studio_app`, which would widen every grant to it.
    - The asserting block checks effective privileges (`has_*_privilege`), which catches role memberships, not just ACL entries.
    - **When an Engine page needs a Studio function** (for example support access, A17), it calls it from inside an Engine RPC that applies ADR 0032's checks. No Engine migration grants anything on a Studio object.

## The AI Studio's objects (D30)

As the owner listed them on 2026-11-21, with the drift the owner approved on 2026-12-02 (`studio.brand_fonts`, `accounts.studio_team_log` and its sequence). The closed list lives in one file, `packages/db-baseline/studio-objects.json`, with each function's argument types fixed from the H2 dump; the generator, the drift check, the migration's assert and the tests all read it. This table follows that file.

**The Studio's own: left alone by every Engine migration.**

| Where                 | Objects                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Role                  | `studio_app`                                                                                                                                                                                                                                                                                                                                                                                                       |
| `studio`, tables      | `__studio_migrations`, `alert_recipients`, `brand_fonts`, `brand_kits`, `brand_logos`, `car_settings`, `credit_accounts`, `credit_holds`, `design_presence`, `design_versions`, `film_budgets`, `films`, `folder_items`, `folders`, `image_jobs`, `library_backfills`, `library_items`, `share_links`, `staff_access_log`, `storyboards`, `support_grants`, `swap_jobs`, `topaz_jobs`, `work_access` (all of them) |
| `studio`, functions   | `credits_balance`, `credits_total`, `public_share`, `record_usage`, `request_env`, `request_is_staff`, `request_orgs`, `request_owner_orgs`, `request_user`                                                                                                                                                                                                                                                        |
| `accounts`, functions | `studio_accept_membership`, `studio_support_access`, `studio_team_check`, `studio_team_invite`, `studio_team_remove`, `studio_team_set_role`                                                                                                                                                                                                                                                                       |
| `accounts`, table     | `studio_team_log`, and its sequence `studio_team_log_id_seq`                                                                                                                                                                                                                                                                                                                                                       |
| `accounts`, views     | `studio_brands`, `studio_cars`, `studio_credit_packs`, `studio_live_cars`, `studio_memberships`, `studio_organisations`, `studio_people`, `studio_price_book`, `studio_staff`, `studio_team_changes`, `studio_usage`                                                                                                                                                                                               |

**Shared: adopted by the Engine, with their behaviour kept by contract tests.**

- Functions in `accounts`: `entitlements(org)`, `credits_balance(org)`, `record_usage(…)`, `seats(org)`, `save_member(…)`, `user_for_email(email)`, `org_for_brand(brand)`.
- The view `accounts.people`.
- The members, usage-ledger and cars tables behind them (`accounts.members`, `accounts.usage_ledger`, `accounts.cars`).
  - `accounts.cars` becomes a view over `public.models` only if no Studio view depends on it, because a drop never cascades. Otherwise it stays a table kept in step from `public.models` (`docs/merge-map/data.md` §5.3).

**Not the Studio's.** These are the Nmesis admin's, adopted under the Engine's rules like the rest of `accounts`:

- the functions `client_direct_costs`, `credit_ledger_summary`, `invoice_totals`, `open_invoice`, `replace_invoice_lines` and `settle_invoice`;
- the `refuse_*` triggers;
- the cron jobs `nmesis-cleanup-nightly` and `nmesis-rollup-hourly`.

## Alternatives considered

- **The Engine project hosts everything.** Rejected:
  - staff accounts, TOTP factors and millions of rows would have to move;
  - the configurator server would need a cutover.
- **A new third project.** Rejected: both moves at once.
- **Copy every Nmesis table into `public`.** Rejected:
  - it moves PII and event history for no functional gain;
  - it breaks the configurator server and the AI Studio, which read and write those schemas today.

## Consequences

**Good**

- No staff account, factor or session moves, and client iframes see no change.
- One schema history, in this repo, under the merge wall.
- Preview finally gets its own database.

**Bad**

- Two styles live side by side until the contract step: text slugs (crosswalked by `public.legacy_ids`, ADR 0030) and uuids.
- The baseline must be regenerated if the live schema changes before it merges.
- `accounts` has two owners: the Studio's objects change outside this repo. The list, the drift check and the contract tests need upkeep whenever the Studio changes.
- Repointing (the integration, function secrets, Vault entries, Vercel env vars) is one owner session, with a backup taken first.
- The Engine's project ref, already published (ADR 0008), becomes the Preview project.

**Runbook:** `docs/runbooks/one-database.md`.

## Amendment (2026-12-14): one change to a Studio view, on the owner's instruction

`accounts.studio_brands` gains a fourth column, `market`, from the new `accounts.organisation_brands.market` (migration `20261214120000_brand_link_market.sql`). The Studio builds each client's address from it instead of reading the market out of the brand id. This is the one Engine migration that changes a Studio object, by the owner's instruction:

- the view stays on the closed list and stays the Studio's;
- the migration pins the live definition, owner and options in the repo and rolls back if the live view differs. It uses `CREATE OR REPLACE VIEW`, which keeps the owner, the grants and anything built on the view;
- it grants nothing to anyone, and checks the view's grants against the live ones (SELECT to `studio_app` only). DB-1's assert skips the view by the closed list, so this check is its only guard;
- where the view doesn't exist (CI, Preview), the view step is skipped; the table still gets `market`. Test 0032 runs the view step on a stand-in of the live view.

The Studio's own migration source still holds the three-column view. It adopts the four-column definition before it next changes the view: re-running a three-column `CREATE OR REPLACE` would fail, and a drop and re-create would lose `market`.

Any other change to a Studio object still needs its own owner instruction.
