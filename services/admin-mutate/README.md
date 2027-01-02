# admin-mutate

The admin's typed write layer (A4b; D8 pattern C; ADR 0032 item 13). One POST runs one staff RPC,
or a batch of them, **under the caller's own JWT**. It is not the boundary: every RPC checks aal2,
the role, the area, its arguments and the per-user write limit itself, so a staff token that calls
an RPC directly gets the same checks. This function adds Zod with clear field messages, batching,
the trace id, a light attempt limit and structured logs.

It never reads, holds or sends the service-role key. It calls PostgREST
(`/rest/v1/rpc/<name>`) with the caller's `Authorization` and the publishable (anon) key, and
refuses a token whose `role` claim isn't `authenticated` before calling anything.

## Request

```jsonc
// one action
{ "action": "soft_delete", "input": { "entity": "brand", "id": "<uuid>" }, "trace_id": "optional" }
// a batch: at most 20, run in order, stopping at the first failure
{ "items": [{ "action": "restore", "input": { "entity": "model", "id": "<uuid>" } }], "trace_id": "optional" }
```

Headers: `Authorization: Bearer <the signed-in user's access token>`, `Content-Type:
application/json`, optionally `X-Trace-Id`. The trace id is the body's, else the header's, else a
new UUID (8 to 64 letters, digits or `-`). It goes to every RPC as `p_trace_id` (and `X-Trace-Id`),
so the audit log records it, and comes back in the body and the `X-Trace-Id` response header.

Every item is validated before any runs. A batch is **not** a transaction: items before a failure
stay saved, and the answer lists each item as `done`, `failed` or `skipped`.

## Actions

