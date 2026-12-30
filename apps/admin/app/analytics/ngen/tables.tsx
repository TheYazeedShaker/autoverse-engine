"use client";

import { DenseTable, type DenseColumn } from "@autoverse/ui";
import { NameLink } from "../../../components/name-link";
import { Bar } from "../parts";
import { ngenCopy } from "./copy";

// The N-Gen tab's two lists: each client's tokens, and what didn't finish. The words are made on the
// server; an amount is in a row only when the database gave it.

const c = ngenCopy.clients;
const p = ngenCopy.problems;
const Small = ({ children }: { children: string }) => (
  <span className="text-admin-ink-muted text-xs font-normal wrap-anywhere">{children}</span>
);
const STACK = "inline-flex min-w-0 flex-col items-start gap-1 max-md:items-end max-md:text-end";

export interface ClientItem {
  id: string;
  name: string;
  href: string | null;
  under: string;
  tokens: { used: string; note: string; percent: number } | null;
  lasts: string;
  pace: string | null;
  /** Gone, or gone within 14 days. */
  soon: boolean;
  pictures: string;
  /** What it cost us; under it, what its tokens are worth and the margin. */
  money: { cost: string; note: string } | null;
}

const CLIENTS: DenseColumn<ClientItem>[] = [
  {
    key: "client",
    header: c.client,
    cell: (r) => (
      <span className="flex min-w-0 flex-col items-start">
        <NameLink name={r.name} href={r.href} />
        <Small>{r.under}</Small>
      </span>
    ),
  },
  {
    key: "tokens",
    header: c.tokens,
    cell: (r) =>
      r.tokens ? (
        <span className={`${STACK} w-44 max-w-full`}>
          <span>{r.tokens.used}</span>
          <Bar value={r.tokens.percent} />
          <Small>{r.tokens.note}</Small>
        </span>
      ) : (
        ngenCopy.lasts.none
      ),
  },
  {
    key: "lasts",
    header: c.lasts,
    cell: (r) => (
      <span className={STACK}>
        <span className={r.soon ? "text-admin-warning font-semibold" : undefined}>{r.lasts}</span>
        {r.pace ? <Small>{r.pace}</Small> : null}
      </span>
    ),
  },
  { key: "pictures", header: c.pictures, kind: "number", cell: (r) => r.pictures },
];
/** One column for the three, so the list still fits a tablet beside the sidebar. */
const MONEY: DenseColumn<ClientItem> = {
  key: "money",
  header: ngenCopy.kpi.cost,
  kind: "number",
  cell: (r) =>
    r.money ? (
      <span className="inline-flex flex-col items-end gap-1">
        <span>{r.money.cost}</span>
        <Small>{r.money.note}</Small>
      </span>
    ) : (
      ngenCopy.lasts.none
    ),
};

export function ClientsTable({ rows, money }: { rows: readonly ClientItem[]; money: boolean }) {
  return (
    <DenseTable
      title={c.title}
      rows={rows}
      columns={money ? [...CLIENTS, MONEY] : CLIENTS}
      rowKey={(r) => r.id}
      empty={c.empty}
      footer="paged"
    />
  );
}

export interface ProblemItem {
  key: string;
  tool: string;
  person: string | null;
  client: { name: string; href: string | null } | null;
  why: string;
  when: string;
}

const PROBLEMS: DenseColumn<ProblemItem>[] = [
  { key: "tool", header: p.tool, cell: (r) => r.tool },
  {
    key: "who",
    header: p.who,
    cell: (r) => (
      <span className="wrap-anywhere">
        {r.person}
        {r.person && r.client ? " · " : null}
        {r.client ? <NameLink {...r.client} inLine /> : null}
        {r.person || r.client ? null : ngenCopy.lasts.none}
      </span>
    ),
  },
  { key: "why", header: p.why, cell: (r) => r.why },
  {
    key: "when",
    header: p.when,
    cell: (r) => <span className="whitespace-nowrap">{r.when}</span>,
  },
];

export function ProblemsTable({ rows }: { rows: readonly ProblemItem[] }) {
  return (
    <DenseTable
      title={p.title}
      rows={rows}
      columns={PROBLEMS}
      rowKey={(r) => r.key}
      empty={p.allDone}
      pageSize={10}
      footer="paged"
    />
  );
}
