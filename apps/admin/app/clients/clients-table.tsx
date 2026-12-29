"use client";

import { DenseTable, type DenseColumn } from "@autoverse/ui";
import Link from "next/link";
import { Badge } from "../leads/badge";
import { clientsCopy as copy } from "./copy";
import type { Standing } from "./words";

/** What the browser is given: only what the list shows, already in words. */
export interface ClientItem {
  id: string;
  name: string;
  ours: boolean;
  brands: string[];
  plan: string | null;
  standing: Standing;
  value: string;
}

const c = copy.columns;

const COLUMNS: DenseColumn<ClientItem>[] = [
  {
    key: "client",
    header: c.client,
    searchText: (r) => r.name,
    cell: (r) => (
      <span className="flex min-w-0 flex-col">
        <Link
          href={`/clients?client=${r.id}`}
          prefetch={false}
          className="admin-link inline-flex min-h-11 min-w-11 items-center wrap-anywhere"
        >
          {r.name}
        </Link>
        {r.ours ? (
          <span className="text-admin-ink-muted text-xs font-normal">{copy.ours}</span>
        ) : null}
      </span>
    ),
  },
  {
    key: "brands",
    header: c.brands,
    searchText: (r) => r.brands.join(" "),
    cell: (r) =>
      r.brands.length > 0 ? (
        r.brands.join(" · ")
      ) : (
        <span className="text-admin-ink-muted">{copy.noBrands}</span>
      ),
  },
  {
    key: "plan",
    header: c.plan,
    cell: (r) => r.plan ?? <span className="text-admin-ink-muted">{copy.noPlan}</span>,
  },
  {
    key: "contract",
    header: c.contract,
    cell: (r) => (
      <span className="inline-flex flex-col items-start gap-1 max-md:items-end">
        <Badge tone={r.standing.tone}>{r.standing.label}</Badge>
        {r.standing.note ? (
          <span className="text-admin-ink-muted text-xs">{r.standing.note}</span>
        ) : null}
      </span>
    ),
  },
  { key: "value", header: c.value, kind: "number", cell: (r) => r.value },
];

export function ClientsTable({ clients }: { clients: readonly ClientItem[] }) {
  return (
    <DenseTable
      title={copy.title}
      rows={clients}
      columns={COLUMNS}
      rowKey={(r) => r.id}
      empty={copy.empty}
      search={{ label: copy.search, noMatches: copy.noMatches }}
      pageSize={50}
    />
  );
}
