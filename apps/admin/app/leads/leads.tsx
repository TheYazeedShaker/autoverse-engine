import { AreaSkeleton } from "../../components/shell/area-skeleton";
import { LEAD_TYPES } from "@autoverse/types";
import { Button, KpiCard } from "@autoverse/ui";
import Form from "next/form";
import { FilterGo } from "../../components/filter-go";
import Link from "../../components/link";
import { Suspense } from "react";
import type { StaffMember } from "../../lib/auth/decide";
import { count } from "../../lib/commercial/words";
import { marketName } from "../../lib/shell/markets";
import { FigureRow } from "../catalogue/view-parts";
import { leadsCopy as copy } from "./copy";
import { exportLeads } from "./inbox/actions";
import { ExportButton } from "./inbox/export-button";
import { NativeSelect } from "./inbox/native-select";
import { age, shortDay } from "./inbox/when";
import { LEAD_STATUSES, statusInList, TYPE_WORDS } from "./lead-words";
import { LeadsTable, type LeadItem } from "./leads-table";
import { EXPORT_MAX, loadLeads, type LeadsData } from "./load";
import { Pager } from "./pager";
import { Problem } from "./problem";
import { leadsHref, olderKey, PAGE_SIZE, type LeadsQuery } from "./query";
import type { Option } from "./rows";

// The leads as the approved design draws them: who waits for a first call, then the figures, then one
// list of the new leads and the older ones. The filters are a GET form, so they work before any script
// runs; the list loads behind the page's frame.

const MUTED = "text-admin-ink-muted text-dense";

interface Props {
  staff: StaffMember;
  query: LeadsQuery;
  /** An older request opens, as a new lead does. */
  olderOpen: boolean;
}

export function Leads(props: Props) {
  return (
    // No key: another filter keeps the list, and the fields being used, until its own is here.
    <Suspense fallback={<AreaSkeleton area="leads" label={copy.loading} />}>
      <List {...props} />
    </Suspense>
  );
}

