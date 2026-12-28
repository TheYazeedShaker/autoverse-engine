"use client";

import { DenseTable, type DenseColumn } from "@autoverse/ui";
import type { ReactNode } from "react";
import { Badge } from "./badge";
import { leadsCopy } from "./copy";
import { STATUS_WORDS, TYPE_WORDS } from "./lead-words";
import type { OlderLead } from "./older-read";

// One page of older leads in the admin's list. No row action, no link to a person, no reveal and no
// export: these rows are read-only (D22 = B). The page is chosen on the server, so the list shows
// all it is given and the pager under it is links.

const copy = leadsCopy.older;
const c = leadsCopy.columns;

/** What the browser is given: only the fields the list shows. */
export type OlderLeadView = Omit<
  OlderLead,
  "source" | "consent_recorded" | "total_count" | "created_at"
> & {
  /** Already written out, in the time zone the filter counts days in. */
  received: string;
};

function Two({ first, second }: { first: string; second: string | null }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="wrap-anywhere">{first}</span>
      {second ? (
        <span className="text-admin-ink-muted text-xs font-normal wrap-anywhere">{second}</span>
      ) : null}
    </span>
  );
}

const joined = (...parts: (string | null)[]) => parts.filter(Boolean).join(" · ") || null;

/** Under a badge: one small line about it. */
function Under({ badge, note }: { badge: ReactNode; note: string | null }) {
  return (
    <span className="inline-flex flex-col items-start gap-1 max-md:items-end">
      {badge}
      {note ? <span className="text-admin-ink-muted text-xs wrap-anywhere">{note}</span> : null}
    </span>
  );
}

// Five columns, so the list also fits a tablet beside the sidebar: the preferred date sits under the
// type, and the site the request came from under the car.
const COLUMNS: DenseColumn<OlderLeadView>[] = [
  {
    key: "lead",
    header: c.lead,
    cell: (l) => (
      <span className="block md:min-w-36">
        <Two first={l.full_name} second={joined(l.phone_masked, l.email_masked, l.city)} />
      </span>
    ),
  },
  {
    key: "type",
    header: c.type,
    cell: (l) => (
      <Under
        badge={
          l.type ? (
            <Badge tone={TYPE_WORDS[l.type].tone}>{TYPE_WORDS[l.type].label}</Badge>
          ) : (
            l.legacy_kind
          )
        }
        note={l.preferred_date ? copy.prefers(l.preferred_date) : null}
      />
    ),
  },
  {
    key: "model",
    header: c.model,
    cell: (l) => (
      <Two
        first={`${l.brand_id} · ${l.model_id}`}
        second={joined(l.trim_name, l.colour, l.source_host ? copy.via(l.source_host) : null)}
      />
    ),
  },
  {
    key: "status",
    header: c.status,
    cell: (l) => (
      <Under
        badge={
          l.status ? (
            <Badge tone={STATUS_WORDS[l.status].tone}>{STATUS_WORDS[l.status].label}</Badge>
          ) : (
            l.legacy_status
          )
        }
        note={l.has_notes ? copy.hasNotes : null}
      />
    ),
  },
  { key: "received", header: c.received, kind: "number", cell: (l) => l.received },
];

export function OlderLeadsTable({
  leads,
  offset,
  total,
}: {
  leads: readonly OlderLeadView[];
  offset: number;
  total: number;
}) {
  return (
    <DenseTable
      title={copy.title}
      rows={leads}
      columns={COLUMNS}
      rowKey={(l) => l.legacy_id}
      empty={offset > 0 ? copy.pastEnd : copy.empty}
      pageSize={Math.max(1, leads.length)}
      labels={{ showing: (from, to) => copy.showing(offset + from, offset + to, total) }}
    />
  );
}
