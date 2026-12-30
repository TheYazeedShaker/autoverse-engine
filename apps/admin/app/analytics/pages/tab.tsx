import { Suspense } from "react";
import { AreaSkeleton } from "../../../components/shell/area-skeleton";
import type { StaffMember } from "../../../lib/auth/decide";
import { requestLogger } from "../../../lib/auth/server";
import { EVERYTHING, scopeOf } from "../../../lib/cars/directory";
import { chosenMarket, shellAreas } from "../../../lib/shell/context";
import { About } from "../about";
import { PeriodPicker } from "../period-picker";
import { pagesHref, type AnalyticsQuery } from "../query";
import { analyticsView } from "../view";
import { webCopy } from "../web/copy";
import { pagesOf } from "../web/figures";
import { pageCars } from "../web/page-cars";
import { Pages } from "../web/web-visits";
import { windowOf } from "../web/window";
import { fullDay, rangeWords } from "../words";
import { pagesCopy as copy } from "./copy";
import { asWebRows, latestOf, ourPages } from "./figures";
import { PAGE_GROUPS, type Chosen } from "./model";
import { GroupTabs, OurPagesView } from "./our-pages";
import { readLatestVisits, readOurPages } from "./posthog";

// Analytics' second tab, "Our pages": the group of pages from the address, the period, and the figures.

const PANEL = "admin-card border-admin-line text-dense rounded-lg border px-4 py-4";
const readTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  hour: "2-digit",
  minute: "2-digit",
});

/** A link to a car or a brand (from the Brochures page) names no group: it means the brochures. */
export function chosenPages(value: unknown, query: Pick<AnalyticsQuery, "brand" | "car">): Chosen {
  const named = PAGE_GROUPS.find((g) => g === value);
  return named ?? (query.brand || query.car ? "brochures" : "all");
}

export function OurPagesTab({
  staff,
  query,
  pages,
}: {
  staff: StaffMember;
  query: AnalyticsQuery;
  pages: unknown;
}) {
  const chosen = chosenPages(pages, query);
  return (
    <>
      <GroupTabs current={chosen} hrefOf={(g) => pagesHref(query, query, g)} />
      <PeriodPicker query={query} tab="visits" pages={chosen} />
      <p className="text-dense font-semibold">{rangeWords(query)}</p>
      <Suspense
        key={pagesHref(query, query, chosen)}
        fallback={
          <AreaSkeleton area="analytics" label={copy.loading} parts={["figures", "panels"]} />
        }
      >
        <Loaded staff={staff} query={query} chosen={chosen} />
      </Suspense>
    </>
  );
}

async function Loaded({
  staff,
  query,
  chosen,
}: {
  staff: StaffMember;
  query: AnalyticsQuery;
  chosen: Chosen;
}) {
  const [log, window] = [await requestLogger(), windowOf(query)];
  const ofCars = chosen === "brochures" || chosen === "showroom";
  const read = chosen === "pitch" || chosen === "profile" ? chosen : null;
  const [answer, view, nav, market] = await Promise.all([
    readOurPages(window, log),
    ofCars ? analyticsView(staff, query) : null,
    read ? shellAreas(staff) : null,
    ofCars ? null : chosenMarket(staff.userId),
  ]);
  if (answer === "not_connected")
    return <p className={`${PANEL} text-admin-ink-muted`}>{webCopy.notConnected}</p>;
  if (!answer)
    return (
      <p role="alert" className={`${PANEL} text-admin-error`}>
        {webCopy.failed}
      </p>
    );
  const data = ourPages(chosen, answer.rows, query);
  if (!data.since) return <p className={`${PANEL} text-admin-ink-muted`}>{copy.neverCounted}</p>;
  if (query.to < data.since)
    return <p className={`${PANEL} text-admin-ink-muted`}>{copy.before(fullDay(data.since))}</p>;
  // Single visits, without a name: asked for only when the person may read leads.
  const latest =
    read && nav?.areas.includes("leads") ? await readLatestVisits(window, log) : undefined;
  // Without the Catalogue no page can be told to be about a brand or a car, so they are all shown.
  const cars =
    view &&
    (view.sides.length > 0 ? view : { ...view, subject: null, scope: scopeOf([], EVERYTHING) });
  const kind = chosen === "showroom" ? "showroom" : "brochure";
  return (
    <>
      <div className="text-admin-ink-muted text-dense flex flex-col gap-1">
        <p>{webCopy.cairo(readTime.format(new Date(answer.readAt)))}</p>
        <p>{webCopy.ourVisits}</p>
        {query.from < data.since ? <p>{copy.sinceLine(fullDay(data.since))}</p> : null}
        {query.from >= data.since && data.groups.some((g) => g.since) ? (
          <p>{copy.sinceEach}</p>
        ) : null}
        {market ? <p>{copy.noMarket}</p> : null}
        {cars ? <About view={cars} query={query} tab="visits" /> : null}
        {cars?.scope.narrowed ? <p>{copy.wholeGroup}</p> : null}
      </div>
      {data.figures.visits === 0 && chosen !== "all" ? (
        <p className={`${PANEL} text-admin-ink-muted`}>{copy.nothing}</p>
      ) : (
        <OurPagesView
          group={chosen}
          data={data}
          latest={
            read && latest !== undefined
              ? latest && latest !== "not_connected"
                ? latestOf(read, latest.rows)
                : null
              : undefined
          }
          table={
            cars ? (
              <Pages
                kind={kind}
                data={pagesOf(
                  kind,
                  asWebRows(answer.rows.our_pages_totals),
                  data.since <= query.previousFrom,
                )}
                carOf={pageCars(cars.sides, cars.scope, cars.directory)}
                narrowed={cars.scope.narrowed}
              />
            ) : undefined
          }
          days={query.days}
          hrefOf={(g) => pagesHref(query, query, g)}
        />
      )}
    </>
  );
}
