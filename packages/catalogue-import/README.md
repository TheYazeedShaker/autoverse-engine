# @autoverse/catalogue-import

Works out what bringing today's cars into the Engine's tables would do, and says so (A11). It writes nothing itself: the database applies a plan (`app_auth.apply_catalogue_plan`). [`docs/runbooks/catalogue-import.md`](../../docs/runbooks/catalogue-import.md).

- `src/check.mjs` is the whole of it: files, answers and what the tables hold in, a report and a named plan out. `src/sources.mjs` checks the files, `src/plan.mjs` decides, `src/report.mjs` words it for a terminal. All pure.
- `src/cli.mjs` prints the report for a folder. It has no connection to anything.
- `fixture/` is made up. Real data never goes in this folder.
- After changing the plan: `pnpm --filter @autoverse/catalogue-import fixture:sql`, then run `supabase/tests/0047_catalogue_import.test.sql`.

**The settings dry run.** `node src/settings-cli.mjs --data <folder> --snapshot <file>` builds each car's settings file from the database's answer and lists every difference from today's file: its values, the order of its keys, and what the tables of their own (trims, colours, prices) say differently. It reads files and prints; it writes nothing. `--plan <file>` takes an applied plan instead of a snapshot. It ends with 1 when a value differs or a car can't be built.
