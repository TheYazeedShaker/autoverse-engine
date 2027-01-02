import { RECORD } from "../../lib/shell/shapes";
import { AreaSkeleton } from "../../components/shell/area-skeleton";
import { Button, Tabs } from "@autoverse/ui";
import Link from "../../components/link";
import { Suspense, type ReactNode } from "react";
import { MissingPictures } from "../../components/missing-pictures";
import type { StaffMember } from "../../lib/auth/decide";
import { marketName } from "../../lib/shell/markets";
import { binIsOn, DeleteBrand, DeleteCar, Deleted } from "./bin/on-page";
import { Brand } from "./brand";
import { BrandsTable, type BrandRow } from "./brands-table";
import { CarView } from "./car-view";
import { CarsBrowser } from "./cars-browser";
import { currentAdmin } from "./configurator";
import { carsCopy as copy } from "./copy";
import { Figures } from "./figures";
import { EditCar } from "./edit/page-view";
import { groupByBrand, picturesToMake, type CatalogueCar } from "./groups";
import { LinksTable } from "./links-table";
import { BrandMarketsOnPage, CarMarketsOnPage } from "./markets/on-page";
import { loadCar, loadCatalogue, type Catalogue } from "./load";
import { goTo } from "./model";
import { CarPricesOnPage } from "./prices/on-page";
import { carsHref, NEEDS, VIEWS, type CarsQuery, type Need, type View } from "./query";
import type { ReadFailure } from "./read";
import { CurrentAdminLink } from "./view-parts";

// The Catalogue (A12), view only: the cars by brand, the brands, the links to hand out, one brand and
// one car. Each loads behind the shell. Everything shown is for the market in the top bar. Cars are
// still added and changed in the current admin, so those buttons open it in a new tab and say so.

const PANEL = "admin-card border-admin-line text-dense rounded-lg border px-4 py-4";

export function Cars({ query, staff }: { query: CarsQuery; staff: StaffMember }) {
  const one = query.car !== null;
  return (
    <Suspense
      key={query.car ?? `${query.view} ${query.brand} ${query.need} ${query.q}`}
      fallback={
        <AreaSkeleton
          area="catalogue"
          label={one ? copy.loadingCar : copy.loading}
          parts={one ? RECORD : undefined}
        />
      }
    >
      {query.car ? (
        <OneCar id={query.car} query={query} staff={staff} />
      ) : query.view === "deleted" ? (
        <DeletedView query={query} staff={staff} />
      ) : (
        <Everything query={query} staff={staff} />
      )}
    </Suspense>
  );
}

/** The parts of the Catalogue; what was deleted only while that is on. */
const Views = ({ current, bin }: { current: View; bin: boolean }) => (
  <Tabs
    label={copy.views.label}
    className="flex-1 basis-72"
    tabs={VIEWS.filter((id) => bin || id !== "deleted").map((id) => ({
      id,
      label: <span className="min-w-11 text-center">{copy.views[id]}</span>,
      href: carsHref({ view: id }),
    }))}
    current={current}
    link={Link}
  />
);

/** It needs none of the Catalogue's reads. Switched off, the address shows the cars. */
async function DeletedView({ query, staff }: { query: CarsQuery; staff: StaffMember }) {
  if (!(await binIsOn())) return <Everything query={{ ...query, view: "cars" }} staff={staff} />;
  return (
    <>
      <div className="flex">
        <Views current="deleted" bin />
      </div>
      <Deleted staff={staff} />
    </>
  );
}

async function Everything({ query, staff }: { query: CarsQuery; staff: StaffMember }) {
  const read = await loadCatalogue(staff);
  if (read.kind !== "ok") return <Failure kind={read.kind} query={query} />;
  const catalogue = read.data;
  const { cars, market } = catalogue;
  if (cars.length === 0 && (market === null || catalogue.unfiltered))
    return <Notice {...copy.empty} />;

  if (query.view === "cars" && query.brand) {
    const mine = cars.filter((c) => c.brand === query.brand);
    if (mine.length === 0)
      return <Gone>{market ? copy.noneInMarket(marketName(market)) : copy.brands.notHere}</Gone>;
    return (
      <>
        <Gaps catalogue={catalogue} />
        <Missing catalogue={catalogue} />
        <Brand
          cars={mine}
          catalogue={catalogue}
          editMarkets={
            mine[0] ? (
              <BrandMarketsOnPage staff={staff} carId={mine[0].id} brand={mine[0].brandName} />
            ) : null
          }
        />
        {mine[0] ? (
          <DeleteBrand staff={staff} carId={mine[0].id} brand={mine[0].brandName} />
        ) : null}
        <p className="text-admin-ink-muted text-dense">{copy.viewOnly}</p>
      </>
    );
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Views current={query.view} bin={await binIsOn()} />
        {catalogue.editor && catalogue.origin ? (
          <CurrentAdminLink primary href={currentAdmin.cars(catalogue.origin)}>
            {copy.current.add}
          </CurrentAdminLink>
        ) : null}
      </div>
      <p className="text-admin-ink-muted text-dense">{copy.viewOnly}</p>
      <Gaps catalogue={catalogue} />
      <Missing catalogue={catalogue} />
      {cars.length === 0 && market ? (
        <p className={PANEL}>{copy.noneInMarket(marketName(market))}</p>
      ) : query.view === "links" ? (
        catalogue.origin ? (
          <LinksTable cars={cars} brand={query.brand} />
        ) : (
          <p className={PANEL}>{copy.handOut.noOrigin}</p>
        )
      ) : query.view === "brands" ? (
        <BrandsTable brands={brandRows(cars)} />
      ) : (
        <>
          <Figures cars={cars} />
          <CarsBrowser
            cars={cars}
            links={brandLinks(cars, catalogue)}
            needs={answerable(cars)}
            hasUsage={cars.every((c) => c.used !== null)}
            need={query.need}
            q={query.q}
            later={catalogue.pictures}
          />
        </>
      )}
    </>
  );
}

