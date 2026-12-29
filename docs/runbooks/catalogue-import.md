# Runbook: import today's cars into the Engine's tables (A11, first part)

**What it does.** Reads the configurator's data files and the showroom's `catalog.*`, says what it would write, and writes it only when you say so. The tool is `packages/catalogue-import`.

**What it never does.** It never deletes. It never publishes: brands, cars and trims arrive as drafts, and a market it adds is not live. It never changes a car that is published, deleted or made in the Engine. It never touches `ops.*`, bookings or leads. The current admin stays the only place cars are edited.

**Who can see the result.** Not the public, and not brands. Staff can see two things: the change log gains one entry per brand, car, option and settings document (on the Changes page and in the Overview's latest changes, where those are switched on), and a market you add appears in the admin's market menu.

## Before you start

- A machine with this repository (`pnpm install` done), Node 22 and `psql`.
- The data files, as files, in a folder outside this repository. In a clone of the Nmesis repository: `mkdir -p <folder> && git archive origin/<data branch> backend/data | tar -x -C <folder>`.
- `export CATALOGUE_DB_URL=...`: the project's connection string, as `postgres`. Never write it in a file here.
- The report names brands and prices. Keep it out of this repository, which is public.

## Steps

1. **Dry run.** It opens the database read-only.

   ```sh
   pnpm --filter @autoverse/catalogue-import import --data <folder>/backend/data --report <folder>/report.txt
   ```

2. **Read the report.** The table at the top counts what was found, what is new, and what won't be imported. Then come the lists: what needs your answer, where the two sources disagree, and what doesn't map.
3. **Answer what you can** in a file outside this repository, and do the dry run again with `--answers <file>`. Everything in it is optional:

   ```json
   {
     "priceFrom": "configurator",
     "brands": {
       "lumora": {
         "configuratorMarket": "ZZ",
         "markets": [{ "code": "ZZ", "currency": "ZZD", "locale": "en-ZZ" }],
         "models": {
           "vela-3": {
             "nameAr": "...",
             "showroomModel": "vela-three",
             "showroomTrims": { "luxe": "top_line" }
           }
         }
       }
     }
   }
   ```

   - `configuratorMarket`: the market the brand's configurator prices are for. The files don't say, so without it no price of that brand is imported.
   - `priceFrom`: `configurator` or `showroom`, for a price the two hold differently. Without it, neither is written.
   - `showroomTrims`: the showroom's trim id, then the configurator's.

4. **Import.** The dry run ends with the plan's name. Run the same command with `--apply <name>`. It writes everything in one transaction, or nothing. If the files or the database changed since you read the plan, it stops and gives you the new one to read.
5. **Run the dry run once more.** It should end with "Nothing to import".

Run it again whenever you like: it carries over what changed in today's admin, saves changed settings as a new version, and keeps what has gone (the report lists it). If it stops half way, nothing was written.

**Undo.** While nothing reads these tables, leaving the rows is safe.

## The rules it follows

- **Ids.** Every key of today's data goes into `legacy_ids` exactly as it is written now, `ops.frame_keys` names included. The Engine's slug is the same word where it is valid; a trim, colour or interior id is turned into one (`Pearl_White` is `ext-pearl-white`; an interior starts with `int-`).
- **Which source wins.** The configurator, for names, swatches and which trim offers what. The showroom, for what only it knows: coming soon, the Enhanced link, fuel, "can't be ordered", option prices.
- **Arabic names.** A car has none today, so its English name stands in until you give one or somebody writes it in the Engine.
- **The settings document** is the car's whole file, so anything without a column of its own is kept.
- **Not imported:** colours no trim offers (they stay in the settings document), packages (the crosswalk has no kind for one), the websites lists (one list for every brand; the Engine's are per brand), demo stock, and frame manifests.

## The one-button import (being built)

So that nobody needs a terminal. An owner asks for a check in the admin; the job worker reads the data files from the private repository and stores the plan and its report; the owner reads the report and approves that plan by its name.

| Part        | What                                                                                                                         | Where                                                                                 |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 1. Database | `catalogue_imports` (each check, its plan and report), `configurator_cars`, the owner's three functions and the worker's two | `20261231110000_catalogue_import.sql`, test 0050, `a11-catalogue-import-precheck.sql` |
| 2. Job      | `catalogue-check` in `job-worker`: reads, plans, stores. It never writes a car                                               | Next                                                                                  |
| 3. Page     | On Cars, owners only, behind its own flag                                                                                    | After that                                                                            |

The approval writes the stored plan itself, in the database, in one transaction. So there is one job kind, not two: nothing is read or worked out again after the owner has read the report.

**One brand in several markets.** A brand that the configurator holds twice, once for each market, is one brand in the Engine, and a car it holds twice is one car with a price per market. The tables can't hold two versions of a car's trims, colours, names, frames address or settings. `configurator_cars` keeps each side as it is today, the second side with its whole settings document, and the report lists every difference. The live configurator's address is made from today's names, so the admin builds each side's link from `admin_catalogue_links`, not from the Engine's brand name.

## What comes next (planned, not built)

In this order, because each step is safe without the one after it.

| Step                        | What                                                                                                                                                                 | Risk                                                                                                     | Undo                               |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| 1. The data repository (H5) | The files move to the private repository and the configurator server reads and writes there                                                                          | Medium: a wrong setting means a server that starts on the files it shipped with. The health page says so | Set `GITHUB_REPO` back             |
| 2. The server re-reads      | It asks once a minute whether the branch moved, checks the whole set, then swaps it at once. A bad set is refused and the last good one stays                        | Highest: it runs inside the live configurator. Ship it behind a setting, off, then staging, then live    | Switch the setting off             |
| 3. The minute sync          | The import's own planner, run by the existing minute job (no new timer), only when the branch or `catalog.*` changed. It stops and alerts on anything it can't place | Low: it writes drafts nobody reads yet                                                                   | Switch the job off                 |
| 4. `publish-config`, dry    | Builds the files from the tables and compares them with today's. Writes nothing. Every difference is a bug to fix first                                              | Low                                                                                                      | Nothing to undo                    |
| 5. `publish-config`, live   | One commit per publish, never forced, only after the current admin's car pages are read-only (D14)                                                                   | High: a wrong file reaches visitors within a minute                                                      | Publish the last good commit again |

**What the once-a-minute check costs.** 1,440 small requests a day for each server. GitHub doesn't count an unchanged answer against the hourly limit when the request is signed ([its guidance](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api)), and even if it did, that is 60 of 5,000 an hour. No money, no database read. Only a real change downloads the files.

**Never run steps 2 and 5 with two writers.** Until the switch-over, the current admin is the only one that commits to the data repository.

## The new data repository: what the owner does

`one-database.md` H5 has the full steps. These are the parts to get right.

1. **Copy the files, never the history.** The old branch began as a copy of the server's code, so its history holds that code. From a clone of the Nmesis repository:

   ```sh
   mkdir <new folder> && git archive origin/<data branch> backend/data | tar -x -C <new folder>
   cd <new folder> && git init -b <the same branch name> && git add backend/data
   git status --short | grep -v ' backend/data/'   # must print nothing
   git commit -m "Data files" && git remote add origin <data repository> && git push -u origin <the same branch name>
   ```

   Do it when nobody is saving in the admin: a save after the copy stays in the old branch. Staging reads its own branch, so copy that one the same way.

2. **Lock the repository down.** Private, no other collaborators, Actions off, no webhooks, no deploy keys.
3. **Make the server's token.** A fine-grained token for this repository alone: Contents read and write, nothing else.
4. **Point staging at it first.** Set `GITHUB_REPO` and `GITHUB_TOKEN`, redeploy, check that the health page says the restore is ok, save one harmless change in the admin and see the commit arrive. Then the same for live.
5. **Keep the old branch** untouched until the switch-over. The Nmesis script `scripts/sync-from-online.mjs` reads it too, so point that at the new repository.
6. **Leave the GitHub App** for step 4 of the plan. Nothing uses it before then.
