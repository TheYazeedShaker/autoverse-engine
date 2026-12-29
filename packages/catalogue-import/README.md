# @autoverse/catalogue-import

Works out what bringing today's cars into the Engine's tables would do, and says so (A11). The job worker runs it (`services/job-worker/catalogue.ts`); an owner approves the plan in the admin; the database writes it. [`docs/runbooks/catalogue-import.md`](../../docs/runbooks/catalogue-import.md).

- `src/check.mjs` is the whole of it: files, answers and what the tables hold in, a report and a named plan out. `src/sources.mjs` checks the files, `src/plan.mjs` decides, `src/report.mjs` words it for a terminal. All pure.
- `src/cli.mjs` prints the report for a folder. It has no connection to anything.
- `fixture/` is made up. Real data never goes in this folder.
- After changing the plan: `pnpm --filter @autoverse/catalogue-import fixture:sql`, then run `supabase/tests/0047_catalogue_import.test.sql`.