| Action                        | RPC                                 | Area                                    | Input                                                                                                                                                 |
| ----------------------------- | ----------------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `soft_delete`                 | `admin_soft_delete`                 | brand: clients; model: catalogue        | `entity` (`brand` or `model`), `id` (UUID)                                                                                                            |
| `restore`                     | `admin_restore`                     | brand: clients; model: catalogue        | `entity`, `id`                                                                                                                                        |
| `set_brand_link_market`       | `admin_set_brand_link_market`       | clients                                 | `organisation_id` (UUID), `brand_id` (1–200), `market` or `null`                                                                                      |
| `add_client`                  | `admin_add_client`                  | clients                                 | `name`; if wanted `name_ar`, `country`, `currency`, `billing_email`, `notes`                                                                          |
| `update_client`               | `admin_update_client`               | clients                                 | `organisation_id`, `changes` (only the fields that changed), `expected_updated_at`                                                                    |
| `archive_client`              | `admin_archive_client`              | clients                                 | `organisation_id`, `typed_name`, `expected_updated_at`; no contract running, nobody in the AI Studio                                                  |
| `bring_back_client`           | `admin_bring_back_client`           | clients                                 | `organisation_id`, `expected_updated_at`                                                                                                              |
| `add_client_brand`            | `admin_add_client_brand`            | clients                                 | `organisation_id`, `brand_id` (no client has it), `market` or `null`                                                                                  |
| `change_client_brand_market`  | `admin_change_client_brand_market`  | clients                                 | `organisation_id`, `brand_id`, `market`, `expected_market` (each may be `null`)                                                                       |
| `take_off_client_brand`       | `admin_take_off_client_brand`       | clients                                 | `organisation_id`, `brand_id`, `expected_market` or `null`                                                                                            |
| `set_brand_contact`           | `admin_set_brand_contact`           | clients                                 | `organisation_id`, `brand_id`, `changes` (`contact_name`, `contact_email`, `notes`), `expected_updated_at` or `null`                                  |
| `set_client_person_role`      | `admin_set_client_person_role`      | clients                                 | `organisation_id`, `user_id`, `role`, `expected_role`; an invitation is `services/client-people`'s                                                    |
| `remove_client_person`        | `admin_remove_client_person`        | clients                                 | `organisation_id`, `user_id`, `expected_role`                                                                                                         |
| `recycle_bin` (read)          | `admin_recycle_bin`                 | brand: clients; model: catalogue (read) | `entity`                                                                                                                                              |
| `reveal_lead_contact`         | `admin_reveal_lead_contact`         | leads                                   | `id` (UUID), `field` (`phone` or `email`)                                                                                                             |
| `export_leads`                | `admin_export_leads`                | leads                                   | `market`, `type`, `status`, `from`, `to`: each required, `null` for none                                                                              |
| `set_lead_status`             | `admin_set_lead_status`             | leads                                   | `id`, `status`                                                                                                                                        |
| `add_lead_note`               | `admin_add_lead_note`               | leads                                   | `id`, `note` (1–2000)                                                                                                                                 |
| `save_car_settings`           | `admin_save_car_settings`           | catalogue                               | `brand_key`, `model_key`, `expected_version` (0 for none), `based_on`, `sections` (all seven), `live_sections` or `null`                              |
| `mark_car_settings_live`      | `admin_mark_car_settings_live`      | catalogue                               | `brand_key`, `model_key`, `version`, `fingerprint`                                                                                                    |
| `set_own_name`                | `admin_set_own_name`                | overview (read)                         | `name` (1–120, one line), `expected_name` or `null`                                                                                                   |
| `set_staff_name`              | `admin_set_staff_name`              | staff                                   | `user_id` (UUID), `name`, `expected_name` or `null`                                                                                                   |
| `reveal_legacy_lead_contact`  | `admin_reveal_legacy_lead_contact`  | leads (read)                            | `id` (number), `field` (`phone` or `email`)                                                                                                           |
| `set_legacy_lead_status`      | `admin_set_legacy_lead_status`      | leads                                   | `id`, `status`, `expected_status` (`new`, `contacted`, `scheduled`, `closed`)                                                                         |
| `add_legacy_lead_note`        | `admin_add_legacy_lead_note`        | leads                                   | `id`, `note` (1–2000)                                                                                                                                 |
| `export_legacy_leads`         | `admin_export_legacy_leads`         | leads                                   | `ids`: 1 to 500 older requests; counts with `export_leads`, 5 in 24 hours                                                                             |
| `mark_alerts_read`            | `admin_mark_alerts_read`            | system                                  | `ids` (1–50 numbers); the mark is everybody's                                                                                                         |
| `solve_problem`               | `admin_solve_problem`               | overview                                | `id` (number); it can't be taken back                                                                                                                 |
| `put_away_problems`           | `admin_put_away_problems`           | overview                                | `ids` (1–200 numbers)                                                                                                                                 |
| `bring_back_problems`         | `admin_bring_back_problems`         | overview                                | `ids` (1–200 numbers)                                                                                                                                 |
| `save_alert_recipient`        | `admin_save_alert_recipient`        | system, and staff (read)                | `address`, `on`, `kinds` or `null` for all, `expected` (`on`, `kinds`) or `null` if new                                                               |
| `remove_alert_recipient`      | `admin_remove_alert_recipient`      | system, and staff (read)                | `address`, `expected` (`on`, `kinds`)                                                                                                                 |
| `set_alert_kind`              | `admin_set_alert_kind`              | system                                  | `kind`, `on`, `expected_on`                                                                                                                           |
| `pause_alert_emails`          | `admin_pause_alert_emails`          | system                                  | `paused`, `until` or `null`, `expected_paused`, `expected_until`                                                                                      |
| `mark_ngen_sign_in_fine`      | `admin_mark_ngen_sign_in_fine`      | system                                  | `at` as the read gave it, `flag` (`country`, `many_refused`, `no_access`), `country` or `null`                                                        |
| `sign_out_ngen_person`        | `admin_sign_out_ngen_person`        | system                                  | `at` as the read gave it, `country` (a sign-in from another country, of a client's person): ends all their N-Gen sessions                             |
| `set_ngen_countries`          | `admin_set_ngen_countries`          | system                                  | `organisation_id`, `countries` (0–30 codes), `expected` (the ones on the screen)                                                                      |
| `save_cost`                   | `admin_save_cost`                   | finance                                 | `id` or `null` for a new one, `month` (`2026-12-01`), `category`, `amount`, `currency`, `organisation_id`, `note`, `recurring`, `expected_updated_at` |
| `remove_cost`                 | `admin_remove_cost`                 | finance                                 | `id`, `expected_updated_at` as the read gave it                                                                                                       |
| `set_fx_rate`                 | `admin_set_fx_rate`                 | finance                                 | `month`, `usd_to_egp`, `note`, `expected_usd_to_egp` or `null` for none yet                                                                           |
| `save_contract`               | `admin_save_contract`               | clients; its amount: the owner          | `organisation_id`, `changes` (only the fields that changed), `expected_state`, `confirmed`, `preview`                                                 |
| `end_contract`                | `admin_end_contract`                | clients                                 | `organisation_id`, `typed_name`, `expected_state`, `confirmed`, `preview`                                                                             |
| `save_charge`                 | `admin_save_charge`                 | clients; an amount: the owner           | `organisation_id`, `id` or `null` for a new one, `changes`, `expected_state`                                                                          |
| `remove_charge`               | `admin_remove_charge`               | clients; an amount: the owner           | `organisation_id`, `id`, `expected_state`                                                                                                             |
| `save_exception`              | `admin_save_exception`              | prices                                  | `organisation_id`, `key`, `value` (`null`: no limit), `reason`, `expires_on` or `null`, `expected_state`, `confirmed`, `preview`                      |
| `end_exception`               | `admin_end_exception`               | prices                                  | `organisation_id`, `key`, `expected_state`, `confirmed`, `preview`                                                                                    |
| `add_topup`                   | `admin_add_topup`                   | prices                                  | `organisation_id`, `tokens`, `price`, `bought_on`, `expires_on`, `note` (each may be `null`), `expected_state`, `confirmed`, `preview`                |
| `correct_topup`               | `admin_correct_topup`               | prices                                  | `organisation_id`, `id`, `tokens` and `price` to take back, `reason`, `expected_state`, `confirmed`, `preview`                                        |
| `save_invoice`                | `admin_save_invoice`                | finance                                 | `id` or `null`, `organisation_id`, `currency`, the four dates, `tax_rate`, `notes`, `lines` (1–60), `expected_updated_at`                             |
| `void_invoice`                | `admin_void_invoice`                | finance                                 | `id`, `typed_number` (`null` for a draft), `reason`, `expected_updated_at`                                                                            |
| `record_payment`              | `admin_record_payment`              | finance                                 | `invoice_id`, `amount`, `paid_on`, `method`, `reference`, `note`, `expected_updated_at` of the invoice                                                |
| `void_payment`                | `admin_void_payment`                | finance                                 | `id` (number), `reason`, `expected_updated_at` of the invoice                                                                                         |
| `send_invoice`                | `admin_send_invoice`                | finance                                 | `id`, `typed_number`, `send_to` (as shown), `expected_updated_at`; only claims it: the configurator server sends                                      |
| `settle_invoice_send`         | `admin_settle_invoice_send`         | finance                                 | `send_id`, `arrived`: said by a person when nobody could confirm the email                                                                            |
| `ask_money_run`               | `admin_ask_money_run`               | finance                                 | nothing; it only records who asked                                                                                                                    |
| `save_client_report`          | `admin_save_client_report`          | clients                                 | `organisation_id`, `month` (its first day), `note` or `null`, `lang` (`en`, `ar`), `expected_updated_at` or `null` before the first                   |
| `send_client_report`          | `admin_send_client_report`          | clients                                 | `organisation_id`, `month`, `send_to`, `subject`, `lines` (1–6), `figures_mark`, `expected_updated_at`; only claims it, as `send_invoice`             |
| `settle_report_send`          | `admin_settle_report_send`          | clients                                 | `send_id`, `arrived`: said by a person when nobody could confirm the email                                                                            |
| `mark_notifications_read`     | `admin_mark_notifications_read`     | overview (read)                         | `keys` (1–50); the mark is the person's own                                                                                                           |
| `add_car_market`              | `admin_add_car_market`              | catalogue                               | `model_id`, `market` (`EG`), `configurator_id` or `null`                                                                                              |
| `set_car_market_configurator` | `admin_set_car_market_configurator` | catalogue                               | `model_id`, `market`, `expected_configurator_id`, `configurator_id`: `null` for none                                                                  |
| `remove_car_market`           | `admin_remove_car_market`           | catalogue                               | `model_id`, `market`, `expected_configurator_id` or `null`                                                                                            |
| `add_brand_market`            | `admin_add_brand_market`            | catalogue                               | `brand_id`, `market`, `currency` (`EGP`), `locale` (`ar-EG`)                                                                                          |
| `remove_brand_market`         | `admin_remove_brand_market`         | catalogue                               | `brand_id`, `market`, `expected_updated_at` as the read gave it                                                                                       |
| `set_trim_price`              | `admin_set_trim_price`              | catalogue, owner and operations only    | `trim_id`, `market`, `expected_updated_at` or `null`, `amount` or `null`, `on_request`, `is_official`, `source_url`, `seen_on`                        |
| `remove_trim_price`           | `admin_remove_trim_price`           | catalogue, owner and operations only    | `trim_id`, `market`, `expected_updated_at` as the read gave it                                                                                        |
| `set_car_arabic_name`         | `admin_set_car_arabic_name`         | catalogue                               | `model_id`, `name_ar` (`null`: the English one stands in), `expected_name_ar`                                                                         |

`expected_…` is what the person was looking at. When it isn't so any more the answer is 409, "somebody else changed this first", and nothing is changed.
| `save_staff_link` | `admin_save_staff_link` | brochures | `id` (or `null`: new), `group`, `name`, `purpose`, `audience`, `languages`, `url`, `access`, `offline`, `roles`, `counted_as`, `after`, `expected_updated_at`: each required |
| `request_brochure_publish` | `admin_request_brochure_publish` | brochures (owner, operations) | `brand`, `market`, `model`, `action` (`publish`, `put_back`), `fingerprint` or `version`, `agreed_by`, `agreed_on`, `agreement_kept_at` (a brand's first in a market, else `null`), `expected_updated_at` or `null`; only asks: the configurator server publishes |
| `take_down_brochure` | `admin_take_down_brochure` | brochures (owner, operations) | `brand`, `market`, `model`, `offline`, `page_brand` (never published from an admin) or `null`, `expected_updated_at` or `null`; at once |
| `hide_staff_link` | `admin_hide_staff_link` | brochures | `id`, `hidden`, `expected_updated_at` |
| `staff_links_checked` | `admin_staff_links_checked` | overview (read) | `results`: 1 to 100 of `id`, `url`, `ok` |

A link for some roles is seen by those and the owner. For anybody else, `save_staff_link` and `hide_staff_link` answer 404 as for a link that isn't there, and only the owner may choose roles without their own (400).

The answers to `reveal_lead_contact` and `export_leads` hold full contact details. They go to the
caller only: nothing of an answer is ever logged. The database caps both for each person (30 reveals an
hour and 100 in 24 hours; 5 exports in 24 hours, 500 leads each) and answers 429 over them.

The registry (`registry.ts`) builds each call's arguments against `DatabaseFunctions` in
`packages/engine-core/src/database.types.ts`, so a changed RPC signature breaks the typecheck, and
`registry.test.ts` checks the parameter names, grants and areas against the migrations. A new RPC
gets its row in `DatabaseFunctions`, an entry here, and tests.

## Answers

| Cause                                                                        | HTTP | Body                                                              |
| ---------------------------------------------------------------------------- | ---- | ----------------------------------------------------------------- |
| success                                                                      | 200  | `{ action, data, trace_id }` (batch: `{ ok, results, trace_id }`) |
| Zod failure                                                                  | 400  | `{ error, fields: [{ path, message }], trace_id }`                |
| no or malformed bearer token; a non-user token; PostgREST `PGRST301/302/303` | 401  | `{ error, trace_id }`                                             |
| `42501` (not allowed)                                                        | 403  | the RPC's sentence                                                |
| `PT404`                                                                      | 404  | the RPC's sentence                                                |
| `PT409`                                                                      | 409  | the RPC's sentence                                                |
| `PT429` (the database's per-user limit) or this function's attempt limit     | 429  | the sentence, `Retry-After: 60`                                   |
| `22023`                                                                      | 400  | the RPC's sentence                                                |
| the database unreachable                                                     | 502  | a generic sentence                                                |
| the call timed out (10 s)                                                    | 504  | "may or may not have been saved: check before trying again"       |
| anything else                                                                | 500  | a generic sentence and the trace id; nothing internal             |
| another browser origin                                                       | 403  | no CORS headers                                                   |

No write is retried: the RPCs are not idempotent.

## Logs and alerts

One JSON line per item, `admin_mutate_item` (`trace_id`, `action`, `rpc`, `area`, `access`,
`outcome`, `status`, `code`, `ms`, and ids and closed-list values only: `entity`, `id`,
`organisation_id`, `brand_id`, `field`, `lead_status`),
and one per request, `admin_mutate_request` (`trace_id`, `outcome`, `status`, `items`, `done`,
`ms`). Never a token, a market value or other input. Levels: `info` for success, `warn` for 4xx,
`error` for 5xx.

Alert (set up with the other log alerts when the log drain goes live): any `admin_mutate_item` at
level `error`, or `admin_mutate_misconfigured`, pages; more than 20 `admin_mutate_request` with
status 403 in 10 minutes is a warning.

## Deploy (the owner)

Env (Supabase → Edge Functions → Secrets; values never in the repo):

- `SUPABASE_URL`, `SUPABASE_ANON_KEY`: provided by the platform.
- `ADMIN_ORIGINS`: the admin's exact origin(s), comma-separated, e.g. the production admin's
  `https://` origin and a preview's. No wildcard; anything that isn't an exact origin is dropped.

```sh
supabase secrets set ADMIN_ORIGINS=<the admin's origin(s), comma-separated>
supabase functions deploy admin-mutate
```

`supabase/config.toml` sets `verify_jwt = false` for it: a browser preflight carries no token, and
PostgREST verifies the caller's token on every RPC call. The admin's Leads
page (A9) is its first caller.

**A change to a client's contract, exceptions or tokens is asked about first.** `preview: true` saves nothing and answers
`effect`: what the client can use before and after, whether it is billed, and when its configurators would be paused.
Then `preview: false` with `confirmed` set to that answer's `effect.confirm` (`null` when the client notices nothing).
If the change would do anything else by then, it is 409 and nothing is saved. `expected_state` is the `state` of
`admin_contract_to_edit`, one for the contract, its charges, the exceptions and the top-ups together.
