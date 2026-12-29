import { Button } from "@autoverse/ui";
import { LEAD_TYPES } from "@autoverse/types";
import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { requestLogger, serverClient } from "../../../lib/auth/server";
import { ALL_MARKETS, MARKET_COOKIE, readChoice } from "../../../lib/shell/market-choice";
import { readMarkets } from "../../../lib/shell/markets";
import { leadsCopy } from "../copy";
import { STATUS_WORDS } from "../lead-words";
import { Pager } from "../pager";
import { addLeadNote, exportLeads, revealLeadContact, setLeadStatus } from "./actions";
import { detailCopy, inboxCopy } from "./copy";
import { LeadDetail } from "./lead-detail";
import { LeadInbox } from "./lead-inbox";
import {
  readInbox,
  readLead,
  type LeadDetailRow,
  type LeadListRow,
  type ReadFailure,
  type TimelineRow,
} from "./inbox-read";
import { hasNextInboxPage, INBOX_PAGE_SIZE, inboxHref, type InboxQuery } from "./query";
import type { LeadListItem, TimelineEntry } from "./types";

// The inbox tab: the list, or one lead when the address names one. Each loads behind the page's
// frame. Only what a screen shows goes to the browser, field by field, and the controls for working a
// lead only when the database says the person may.

const PANEL = "admin-card border-admin-line text-dense rounded-lg border px-4 py-4";

export function Inbox({
  query,
  leadId,
  userId,
}: {
  query: InboxQuery;
  leadId: string | null;
  userId: string;
}) {
  const loading = leadId ? detailCopy.loading : inboxCopy.loading;
  return (
    <Suspense
      key={inboxHref(query, query.page, leadId ?? undefined)}
      fallback={
        <p role="status" className={`${PANEL} text-admin-ink-muted`}>
          {loading}
        </p>
      }
    >
      {leadId ? <OneLead id={leadId} query={query} /> : <List query={query} userId={userId} />}
    </Suspense>
  );
}

/** The top bar's market, read as the shell reads it; null for all of them. */
async function chosenMarket(userId: string): Promise<string | null> {
  const markets = await readMarkets(await serverClient(), await requestLogger());
  const choice = readChoice((await cookies()).get(MARKET_COOKIE)?.value, userId, markets);
  return choice === ALL_MARKETS ? null : choice;
}

async function List({ query, userId }: { query: InboxQuery; userId: string }) {
  const market = await chosenMarket(userId);
  const read = await readInbox(await serverClient(), query, market, await requestLogger());
  if (read.kind !== "ok") return <Failure kind={read.kind} retry={inboxHref(query, query.page)} />;
  const { data } = read;
  const { type, status, from, to } = query;
  const filters = { type, status, from, to };
  return (
    <>
      <LeadInbox
        leads={data.leads.map(toItem)}
        total={data.total}
        people={data.people}
        offset={(query.page - 1) * INBOX_PAGE_SIZE}
        page={query.page}
        kpis={{
          newToday: data.kpis.new_today,
          newTodayByType: LEAD_TYPES.flatMap((t) => {
            const count = data.kpis.new_today_by_type[t] ?? 0;
            return count > 0 ? [{ type: t, count }] : [];
          }),
          awaitingFirstContact: data.kpis.awaiting_first_contact,
          testDrives: data.kpis.test_drives_7_days,
          testDrivesBefore: data.kpis.test_drives_7_days_before,
        }}
        filters={filters}
        badDates={query.badDates}
        oneMarket={market !== null}
        now={Date.now()}
        onExport={data.can_work ? exportLeads.bind(null, { market, ...filters }) : undefined}
      />
      <Pager
        label={inboxCopy.pages}
        newer={
          query.page > 1
            ? { label: inboxCopy.previous, href: inboxHref(query, query.page - 1) }
            : null
        }
        older={
          hasNextInboxPage(query.page, data.total)
            ? { label: inboxCopy.next, href: inboxHref(query, query.page + 1) }
            : null
        }
      />
    </>
  );
}

async function OneLead({ id, query }: { id: string; query: InboxQuery }) {
  const read = await readLead(await serverClient(), id, await requestLogger());
  const back = inboxHref(query, query.page);
  if (read.kind !== "ok") return <Failure kind={read.kind} retry={inboxHref(query, 1, id)} />;
  const lead = read.data;
  return (
    <LeadDetail
      lead={{
        ...toItem(lead),
        emailMasked: lead.email_masked,
        trim: lead.trim_name,
        preferredTime: lead.preferred_time,
        reference: lead.reference,
        consentAt: lead.consent_at,
        consentVersion: lead.consent_text_version,
        timeline: lead.timeline.map(toEntry),
      }}
      backHref={back}
      actions={
        lead.can_work
          ? { reveal: revealLeadContact, setStatus: setLeadStatus, addNote: addLeadNote }
          : undefined
      }
    />
  );
}

function toItem(l: LeadListRow | LeadDetailRow): LeadListItem {
  return {
    id: l.id,
    name: l.full_name,
    phoneMasked: l.phone_masked,
    city: l.city,
    type: l.type,
    brand: l.brand_name,
    model: l.model_name,
    source: l.source,
    status: l.status,
    createdAt: l.created_at,
  };
}

export function toEntry(t: TimelineRow): TimelineEntry {
  const words = detailCopy.events;
  const label = (s: TimelineRow["from"]) => (s ? STATUS_WORDS[s].label : leadsCopy.none);
  const text = {
    captured: () => words.captured(t.source),
    status_change: () => words.status(label(t.from), label(t.to)),
    contact_attempt: () => words.contact,
    score_update: () => words.score,
    note: () => t.note ?? (t.note_withheld ? words.noteWithheld : leadsCopy.none),
  }[t.event]();
  return {
    id: t.id,
    at: t.at,
    text,
    who: t.actor_name ?? (t.by_staff ? detailCopy.colleague : null),
  };
}

function Failure({ kind, retry }: { kind: ReadFailure["kind"]; retry: string }) {
  if (kind === "missing") return <NotReady />;
  const words = {
    refused: inboxCopy.refused,
    not_found: detailCopy.notFound,
    failed: inboxCopy.failed,
  }[kind];
  return (
    <div role="alert" className={`${PANEL} flex flex-wrap items-center gap-3`}>
      <p className="text-admin-error me-auto">{words}</p>
      {kind === "failed" ? (
        <Button asChild variant="secondary" className="min-h-11">
          {/* A plain link: a full load, so the read really runs again. */}
          <a href={retry}>{inboxCopy.retry}</a>
        </Button>
      ) : null}
      {kind === "not_found" ? (
        <Button asChild variant="secondary" className="min-h-11">
          <Link href="/leads?tab=inbox">{detailCopy.back}</Link>
        </Button>
      ) : null}
    </div>
  );
}

/** The database doesn't have the inbox's functions yet (20261229100000_leads_inbox.sql). */
function NotReady() {
  const copy = leadsCopy.inboxNotReady;
  return (
    <section className={`${PANEL} flex flex-col items-start gap-3`}>
      <h2 className="font-semibold">{copy.title}</h2>
      <p className="text-admin-ink-muted">{copy.sentence}</p>
      <Button asChild variant="secondary" className="min-h-11">
        <Link href="/leads?tab=older">{copy.action}</Link>
      </Button>
    </section>
  );
}
