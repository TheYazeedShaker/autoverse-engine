# Runbook: bring today's cars into the Engine's tables (A11)

**What it does.** Reads the configurator's data files and the showroom's `catalog.*`, says what it would write, and writes it only when an owner says so. Nobody needs a terminal.

**What it never does.** It never deletes. It never publishes: brands, cars and trims arrive as drafts, and a market it adds is not live. It never changes a car that is published, deleted or made in the Engine. It never touches `ops.*`, bookings or leads. The current admin stays the only place cars are edited.

**Who can see the result.** Not the public, and not brands. Staff can see the cars on the Cars page, one change-log entry per brand, car, option and settings document, and a market you add in the admin's market menu.

## Set it up, once

1. The database: `supabase/migrations/20261231110000_catalogue_import.sql`, after `a11-catalogue-import-precheck.sql`.
2. **A read-only key for the data repository.** In GitHub, a fine-grained personal access token: only that repository, **Contents: read-only**, nothing else. Every function of the project can read a function secret, so it must never be able to write.
3. **Function secrets** in Supabase: `CATALOGUE_DATA_REPO` (`owner/name`) and `CATALOGUE_DATA_TOKEN`. `CATALOGUE_DATA_BRANCH` only if it isn't `main`.
4. Deploy `job-worker` and `admin-mutate`.
5. Switch `admin_cars_import` on in PostHog (distinct id `admin-portal`). It also needs `admin_cars`.

## Each time

1. Cars, "Bring today's cars in", **Check today's cars**. The job worker reads the data repository within a minute or two. Refresh to see the report.
2. Read it: the counts, what needs your answer, where two sides differ, what is left out.
3. **Import exactly this.** It writes the plan you read, in one transaction, or nothing. If a car, a price or the showroom changed since the check, it says so: check again.
4. Check once more. It should say there is nothing to import.

A later check carries over what changed in today's admin, saves changed settings as a new version, and keeps what has gone.

## The answers file

What the data files don't say goes in `import/answers.json` in the private data repository. It names brands: never put it here. Everything in it is optional:

```json
{
  "priceFrom": "configurator",
  "brands": {
    "lumora": {
      "configuratorMarket": "ZZ",
      "markets": [
        { "code": "ZZ", "currency": "ZZD", "locale": "en-ZZ" },
        { "code": "ZY", "currency": "ZYD", "locale": "en-ZY" }
      ],
      "models": {
        "vela-3": {
          "nameAr": "...",
          "showroomModel": "vela-three",
          "showroomTrims": { "luxe": "top_line" }
        }
      }
    },
    "lumora-zy": { "partOf": "lumora", "configuratorMarket": "ZY" }
  }
}
```

- `configuratorMarket`: the market the brand's configurator prices are for. Without it no price of that brand is imported.
- `partOf`: this brand is that one in another market. Its markets and cars are written under the main brand.
- `priceFrom`: `configurator` or `showroom`, for a price the two hold differently. Without it, neither is written.
- `showroomTrims`: the showroom's trim id, then the configurator's.

## If a check fails

| It says                            | Look at                                                                                                                                       |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| The data repository isn't set up   | The two secrets                                                                                                                               |
| Its key, name or branch is refused | The token: expired, or not for that repository                                                                                                |
| The files can't be read            | `brands.json` or `import/answers.json`; `node src/cli.mjs --data <folder> --answers <file>` in `packages/catalogue-import` gives the sentence |
| It stopped before it had an answer | `job_failed` with `kind` `catalogue-check` in the job worker's log. It was tried three times                                                  |

Log events: `catalogue_check_stored` (commit and counts), `catalogue_check_failed` (`reason`; alert on any), `catalogue_import_refused` in the admin. None names a car or a price.

**One brand in several markets.** The tables can't hold two versions of a car's trims, colours, names, frames address or settings. `configurator_cars` keeps each side as it is today, the second side with its whole settings document, and the report lists every difference. The live configurator's address is made from today's names, so the admin builds each side's link from `admin_catalogue_links`, not from the Engine's brand name.

## The rules it follows

- **Ids.** Every key of today's data goes into `legacy_ids` exactly as it is written now, `ops.frame_keys` names included. The Engine's slug is the same word where it is valid; a trim, colour or interior id is turned into one (`Pearl_White` is `ext-pearl-white`; an interior starts with `int-`).
- **Which source wins.** The configurator, for names, swatches and which trim offers what. The showroom, for what only it knows: coming soon, the Enhanced link, fuel, "can't be ordered", option prices.
- **Hidden prices.** A car whose file says `ui.showPrice: false` has a filler price that no visitor sees. It is not imported and never counts as a disagreement: the showroom's price for that market comes in. The report says once per brand how many were hidden.
- **A price of 0** is never imported. The showroom's price is its newest row that has started; if that row is 0 it is listed as left out, and no older row takes its place.
- **One figure in two currencies** is a price copied, not two prices: the second is left out and listed.
- **Arabic names.** A car has none today, so its English name stands in until you give one or somebody writes it in the Engine.
- **The settings document** is the car's whole file, so anything without a column of its own is kept.
- **Not imported:** colours no trim offers (they stay in the settings document), packages (the crosswalk has no kind for one), the websites lists (one list for every brand; the Engine's are per brand), demo stock, and frame manifests.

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