async function List({ staff, query, olderOpen }: Props) {
  const read = await loadLeads(staff, query, { olderOpen });
  const here = leadsHref(query, query.page);
  if (read.kind !== "ok")
    return <Problem words={copy[read.kind]} retry={read.kind === "failed" ? here : null} />;
  const { data } = read;
  const { figures, sources, download } = data;
  const dated = query.from !== null;
  const filtered = [query.brand, query.car, query.type, query.status, query.from].some(Boolean);
  const start = (query.page - 1) * PAGE_SIZE;
  const k = copy.kpi;
  const lines = [
    ...query.problems.map((p) => copy.problems[p]),
    ...(sources.new === "missing" ? [copy.sources.newMissing] : []),
    ...([sources.new, sources.older].includes("capped") ? [copy.sources.capped] : []),
    ...(data.market && !data.marketKnown ? [copy.sources.everyMarket] : []),
  ];
  return (
    <>
      <FigureRow>
        <KpiCard
          label={k.waiting}
          value={count(figures.waiting)}
          meta={figures.oldestDays === null ? k.nobody : k.oldest(figures.oldestDays)}
          tone={figures.waiting > 0 ? "warning" : "neutral"}
        />
        {/* Chosen dates needn't hold the last 7 days. */}
        {dated ? null : (
          <KpiCard
            label={k.lastWeek}
            value={count(figures.lastWeek)}
            meta={k.testDrives(figures.lastWeekTestDrives)}
          />
        )}
        <KpiCard
          label={dated ? k.inDates : k.all}
          value={count(figures.all)}
          meta={figures.since ? k.since(shortDay(figures.since)) : k.nobody}
        />
      </FigureRow>
      {sources.new === "failed" ? <Problem words={copy.sources.newFailed} retry={here} /> : null}
      {sources.older === "failed" ? (
        <Problem words={copy.sources.olderFailed} retry={here} />
      ) : null}
      {lines.map((line) => (
        <p key={line} role="status" className="text-admin-warning text-dense">
          {line}
        </p>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {figures.waiting > 0 && query.status !== "new" ? (
          <Link
            href={leadsHref({ ...query, status: "new", type: null })}
            className="admin-link text-dense flex min-h-11 items-center"
          >
            {copy.waitingLink(figures.waiting)}
          </Link>
        ) : (
          <span />
        )}
        {download === "narrowed" ? (
          <p className={MUTED}>{copy.exportNarrowed}</p>
        ) : download ? (
          <ExportButton
            people={download.people}
            leads={download.leads}
            older={download.older}
            leftOut={download.olderLeftOut ? copy.exportLeftOut : null}
            why={
              download.tooMany
                ? copy.exportTooMany(EXPORT_MAX)
                : download.leads > 0
                  ? null
                  : download.olderLeftOut
                    ? copy.exportOnlyOlder
                    : copy.exportNone
            }
            // The numbers of too many would only be sent to be refused.
            onExport={exportLeads.bind(
              null,
              download.tooMany ? { fresh: null, older: [] } : download.request,
            )}
          />
        ) : null}
      </div>
      <LeadsTable
        leads={data.rows.map((r) => toItem(r, data.now, query, olderOpen))}
        offset={start}
        total={data.total}
        empty={
          start > 0 && data.total > 0
            ? copy.pastEnd
            : filtered || data.market
              ? copy.noMatches
              : copy.empty
        }
        filters={<Filters query={query} options={data.options} />}
      />
      <Pager
        label={copy.pages}
        newer={
          query.page > 1 ? { label: copy.newer, href: leadsHref(query, query.page - 1) } : null
        }
        older={
          start + PAGE_SIZE < data.total
            ? { label: copy.older, href: leadsHref(query, query.page + 1) }
            : null
        }
      />
      <p className={MUTED}>
        {olderOpen ? copy.hidden.every : data.mayWork ? copy.hidden.worker : copy.hidden.reader}
      </p>
      {data.rows.some((r) => r.older) ? (
        <p className={MUTED}>{olderOpen ? copy.olderOpenNote : copy.olderNote}</p>
      ) : null}
    </>
  );
}

/** Only what the list shows goes to the browser, field by field, already in words. */
function toItem(
  r: LeadsData["rows"][number],
  now: number,
  query: LeadsQuery,
  olderOpen: boolean,
): LeadItem {
  const opens = r.id ?? (olderOpen && r.olderId ? olderKey(r.olderId) : null);
  return {
    key: r.key,
    name: r.name,
    href: opens ? leadsHref(query, query.page, opens) : null,
    contact: [r.phone, r.email, r.city].filter(Boolean).join(" · "),
    brand: { name: r.brand.name, href: r.brand.href },
    car: r.car ? { name: r.car.name, href: r.car.href } : null,
    trim: r.trim,
    market: r.market ? marketName(r.market) : copy.marketUnknown,
    client: r.client
      ? { name: copy.client(r.client.name), href: `/clients?client=${r.client.id}` }
      : null,
    type: r.type,
    typeWord: r.typeWord,
    prefers: r.prefers,
    status: r.status,
    statusWord: r.statusWord,
    hasNotes: r.hasNotes,
    source: r.source,
    older: r.older,
    day: shortDay(r.at),
    age: age(r.at, now),
  };
}

function Filters({ query, options }: { query: LeadsQuery; options: LeadsData["options"] }) {
  const f = copy.filters;
  // A choice that finds nobody, or that an old address names another way, still shows as chosen.
  const withChosen = (all: Option[], value: string | null) =>
    value && !all.some((o) => o.value === value) ? [{ value, label: f.chosen }, ...all] : all;
  const selects: { name: "brand" | "car" | "type" | "status"; every: string; all: Option[] }[] = [
    { name: "brand", every: f.allBrands, all: withChosen(options.brands, query.brand) },
    { name: "car", every: f.allCars, all: withChosen(options.cars, query.car) },
    {
      name: "type",
      every: f.allTypes,
      all: LEAD_TYPES.map((t) => ({ value: t, label: TYPE_WORDS[t].label })),
    },
    {
      name: "status",
      every: f.allStatuses,
      all: LEAD_STATUSES.map((s) => ({ value: s, label: statusInList(s).label })),
    },
  ];
  return (
    <Form action="/leads" className="flex flex-wrap items-center gap-2">
      {selects.map((s) => (
        <NativeSelect
          key={s.name}
          label={f[s.name]}
          name={s.name}
          defaultValue={query[s.name] ?? ""}
          options={[{ value: "", label: s.every }, ...s.all]}
        />
      ))}
      {(["from", "to"] as const).map((name) => (
        <label
          key={name}
          className="text-admin-ink-muted flex items-center gap-2 text-xs max-sm:flex-col max-sm:items-stretch max-sm:gap-1"
        >
          {f[name]}
          <input
            type="date"
            name={name}
            defaultValue={query[name] ?? ""}
            className="border-fg-muted bg-field text-on-field text-dense focus-visible:outline-admin-focus min-h-11 rounded-md border px-3 focus-visible:outline-2 focus-visible:outline-offset-2"
          />
        </label>
      ))}
      <FilterGo
        values={{
          brand: query.brand ?? "",
          car: query.car ?? "",
          type: query.type ?? "",
          status: query.status ?? "",
          from: query.from ?? "",
          to: query.to ?? "",
        }}
      >
        <Button type="submit" size="sm" variant="secondary" className="min-h-11">
          {f.show}
        </Button>
      </FilterGo>
      <Button asChild size="sm" variant="ghost" className="min-h-11">
        <Link href="/leads">{f.clear}</Link>
      </Button>
    </Form>
  );
}
