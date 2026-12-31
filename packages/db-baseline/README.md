# @autoverse/db-baseline

The DB-1 baseline (ADR 0027, `docs/runbooks/one-database.md`): the generator that turns a schema-only dump of the live `accounts`, `ops`, `analytics` and `brochures` schemas into `supabase/migrations/20261202180000_db1_baseline.sql`, and the drift check. Node only, no dependencies, and neither tool connects to a database.

## The closed list

`studio-objects.json` is the AI Studio's closed list (ADR 0027 decision 10, D30): the Studio's own objects, which no Engine migration touches (one exception, on the owner's instruction: `20261214120000_brand_link_market.sql` adds `market` to `accounts.studio_brands`; ADR 0027, _Amendment (2026-12-14)_), and the shared objects, which the Engine adopts and keeps by contract. Matching is exact (schema, name, argument types, kind); there is no name pattern. A new Studio object joins it through an Engine PR, and ADR 0027's table follows it.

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

It compares the dump with the committed baseline object by object (definitions, `prosecdef`, `proconfig`, policies, ACLs and default privileges) and prints object names and hashes only. Exit code 0 means no unexpected difference.

The pending list is what is committed but not yet live: before A1 applies, what A1 changes; after, the objects of any later migration in `later-objects.json` that has not applied yet. It is empty once all of them have applied.

### Objects added after the baseline: `later-objects.json`

A migration that adds an object to `accounts`, `analytics`, `brochures` or `ops` lists it in `later-objects.json` **in the same PR**, keyed as the drift check names dump entries (`table brochures.model_ids`, `constraint brochures.model_ids.model_ids_pkey`, `index brochures.model_ids_brand_idx`, `trigger brochures.model_ids.model_ids_set_updated_at`, `rls brochures.model_ids`; CHECK constraints are part of their table's entry, comments and ACLs have none). Otherwise the drift check reports the object as on neither list.

- A listed migration's objects are all pending until it applies and all present after. Some present and some missing fails as partly applied.
- Only presence, ACLs and policies are compared, not definitions. A later change to a baseline object's definition still shows as "definition differs". Expected so far, besides DB-2's: `analytics.rollup_day` and `table analytics.events`, both from `20261231360000_test_drive_clicked.sql`, and `analytics.rollup_day` again from `20261231460000_used_visits.sql`.
- Policies and functions can't be listed yet: the loader refuses them.
- The list starts at `20261209120000`. DB-2 (`20261203120000`) predates it: its new objects and its changes to `ops.audit_log` and `accounts.staff` show as drift until the A2 drift run records them.
- The file decides what the drift check accepts, so any change to it goes through `security-review`, as `studio-objects.json` does.

## Tests

`pnpm --filter @autoverse/db-baseline test` runs the unit tests on a made-up dump (`test/fixture.mjs`), and checks the committed migration: the scan, the guards, `studio_app`'s grants and the embedded Studio list. The SQL tests in `supabase/tests/0027_db1_baseline.test.sql` run in CI's isolation job.
