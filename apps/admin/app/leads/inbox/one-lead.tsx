import { RECORD } from "../../../lib/shell/shapes";
import { AreaSkeleton } from "../../../components/shell/area-skeleton";
import { Button } from "@autoverse/ui";
import Link from "../../../components/link";
import { Suspense } from "react";
import { requestLogger, serverClient } from "../../../lib/auth/server";
import { leadsCopy } from "../copy";
import { STATUS_WORDS } from "../lead-words";
import { Problem } from "../problem";
import { leadsHref, type LeadsQuery } from "../query";
import { addLeadNote, revealLeadContact, setLeadStatus } from "./actions";
import { detailCopy } from "./copy";
import { readLead, type LeadDetailRow, type ReadFailure, type TimelineRow } from "./inbox-read";
import { LeadDetail } from "./lead-detail";
import type { LeadListItem, TimelineEntry } from "./types";

// One new lead, when the address names one. It loads behind the page's frame. Only what the screen shows
// goes to the browser, field by field, and the controls for working it only when the database says the
// person may.

export const PANEL = "admin-card border-admin-line text-dense rounded-lg border px-4 py-4";

export function OneLead(props: { id: string; query: LeadsQuery }) {
  return (
    <Suspense
      key={props.id}
      fallback={<AreaSkeleton area="leads" label={detailCopy.loading} parts={RECORD} />}
    >
      <Lead {...props} />
    </Suspense>
  );
}

async function Lead({ id, query }: { id: string; query: LeadsQuery }) {
  const read = await readLead(await serverClient(), id, await requestLogger());
  const back = leadsHref(query, query.page);
  if (read.kind !== "ok")
    return <Failure kind={read.kind} retry={leadsHref(query, query.page, id)} />;
  const lead = read.data;
  return (
    <LeadDetail
      lead={{
        ...toItem(lead),
        emailMasked: lead.email_masked,
        trim: lead.trim_name,
        preferredTime: lead.preferred_time,
        reference: lead.reference,
        consent: { at: lead.consent_at, version: lead.consent_text_version },
        timeline: lead.timeline.map(toEntry),
      }}
      backHref={back}
      reveal={lead.can_reveal || lead.can_work ? revealLeadContact : undefined}
      actions={lead.can_work ? { setStatus: setLeadStatus, addNote: addLeadNote } : undefined}
    />
  );
}

function toItem(l: LeadDetailRow): LeadListItem {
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

export function Failure({
  kind,
  retry,
  missing = detailCopy.missing,
}: {
  kind: ReadFailure["kind"];
  retry: string;
  missing?: string;
}) {
  if (kind === "failed") return <Problem words={detailCopy.failed} retry={retry} />;
  if (kind === "refused") return <Problem words={leadsCopy.refused} retry={null} />;
  return (
    <div role="alert" className={`${PANEL} flex flex-wrap items-center gap-3`}>
      <p className="text-admin-error me-auto">
        {kind === "missing" ? missing : detailCopy.notFound}
      </p>
      <Button asChild variant="secondary" className="min-h-11">
        <Link href="/leads">{detailCopy.back}</Link>
      </Button>
    </div>
  );
}
