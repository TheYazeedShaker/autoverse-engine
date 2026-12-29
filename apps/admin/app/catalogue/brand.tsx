import { KpiCard } from "@autoverse/ui";
import { CarsTable } from "./cars-browser";
import { currentAdmin } from "./configurator";
import { carsCopy as copy } from "./copy";
import { brandSides, groupByBrand, healthOf, type CatalogueCar } from "./groups";
import type { Catalogue } from "./load";
import { goTo } from "./model";
import { carsHref, NEEDS } from "./query";
import { CurrentAdminLink, FigureRow, LineList, Trail } from "./view-parts";
import { HealthCard } from "./figures";
import { list, monogram, num } from "./words";

// One brand: its figures, its cars, what they still need, and where to go next.

export function Brand({ cars, catalogue }: { cars: CatalogueCar[]; catalogue: Catalogue }) {
  const { origin, editor, linker, open } = catalogue;
  const hasUsage = cars.some((c) => c.used !== null);
  const [group] = groupByBrand(cars, hasUsage ? "used" : "name");
  if (!group) return null;
  const sides = brandSides(cars);
  const markets = [...new Set(cars.flatMap((c) => c.sides.map((s) => s.marketName)))];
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
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="min-w-0 lg:flex-[3]">
          <CarsTable
            title={hasUsage ? copy.brands.carsOf : copy.brands.carsByName}
            cars={group.cars}
            hasUsage={hasUsage}
            bars
          />
        </div>
        <aside className="flex min-w-0 flex-col gap-4 lg:flex-1">
          <LineList
            title={copy.needs.title}
            empty={copy.needs.nothing}
            lines={NEEDS.flatMap((need) => {
              const count = cars.filter((c) => c.needs.includes(need)).length;
              return count > 0
                ? [
                    {
                      key: need,
                      count,
                      label: copy.needs.ofBrand[need],
                      href: carsHref({ need, q: group.name }),
                    },
                  ]
                : [];
            })}
          />
          <LineList
            title={copy.go.title}
            lines={goTo(cars, open, "brand").map((g) => ({ ...g, key: g.href }))}
          />
        </aside>
      </div>
    </>
  );
}
