"use client";

import { DenseTable, type DenseColumn } from "@autoverse/ui";
import Link from "../../components/link";
import { useState, useSyncExternalStore } from "react";
import { NameLink } from "../../components/name-link";
import { Badge } from "../leads/badge";
import { NativeSelect } from "../leads/inbox/native-select";
import { financeCopy as copy } from "./copy";
import { invoicesCopy } from "./invoices/copy";
import type { ContractLine, ExceptionLine, InvoiceLine } from "./model";
import {
  CONTRACT_FILTERS,
  INVOICE_FILTERS,
  type ContractFilter,
  type InvoiceFilter,
} from "./query";

// The page's three lists. Each gets every row, already in words, so its filter and search ask nobody.

const PHONE = "(width < 48rem)";
function followPhone(changed: () => void) {
  const media = window.matchMedia(PHONE);
  media.addEventListener("change", changed);
  return () => media.removeEventListener("change", changed);
}
/** Rows on a page of a list: fewer on a phone, where each row is a card. */
const useRows = () =>
  useSyncExternalStore(
    followPhone,
    () => (window.matchMedia(PHONE).matches ? 5 : 10),
    () => 10,
  );

const NEW_TAB = { target: "_blank", rel: "noopener noreferrer" } as const;
const Small = ({ children }: { children: string }) => (
  <span className="text-admin-ink-muted text-xs font-normal">{children}</span>
);
const STACK = "flex min-w-0 flex-col max-md:items-end";

function Filter<F extends string>({
  label,
  value,
  all,
  options,
  words,
  onChange,
}: {
  label: string;
  value: F | "";
  all: string;
  options: readonly F[];
  words: Record<F, string>;
  onChange: (value: F | "") => void;
}) {
  return (
    <NativeSelect
      label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as F | "")}
      options={[{ value: "", label: all }, ...options.map((f) => ({ value: f, label: words[f] }))]}
    />
  );
}

const ACTION =
  "admin-link text-dense inline-flex min-h-11 items-center text-end font-semibold lg:whitespace-nowrap";

const i = copy.invoices;
const INVOICES: DenseColumn<InvoiceLine>[] = [
  {
    key: "number",
    header: i.columns.number,
    searchText: (r) => r.number,
    cell: (r) => (
      <span className="flex min-w-0 flex-col">
        <Link
          href={r.href}
          prefetch={false}
          aria-label={i.open(r.number)}
          className="admin-link inline-flex min-h-11 min-w-11 items-center self-start whitespace-nowrap"
        >
          {r.number}
        </Link>
        <Small>{r.issued}</Small>
      </span>
    ),
  },
  {
    key: "client",
    header: i.columns.client,
    searchText: (r) => r.client,
    cell: (r) => <NameLink name={r.client} href={r.clientHref} />,
  },
  {
    key: "due",
    header: i.columns.due,
    cell: (r) => (
      <span className={`${STACK} whitespace-nowrap`}>
        {r.due}
        {r.daysLate > 0 ? (
          <span className="text-admin-error text-xs font-semibold">{i.late(r.daysLate)}</span>
        ) : null}
      </span>
    ),
  },
  {
    key: "amount",
    header: i.columns.amount,
    kind: "number",
    cell: (r) => (
      <span className="flex flex-col items-end">
        {r.total}
        {r.owed ? <span className="text-xs font-semibold">{r.owed}</span> : null}
      </span>
    ),
  },
  {
    key: "state",
    header: i.columns.state,
    cell: (r) => <Badge tone={r.tone}>{i.states[r.state]}</Badge>,
  },
];

export function InvoicesTable({
  lines,
  first,
}: {
  lines: InvoiceLine[];
  first: InvoiceFilter | "";
}) {
  const [filter, setFilter] = useState(first);
  const rows = useRows();
  return (
    <DenseTable
      title={i.title}
      rows={filter ? lines.filter((l) => l.filters.includes(filter)) : lines}
      columns={INVOICES}
      rowKey={(r) => r.id}
      pageSize={rows}
      empty={i.none}
      search={{ label: i.search, noMatches: i.noMatches }}
      filters={
        <Filter
          label={i.filter}
          value={filter}
          all={i.all}
          options={INVOICE_FILTERS}
          words={i.filters}
          onChange={setFilter}
        />
      }
      rowActions={
        lines.some((l) => l.action)
          ? (r) =>
              r.action?.here ? (
                <Link
                  href={r.action.href}
                  prefetch={false}
                  aria-label={invoicesCopy.ofInvoice(r.action.label, r.number)}
                  className={ACTION}
                >
                  {r.action.label}
                </Link>
              ) : r.action ? (
                <a
                  href={r.action.href}
                  {...NEW_TAB}
                  aria-label={copy.current.of(r.action.label, r.number)}
                  className={ACTION}
                >
                  {r.action.label}
                </a>
              ) : null
          : undefined
      }
    />
  );
}

const c = copy.contracts;
const CONTRACTS: DenseColumn<ContractLine>[] = [
  {
    key: "client",
    header: c.columns.client,
    searchText: (r) => r.client,
    cell: (r) => <NameLink name={r.client} href={r.clientHref} />,
  },
  {
    key: "plan",
    header: c.columns.plan,
    searchText: (r) => r.plan,
    cell: (r) => (
      <span className={STACK}>
        {r.plan}
        {r.billed ? <Small>{r.billed}</Small> : null}
      </span>
    ),
  },
  { key: "value", header: c.columns.value, kind: "number", cell: (r) => r.value },
  {
    key: "state",
    header: c.columns.state,
    cell: (r) => <Badge tone={r.standing.tone}>{r.standing.label}</Badge>,
  },
  {
    key: "ends",
    header: c.columns.ends,
    cell: (r) => <span className={r.due ? "font-semibold" : undefined}>{r.ends ?? "–"}</span>,
  },
];

export function ContractsTable({
  lines,
  first,
}: {
  lines: ContractLine[];
  first: ContractFilter | "";
}) {
  const [filter, setFilter] = useState(first);
  const rows = useRows();
  return (
    <DenseTable
      title={c.title}
      rows={filter ? lines.filter((l) => l.filters.includes(filter)) : lines}
      columns={CONTRACTS}
      rowKey={(r) => r.id}
      pageSize={rows}
      empty={c.none}
      search={{ label: c.search, noMatches: c.noMatches }}
      filters={
        <Filter
          label={c.filter}
          value={filter}
          all={c.all}
          options={CONTRACT_FILTERS}
          words={c.filters}
          onChange={setFilter}
        />
      }
    />
  );
}

const x = copy.exceptions;
const EXCEPTIONS: DenseColumn<ExceptionLine>[] = [
  {
    key: "client",
    header: x.columns.client,
    cell: (r) => <NameLink name={r.client} href={r.clientHref} />,
  },
  { key: "what", header: x.columns.what, cell: (r) => r.what },
  { key: "value", header: x.columns.value, cell: (r) => r.value },
  {
    key: "why",
    header: x.columns.why,
    cell: (r) => <span className="wrap-anywhere">{r.why}</span>,
  },
  {
    key: "last",
    header: x.columns.last,
    cell: (r) => (
      <span className={STACK}>
        {r.last}
        <Small>{r.left}</Small>
      </span>
    ),
  },
];

export const ExceptionsTable = ({ lines }: { lines: ExceptionLine[] }) => (
  <DenseTable
    title={x.title}
    rows={lines}
    columns={EXCEPTIONS}
    rowKey={(r) => r.key}
    empty={x.none}
    footer="paged"
  />
);
