"use client";

import { DenseTable, type DenseColumn } from "@autoverse/ui";
import { NameLink } from "../../components/name-link";
import { pricesCopy } from "./copy";
import type { ExceptionLine } from "./uses";

const copy = pricesCopy.exceptions;

const columns = (linked: boolean): DenseColumn<ExceptionLine>[] => [
  {
    key: "client",
    header: copy.columns.client,
    searchText: (r) => r.client,
    cell: (r) => (
      <NameLink name={r.client} href={linked ? `/clients?client=${r.clientId}&tab=plan` : null} />
    ),
  },
  { key: "what", header: copy.columns.what, searchText: (r) => r.what, cell: (r) => r.what },
  {
    key: "gets",
    header: copy.columns.gets,
    cell: (r) => (
      <span className="flex flex-col">
        {r.gets}
        {r.instead ? (
          <span className="text-admin-ink-muted text-xs">{copy.instead(r.instead)}</span>
        ) : null}
      </span>
    ),
  },
  { key: "until", header: copy.columns.until, cell: (r) => r.until },
  {
    key: "why",
    header: copy.columns.why,
    cell: (r) => <span className="text-admin-ink-muted">{r.why}</span>,
  },
];

export function ExceptionsTable({ lines, linked }: { lines: ExceptionLine[]; linked: boolean }) {
  return (
    <DenseTable
      title={copy.title}
      rows={lines}
      columns={columns(linked)}
      rowKey={(r) => r.key}
      empty={copy.none}
      search={{ label: copy.search, noMatches: copy.noMatches }}
      footer="paged"
    />
  );
}
