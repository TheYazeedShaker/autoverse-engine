import { Button, HelpTip, TextField } from "@autoverse/ui";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { leadsCopy } from "./copy";
import { OlderLeadsTable, type OlderLeadView } from "./older-leads-table";
import {
  BRAND_ID_PATTERN,
  hasNextPage,
  OLDER_PAGE_SIZE,
  OLDER_TIME_ZONE,
  olderHref,
  type OlderQuery,
} from "./older-query";
import { readOlderLeads, type OlderLead } from "./older-read";

// The older leads tab (D22 = B, interim): the configurator's leads, read-only, in their own labelled
// tab. The filters are a GET form, so they work before any script runs; the list loads behind them.

const copy = leadsCopy.older;

const received = new Intl.DateTimeFormat("en-GB", {
  timeZone: OLDER_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** Only what the list shows goes to the browser, field by field. */
function toView(l: OlderLead): OlderLeadView {
  return {
    legacy_id: l.legacy_id,
    received: received.format(new Date(l.created_at)),
    brand_id: l.brand_id,
    model_id: l.model_id,
    trim_name: l.trim_name,
    colour: l.colour,
    type: l.type,
    status: l.status,
    legacy_kind: l.legacy_kind,
    legacy_status: l.legacy_status,
    full_name: l.full_name,
    phone_masked: l.phone_masked,
    email_masked: l.email_masked,
    city: l.city,
    preferred_date: l.preferred_date,
    source_host: l.source_host,
    has_notes: l.has_notes,
  };
}

const PANEL = "admin-card border-admin-line text-dense rounded-lg border px-4 py-4";
const BUTTON = "min-h-11";

export function OlderLeads({ query }: { query: OlderQuery }) {
  const problem = (kind: OlderQuery["problems"][number]) => query.problems.includes(kind);
  return (
    <>
      <p className="text-admin-ink-muted text-dense flex items-center">
        <span>{copy.about}</span>
        <HelpTip label={copy.marketHelp}>{copy.market}</HelpTip>
      </p>
      <Form
        action="/leads"
        aria-label={copy.title}
        className={`${PANEL} flex flex-wrap items-end gap-3`}
        // A new set of filters is a new form, so its fields start from the address, not from what was
        // typed before.
        key={`filters ${olderHref(query)}`}
      >
        <input type="hidden" name="tab" value="older" />
        <TextField
          className="max-sm:w-full"
          label={copy.from}
          type="date"
          name="from"
          defaultValue={query.from}
          required
        />
        <TextField
          className="max-sm:w-full"
          label={copy.to}
          type="date"
          name="to"
          defaultValue={query.to}
          required
        />
        <TextField
          className="max-sm:w-full"
          label={copy.brand}
          name="brand"
          defaultValue={query.brand ?? ""}
          pattern={BRAND_ID_PATTERN}
          title={copy.brandHelp}
          autoComplete="off"
        />
        <Button type="submit" className="h-12">
          {copy.show}
        </Button>
        <Button asChild variant="ghost" className="h-12">
          <Link href="/leads?tab=older">{copy.clear}</Link>
        </Button>
      </Form>
      {query.problems.length > 0 ? (
        <p role="status" className="text-admin-warning text-dense">
          {[
            problem("dates") ? copy.badDates : null,
            problem("range") ? copy.badRange : null,
            problem("brand") ? copy.badBrand : null,
          ]
            .filter(Boolean)
            .join(" ")}
        </p>
      ) : null}
      <Suspense
        key={`list ${olderHref(query, query.page)}`}
        fallback={
          <p role="status" className={`${PANEL} text-admin-ink-muted`}>
            {copy.loading}
          </p>
        }
      >
        <OlderLeadsList query={query} />
      </Suspense>
    </>
  );
}

async function OlderLeadsList({ query }: { query: OlderQuery }) {
  const result = await readOlderLeads(await serverClient(), query, await requestLogger());
  if (result.kind !== "ok") {
    return (
      <div role="alert" className={`${PANEL} flex flex-wrap items-center gap-3`}>
        <p className="text-admin-error me-auto">
          {result.kind === "refused" ? copy.refused : copy.failed}
        </p>
        {result.kind === "failed" ? (
          <Button asChild variant="secondary" className={BUTTON}>
            {/* A plain link: a full load, so the read really runs again. */}
            <a href={olderHref(query, query.page)}>{copy.retry}</a>
          </Button>
        ) : null}
      </div>
    );
  }
  const next = hasNextPage(query.page, result.total);
  return (
    <>
      <OlderLeadsTable
        leads={result.leads.map(toView)}
        offset={(query.page - 1) * OLDER_PAGE_SIZE}
        total={result.total}
      />
      {query.page > 1 || next ? (
        <nav aria-label={copy.pages} className="flex justify-end gap-2">
          {query.page > 1 ? (
            <Button asChild variant="secondary" className={BUTTON}>
              <Link href={olderHref(query, query.page - 1)}>{copy.previous}</Link>
            </Button>
          ) : null}
          {next ? (
            <Button asChild variant="secondary" className={BUTTON}>
              <Link href={olderHref(query, query.page + 1)}>{copy.next}</Link>
            </Button>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}
