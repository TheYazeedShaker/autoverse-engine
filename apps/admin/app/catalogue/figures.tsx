import { KpiCard } from "@autoverse/ui";
import { carsCopy as copy } from "./copy";
import { healthOf, type CatalogueCar } from "./groups";
import { FigureRow } from "./view-parts";
import { num } from "./words";

// The summary figures above the cars. One that isn't known isn't shown.

const f = copy.figures;

export function HealthCard({ health }: { health: ReturnType<typeof healthOf> }) {
  if (!health) return null;
  const checked = health.working + health.failing;
  if (checked + health.unchecked === 0) return null;
  const bad = health.failing > 0;
  return (
    <KpiCard
      label={f.working}
      value={f.of(health.working, checked)}
      tone={bad ? "error" : health.unchecked > 0 ? "warning" : "success"}
      meta={
        bad
          ? f.notWorking(health.failing)
          : health.unchecked > 0
            ? f.unchecked(health.unchecked)
            : f.checked
      }
    />
  );
}

export function Figures({ cars }: { cars: readonly CatalogueCar[] }) {
  const used = cars.some((c) => c.used === null)
    ? null
    : cars.reduce((n, c) => n + (c.used ?? 0), 0);
  const noPrice = cars.filter((c) => c.needs.includes("price")).length;
  return (
    <FigureRow>
      <KpiCard
        label={f.cars}
        value={num(cars.length)}
        meta={f.inBrands(new Set(cars.map((c) => c.brand)).size)}
      />
      <HealthCard health={healthOf(cars.flatMap((c) => c.sides))} />
      {used === null ? null : <KpiCard label={f.used} value={num(used)} meta={f.days} />}
      <KpiCard
        label={f.noPrice}
        value={num(noPrice)}
        meta={noPrice > 0 ? f.needsWork : f.allPriced}
        tone={noPrice > 0 ? "warning" : "success"}
      />
    </FigureRow>
  );
}
