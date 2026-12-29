# @autoverse/catalogue-import

Fills the Engine's catalogue tables from today's data, with a diff report first (A11). The owner runs it: [`docs/runbooks/catalogue-import.md`](../../docs/runbooks/catalogue-import.md).

- `src/sources.mjs` reads and checks the files. `src/snapshot.mjs` reads the database. `src/plan.mjs` compares them and decides; it is pure. `src/report.mjs` words it, `src/sql.mjs` writes it, `src/cli.mjs` runs `psql`.
- `fixture/` is made up. Real data never goes in this folder.
- After changing the plan or the SQL: `pnpm --filter @autoverse/catalogue-import fixture:sql`, then run `supabase/tests/0047_catalogue_import.test.sql`.
