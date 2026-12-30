"use client";

import type { LeadType } from "@autoverse/types";
import { DenseTable, type DenseColumn } from "@autoverse/ui";
import Link from "../../components/link";
import type { ReactNode } from "react";
import { NameLink } from "../../components/name-link";
import { Badge } from "./badge";
import { leadsCopy as copy } from "./copy";
import { statusInList, TYPE_WORDS, type LeadStatus } from "./lead-words";

// One page of the leads, new and older together. A new lead's name opens it; an older one is read-only
// (D22 = B): no page of its own, no reveal, no export, and it says where it came from. The page is
// chosen on the server, so the list shows all it is given and the pager under it is links.

/** What the browser is given: only what the list shows, the phone and email masked. */
export interface LeadItem {
  key: string;
  name: string;
  href: string | null;
  contact: string;
  brand: { name: string; href: string | null };
  car: { name: string; href: string | null } | null;
  trim: string | null;
  market: string;
  client: { name: string; href: string } | null;
  type: LeadType | null;
  typeWord: string | null;
  prefers: string | null;
  status: LeadStatus | null;
  statusWord: string | null;
  hasNotes: boolean;
  source: string | null;
  older: boolean;
  day: string;
  age: string;
}

const c = copy.columns;
const Small = ({ children }: { children: ReactNode }) => (
  <span className="text-admin-ink-muted text-xs font-normal wrap-anywhere">{children}</span>
);
/** Lines under each other; at the end of the row on a phone, where a cell sits beside its name. */
const Lines = ({ children }: { children: ReactNode }) => (
  <span className="inline-flex min-w-0 flex-col items-start gap-1 max-md:items-end max-md:text-end">
    {children}
  </span>
);

const COLUMNS: DenseColumn<LeadItem>[] = [
  {
    key: "person",
    header: c.person,
    cell: (l) => (
      <span className="flex min-w-0 flex-col md:min-w-32">
        {l.href ? (
          <Link
            href={l.href}
            prefetch={false}
            className="admin-link flex min-h-11 w-fit min-w-11 items-center wrap-anywhere"
          >
            {l.name}
          </Link>
        ) : (
          <span className="wrap-anywhere">{l.name}</span>
        )}
        <Small>{l.contact}</Small>
      </span>
    ),
  },
  {
    key: "car",
    header: c.car,
    cell: (l) => (
      <Lines>
        {l.car ? <NameLink {...l.car} /> : copy.noCar}
        <Small>
          <NameLink {...l.brand} inLine /> · {l.market}
          {l.client ? (
            <>
              {" · "}
              <NameLink {...l.client} inLine />
            </>
          ) : null}
        </Small>
        {l.trim ? <Small>{l.trim}</Small> : null}
      </Lines>
    ),
  },
  {
    key: "wants",
    header: c.wants,
    cell: (l) => (
      <Lines>
        {l.type ? (
          <Badge tone={TYPE_WORDS[l.type].tone}>{TYPE_WORDS[l.type].label}</Badge>
        ) : (
          (l.typeWord ?? copy.none)
        )}
        {l.prefers ? <Small>{copy.prefers(l.prefers)}</Small> : null}
      </Lines>
    ),
  },
  {
    key: "source",
    header: c.source,
    cell: (l) => (
      <Lines>
        <span className="wrap-anywhere">{l.source ?? copy.none}</span>
        {l.older ? <Small>{copy.olderForm}</Small> : null}
      </Lines>
    ),
  },
  {
    key: "when",
    header: c.when,
    cell: (l) => (
      <Lines>
        <span className="whitespace-nowrap">{l.day}</span>
        <Small>{l.age}</Small>
      </Lines>
    ),
  },
  {
    key: "status",
    header: c.status,
    cell: (l) => (
      <Lines>
        {l.status ? (
          <Badge tone={statusInList(l.status).tone}>{statusInList(l.status).label}</Badge>
        ) : (
          (l.statusWord ?? copy.none)
        )}
        {l.hasNotes ? <Small>{copy.hasNotes}</Small> : null}
      </Lines>
    ),
  },
];

export function LeadsTable({
  leads,
  offset,
  total,
  empty,
  filters,
}: {
  leads: readonly LeadItem[];
  offset: number;
  total: number;
  empty: string;
  filters: ReactNode;
}) {
  return (
    <DenseTable
      title={copy.title}
      rows={leads}
      columns={COLUMNS}
      rowKey={(l) => l.key}
      empty={empty}
      pageSize={Math.max(1, leads.length)}
      labels={{ showing: (from, to) => copy.showing(offset + from, offset + to, total) }}
      filters={filters}
    />
  );
}
