import { KpiCard } from "@autoverse/ui";
import Link from "next/link";
import { Suspense } from "react";
import { Bar } from "../../app/analytics/parts";
import { carsHref } from "../../app/catalogue/query";
import type { StaffMember } from "../../lib/auth/decide";
import { count } from "../../lib/commercial/words";
import { overviewCopy } from "../../lib/overview/copy";
import type { Home } from "../../lib/overview/home";
import { requestSections } from "../../lib/overview/request";
import { ALERTS_READ } from "../../lib/overview/sections";
import { Panel, PanelLine } from "./panel";

// The design's four figures and its most used cars. A figure of an area the person can't open isn't
// here; one that couldn't be read says so, and is never 0.

const copy = overviewCopy;
const k = copy.kpi;

export function Figures({ home, staff }: { home: Home; staff: StaffMember }) {
  const { open, health, facts } = home;
  const missing = { value: copy.missing, meta: copy.failed, tone: "error" } as const;
  const working = open.has("system") && open.has("catalogue");
  if (![open.has("analytics"), working, open.has("leads"), open.has("system")].some(Boolean))
    return <p className="text-admin-ink-muted text-dense">{copy.noneForRole}</p>;
  const leadsFailed = !facts.leads || home.failed.includes("leads");
  return (
    <section
      aria-label={k.label}
      className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3"
    >
      {open.has("analytics") ? (
        <KpiCard
          label={k.used}
          {...(home.used === null ? missing : { value: count(home.used), meta: k.usedNote })}
        />
      ) : null}
      {working ? (
        <KpiCard
          label={k.working}
          {...(health
            ? {
                value: k.of(health.working, health.working + health.failing + health.unchecked),
                meta: health.unchecked > 0 ? k.unchecked(health.unchecked) : k.now,
                tone: health.failing > 0 ? ("error" as const) : ("neutral" as const),
              }
            : missing)}
        />
      ) : null}
      {open.has("leads") ? (
        <KpiCard
          label={k.leads}
          {...(leadsFailed
            ? missing
            : { value: count(facts.leads?.lastMonth ?? 0), meta: k.usedNote })}
        />
      ) : null}
      {open.has("system") ? (
        // The alerts load apart, so they can't hold the other figures up.
        <Suspense fallback={<KpiCard label={k.alerts} value={copy.missing} />}>
          <AlertsCard staff={staff} />
        </Suspense>
      ) : null}
    </section>
  );
}

async function AlertsCard({ staff }: { staff: StaffMember }) {
  const { alerts } = await requestSections(staff);
  if (alerts.state === "hidden") return null;
  if (alerts.state === "failed")
    return <KpiCard label={k.alerts} value={copy.missing} meta={copy.failed} tone="error" />;
  const unread = alerts.data.filter((a) => !a.read);
  return (
    <KpiCard
      label={k.alerts}
      value={unread.length >= ALERTS_READ ? `${ALERTS_READ}+` : count(unread.length)}
      meta={unread.length > 0 ? k.unread : k.quiet}
      tone={unread.some((a) => a.level === "bad") ? "error" : "neutral"}
    />
  );
}

export function MostUsed({ top }: { top: Home["top"] }) {
  const most = top[0]?.used ?? 1;
  return (
    <Panel
      id="overview-top"
      title={copy.top.title}
      beside={
        <Link
          href="/analytics"
          prefetch={false}
          className="admin-link ms-auto flex min-h-11 min-w-11 items-center text-xs font-semibold"
        >
          {copy.top.all}
        </Link>
      }
    >
      {top.length === 0 ? (
        <PanelLine>{copy.top.empty}</PanelLine>
      ) : (
        <ul className="divide-admin-line divide-y">
          {top.map((c) => (
            <li key={c.id}>
              <Link
                href={carsHref({ car: c.id })}
                prefetch={false}
                className="hover:bg-admin-well focus-visible:outline-admin-focus grid min-h-11 grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2"
              >
                <span className="wrap-anywhere">
                  <span className="font-semibold">{c.name}</span>{" "}
                  <span className="text-admin-ink-muted text-xs">
                    {[c.brand, c.markets].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <Bar value={(c.used / most) * 100} />
                <span className="min-w-12 text-end tabular-nums">{count(c.used)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
