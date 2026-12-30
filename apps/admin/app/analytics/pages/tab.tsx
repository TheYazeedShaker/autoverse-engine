import { Suspense } from "react";
import { AreaSkeleton } from "../../../components/shell/area-skeleton";
import Link from "../../../components/link";
import type { StaffMember } from "../../../lib/auth/decide";
import { requestLogger, serverClient } from "../../../lib/auth/server";
import { readOpenList } from "../../../lib/brochures/open-list";
import { readBrochures } from "../../../lib/brochures/read";
import { EVERYTHING, scopeOf } from "../../../lib/cars/directory";
import { chosenMarket, shellAreas } from "../../../lib/shell/context";
import { openAreas } from "../../../lib/shell/open-areas";
import type { Logger } from "../../../lib/log";
import { About } from "../about";
import { PeriodPicker } from "../period-picker";
import { pagesHref, type AnalyticsQuery } from "../query";
import { analyticsView, type AnalyticsView } from "../view";
import { webCopy } from "../web/copy";
import { pagesOf } from "../web/figures";
import { pageCars } from "../web/page-cars";
import { Pages } from "../web/web-visits";
import { windowOf } from "../web/window";
import { fullDay, rangeWords } from "../words";
import { pagesCopy as copy } from "./copy";
import { Filters } from "./filters";
import { asWebRows, latestOf, ourPages } from "./figures";
import { PAGE_GROUPS, type Chosen } from "./model";
import { GroupTabs, OurPagesView } from "./our-pages";
import { choicesOf, EVERY_MARKET, ownersOf, tagsOf, type BrochureId } from "./owners";
import {
  PLAIN_PAGE,
  readLatestVisits,
  readOurPages,
  readPart,
  type PageRows,
  type Part,
} from "./posthog";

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

/** The brochures' ids with their markets, for a person who may read them; the site's own list for everybody. */
async function brochureIds(staff: StaffMember, log: Logger): Promise<BrochureId[]> {
  const [listed, rows] = await Promise.all([
    readOpenList(log),
    openAreas(staff).then(async (open) =>
      open.has("brochures") ? readBrochures(await serverClient(), log) : null,
    ),
  ]);
  return [
    ...(Array.isArray(listed) ? listed : []).map((b) => ({
      id: b.address.split("/")[2]!,
      market: b.market,
      car: null,
      published: true,
    })),
    ...(Array.isArray(rows) ? rows : []).flatMap((r) =>
      r.page_brand
        ? [
            {
              id: r.page_brand,
              market: r.market_code,
              car: r.model_id,
              published: r.state === "published",
            },
          ]
        : [],
    ),
  ];
}

const NO_ROWS = {
  our_pages_totals: [],
  our_pages_days: [],
  our_pages_audience: [],
  our_pages_sections: [],
  our_pages_buttons: [],
};

/** What is chosen of the brochures or the showroom: its choices, and the part of the visits it is. */
function chosenPart(
  group: Part["group"],
  rows: PageRows,
  view: AnalyticsView,
  brochures: readonly BrochureId[],
  { brand: named, market }: { brand: string | null; market: string | null },
) {
  const ownerOf = ownersOf(view.sides, view.directory, brochures);
  // A link may name the configurator's own brand.
  const brand = named && view.directory.brandParam(named);
  const tags = rows.our_pages_tags
    .filter(([g]) => g === group)
    .map(([, tag, visits]) => ({ tag, visits }));
  const { cars } = view.scope;
  let pages: string[] | null = null;
  if (cars) {
    const carOf = pageCars(
      view.sides,
      scopeOf(view.sides, { ...EVERYTHING, cars }),
      view.directory,
    );
    const kind = group === "showroom" ? "showroom" : "brochure";
    pages = [
      ...new Set(
        rows.our_pages_totals.flatMap(([scope]) => {
          const path = scope.startsWith(`${group} `) ? scope.slice(group.length + 1) : null;
          return path && PLAIN_PAGE.test(path) && carOf(kind, path).inScope ? [path] : [];
        }),
      ),
    ];
  }
  const mine = tagsOf(tags, ownerOf, { brand, market });
  return {
    ...mine,
    ...choicesOf(
      tags,
      group === "brochures" ? brochures : [],
      ownerOf,
      { brand, market },
      {
        brand: copy.filters.brandNotSaid,
        market: copy.filters.marketNotSaid,
      },
    ),
    part: { group, tags: mine.tags, pages },
    brand,
    narrowed: brand !== null || market !== null || pages !== null,
  };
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
  const [all, view, nav, market, brochures] = await Promise.all([
    readOurPages(window, log),
    ofCars ? analyticsView(staff, query) : null,
    read ? shellAreas(staff) : null,
    chosenMarket(staff.userId),
    ofCars ? brochureIds(staff, log) : [],
  ]);
  // The address's market, or else the top bar's.
  const sold = query.market === EVERY_MARKET ? null : (query.market ?? market);
  const only =
    ofCars && view && all && all !== "not_connected"
      ? chosenPart(chosen, all.rows, view, brochures, { brand: query.brand, market: sold })
      : null;
  let answer = all;
  if (only?.narrowed && all && all !== "not_connected") {
    const some = only.part.tags.length > 0 && only.part.pages?.length !== 0;
    const part = some ? await readPart(window, log, only.part) : { ...all, rows: NO_ROWS };
    answer =
      part && part !== "not_connected"
        ? { readAt: part.readAt, rows: { ...all.rows, ...part.rows } }
        : part;
  }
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
  const cars = view && {
    ...view,
    // The market and the brand are in the choices: only a car still needs saying.
    subject: view.scope.cars ? view.subject : null,
    scope: scopeOf(view.sides, EVERYTHING),
    everyMarket: null,
  };
  const kind = chosen === "showroom" ? "showroom" : "brochure";
  return (
    <>
      {only ? (
        <Filters
          query={query}
          pages={chosen}
          brand={only.brand}
          market={sold}
          brands={only.brands}
          markets={only.markets}
        />
      ) : null}
      <div className="text-admin-ink-muted text-dense flex flex-col gap-1">
        <p>{webCopy.cairo(readTime.format(new Date(answer.readAt)))}</p>
        <p>{webCopy.ourVisits}</p>
        {query.from < data.since ? <p>{copy.sinceLine(fullDay(data.since))}</p> : null}
        {query.from >= data.since && data.groups.some((g) => g.since) ? (
          <p>{copy.sinceEach}</p>
        ) : null}
        {market && !ofCars ? <p>{copy.noMarket}</p> : null}
        {cars ? <About view={cars} query={query} tab="visits" /> : null}
        {only?.brandUnsaid ? <p>{copy.filters.brandUnsaid}</p> : null}
        {only?.marketUnsaid ? (
          <p className="flex flex-wrap items-center gap-x-3">
            <span>{copy.filters.marketUnsaid}</span>
            <Link
              href={pagesHref(query, { ...query, market: EVERY_MARKET }, chosen)}
              className="admin-link inline-flex min-h-11 items-center"
            >
              {copy.filters.showEveryMarket}
            </Link>
          </p>
        ) : null}
      </div>
      {data.figures.visits === 0 && chosen !== "all" ? (
        <p className={`${PANEL} text-admin-ink-muted`}>
          {only?.narrowed ? copy.nothingHere : copy.nothing}
        </p>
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
                narrowed={false}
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
