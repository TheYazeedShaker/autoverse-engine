# Runbook — exercise a flag end to end (create → off → on → kill)

Proves the flag machinery works in production before any user-facing feature depends on it
(REV2 0-H.6). Uses `health_build_info`, which gates the `build` block on `/api/health`.

**Prerequisites:** `NEXT_PUBLIC_POSTHOG_KEY` (and optionally `NEXT_PUBLIC_POSTHOG_HOST`) set in the
consumer app's Vercel env, then a production redeploy.

| Step      | Action in PostHog                                               | Expected `GET https://autoverse-engine-consumer.vercel.app/api/health` |
| --------- | --------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 1. create | Flag `health_build_info` exists, boolean, **inactive**          | `{ "status": "ok", "sha": "…" }` — no `build`                          |
| 2. off    | Rollout set to **100%**, toggle still **inactive** (armed, off) | no `build`                                                             |
| 3. on     | Toggle **active**                                               | `build: { time, env: "production" }` present                           |
| 4. kill   | Toggle **inactive**                                             | `build` gone again, within seconds — no redeploy                       |

Also confirm the **outage** case once: with the key removed (or PostHog unreachable), the endpoint
still answers `status: ok` with no `build` — flags fail closed (`apps/consumer/lib/flags.ts`).

Use 100% rollout + the active toggle as the on/off switch. A 0% rollout on an active flag looks
"on" in the UI but evaluates off, which is easy to misread during an incident.

Record the date and outcome of each run in `PROGRESS.md`.

## `page_showroom` — the consumer showroom (PAGE-CONSUMER-SHOWROOM)

Gates the whole showroom page. **Distinct id = the brand-market's subdomain** (e.g. `demo` for
`demo.<CONSUMER_ROOT_DOMAIN>`), so the flag can be enabled per brand-market with a PostHog release
condition on the distinct id, and progressively. It is evaluated without recording
`$feature_flag_called` events (ADR 0017), so PostHog shows no flag-call counts for it; verify with
the page itself.

| Step      | Action in PostHog                                      | Expected on `https://<subdomain>.<root>/`          |
| --------- | ------------------------------------------------------ | -------------------------------------------------- |
| 1. create | Flag `page_showroom` exists, boolean, **inactive**     | generic 404; log `showroom_not_found` `flag_off`   |
| 2. on     | Active, release condition: distinct id = the subdomain | the showroom renders (needs a catalogue source)    |
| 3. kill   | Toggle **inactive**                                    | generic 404 again on the next request; no redeploy |

The flag is checked before any catalogue read, so the kill works even with the database down.
Step 2 needs the demo brand seeded and the Supabase variables set: see
`docs/runbooks/showroom-preview-demo.md`, which also covers checking it on a Vercel preview.

Verified locally 2026-09-26 (no PostHog key → off): `demo.localhost:3000` answered the generic
404 with `reason: flag_off`.

## `showroom_lead_capture` — the lead CTAs and the LeadModal (slice 7)

Gates every lead CTA on the showroom (TopBar "Book a Test Drive", the hero's ghost button, each
section's "Request a quote", the spec drawer's "Book a test drive") and the modal they open. Keyed
exactly like `page_showroom` (distinct id = the subdomain), evaluated per request, no flag events.
Off, the page renders as before: no lead CTA, and the TopBar's button honestly disabled.

| Step      | Action in PostHog                                                         | Expected on the showroom                                                                           |
| --------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 1. create | Flag `showroom_lead_capture` exists, boolean, **inactive**                | no lead CTAs; the TopBar's "Book a Test Drive" is disabled                                         |
| 2. on     | Active, release condition: distinct id = the subdomain (after the checks) | the CTAs appear; a submit reaches capture-lead (201 → "Request received")                          |
| 3. kill   | Toggle **inactive**                                                       | the CTAs are gone on the next request; no redeploy. Leads already captured are unaffected (stored) |

Turning it on does nothing unless the brand-market is ready, and the page then logs
`showroom_lead_capture_unavailable` (an error) with the reason:

| `reason`          | Fix                                                                                    |
| ----------------- | -------------------------------------------------------------------------------------- |
| `no_consent_text` | insert the market's consent text (`public-capture-rollout.md` §2.4)                    |
| `no_capture_key`  | issue a key labelled `web` (§2.3)                                                      |
| `no_site_key`     | set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` in Vercel for that environment (§1), and redeploy |
| `no_capture_url`  | `SUPABASE_URL` is unset or not https                                                   |

Before step 2 on any host, that host's origin must be in the market's `allowed_origins` and its
hostname in the Turnstile widget's hostname list, or every submit gets a 403.

## `showroom_compact_view` — the range's compact view (the showroom plan, step 2b)

Gates the "Compact view" pill beside the result count and the chevron on each card. Keyed exactly
like `page_showroom` (distinct id = the subdomain), evaluated per request, no flag events. Off,
every card is open and the page is as before.

| Step      | Action in PostHog                                          | Expected on the showroom                                       |
| --------- | ---------------------------------------------------------- | -------------------------------------------------------------- |
| 1. create | Flag `showroom_compact_view` exists, boolean, **inactive** | no pill, no chevrons                                           |
| 2. on     | Active, release condition: distinct id = the subdomain     | the pill shuts every card; each chevron opens or shuts its own |
| 3. kill   | Toggle **inactive**                                        | both gone on the next request, every card open; no redeploy    |

The visitor's choice is kept in their own browser for the visit (`sessionStorage`,
`av-compact-view`: `1` or `0`). It is not sent anywhere.
