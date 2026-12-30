import { liveTogether } from "../../lib/live/read";
import { bothLiveParts } from "../../lib/overview/home";
import { AreaSkeleton } from "../shell/area-skeleton";
import { Suspense } from "react";
import type { StaffMember } from "../../lib/auth/decide";
import { requestCars } from "../../lib/cars/car-map";
import { catalogueLinks } from "../../lib/cars/links";
import { overviewCopy as copy } from "../../lib/overview/copy";
import { loadHome } from "../../lib/overview/home";
import { requestSections } from "../../lib/overview/request";
import { AREA_OF, linesFor, LISTS, listFor } from "../../lib/overview/todo";
import { leftOutWords } from "../../lib/cars/directory";
import { marketName } from "../../lib/shell/markets";
import { RefreshButton } from "./refresh-button";
import { LiveNow, LiveWaiting } from "./live";
import { Alerts, Changes } from "./sections";
import { Figures, MostUsed } from "./summary";
import { YourList } from "./your-list";

// The Overview (A6), as the approved design draws it: what needs doing for the person's role, the
// figures, the most used cars and what changed. The first part and the changes load apart, so neither
// can hold the other up or take it down. All of it follows the market in the top bar (D32) as far as it
// can, and says where it can't.

const loadedAt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export function Overview({ staff, as }: { staff: StaffMember; as: unknown }) {
  // Before any part starts to load: one request to the configurator server then answers both of its parts.
  liveTogether(bothLiveParts(staff));
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-admin-ink-muted text-xs">{copy.loadedAt(loadedAt.format(new Date()))}</p>
        <RefreshButton />
      </div>
      <Suspense
        key={String(as)}
        fallback={
          <AreaSkeleton area="overview" label={copy.loading} parts={["panel", "figures"]} />
        }
      >
        <Main staff={staff} as={as} />
      </Suspense>
      <Suspense
        fallback={<AreaSkeleton area="overview" label={copy.loadingSections} parts={["panels"]} />}
      >
        <Activity staff={staff} />
      </Suspense>
    </>
  );
}

async function Main({ staff, as }: { staff: StaffMember; as: unknown }) {
  const home = await loadHome(staff);
  const role = listFor(staff.role, as);
  const { market, carMap, open } = home;
  return (
    <>
      <YourList
        role={role}
        mine={staff.role}
        lines={linesFor(role, home.facts)}
        failed={home.failed.filter((area) => LISTS[role].some((l) => AREA_OF[l] === area))}
      />
      {market && open.size > 0 ? (
        <p className="text-admin-ink-muted text-dense">
          {carMap === "ok"
            ? copy.soldIn(marketName(market))
            : copy.everyMarket[carMap === "hidden" ? "role" : "failed"]}
        </p>
      ) : null}
      <Figures home={home} staff={staff} />
      {home.shared ? (
        <p className="text-admin-ink-muted text-dense">{leftOutWords(home.shared)}</p>
      ) : null}
      {open.has("analytics") ? (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,24rem),1fr))] items-start gap-3">
          <Suspense fallback={<LiveWaiting />}>
            <LiveNow staff={staff} />
          </Suspense>
          {open.has("catalogue") && !home.failed.includes("catalogue") ? (
            <MostUsed top={home.top} />
          ) : null}
        </div>
      ) : null}
    </>
  );
}

// Which parts the person gets is known only once the database has answered, so while it does there is
// one line and no empty frame that might then vanish.
async function Activity({ staff }: { staff: StaffMember }) {
  const [{ alerts, changes }, { map, linked }] = await Promise.all([
    requestSections(staff),
    requestCars(staff),
  ]);
  const [now, links] = [new Date(), catalogueLinks(map, linked)];
  if (alerts.state === "hidden" && changes.state === "hidden") return null;
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,24rem),1fr))] items-start gap-3">
      {changes.state === "hidden" ? null : <Changes changes={changes} now={now} links={links} />}
      {alerts.state === "hidden" ? null : <Alerts alerts={alerts} now={now} links={links} />}
    </div>
  );
}
