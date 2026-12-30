import { KpiCard } from "@autoverse/ui";
import type { ReactNode } from "react";
import { marketName } from "../../lib/shell/markets";
import { currentAdmin } from "./configurator";
import { carsCopy as copy } from "./copy";
import { brandSides, groupByBrand, healthOf, type CatalogueCar } from "./groups";
import type { Catalogue } from "./load";
import { goTo } from "./model";
import { BrandCars, BrandNeeds, ProtectedCard } from "./pictures-parts";
import { CurrentAdminLink, FigureRow, LineList, Trail } from "./view-parts";
import { HealthCard, LeftOutLine } from "./figures";
import { list, monogram, num } from "./words";

// One brand: its figures, its cars, what they still need, and where to go next.

export function Brand({
  cars,
  catalogue,
  editMarkets,
}: {
  cars: CatalogueCar[];
  catalogue: Catalogue;
  /** Its markets, to change (markets/on-page.tsx). */
  editMarkets: ReactNode;
}) {
  const { origin, editor, linker, open } = catalogue;
  const hasUsage = cars.some((c) => c.used !== null);
  const [group] = groupByBrand(cars, hasUsage ? "used" : "name");
  if (!group) return null;
  const sides = brandSides(cars);
  const markets = [...new Set(cars.flatMap((c) => c.sides.flatMap((s) => s.markets)))].map(
    marketName,
  );
  const clients = cars[0]?.clients
    ? [...new Set(cars.flatMap((c) => (c.clients ?? []).map((x) => x.name)))]
    : null;
  const [most] = group.cars;
  return (
    <>
      <Trail to={[{ label: copy.trail, href: "/catalogue" }]} here={group.name} />
      <div className="flex flex-wrap items-center gap-4">
        <span
          aria-hidden="true"
          className="admin-card border-admin-line flex size-14 items-center justify-center rounded-lg border font-bold"
        >
          {monogram(group.name)}
        </span>
        <div className="min-w-0 flex-1 basis-52">
          <h2 className="text-2xl leading-tight font-semibold break-words">{group.name}</h2>
          <p className="text-admin-ink-muted text-dense">
            {[
              markets.length > 0 ? list(markets) : null,
              copy.car.cars(cars.length),
              clients
                ? clients.length > 0
                  ? copy.brands.clientIs(list(clients))
                  : copy.brands.noClient
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {linker && origin && clients?.length === 0 && sides[0] ? (
            <CurrentAdminLink primary href={currentAdmin.client(origin, sides[0].brandKey)}>
              {copy.current.link}
            </CurrentAdminLink>
          ) : null}
          {editor && origin ? (
            <CurrentAdminLink href={currentAdmin.cars(origin, sides[0]?.brandKey)}>
              {copy.current.add}
            </CurrentAdminLink>
          ) : null}
        </div>
      </div>
      <FigureRow>
        <HealthCard health={healthOf(cars.flatMap((c) => c.sides))} />
        <ProtectedCard sides={cars.flatMap((c) => c.sides)} later={catalogue.pictures} />
        {group.used === null ? null : (
          <KpiCard label={copy.figures.used} value={num(group.used)} meta={copy.figures.days} />
        )}
        {most?.used ? (
          <KpiCard
            label={copy.figures.mostUsed}
            value={most.name}
            meta={copy.figures.visits(num(most.used))}
          />
        ) : null}
      </FigureRow>
      <LeftOutLine cars={cars} />
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-col gap-4 lg:flex-[3]">
          <BrandCars
            later={catalogue.pictures}
            title={hasUsage ? copy.brands.carsOf : copy.brands.carsByName}
            cars={group.cars}
            hasUsage={hasUsage}
          />
          {editMarkets}
        </div>
        <aside className="flex min-w-0 flex-col gap-4 lg:flex-1">
          <BrandNeeds name={group.name} cars={cars} later={catalogue.pictures} />
          <LineList
            title={copy.go.title}
            lines={goTo(cars, open, "brand").map((g) => ({ ...g, key: g.href }))}
          />
        </aside>
      </div>
    </>
  );
}
