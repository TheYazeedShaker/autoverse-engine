# Runbook: bring today's cars into the Engine's tables (A11)

**What it does.** Reads the configurator's data files, says what it would write, and makes a named plan. The database applies a plan in one transaction, or nothing.

**It has run.** Today's cars were copied in once, on 2026-12-29. There is no button for it (owner's decision): the current admin stays the place to change cars until the switch-over.

**What it never does.** It never deletes. It never publishes: brands, cars and trims arrive as drafts, and a market it adds is not live. It never changes a car that is published, deleted or made in the Engine. It never touches `ops.*`, bookings or leads. The current admin stays the only place cars are edited.

**Who can see the result.** Not the public, and not brands. Staff can see the cars on the Cars page, one change-log entry per brand, car, option and settings document, and a market you add in the admin's market menu.

## If the cars must be copied again

An engineer does this, with the owner's yes. The database part is `20261231110000_catalogue_import.sql`.

1. Save what `public.catalogue_import_snapshot()` returns as a JSON file. The files and the answers are in the private data repository.
2. In `packages/catalogue-import`: `node src/cli.mjs --data <folder> --answers <file> --snapshot <file>` prints the report and the plan's name. It has no connection to anything.
3. Read it: the counts, what needs an answer, where two sides differ, what is left out.
4. `checkCars` (`src/check.mjs`) returns that plan. Take a new snapshot first: if its hash changed, start again. Then give the plan to `app_auth.apply_catalogue_plan`.
5. Make a new snapshot and report. It should say there is nothing to import.

The migration also holds a stored check and an owner's approval (`admin_catalogue_import*`). Nothing calls them.

A later run carries over what changed in today's admin, saves changed settings as a new version, and keeps what has gone.

## The answers file

What the data files don't say goes in `import/answers.json` in the private data repository. It names brands: never put it here. Everything in it is optional:

```json
{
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
- `showroomTrims`: the showroom's trim id, then the configurator's.

**One brand in several markets.** The tables can't hold two versions of a car's trims, colours, names, frames address or settings. `configurator_cars` keeps each side as it is today, the second side with its whole settings document, and the report lists every difference. The live configurator's address is made from today's names, so the admin builds each side's link from `admin_catalogue_links`, not from the Engine's brand name.

**One configurator in several markets.** `car_markets` says which markets a car is sold in and which configurator serves each; two markets can name the same one. The import never reads or writes it: a trigger on `configurator_cars` adds the market the import gives a configurator, follows it when it changes, and never removes a market somebody added. It never fails the import: a market it can't add is left out and shows as not known. That happens when another configurator already serves the car in that market. A second market is a fact about real cars, so it is set once on the live project, outside this repository. Before the merge: `a12-car-markets-precheck.sql`.

## The rules it follows

- **Ids.** Every key of today's data goes into `legacy_ids` exactly as it is written now, `ops.frame_keys` names included. The Engine's slug is the same word where it is valid; a trim, colour or interior id is turned into one (`Pearl_White` is `ext-pearl-white`; an interior starts with `int-`).
- **One source.** The configurator's files. The showroom's own tables (`catalog.*`) are display data, controlled from its backend page (owner, 2026-12-29): only its ids are used, to record which of its cars, trims and colours is which of ours. No price, option price, stock number, "coming soon", Enhanced link, fuel or "can't be ordered" is read from them. What an earlier run copied stays as it is.
- **Hidden prices.** A car whose file says `ui.showPrice: false` has a filler price that no visitor sees. It is not imported. The report says once per brand how many were hidden.
- **A price of 0** is never imported.
- **A price set in the Engine** (any price this import didn't write itself, or that says where it came from) is never changed or removed.
- **One figure in two currencies** is a price copied, not two prices: the second is left out and listed.
- **Arabic names.** A new car takes the one you give; without one its English name stands in. For a car that is there already, only a person writes or takes off its Arabic name, in the admin: an import never does.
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
