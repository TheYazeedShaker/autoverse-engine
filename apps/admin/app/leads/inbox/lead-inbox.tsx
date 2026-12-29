"use client";

import { LEAD_TYPES } from "@autoverse/types";
import { Button, DenseTable, KpiCard, type DenseColumn } from "@autoverse/ui";
import Form from "next/form";
import Link from "next/link";
import { Badge } from "../badge";
import { leadsCopy } from "../copy";
import { LEAD_STATUSES, STATUS_WORDS, TYPE_WORDS } from "../lead-words";
import { inboxCopy as copy } from "./copy";
import { ExportButton } from "./export-button";
import { NativeSelect } from "./native-select";
import { inboxHref, type InboxFilters } from "./query";
import type { ExportResult, InboxKpis, LeadListItem } from "./types";
import { age } from "./when";

// The inbox, as the approved Leads design draws it. Left out because nothing holds the data (D11): Assigned, the response-time target and its breaches,
// "Unassigned first", the lead-to-showroom rate, the sources panel and dealer routing.

const c = leadsCopy.columns;

export interface LeadInboxProps {
  leads: readonly LeadListItem[];
  /** The leads the filters match, and the people in them: what an export holds. */
  total: number;
  people: number;
  /** Where this page starts in them. */
  offset: number;
  page: number;
  kpis: InboxKpis;
  filters: InboxFilters;
  badDates: boolean;
  /** Whether the top bar has one market chosen: an empty list then says so. */
  oneMarket: boolean;
  /** The server's clock, so the first paint and the browser agree on every age. */
  now: number;
  /** Absent for anyone who may only read leads: then there is no export at all. */
  onExport?: () => Promise<ExportResult>;
}

const Muted = ({ children }: { children: string }) => (
  <span className="text-admin-ink-muted wrap-anywhere">{children}</span>
);

function testDriveTrend(k: InboxKpis) {
  if (k.testDrivesBefore === 0) return { meta: copy.kpi.noneBefore, tone: "neutral" as const };
  const percent = Math.round((k.testDrives / k.testDrivesBefore - 1) * 100);
  return {
    meta: copy.kpi.vsBefore(percent),
    tone: percent > 0 ? ("success" as const) : ("neutral" as const),
  };
}

export function LeadInbox({
  leads,
  total,
  people,
  offset,
  page,
  kpis,
  filters,
  badDates,
  oneMarket,
  now,
  onExport,
}: LeadInboxProps) {
  const columns: DenseColumn<LeadListItem>[] = [
    {
      key: "lead",
      header: c.lead,
      cell: (l) => (
        <span className="flex min-w-0 flex-col">
          <Link
            href={inboxHref(filters, page, l.id)}
            className="admin-link flex min-h-11 w-fit items-center break-words"
          >
            {l.name}
          </Link>
          <span className="text-admin-ink-muted text-xs font-normal">
            {[l.phoneMasked, l.city].filter(Boolean).join(" · ")}
          </span>
        </span>
      ),
    },
    {
      key: "type",
      header: c.type,
      cell: (l) => <Badge tone={TYPE_WORDS[l.type].tone}>{TYPE_WORDS[l.type].label}</Badge>,
    },
    {
      key: "model",
      header: c.model,
      cell: (l) => <Muted>{[l.brand, l.model].filter(Boolean).join(" · ")}</Muted>,
    },
    { key: "source", header: c.source, cell: (l) => <Muted>{l.source ?? leadsCopy.none}</Muted> },
    {
      key: "status",
      header: c.status,
      cell: (l) => <Badge tone={STATUS_WORDS[l.status].tone}>{STATUS_WORDS[l.status].label}</Badge>,
    },
    {
      key: "age",
      header: c.age,
      kind: "number",
      cell: (l) => <span className="whitespace-nowrap">{age(l.createdAt, now)}</span>,
    },
  ];
  const filtered = Object.values(filters).some((value) => value !== null);
  const emptyLine =
    offset > 0
      ? copy.pastEnd
      : filtered
        ? copy.noMatches
        : oneMarket
          ? copy.noneInMarket
          : copy.empty;
  const byType = kpis.newTodayByType
    .map((t) => `${t.count} ${copy.kpi.ofType[t.type][t.count === 1 ? 0 : 1]}`)
    .join(" · ");
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-admin-ink-muted text-dense">{copy.line}</p>
        {onExport ? <ExportButton people={people} leads={total} onExport={onExport} /> : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard
          label={copy.kpi.newToday}
          value={String(kpis.newToday)}
          meta={byType || copy.kpi.noneToday}
        />
        <KpiCard
          label={copy.kpi.awaiting}
          value={String(kpis.awaitingFirstContact)}
          meta={copy.kpi.awaitingMeta}
        />
        <KpiCard
          label={copy.kpi.testDrives}
          value={String(kpis.testDrives)}
          {...testDriveTrend(kpis)}
        />
      </div>
      {badDates ? (
        <p role="status" className="text-admin-warning text-dense">
          {copy.badDates}
        </p>
      ) : null}
      <DenseTable
        title={copy.title}
        rows={leads}
        columns={columns}
        rowKey={(l) => l.id}
        empty={emptyLine}
        pageSize={Math.max(1, leads.length)}
        labels={{ showing: (from, to) => copy.showing(offset + from, offset + to, total) }}
        filters={
          <Form action="/leads" className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="tab" value="inbox" />
            <NativeSelect
              label={copy.type}
              name="type"
              defaultValue={filters.type ?? ""}
              options={[
                { value: "", label: copy.allTypes },
                ...LEAD_TYPES.map((t) => ({ value: t, label: TYPE_WORDS[t].label })),
              ]}
            />
            <NativeSelect
              label={copy.status}
              name="status"
              defaultValue={filters.status ?? ""}
              options={[
                { value: "", label: copy.allStatuses },
                ...LEAD_STATUSES.map((s) => ({ value: s, label: STATUS_WORDS[s].label })),
              ]}
            />
            {(["from", "to"] as const).map((name) => (
              <label key={name} className="text-admin-ink-muted flex items-center gap-2 text-xs">
                {copy[name]}
                <input
                  type="date"
                  name={name}
                  defaultValue={filters[name] ?? ""}
                  className="border-fg-muted bg-field text-on-field text-dense focus-visible:outline-admin-focus min-h-11 rounded-md border px-3 focus-visible:outline-2 focus-visible:outline-offset-2"
                />
              </label>
            ))}
            <Button type="submit" size="sm" variant="secondary" className="min-h-11">
              {copy.show}
            </Button>
            <Button asChild size="sm" variant="ghost" className="min-h-11">
              <Link href="/leads?tab=inbox">{copy.clear}</Link>
            </Button>
          </Form>
        }
      />
    </>
  );
}
