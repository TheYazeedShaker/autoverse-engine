import { Suspense } from "react";
import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { overviewCards } from "../../lib/overview/cards";
import { overviewCopy } from "../../lib/overview/copy";
import { readOverview } from "../../lib/overview/figures";
import { readSections } from "../../lib/overview/sections";
import { requestCars } from "../../lib/cars/car-map";
import { catalogueLinks } from "../../lib/cars/links";
import { marketName } from "../../lib/shell/markets";
import { KpiRow, KpiRowLoading } from "./kpi-row";
import { RefreshButton } from "./refresh-button";
import { Sections } from "./sections";

// The Overview (A6, Summary): the approved design's KPI cards with Nmesis's figures, then its Recent
// activity and Alerts. Pipeline and Approvals have no data yet, so they aren't here (D11). The two
// parts load apart, so neither can hold the other up or take it down.
//
// The figures follow the market chosen in the top bar (D32), by where each car is sold.

const loadedAt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export function Overview({ staff }: { staff: StaffMember }) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-admin-ink-muted text-xs">
          {overviewCopy.loadedAt(loadedAt.format(new Date()))}
        </p>
        <RefreshButton />
      </div>
      <Suspense fallback={<KpiRowLoading />}>
        <Figures staff={staff} />
      </Suspense>
      <Suspense
        fallback={
          <p role="status" className="text-admin-ink-muted text-dense">
            {overviewCopy.loadingSections}
          </p>
        }
      >
        <Activity staff={staff} />
      </Suspense>
    </>
  );
}

async function Figures({ staff }: { staff: StaffMember }) {
  const [supabase, log, { map, market }] = await Promise.all([
    serverClient(),
    requestLogger(),
    requestCars(staff),
  ]);
  const chosen = map.state === "ok" ? { market, sides: map.sides } : { market: null, sides: [] };
  const cards = overviewCards(await readOverview(supabase, staff, log, new Date(), chosen));
  return (
    <>
      {market && cards.length > 0 ? (
        <p className="text-admin-ink-muted text-dense">
          {map.state === "ok"
            ? overviewCopy.soldIn(marketName(market))
            : overviewCopy.everyMarket[map.state === "hidden" ? "role" : "failed"]}
        </p>
      ) : null}
      <KpiRow cards={cards} />
    </>
  );
}

// Which sections the person gets is known only once the database has answered, so while it does there is
// one line and no empty frame that might then vanish.
async function Activity({ staff }: { staff: StaffMember }) {
  const [sections, { map, linked }] = await Promise.all([
    readSections(await serverClient(), staff, await requestLogger()),
    requestCars(staff),
  ]);
  return <Sections sections={sections} now={new Date()} links={catalogueLinks(map, linked)} />;
}