/** The filters this person's reads can answer. */
function answerable(cars: readonly CatalogueCar[]): Need[] {
  const known: Record<Need, boolean> = {
    price: true,
    unofficial: cars.some((c) => c.needs.includes("unofficial")),
    arabic: true,
    client: cars.some((c) => c.clients !== null),
    broken: cars.some((c) => c.sides.some((s) => s.health !== null)),
    // The browser part adds this one, when it is known.
    unprotected: false,
  };
  return NEEDS.filter((n) => known[n]);
}

/** On a brand's own header: its client, analytics and leads. The rest is on its page. */
function brandLinks(cars: readonly CatalogueCar[], { open }: Catalogue) {
  const onHeader = new Set(["/clients", "/analytics", "/leads"]);
  return Object.fromEntries(
    groupByBrand(cars, "name").map((g) => [
      g.slug,
      goTo(g.cars, open, "brand")
        .filter((l) => onHeader.has(l.href.split("?")[0] ?? ""))
        .map((l) => ({
          label:
            l.href === "/clients"
              ? copy.go.noClientYet
              : l.href.startsWith("/clients")
                ? `${l.label}: ${l.note}`
                : l.label,
          href: l.href,
        })),
    ]),
  );
}

function brandRows(cars: readonly CatalogueCar[]): BrandRow[] {
  return groupByBrand(cars, "name").map((g) => ({
    slug: g.slug,
    name: g.name,
    markets: [...new Set(g.cars.flatMap((c) => c.sides.flatMap((s) => s.markets)))].join(" · "),
    cars: g.cars.length,
    used: g.used,
    noPrice: g.cars.filter((c) => c.needs.includes("price")).length,
    clients: g.cars[0]?.clients
      ? [...new Set(g.cars.flatMap((c) => (c.clients ?? []).map((x) => x.name)))]
      : null,
  }));
}

async function OneCar({ id, query, staff }: { id: string; query: CarsQuery; staff: StaffMember }) {
  const read = await loadCar(staff, id);
  if (read.kind !== "ok") return <Failure kind={read.kind} query={query} />;
  const { record, catalogue } = read.data;
  const [car] = catalogue.cars;
  if (!car)
    return <Gone>{copy.notInMarket(record.name_en, marketName(catalogue.market ?? ""))}</Gone>;
  // Somebody who may not change it gets the page to look at.
  if (query.edit && catalogue.editor)
    return <EditCar record={record} car={car} catalogue={catalogue} query={query} />;
  return (
    <>
      <Gaps catalogue={catalogue} />
      <Missing catalogue={catalogue} />
      <CarView
        record={record}
        car={car}
        catalogue={catalogue}
        tab={query.tab}
        side={query.side}
        markets={query.tab === "overview" ? <CarMarketsOnPage staff={staff} car={record} /> : null}
        prices={(table) => <CarPricesOnPage carId={record.id} instead={table} />}
      />
      {query.tab === "overview" ? <DeleteCar staff={staff} car={record} /> : null}
    </>
  );
}

/** Has the pictures the page's cars lack made, when this person may. */
const Missing = ({ catalogue: { editor, cars } }: { catalogue: Catalogue }) =>
  editor ? <MissingPictures cars={picturesToMake(cars)} /> : null;

/** What couldn't be loaded, one line for each; the page shows the rest. */
function Gaps({ catalogue: { failed, unfiltered, market } }: { catalogue: Catalogue }) {
  const lines = [
    ...(unfiltered && market ? [copy.unfiltered] : []),
    ...failed.map((extra) => copy.gaps[extra]),
  ];
  if (lines.length === 0) return null;
  return (
    <div role="status" className="text-admin-warning text-dense flex flex-col">
      {lines.map((l) => (
        <p key={l}>{l}</p>
      ))}
    </div>
  );
}

function Notice({ title, sentence }: { title: string; sentence: string }) {
  return (
    <section className={`${PANEL} flex flex-col gap-2`}>
      <h2 className="font-semibold">{title}</h2>
      <p className="text-admin-ink-muted">{sentence}</p>
    </section>
  );
}

function Gone({ children }: { children: ReactNode }) {
  return (
    <div className={`${PANEL} flex flex-wrap items-center gap-3`}>
      <p role="status" className="me-auto">
        {children}
      </p>
      <Button asChild variant="secondary" className="min-h-11">
        <Link href="/catalogue" prefetch={false}>
          {copy.back}
        </Link>
      </Button>
    </div>
  );
}

function Failure({ kind, query }: { kind: ReadFailure["kind"]; query: CarsQuery }) {
  if (kind === "missing") return <Notice {...copy.notReady} />;
  const words = {
    failed: query.car ? copy.failedCar : copy.failed,
    refused: copy.refused,
    not_found: copy.notFound,
  }[kind];
  const again = kind === "failed";
  return (
    <div role="alert" className={`${PANEL} flex flex-wrap items-center gap-3`}>
      <p className={`me-auto ${again ? "text-admin-error" : ""}`}>{words}</p>
      {again || query.car ? (
        <Button asChild variant="secondary" className="min-h-11">
          {/* A plain link: a full load, so the reads run again. */}
          <a href={carsHref(again ? query : {})}>{again ? copy.retry : copy.back}</a>
        </Button>
      ) : null}
    </div>
  );
}
