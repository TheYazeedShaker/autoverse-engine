# @autoverse/db-baseline

The DB-1 baseline (ADR 0027, `docs/runbooks/one-database.md`): the generator that turns a schema-only dump of the live `accounts`, `ops`, `analytics` and `brochures` schemas into `supabase/migrations/20261202180000_db1_baseline.sql`, and the drift check. Node only, no dependencies, and neither tool connects to a database.

## The closed list

`studio-objects.json` is the AI Studio's closed list (ADR 0027 decision 10, D30): the Studio's own objects, which no Engine migration touches, and the shared objects, which the Engine adopts and keeps by contract. Matching is exact (schema, name, argument types, kind); there is no name pattern. A new Studio object joins it through an Engine PR, and ADR 0027's table follows it.

## Regenerating the baseline

The dump never enters the repo, a PR, CI or chat. Keep it in the OS temp folder.

```powershell
pg_dump "<connection string>" --schema-only -n accounts -n ops -n analytics -n brochures -f "$env:TEMP\nmesis-schema.sql"
node packages/db-baseline/bin/generate.mjs --names "<a file of real names to refuse>"
```

The generator:

- strips GRANT, REVOKE, ALTER DEFAULT PRIVILEGES, OWNER and comments;
- strips the Studio's objects by the closed list, with everything that hangs off them, and fails if one is left or an adopted object refers to one;
- leaves key-handling functions out of the repo;
- wraps every object in a catalogue guard, so the migration is a no-op on every object that exists;
- fills `templates/baseline.sql`: `studio_app`'s grants by name before any revoke, the service role's own grants, the EXECUTE revokes, the default-privilege revokes, the staff changes of ADR 0032, the staff-read policies and the asserting block;
- scans the result for secrets, infrastructure identifiers and the names in `--names`, and writes the file only if the scan is clean. Its output is categories and line numbers, never the matched text.

## The drift check

Manual only. It never runs in CI (Actions logs on a public repository are public) and is not scheduled.

```powershell
node packages/db-baseline/bin/drift-check.mjs
```

It compares the dump with the committed baseline object by object (definitions, `prosecdef`, `proconfig`, policies, ACLs and default privileges) and prints object names and hashes only. Before A1 applies, the pending list is what A1 changes; after, it is empty. Exit code 0 means no unexpected difference.

## Tests

`pnpm --filter @autoverse/db-baseline test` runs the unit tests on a made-up dump (`test/fixture.mjs`), and checks the committed migration: the scan, the guards, `studio_app`'s grants and the embedded Studio list. The SQL tests in `supabase/tests/0027_db1_baseline.test.sql` run in CI's isolation job.
