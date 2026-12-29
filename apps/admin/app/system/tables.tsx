"use client";

import { DenseTable, type DenseColumn } from "@autoverse/ui";
import { NameLink } from "../../components/name-link";
import { CarName } from "../../lib/live/car-link";
import { num } from "../../lib/live/words";
import { Badge } from "../leads/badge";
import { systemCopy } from "./copy";
import type { AlertLine, CheckRow, CheckState, ClientRow, RecipientRow, SignInRow } from "./rows";

const STATE = { failing: "warning", working: "success", unchecked: "neutral" } as const;
const State = ({ state }: { state: CheckState | null }) =>
  state ? (
    <Badge tone={STATE[state]}>{systemCopy.checks.states[state]}</Badge>
  ) : (
    systemCopy.checks.none
  );

const BAR = {
  good: "bg-admin-success h-4",
  bad: "bg-admin-error h-4",
  none: "bg-admin-line h-1",
} as const;

/** A bar a day. Its words say the same, for whoever can't see it or the colours. */
function Days({ days }: { days: CheckRow["days"] }) {
  const known = days.filter((d) => d !== "none").length;
  if (known === 0) return systemCopy.checks.none;
  return (
    <span className="inline-flex items-end gap-0.5">
      {days.map((d, i) => (
        <span key={i} aria-hidden="true" className={`w-1.5 rounded-sm ${BAR[d]}`} />
      ))}
      <span className="sr-only">
        {systemCopy.checks.summary(days.filter((d) => d === "bad").length, known)}
      </span>
    </span>
  );
}

export function ChecksTable({
  rows,
  linked,
  days,
}: {
  rows: CheckRow[];
  linked: boolean;
  days: number;
}) {
  const copy = systemCopy.checks;
  const columns: DenseColumn<CheckRow>[] = [
    {
      key: "car",
      header: copy.car,
      searchText: (r) => `${r.name} ${r.under}`,
      cell: (r) => (
        <CarName id={r.id ?? ""} name={r.name} under={r.under} linked={linked && r.id !== null} />
      ),
    },
    { key: "state", header: copy.state, cell: (r) => <State state={r.state} /> },
    { key: "days", header: copy.days, cell: (r) => <Days days={r.days} /> },
    {
      key: "passed",
      header: copy.passed,
      kind: "number",
      cell: (r) => (r.passed === null ? copy.none : `${r.passed}%`),
    },
    {
      key: "failed",
      header: copy.missed,
      kind: "number",
      cell: (r) => (r.checks === 0 ? copy.none : num(r.failed)),
    },
  ];
  return (
    <DenseTable
      title={copy.title(days)}
      rows={rows}
      columns={columns}
      rowKey={(r) => r.key}
      pageSize={10}
      empty={copy.empty}
      search={{ label: copy.search, noMatches: copy.noMatches }}
    />
  );
}

const LEVEL = { bad: "warning", warning: "warning", info: "info" } as const;

export function AlertsTable({ rows }: { rows: AlertLine[] }) {
  const copy = systemCopy.alerts;
  const columns: DenseColumn<AlertLine>[] = [
    {
      key: "alert",
      header: copy.alert,
      cell: (r) => (
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold break-words">{r.title}</span>
          {r.body ? (
            <span className="text-admin-ink-muted text-xs wrap-anywhere">{r.body}</span>
          ) : null}
        </span>
      ),
    },
    {
      key: "level",
      header: copy.level,
      cell: (r) => <Badge tone={LEVEL[r.level]}>{copy.levels[r.level]}</Badge>,
    },
    { key: "when", header: copy.when, cell: (r) => r.when },
    { key: "read", header: copy.read, cell: (r) => (r.read ? copy.isRead : copy.unread) },
  ];
  return (
    <DenseTable
      title={copy.title}
      rows={rows}
      columns={columns}
      rowKey={(r) => String(r.id)}
      pageSize={5}
      empty={copy.empty}
    />
  );
}

const RECIPIENT = { on: "success", off: "neutral", left: "neutral" } as const;

export function RecipientsTable({ rows }: { rows: RecipientRow[] }) {
  const copy = systemCopy.emails;
  const columns: DenseColumn<RecipientRow>[] = [
    {
      key: "address",
      header: copy.address,
      cell: (r) => <span className="font-semibold wrap-anywhere">{r.address}</span>,
    },
    {
      key: "state",
      header: copy.state,
      cell: (r) => <Badge tone={RECIPIENT[r.state]}>{copy.states[r.state]}</Badge>,
    },
    { key: "about", header: copy.kinds, cell: (r) => r.about },
  ];
  return (
    <DenseTable
      title={copy.title}
      rows={rows}
      columns={columns}
      rowKey={(r) => r.address}
      footer="paged"
      empty={copy.none}
    />
  );
}

const SIGN_IN = {
  asks: "warning",
  fine: "neutral",
  signedOut: "neutral",
  signed_in: "success",
  seen: "neutral",
  refused: "warning",
  no_access: "warning",
} as const;

export function SignInsTable({ rows }: { rows: SignInRow[] }) {
  const copy = systemCopy.nGen;
  const words = {
    ...copy.kinds,
    asks: copy.asks,
    fine: copy.fine,
    signedOut: copy.signedOut,
  };
  const columns: DenseColumn<SignInRow>[] = [
    {
      key: "person",
      header: copy.person,
      searchText: (r) => `${r.person} ${r.client ?? ""} ${r.from}`,
      cell: (r) => <span className="font-semibold wrap-anywhere">{r.person}</span>,
    },
    {
      key: "client",
      header: copy.client,
      cell: (r) => (r.client ? <NameLink name={r.client} href={r.clientHref} /> : copy.noClient),
    },
    { key: "from", header: copy.from, cell: (r) => r.from },
    { key: "when", header: copy.when, cell: (r) => r.when },
    {
      key: "status",
      header: copy.status,
      cell: (r) => <Badge tone={SIGN_IN[r.status]}>{words[r.status]}</Badge>,
    },
  ];
  return (
    <DenseTable
      title={copy.title}
      rows={rows}
      columns={columns}
      rowKey={(r) => r.key}
      pageSize={10}
      empty={copy.empty}
      search={{ label: copy.search, noMatches: copy.noMatches }}
    />
  );
}

export function CountriesTable({ rows }: { rows: ClientRow[] }) {
  const copy = systemCopy.nGen;
  const columns: DenseColumn<ClientRow>[] = [
    {
      key: "client",
      header: copy.client,
      cell: (r) => <NameLink name={r.name} href={r.href} />,
    },
    {
      key: "places",
      header: copy.places,
      cell: (r) => (r.countries.length > 0 ? r.countries.join(", ") : copy.anywhere),
    },
  ];
  return (
    <DenseTable
      title={copy.countries}
      rows={rows}
      columns={columns}
      rowKey={(r) => r.id}
      footer="paged"
      empty={copy.noClients}
    />
  );
}
