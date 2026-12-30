import { liveTogether } from "../../../lib/live/read";
import { bothLiveParts } from "../../../lib/overview/home";
import type { SkeletonPart } from "@autoverse/ui";
import { Suspense, type ReactNode } from "react";
import type { StaffMember } from "../../../lib/auth/decide";
import { requestCars } from "../../../lib/cars/car-map";
import { catalogueLinks } from "../../../lib/cars/links";
import { overviewCopy } from "../../../lib/overview/copy";
import { v2Copy } from "../../../lib/overview/copy-v2";
import { requestSections } from "../../../lib/overview/request";
import { shownOf, VIEWS, type Part } from "../../../lib/overview/roles";
import { listFor } from "../../../lib/overview/todo";
import { marketName } from "../../../lib/shell/markets";
import { openAreas } from "../../../lib/shell/open-areas";
import { AreaSkeleton } from "../../shell/area-skeleton";
import { RefreshButton } from "../refresh-button";
import { Changes } from "../sections";
import { SeeAs } from "../your-list";
import { Movers, Markets } from "./cars";
import { Clients, ComingUp } from "./clients";
import { BusinessFigures } from "./figures";
import { NeedsYou } from "./needs";
import { Products } from "./products";
import { Status } from "./status";
import { Visits } from "./visits";

// The new Overview (A6, admin_overview_v2), as the approved design draws it: enough to know how things are
// without opening another page, and each part leads to the page it is from. Which parts there are is known
// before anything is read, so nothing appears or goes; each then loads by itself, in its own shape, and one
// that is slow or fails is only that one. What two parts need is asked once (lib/overview/asks.ts).

const Load = ({
  label,
  shape,
  children,
}: {
  label: string;
  shape: SkeletonPart;
  children: ReactNode;
}) => (
  <Suspense fallback={<AreaSkeleton area="overview" label={label} parts={[shape]} />}>
    {children}
  </Suspense>
);

/** How much of a row a part takes; it is a row of its own when there is no room beside it. */
const WIDTH = {
  wide: "min-w-0 grow-[2] basis-[30rem]",
  half: "min-w-0 grow-[1.5] basis-[26rem]",
  narrow: "min-w-0 grow basis-[20rem]",
} as const;
const Cell = ({ width, children }: { width: keyof typeof WIDTH; children: ReactNode }) => (
  <div className={`${WIDTH[width]} [&>section]:h-full`}>{children}</div>
);
const Row = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-wrap items-stretch gap-3 empty:hidden">{children}</div>
);

export async function OverviewV2({ staff, as }: { staff: StaffMember; as: unknown }) {
  // Before any part starts to load: one request to the configurator server then answers both of its parts.
  liveTogether(bothLiveParts(staff));
  const open = await openAreas(staff);
  const role = listFor(staff.role, as);
  const view = VIEWS[role];
  const parts = new Set<Part>(shownOf(view.parts, open));
  const figures = shownOf(view.figures, open);
  const words = v2Copy;
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Suspense fallback={<span />}>
          <Market staff={staff} />
        </Suspense>
        <div className="ms-auto flex flex-wrap items-end gap-3 max-sm:w-full max-sm:justify-end">
          {staff.role === "superadmin" ? <SeeAs role={role} /> : null}
          <RefreshButton />
        </div>
      </div>
      {open.has("system") ? (
        <Load label={words.status.loading} shape="line">
          <Status staff={staff} open={open} />
        </Load>
      ) : null}
      <Row>
        {parts.has("visits") ? (
          <Cell width="wide">
            <Load label={words.visits.loading} shape="panel">
              <Visits staff={staff} />
            </Load>
          </Cell>
        ) : null}
        {view.needs.length > 0 ? (
          <Cell width="narrow">
            <Load label={words.needs.loading} shape="panel">
              <NeedsYou staff={staff} role={role} />
            </Load>
          </Cell>
        ) : null}
      </Row>
      {figures.length > 0 ? (
        <Load label={words.figures.loading} shape="figures">
          <BusinessFigures staff={staff} open={open} figures={figures} />
        </Load>
      ) : null}
      {parts.has("products") ? (
        <Load label={words.products.loading} shape="figures">
          <Products staff={staff} open={open} />
        </Load>
      ) : null}
      <Row>
        {parts.has("movers") ? (
          <Cell width="half">
            <Load label={words.movers.loading} shape="panel">
              <Movers staff={staff} open={open} />
            </Load>
          </Cell>
        ) : null}
        {parts.has("markets") ? (
          <Cell width="narrow">
            <Load label={words.visits.loading} shape="panel">
              <Markets staff={staff} />
            </Load>
          </Cell>
        ) : null}
      </Row>
      <Row>
        {parts.has("clients") ? (
          <Cell width="half">
            <Load label={words.clients.loading} shape="panel">
              <Clients staff={staff} />
            </Load>
          </Cell>
        ) : null}
        {parts.has("ahead") ? (
          <Cell width="narrow">
            <Load label={words.ahead.loading} shape="panel">
              <ComingUp staff={staff} open={open} />
            </Load>
          </Cell>
        ) : null}
        {parts.has("changes") ? (
          <Cell width="narrow">
            <Load label={overviewCopy.loadingSections} shape="panel">
              <WhatChanged staff={staff} />
            </Load>
          </Cell>
        ) : null}
      </Row>
    </>
  );
}

/** What the market in the top bar does here; nothing when every market is shown. */
async function Market({ staff }: { staff: StaffMember }) {
  const { map, market } = await requestCars(staff);
  if (!market) return null;
  return (
    <p className="text-admin-ink-muted text-dense">
      {map.state === "ok"
        ? overviewCopy.soldIn(marketName(market))
        : overviewCopy.everyMarket[map.state === "hidden" ? "role" : "failed"]}
    </p>
  );
}

async function WhatChanged({ staff }: { staff: StaffMember }) {
  const [{ changes }, { map, linked }] = await Promise.all([
    requestSections(staff),
    requestCars(staff),
  ]);
  return changes.state === "hidden" ? null : (
    <Changes changes={changes} now={new Date()} links={catalogueLinks(map, linked)} />
  );
}
