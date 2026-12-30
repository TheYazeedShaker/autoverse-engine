import { AreaSkeleton } from "../../components/shell/area-skeleton";
import { Button, KpiCard } from "@autoverse/ui";
import { Suspense } from "react";
import type { StaffMember } from "../../lib/auth/decide";
import { marketName } from "../../lib/shell/markets";
import { num } from "../analytics/words";
import { BrochuresTable } from "./brochures-table";
import { brochuresCopy as copy } from "./copy";
import type { Line } from "./line";
import { loadBrochures } from "./load";
import type { BrochuresQuery } from "./query";

// The Brochures page (A26), view only: how many are published, in progress and not started, then every car
// in each market with what its brochure is missing, its visits and the way on. All of it is for the market in
// the top bar. Brochures are still written and published in the current admin, which those links open.

const PANEL = "admin-card border-admin-line text-dense rounded-lg border px-4 py-4";
const QUIET = "text-admin-ink-muted text-dense";

export function Brochures({ query, staff }: { query: BrochuresQuery; staff: StaffMember }) {
  return (
    <Suspense
      key={`${query.state} ${query.brand}`}
      fallback={<AreaSkeleton area="brochures" label={copy.loading} />}
    >
      <Loaded query={query} staff={staff} />
    </Suspense>
  );
}

async function Loaded({ query, staff }: { query: BrochuresQuery; staff: StaffMember }) {
  const page = await loadBrochures(staff);
  if (page === "missing")
    return (
      <p role="status" className={`${PANEL} text-admin-ink-muted`}>
        {copy.failure.missing}
      </p>
    );
  if (page === "failed")
    return (
      <div role="alert" className={`${PANEL} flex flex-wrap items-center gap-3`}>
        <p className="text-admin-error me-auto">{copy.failure.failed}</p>
        <Button asChild variant="secondary" className="min-h-11">
          {/* A full load, so the read really runs again. */}
          <a href="/brochures">{copy.retry}</a>
        </Button>
      </div>
    );
  const { lines, market, gaps } = page;
  return (
    <>
      <div className="flex flex-col gap-1">
        <p className={QUIET}>{copy.viewOnly}</p>
        {gaps.map((g) => (
          <p key={g} className={g === "list" ? "text-admin-warning text-dense" : QUIET}>
            {copy.gaps[g]}
          </p>
        ))}
      </div>
      {lines.length === 0 ? (
        <p className={PANEL}>{market ? copy.noneInMarket(marketName(market)) : copy.empty}</p>
      ) : (
        <>
          <Figures lines={lines} byUse={page.byUse} />
          <BrochuresTable lines={lines} hasVisits={page.hasVisits} first={query} />
        </>
      )}
    </>
  );
}

function Figures({ lines, byUse }: { lines: readonly Line[]; byUse: boolean }) {
  const f = copy.figures;
  const count = (is: (line: Line) => boolean) => lines.filter(is).length;
  const work = count((l) => l.work);
  const none = count((l) => l.state === "none");
  const newVersions = count((l) => l.work && l.state === "published");
  return (
    <section
      aria-label={f.label}
      className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11.875rem),1fr))] gap-3"
    >
      <KpiCard
        label={f.published}
        value={num(count((l) => l.state === "published"))}
        meta={newVersions > 0 ? f.newVersions(newVersions) : f.live}
      />
      <KpiCard
        label={f.work}
        value={num(work)}
        meta={work > 0 ? f.finish : f.nothing}
        tone={work > 0 ? "warning" : "success"}
      />
      <KpiCard
        label={f.none}
        value={num(none)}
        meta={none === 0 ? f.all : byUse ? f.mostUsed : f.byName}
      />
    </section>
  );
}
