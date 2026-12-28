"use client";

import { LEAD_TYPES } from "@autoverse/types";
import { Button, DenseTable, KpiCard, type DenseColumn } from "@autoverse/ui";
import Form from "next/form";
import Link from "next/link";
import { Badge } from "../badge";
import { leadsCopy } from "../copy";
import { LEAD_STATUSES, STATUS_WORDS, TYPE_WORDS, type LeadStatus } from "../lead-words";
import { inboxCopy as copy } from "./copy";
import { ExportButton } from "./export-button";
import { NativeSelect } from "./native-select";
import type { ExportResult, InboxKpis, LeadListItem } from "./types";
import { age } from "./when";

// The inbox, as the approved Leads design draws it (not connected yet: types.ts says why). Left out
// because nothing holds the data (D11): Assigned, the response-time target and its breaches,
// "Unassigned first", the lead-to-showroom rate, the sources panel and dealer routing.

const c = leadsCopy.columns;

export interface LeadInboxProps {
  leads: readonly LeadListItem[];
  /** How many leads the filters match: what an export would hold. */
  total: number;
  kpis: InboxKpis;
  filters: { type: string; status: LeadStatus | "" };
  /** The server's clock, so the first paint and the browser agree on every age. */
  now: number;
  leadHref: (id: string) => string;
  /** Absent for anyone who may only read leads: then there is no export at all. */
  onExport?: () => Promise<ExportResult>;
}

const Muted = ({ children }: { children: string }) => (
  <span className="text-admin-ink-muted wrap-anywhere">{children}</span>
);

function testDriveTrend(k: InboxKpis) {
  if (k.testDrivesLastWeek === 0) return { meta: copy.kpi.noLastWeek, tone: "neutral" as const };
  const percent = Math.round((k.testDrivesThisWeek / k.testDrivesLastWeek - 1) * 100);
  return {
    meta: copy.kpi.vsLastWeek(percent),
    tone: percent > 0 ? ("success" as const) : ("neutral" as const),
  };
}

export function LeadInbox({
  leads,
  total,
  kpis,
  filters,
  now,
  leadHref,
  onExport,
}: LeadInboxProps) {
  const columns: DenseColumn<LeadListItem>[] = [
    {
      key: "lead",
      header: c.lead,
      cell: (l) => (
        <span className="flex min-w-0 flex-col">
          <Link
            href={leadHref(l.id)}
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
    { key: "model", header: c.model, cell: (l) => <Muted>{l.model ?? leadsCopy.none}</Muted> },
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
  const byType = kpis.newTodayByType
    .map((t) => `${t.count} ${copy.kpi.ofType[t.type][t.count === 1 ? 0 : 1]}`)
    .join(" · ");
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-admin-ink-muted text-dense">{copy.line}</p>
        {onExport ? <ExportButton people={total} onExport={onExport} /> : null}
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
          value={String(kpis.testDrivesThisWeek)}
          {...testDriveTrend(kpis)}
        />
      </div>
      <DenseTable
        title={copy.title}
        rows={leads}
        columns={columns}
        rowKey={(l) => l.id}
        empty={copy.empty}
        filters={
          <Form action="/leads" className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="tab" value="inbox" />
            <NativeSelect
              label={copy.type}
              name="type"
              defaultValue={filters.type}
              options={[
                { value: "", label: copy.allTypes },
                ...LEAD_TYPES.map((t) => ({ value: t, label: TYPE_WORDS[t].label })),
              ]}
            />
            <NativeSelect
              label={copy.status}
              name="status"
              defaultValue={filters.status}
              options={[
                { value: "", label: copy.allStatuses },
                ...LEAD_STATUSES.map((s) => ({ value: s, label: STATUS_WORDS[s].label })),
              ]}
            />
            <Button type="submit" size="sm" variant="secondary" className="min-h-11">
              {copy.show}
            </Button>
          </Form>
        }
      />
    </>
  );
}
